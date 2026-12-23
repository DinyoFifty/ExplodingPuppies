import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {tsImport} from 'tsx/esm/api'
import {game} from './team-fixture.mjs'

const {dispatch}=await import('../game/service.ts')
const {botPaces,presenceGraceMs}=await import('../game/model.ts')
const {expiresAt,serializeRoom,touch}=await import('../game/lifecycle.ts')
const {ObjectDatabase,schema}=await tsImport('../worker/sqlite.ts',import.meta.url)

// Use the room's SQL and compare-and-swap writes with a deterministic service
// clock. Each request reloads the committed room, including its seat leases.
function table(t,{ordering=false,merging=false,bot=false,queued=false,reaction=false}={}){
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 const db=new ObjectDatabase({
  transactionSync(run){
   sql.exec('BEGIN')
   try{const result=run();sql.exec('COMMIT');return result}
   catch(error){sql.exec('ROLLBACK');throw error}
  },
  sql:{exec(text,...args){
   if(text===schema.room)return sql.exec(text)
   const rows=sql.prepare(text).all(...args)
   return {one:()=>rows[0],toArray:()=>rows}
  }}
 },'room')
 const {r,id,give,take,play,act}=game(3)
 give(0,'twins','skip',...reaction?['nope']:[])
 give(2,queued?'now':'see')
 if(merging)give(1,'nope')
 play(0,[0],id(2))
 r.deck.unshift(take('dog6'))
 if(reaction){
  act(0,'draw')
  give(1,'attack')
  play(1)
 }
 r.attacked=true
 r.debt=3
 let now=r.time
 if(bot){r.players[2].bot=true;r.botTier=3;r.host=id(1)}
 if(queued)r.shuffles=[{who:r.active,controller:id(2),cardId:r.teams[0].hand.find(c=>c.k==='now').id,kind:'now'}]
 if(ordering)r.queue=[{type:'order',who:r.active,controller:id(0),k:'alter',seq:r.deck.slice(0,3),until:now+30000}]
 const presence={next:0,seats:{}}
 const leases=r.players.map(p=>{
  if(p.bot)return
  const tabId=crypto.randomUUID()
  touch(r,presence,p,{action:'join',tabId,reclaim:true},now)
  return {tabId,leaseEpoch:presence.seats[p.id].epoch}
 })
 const data=serializeRoom(r)
 sql.prepare('INSERT INTO rooms(code,stamp,data,checkpoint,touched,expires_at,presence) VALUES(?,?,?,?,?,?,?)')
  .run(r.code,'initial',data,data,now,expiresAt(r.phase,now),JSON.stringify(presence))
 const row=()=>sql.prepare('SELECT * FROM rooms').get()
 const saved=()=>{
  const {data,checkpoint}=row()
  assert.equal(data,checkpoint)
  return JSON.parse(data)
 }
 const request=(i,action,fields)=>dispatch(db,{code:r.code,action,...leases[i],...fields},'P'+i,now)
 const send=async(i,action,fields={},status=200)=>{
  const response=await request(i,action,fields)
  assert.equal(response.status,status,action)
  return response.json()
 }
 return {r,id,send,request,row,saved,wait:ms=>{now+=ms}}
}

test('Racing two teammate leases commits just one response and one physical Nope',async t=>{
 const {r,request,saved}=table(t,{reaction:true})
 const fields={actionSeq:1,v:'nope',step:r.step,window:r.queue[0].until}
 const results=await Promise.all([request(0,'choose',fields),request(2,'choose',fields)])
 assert.deepEqual(results.map(x=>x.status).sort(),[200,400])
 const after=saved()
 assert.equal(after.step,r.step+1)
 assert.equal(after.discard.filter(k=>k==='nope').length,1)
 assert.equal(after.teams[0].hand.some(c=>c.k==='nope'),false)
 assert.equal(after.queue.length,0)
 assert.equal(after.active,r.active)
})

test('Disconnect transfers the active decision and preserves the host, timer and attack debt on rejoin',async t=>{
 const {r,id,send,saved,wait}=table(t,{ordering:true})
 wait(200)
 await send(0,'disconnect',{visibilitySeq:1})
 const after=saved()
 assert.equal(after.teams[0].activeMember,id(2))
 assert.equal(after.queue[0].controller??after.teams[0].activeMember,id(2))
 assert.deepEqual(after.queue[0].seq,r.queue[0].seq)
 assert.equal(after.queue[0].until,r.queue[0].until)
 assert.equal(after.step,r.step+1)
 const back=await send(0,'rejoin',{visibilitySeq:2})
 assert.equal(back.me,back.host)
 assert.equal(back.active,id(2))
 assert.equal((await send(2,'view')).prompt.kind,'order')
 assert((await send(0,'disconnect',{visibilitySeq:1})).ignored)
 assert.equal(saved().time,r.time)
 assert.equal(saved().teamTurnAt,r.teamTurnAt)
 assert.equal(saved().debt,3)
})

test('A short heartbeat commits an expired controller before returning a snapshot',async t=>{
 const {r,id,send,row,saved,wait}=table(t)
 wait(presenceGraceMs-100)
 const current=await send(2,'view')
 wait(101)
 const updated=await send(2,'view',{version:current.version,step:current.step})
 assert.equal(updated.active,id(2))
 assert.equal(updated.step,r.step+1)
 assert.equal(updated.version,row().version)
 assert.equal(saved().teams[0].activeMember,id(2))
 assert.equal(saved().time,r.time)
 await send(0,'draw',{step:r.step,actionSeq:1},400)
 assert.equal((await send(0,'view')).active,id(2))
})

test('A stale draw cannot grant itself control or spend a stacked turn, including on retry',async t=>{
 const {r,id,send,saved,wait}=table(t)
 wait(presenceGraceMs-100)
 await send(1,'view')
 wait(101)
 const stale={step:r.step,actionSeq:1}
 const first=await send(2,'draw',stale)
 assert.equal(first.active,id(2))
 assert.equal(first.debt,3)
 assert.equal(first.time,r.time)
 assert((await send(2,'draw',stale)).duplicate)
 const next={step:first.step,actionSeq:2}
 const pair=await Promise.all([send(2,'draw',next),send(2,'draw',next)])
 assert.equal(pair.filter(v=>v.duplicate).length,1)
 assert.equal(saved().debt,2)
 assert.equal(saved().turn,r.turn+1)
})

test('A disconnected team waits for a teammate and only a whole-room outage freezes the clock',async t=>{
 const {r,id,send,saved,wait}=table(t)
 await send(0,'disconnect')
 assert.equal((await send(2,'disconnect')).sleeping,false)
 wait(500)
 const outsider=await send(1,'view')
 assert.equal(outsider.active,id(2))
 assert.equal(outsider.time,r.time)
 assert((await send(1,'disconnect')).sleeping)
 wait(90000)
 const back=await send(0,'rejoin')
 assert.equal(back.active,id(0))
 assert.equal(back.time,r.time+90000)
 assert.equal((await send(2,'rejoin')).active,id(0))
 assert.equal(saved().time,back.time)
 assert.equal(saved().debt,3)
})

test('Explicit leave gives control to the teammate and host privileges to the next connected person',async t=>{
 const {r,id,send,saved}=table(t)
 await send(0,'leave')
 const after=saved()
 assert(after.players[0].bot)
 assert.equal(after.host,id(1))
 assert.equal(after.teams[0].activeMember,id(2))
 assert.equal(after.time,r.time)
 await send(0,'rejoin',{},410)
})

test('A merger completed after its initiator disconnects immediately gives the connected teammate control',async t=>{
 const {r,id,send,saved}=table(t,{merging:true})
 assert.equal(r.queue[0].type,'block')
 await send(0,'disconnect')
 await send(1,'choose',{v:'pass',step:r.step,window:r.queue[0].until,actionSeq:1})
 assert.equal(saved().teams[0].activeMember,id(2))
 assert.equal((await send(2,'view')).active,id(2))
})

test('A newly assigned bot waits its selected pace without granting more team time',async t=>{
 const {r,id,send,wait,saved}=table(t,{bot:true})
 wait(presenceGraceMs-100)
 await send(1,'view')
 wait(101)
 const handoff=await send(1,'view')
 assert.equal(handoff.active,id(2))
 assert.equal(handoff.debt,3)
 assert.equal(saved().teamTurnAt,r.teamTurnAt)
 wait(botPaces[3].move-1)
 await send(1,'view')
 assert.equal(saved().step,handoff.step)
 wait(1)
 await send(1,'view')
 assert(saved().step>handoff.step)
})

test('A handoff during a host pause waits one bot interval after resume',async t=>{
 const {r,send,wait,saved}=table(t,{bot:true})
 await send(1,'pause',{step:r.step})
 wait(1000)
 await send(0,'disconnect')
 wait(3000)
 const resumed=await send(1,'resume',{step:saved().step})
 assert.equal(saved().teams[0].botSince,resumed.now)
 wait(botPaces[3].move)
 await send(1,'view')
 assert(saved().step>resumed.step)
})

test('Team NOW reservations stay private on heartbeat and reject unnumbered or stale lease requests',async t=>{
 const {r,send,row}=table(t,{ordering:true,queued:true})
 const {cardId}=r.shuffles[0],before=row()
 for(const action of ['shuffleNow','feedNow','alterNow','cancelNow','cancelShuffle']){
  const denied=await send(2,action,{match:r.match,cardId},400)
  assert.match(denied.error,/action number/)
 }
 assert((await send(2,'disconnect',{tabId:crypto.randomUUID()},409)).superseded)
 assert.deepEqual(row(),before)
 const query={step:r.step,version:before.version}
 assert((await send(0,'view',query)).same)
 assert.equal((await send(2,'view',query)).queuedShuffle,cardId)
 assert((await send(2,'view',{...query,queuedShuffle:cardId})).same)
})
