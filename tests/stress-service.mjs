import {isDeepStrictEqual} from 'node:util'
import {readCommand} from '../game/protocol.ts'
import {dispatch} from '../game/service.ts'
import {presence,touch,connected,expiresAt,playerView} from '../game/lifecycle.ts'
import {checkViews} from './team-fixture.mjs'
import {RoomTrace} from '../game/diagnostics.ts'
import {EventRing,clearEvents} from '../worker/diagnostics.ts'
import {RoomMetrics} from '../worker/metrics.ts'
import {adapter,database,storage} from './service-fixture.mjs'

export class SyncError extends Error{}
export function expect(ok,reason){
 if(!ok)throw new SyncError(reason)
}

// Bridge two points of a seeded engine round into the actual room dispatcher.
// Continue play from SQLite, including the transferred lease and shifted timers.
export function service(){
 const sql=database(),db=adapter(()=>sql)
 const diagnostic=process.env.EP_STRESS_DIAGNOSTICS==='1'
 const store=storage(sql),ring=new EventRing(),metrics=new RoomMetrics()
 const read=sql.prepare('SELECT * FROM rooms')
 const save=sql.prepare('INSERT OR REPLACE INTO rooms(code,stamp,data,checkpoint,touched,expires_at,presence,version) VALUES(?,?,?,?,?,?,?,?)')
 return {close:()=>sql.close(),async inject(r,ctx,move){
  const {validate,begin,counts,network}=ctx
  const opening=!!move,seat=r.players[0],guest=seat.guest
  let now=r.time
  if(opening)sql.exec('DELETE FROM results; DELETE FROM rooms')
  if(opening&&diagnostic){clearEvents(store);ring.reset()}
  const state=opening?presence():presence(read.get())
  for(const p of r.players.filter(p=>!p.bot)){
   const tabId=state.seats[p.id]?.tab??crypto.randomUUID()
   touch(r,state,p,{action:'view',tabId,reclaim:true,ordered:true},now)
  }
  const peer=state.seats[seat.id]
  const lease={tabId:peer.tab,leaseEpoch:peer.epoch}
  begin('checkpoint',now)
  validate(r,true)
  const data=JSON.stringify(r)
  save.run(r.code,crypto.randomUUID(),data,data,now,expiresAt(r.phase,now),JSON.stringify(state),opening?1:read.get().version+1)
  async function send(kind,command,write,status=200,caller=guest){
   begin(kind,now)
   const before=read.get()
   const c=await readCommand(new Request('https://game.test/',{method:'POST',body:JSON.stringify({code:r.code,...command})}))
   const trace=diagnostic?new RoomTrace(c.action,'http'):undefined
   const start=trace?performance.now():0
   const response=await dispatch(db,c,caller,now,undefined,undefined,trace)
   const result=await response.json(),row=read.get()
   if(trace){
    const outcome=trace.finish(response.status)
    ring.record(store,trace,now,before.version,row.version,outcome)
    metrics.action(c.action,response.status,start,row.data,write,trace.retries)
    expect(!ring.dropped&&outcome===(write?'applied':'rejected'),'diagnostic outcome')
   }
   r=JSON.parse(row.data)
   validate(r,row.version!==before.version)
   expect(response.status===status,'response status')
   expect(write?row.version===before.version+1&&row.data===row.checkpoint:isDeepStrictEqual(row,before),'unexpected write')
   if(status===200&&command.action!=='disconnect'){
    expect(result.me===r.players.find(p=>p.guest===caller)?.id,'missing seat view')
    const projection=JSON.parse(JSON.stringify(playerView(r,caller,presence(row),now,row.version)))
    for(const k of ['me','version','step','turn','match','active','focus','pile','hand','prompt','leaseEpoch','players']){
     expect(isDeepStrictEqual(result[k],projection[k]),'projection '+k)
    }
   }
   checkViews(r)
   return result
  }
  if(opening){
   const rival=r.players.find(p=>!p.bot&&p.id!==seat.id)
   if(rival){
    const other=state.seats[rival.id]
    const denied=await send('out-of-turn',{action:'draw',tabId:other.tab,leaseEpoch:other.epoch,
     step:r.step,match:r.match,actionSeq:1},false,400,rival.guest)
    expect(denied.error==='Wait for your turn.','wrong player accepted')
    counts.outOfTurn++
    // An unrelated private edit can overtake the rejected tap.
    const layout=rival.hand.map(c=>c.id).reverse()
    const edit={action:'arrange',tabId:other.tab,leaseEpoch:other.epoch,match:r.match,actionSeq:2,layout}
    const arranged=await send('reorder',edit,true,200,rival.guest)
    expect(isDeepStrictEqual(arranged.layout,layout),'private layout')
    const stale=await send('overtaken',{...edit,actionSeq:1,layout:[]},false,200,rival.guest)
    expect(stale.outcome==='stale','reordered command accepted')
    counts.overtaken++
   }
   const action={...lease,...move,step:r.step,match:r.match,actionSeq:1}
   const first=await send('rapid-'+move.action,action,true)
   expect(first.outcome==='applied'&&r.step===action.step+1,'opening move')
   counts[move.action]++
   // Two taps at the same virtual instant, with an identical retry and a
   // distinct higher sequence still referring to the pre-move snapshot.
   const retry=async()=>{
    const replay=await send('duplicate',action,false)
    expect(replay.outcome==='duplicate'&&replay.duplicate,'duplicate accepted')
    counts.duplicates++
   }
   const rapid=async()=>{
    const late=await send('rapid-stale',{...action,actionSeq:2},false)
    expect(late.outcome==='conflict'&&late.conflict,'stale action accepted')
    counts.rapid++
   }
   if(network()%2){await retry();await rapid()}else{await rapid();await retry()}
  }else{
   const pending=r.queue[0],until=pending?.until,step=r.step
   const solo=r.players.every(p=>p.bot||p.id===seat.id)
   const end=now+(solo?15000:100)+network()%(solo?4000:250)
   const before=JSON.parse(data)
   // A disconnect can transfer a team controller without spending a turn.
   const team=before.teams?.find(t=>t.members.includes(seat.id))
   const handoff=!!team&&(team.activeMember===seat.id||before.queue.some(j=>j.controller===seat.id))
   if(solo&&network()%2){now+=9000;counts.delayed++}
   const drop=await send('disconnect',{...lease,action:'disconnect',visibilitySeq:1},true)
   expect(drop.disconnected&&!connected(presence(read.get()),seat,now),'still connected')
   expect(drop.sleeping===solo&&r.step===step+Number(handoff),'disconnect revision')
   if(handoff){
    const next=team.members[(team.members.indexOf(seat.id)+1)%team.members.length]
    if(team.activeMember===seat.id)team.activeMember=next
    for(const j of before.queue)if(j.controller===seat.id)j.controller=next
    team.botSince=now
    counts.handoffs++
   }
   expect(isDeepStrictEqual(r,{...before,step:r.step}),'disconnect state')
   const disconnected=r
   counts.disconnects++
   now=end
   const back=await send('rejoin',{action:'rejoin',ordered:true,reclaim:true,tabId:crypto.randomUUID(),
    resumeToken:peer.resumeToken,resumeEpoch:peer.epoch},true)
   expect(back.me===seat.id&&back.leaseEpoch>peer.epoch&&connected(presence(read.get()),seat,now),'seat recovery')
   expect(r.step===disconnected.step+Number(solo)&&r.queue[0]?.type===pending?.type,'recovery advanced play')
   if(until&&drop.sleeping)expect(r.queue[0].until-now===until-peer.at,'reaction time changed')
   for(const k of ['active','turn','match','debt','deck','discard','players']){
    expect(isDeepStrictEqual(r[k],disconnected[k]),'changed on wake '+k)
   }
   expect(isDeepStrictEqual(r.queue.map(j=>[j.type,j.who,j.controller]),disconnected.queue.map(j=>[j.type,j.who,j.controller])),'pending control')
   counts.reconnects++
   if(pending)counts.pendingReconnects++
   if(ctx.requireHandoff)expect(handoff,'missing pinned handoff')
   const old=await send('old-lease',{...lease,action:'draw',actionSeq:3,step:r.step,match:r.match},false,409)
   expect(old.superseded,'old lease accepted')
   counts.oldLeases++
  }
  return r
 }}
}
