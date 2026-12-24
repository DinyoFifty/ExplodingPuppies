import {DurableObject} from 'cloudflare:workers'
import {tag} from '../scripts/worker-tag.js'
import {check,roomCode} from '../game/engine.ts'
import {normalizeCode,validRoomCode,type View,type SavedRoom} from '../game/model.ts'
import {savedRoom} from '../game/profile.ts'
import {commandBytes,readCommand} from '../game/protocol.ts'
import {permitted,slowDown} from '../game/limits.ts'
import {expiresAt,directorySeats,type Row} from '../game/lifecycle.ts'
import {dispatch,failure,identity,layoutSlots,readPreferences,type Input,type RoomSync} from '../game/service.ts'
import {allowedOrigin,gameResponse} from './origin.ts'
import {eraseAccount,eraseSeat,retired} from './erasure.ts'
import {RoomTrace} from '../game/diagnostics.ts'
import {clearEvents,EventRing} from './diagnostics.ts'
import {RoomMetrics} from './metrics.ts'
import {ObjectDatabase} from './sqlite.ts'
import {deliver,enabled,invariant,notice,receive,record,type TelemetryEnv} from './telemetry.ts'
import type {Report,ServerEvent} from '../game/telemetry.ts'

type Env=TelemetryEnv&{
 ROOM_DIAGNOSTICS?:string
 ROOM_METRICS?:string
 ROOMS:DurableObjectNamespace<GameRoom>
 DIRECTORY:DurableObjectNamespace<PlayerDirectory>
}
type SeatIndex={guest:string;summary:SavedRoom}
type Score={guest:string;match:string;win:number;score:number;draws:number;blasts:number;tricks:number;review:string;finished:number}
type Change={code:string;touched:number;expires:number;seats:SeatIndex[];scores:Score[]}
type Connection={code:string;build:string;since:number;frames:number;
 binding?:{guest:string;watch:boolean;tab?:string;epoch?:number;sync?:boolean}}
const gameProtocol='1'
const directory=(env:Env)=>env.DIRECTORY.getByName('players-v1')
// Dedicated instance, separate from player state and every room's alarm.
const intake=(env:Env,r:Report)=>env.DIRECTORY.getByName('telemetry-v1').ingest(r)
const warn=(env:Env,ctx:Pick<ExecutionContext,'waitUntil'>,event:ServerEvent)=>
 invariant(env,ctx,event,tag,r=>intake(env,r))
const globalActions=new Set(['deleteData','profile','saveProfile','getPreferences','savePreferences','saved','stats','report','rate'])
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Game-Build':tag}})
const deleted=(pending:boolean)=>pending?json({error:'Deletion is in progress.'},409):
 json({error:'This profile was deleted.',deleted:true},410)
const missing=()=>json({error:'Room not found or expired. Check the code or choose Create room.'},404)

// Only the Worker and bound room objects can invoke these RPC methods.
// The directory contains player data and public room summaries, never a hand or deck.
export class PlayerDirectory extends DurableObject<Env>{
 private db=new ObjectDatabase(this.ctx.storage,'directory')
 async ingest(r:Report){
  const result=record(this.ctx.storage,this.env,r,tag)
  if(result==='reserved'){
   this.ctx.waitUntil(deliver(this.ctx.storage,this.env,r,tag).catch(()=>notice('storage')))
  }
  return result!=='limited'
 }
 private pending(guest:string){
  return this.db.sql.exec('SELECT 1 FROM pending_erasure WHERE guest=? LIMIT 1',guest).toArray().length>0
 }
 async admit(action:string,guest:string|undefined,ip:string|null,needsPreferences:boolean){
  if(guest&&action!=='deleteData'&&retired(this.db.sql,guest))return {ok:false,deleted:true,pending:this.pending(guest)}
  if(!await permitted(this.db,action,guest,ip,Date.now()))return {ok:false}
  if(needsPreferences&&guest)return {ok:true,prefs:(await readPreferences(this.db,guest))?.reactions}
  return {ok:true}
 }
 async account(c:Input,guest:string):Promise<Response>{
  const now=Date.now()
  if(c.action==='deleteData'){
   // Persist a retry before revoking access. A closed tab or failed room
   // call must not strand the only copy of a pending cleanup request.
   await this.ensureRetry()
   eraseAccount(this.ctx.storage,guest)
   await this.drain(guest)
   return this.pending(guest)?json({pending:true},202):json({deleted:true})
  }
  if(retired(this.db.sql,guest))return deleted(this.pending(guest))
  if(c.action!=='saved')return dispatch(this.db,c,guest,now)
  const rows=this.db.sql.exec<{code:string;summary:string;touched:number;expires:number}>(
   'SELECT code,summary,touched,expires FROM seats WHERE guest=? AND expires>? ORDER BY touched DESC',guest,now)
  const rooms:SavedRoom[]=[]
  for(const row of rows){
   // A damaged index entry can be republished by its room. Do not delete
   // the seat, wake the room or fail the other rooms in this account.
   let parsed:unknown
   try{parsed=JSON.parse(row.summary)}catch{warn(this.env,this.ctx,'worker.summary');continue}
   const seat=savedRoom(parsed)
   if(!seat||seat.code!==row.code||!Number.isSafeInteger(row.touched)||row.touched<0){
    warn(this.env,this.ctx,'worker.summary')
    continue
   }
   // Identical seat summaries can be cached for a minute. Only the room
   // knows when the last human stopped sending heartbeats.
   rooms.push({...seat,expiresAt:row.expires})
  }
  return json({rooms,now,invites:[]})
 }
 private async ensureRetry(){
  if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+30000)
 }
 private async drain(subject?:string){
  const sql=this.db.sql
  const rows=sql.exec<{guest:string;code:string}>(
   'SELECT guest,code FROM pending_erasure '+(subject?'WHERE guest=? ':'')+'ORDER BY rowid LIMIT 8',...(subject?[subject]:[])).toArray()
  await Promise.all(rows.map(async({guest,code})=>{
   try{
    await this.env.ROOMS.getByName(code).erase(code,guest)
    sql.exec('DELETE FROM pending_erasure WHERE guest=? AND code=?',guest,code)
   }catch{
    // Leave failed work durable, behind other guests awaiting cleanup.
    sql.exec('UPDATE pending_erasure SET rowid=(SELECT max(rowid)+1 FROM pending_erasure) WHERE guest=? AND code=?',guest,code)
    warn(this.env,this.ctx,'worker.sync')
   }
  }))
 }
 async alarm(){
  await this.drain()
  if(this.db.sql.exec('SELECT 1 FROM pending_erasure LIMIT 1').toArray().length)await this.ensureRetry()
 }
 async publish(change:Change){
  const {code,seats,scores,touched,expires}=change
  const sql=this.db.sql
  let retry=false
  this.ctx.storage.transactionSync(()=>{
   sql.exec('DELETE FROM seats WHERE code=?',code)
   for(const {guest,summary} of seats){
    // A concurrent seat claim or delayed room sync can arrive after deletion.
    if(retired(sql,guest)){
     sql.exec('INSERT OR IGNORE INTO pending_erasure VALUES(?,?)',guest,code)
     retry=true
    }else sql.exec('INSERT INTO seats VALUES(?,?,?,?,?)',code,guest,JSON.stringify({...summary,schemaVersion:1}),touched,expires)
   }
   // Replay after a crash is idempotent and preserves player feedback.
   for(const s of scores)if(!retired(sql,s.guest))sql.exec(`INSERT OR IGNORE INTO results
    (guest,match,win,score,draws,blasts,tricks,review,finished) VALUES(?,?,?,?,?,?,?,?,?)`,
    s.guest,s.match,s.win,s.score,s.draws,s.blasts,s.tricks,s.review,s.finished)
  })
  if(retry)await this.ensureRetry()
 }
}

export class GameRoom extends DurableObject<Env>{
 private store?:ObjectDatabase
 private readonly events?:EventRing
 private readonly metrics?:RoomMetrics
 private tail:Promise<void>=Promise.resolve()
 private lastPublished=''
 private lastSync=0
 // Each hibernating reader must still own its original authenticated lease.
 // No push is required for correctness. A missed frame falls back to a poll.
 private readonly teamSync:RoomSync={publish:(sync,readers)=>{
  const frame=JSON.stringify({protocol:gameProtocol,build:tag,sync})
  const sockets=this.ctx.getWebSockets()
  let recipients=0
  for(const ws of sockets){
   if(ws.readyState!==1)continue
   try{
    const state=ws.deserializeAttachment() as Connection|null
    const bound=state?.binding
    if(state?.build!==tag||!bound?.sync||bound.watch)continue
    const peer=readers.get(bound.guest)
    if(peer&&peer.tab===bound.tab&&peer.epoch===bound.epoch){ws.send(frame);recipients++}
   }catch{warn(this.env,this.ctx,'worker.attachment')}
  }
  if(recipients)this.metrics?.frame(frame,recipients)
  this.metrics?.sockets(sockets)
 }}
 constructor(ctx:DurableObjectState,env:Env){
  super(ctx,env)
  if(enabled(env)){
   if(env.ROOM_DIAGNOSTICS==='1')this.events=new EventRing()
   if(env.ROOM_METRICS==='1')this.metrics=new RoomMetrics()
  }
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
 }
 // Serialize the HTTP, socket and alarm paths, including the directory ack.
 private serial<T>(work:()=>Promise<T>){
  const result=this.tail.then(work)
  this.tail=result.then(()=>{},()=>{})
  return result
 }
 private database(){
  return this.store??=new ObjectDatabase(this.ctx.storage,'room')
 }
 private row(){
  return this.database().sql.exec<Row>('SELECT * FROM rooms LIMIT 1').toArray()[0]
 }
 private async missingAlarm(){
  if(this.store||await this.ctx.storage.getAlarm()!==null)return false
  // A never-created code is normal. Look for a stranded row without
  // initializing a database, inferring an expiry or changing the 404.
  if(enabled(this.env))try{
   const sql=this.ctx.storage.sql
   if(sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rooms'").toArray().length&&
      sql.exec('SELECT 1 FROM rooms LIMIT 1').toArray().length)warn(this.env,this.ctx,'worker.alarm')
  }catch{notice('storage')}
  return true
 }
 private async sync(code:string,row:Row|undefined){
  const sql=this.database().sql
  const scores=sql.exec<Score>('SELECT guest,match,win,score,draws,blasts,tricks,review,finished FROM results').toArray()
  const seats=directorySeats(row)
  const key=JSON.stringify(seats)
  if(row&&key===this.lastPublished&&!scores.length&&row.touched-this.lastSync<60000)return
  await directory(this.env).publish({code,seats,scores,touched:row?.touched??0,expires:row?.expires_at??0})
  if(scores.length)sql.exec('DELETE FROM results')
  this.lastPublished=key
  this.lastSync=row?.touched??0
 }
 private async flush(code:string,row:Row|undefined){
  try{await this.sync(code,row)}
  catch{
   warn(this.env,this.ctx,'worker.sync')
   // The room commit is already durable. Retry the index from the snapshot
   // and locally queued scores without replaying the player's action.
   await this.ctx.storage.setAlarm(Math.min(row?.expires_at??Infinity,Date.now()+15000))
   return false
  }
  return true
 }
 private async purge(code:string){
  for(const ws of this.ctx.getWebSockets())ws.close(1000,'Room closed')
  if(!await this.flush(code,undefined))return
  await this.ctx.storage.deleteAlarm()
  await this.ctx.storage.deleteAll()
  this.events?.reset()
  this.store=undefined
  this.lastPublished=''
  delete this.teamSync.privateTail
 }
 async alarm(){
  await this.serial(async()=>{
   const row=this.row()
   const code=row?.code??this.ctx.id.name
   if(!code){warn(this.env,this.ctx,'worker.alarm');return}
   if(row&&!row.expires_at)warn(this.env,this.ctx,'worker.deadline')
   if(!row||!row.expires_at||Date.now()>=row.expires_at){
    await this.purge(code)
    return
   }
   // A heartbeat may have extended the deadline since this alarm was set.
   await this.ctx.storage.setAlarm(row.expires_at)
   const flushed=await this.flush(code,row)
   if(this.events){
    const trace=new RoomTrace('alarm','system')
    if(!flushed){trace.flag('retry');trace.reason='retry'}
    this.events.record(this.ctx.storage.sql,trace,Date.now(),row.version,row.version,'observed')
   }
  })
 }
 async erase(code:string,guest:string){
  return this.serial(async()=>{
   if(!this.ctx.id.equals(this.env.ROOMS.idFromName(code)))throw Error('Wrong room')
   const row=this.row()
   if(row){
    // Republish surviving seats outside the directory RPC. The ordinary
    // alarm also purges an empty room and flushes other players' scores.
    await this.ctx.storage.setAlarm(Math.min(row.expires_at??Infinity,Date.now()+1000))
   }
   eraseSeat(this.ctx.storage,row,guest,Date.now())
   // Old records may remain after switching diagnostics off.
   clearEvents(this.ctx.storage.sql)
   this.events?.reset()
   this.lastPublished=''
   delete this.teamSync.privateTail
   for(const ws of this.ctx.getWebSockets()){
    const binding=(ws.deserializeAttachment() as Connection|null)?.binding
    if(binding?.guest===guest)ws.close(4001,'Seat changed')
   }
  })
 }
 async command(code:string,c:Input,guest:string,socket=false,rebind=false):Promise<Response>{
  const start=this.metrics?performance.now():0
  return this.serial(async()=>{
   const now=Date.now()
   if(!this.ctx.id.equals(this.env.ROOMS.idFromName(code))||globalActions.has(c.action)||
      (c.action==='create'?!!c.code:c.code!==code))return json({error:'Wrong room.'},400)
   if(c.action!=='create'&&await this.missingAlarm())return missing()
   const before=this.row()
   if(before?.expires_at&&now>=before.expires_at){
    await this.purge(code)
    return c.action==='create'?json({error:'Retry allocation.'},409):missing()
   }
   if(c.action==='create'){
    if(before)return json({error:'Room code in use.'},409)
    await this.ctx.storage.setAlarm(expiresAt('lobby',now))
   }else if(!before)return missing()
   const trace=this.events||this.metrics?new RoomTrace(c.action,socket?'socket':'http'):undefined
   const answer=await dispatch(this.database(),c,guest,now,code,this.teamSync,trace)
   const after=this.row()
   if(!after){await this.purge(code);return answer}
   if(after.quarantined&&!before?.quarantined)warn(this.env,this.ctx,'worker.quarantine')
   if(before&&after.version<before.version)warn(this.env,this.ctx,'worker.version')
   if(!after.expires_at)warn(this.env,this.ctx,'worker.deadline')
   if(answer.ok&&['rejoin','join','forget','leave'].includes(c.action)){
    // Claims run on the serialized HTTP path. Retire only this player's
    // previous reader. Hibernation preserves the binding on the socket.
    for(const ws of this.ctx.getWebSockets()){
     const bound=(ws.deserializeAttachment() as Connection|null)?.binding
     if(bound&&!bound.watch&&bound.guest===guest&&
       (bound.tab!==c.tabId||c.action==='forget'||c.action==='leave'))ws.close(4001,'Seat changed')
    }
   }
   if(after.version!==before?.version||after.quarantined!==before?.quarantined){
    const deadline=after.expires_at!
    const scheduled=await this.ctx.storage.getAlarm()
    if(!scheduled&&before)warn(this.env,this.ctx,'worker.alarm')
    if(!scheduled||scheduled>deadline||before&&after.expires_at!-after.touched!==before.expires_at!-before.touched)
     await this.ctx.storage.setAlarm(deadline)
    // Private edits change neither the directory summaries nor scores.
    if(this.teamSync.privateTail?.version!==after.version||!this.lastPublished||after.touched-this.lastSync>=60000){
     if(!await this.flush(code,after))trace?.flag('retry')
    }
   }
   if(c.action==='lobby'&&answer.ok&&after.version!==before?.version){
    clearEvents(this.ctx.storage.sql)
    this.events?.reset()
   }else if(trace){
    if(rebind&&answer.ok)trace.flag('rebind')
    const outcome=trace.finish(answer.status)
    try{this.events?.record(this.ctx.storage.sql,trace,now,before?.version??0,after.version,outcome)}
    catch{if(this.events)this.events.dropped++}
   }
   if(this.metrics)try{
    this.metrics.action(c.action,answer.status,start,after.data,after.version!==before?.version,trace?.retries??0)
    // On a cold wake the sockets can outlive the counters.
    if(!this.metrics.values.sockets.count)this.metrics.sockets(this.ctx.getWebSockets())
   }catch{this.metrics.skipped++}
   return answer
  })
 }
 async fetch(request:Request){
  const url=new URL(request.url)
  const code=normalizeCode(url.searchParams.get('room'))
  if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426})
  if(!allowedOrigin(request)||!validRoomCode(code)||!this.ctx.id.equals(this.env.ROOMS.idFromName(code)))return new Response(null,{status:403})
  return this.serial(async()=>{
   if(await this.missingAlarm())return missing()
   const row=this.row()
   if(!row||Date.now()>=(row.expires_at??0))return missing()
   const [client,server]=Object.values(new WebSocketPair())
   this.ctx.acceptWebSocket(server)
   this.metrics?.sockets(this.ctx.getWebSockets())
   server.serializeAttachment({code,build:tag,since:Date.now(),frames:0} satisfies Connection)
   return new Response(null,{status:101,webSocket:client})
  })
 }
 async webSocketMessage(ws:WebSocket,message:string|ArrayBuffer){
  let state:Connection|undefined
  try{state=ws.deserializeAttachment() as Connection}catch{state=undefined}
  if(!state||!validRoomCode(state.code)||!Number.isSafeInteger(state.since)||!Number.isSafeInteger(state.frames)){
   warn(this.env,this.ctx,'worker.attachment')
   ws.close(1012,'Reconnect')
   return
  }
  if(state.build!==tag||this.env.GAME_DRAIN==='1'){ws.close(1012,'Reconnect');return}
  if(typeof message!=='string'||message.length>commandBytes||new TextEncoder().encode(message).length>commandBytes){
   ws.close(1009,'Payload too large');return
  }
  const now=Date.now()
  if(now-state.since>=1000){state.since=now;state.frames=0}
  if(++state.frames>20){ws.close(1008,'Slow down');return}
  ws.serializeAttachment(state)
  try{
   const c=await readCommand(new Request('https://room.invalid/',{method:'POST',body:message}))
   if(!['view','spectate'].includes(c.action)||c.code!==state.code){ws.close(1008,'Invalid snapshot request');return}
   const guest=await identity(c),watch=c.action==='spectate'
   const connection=ws.deserializeAttachment() as Connection
   const bound=connection.binding
   if(bound){
    if(bound.guest!==guest||bound.watch!==watch||bound.tab!==c.tabId||bound.epoch!==c.leaseEpoch){
     ws.close(1008,'Reader changed');return
    }
   }else{
    connection.binding={guest,watch,tab:c.tabId,epoch:c.leaseEpoch}
    ws.serializeAttachment(connection)
    delete c.step // A new reader always starts with a complete snapshot.
   }
   const response=await this.command(state.code,c,guest,true,!bound)
   if(ws.readyState!==1)return
   const data=await response.json() as Partial<View>&{layoutSlots?:number[]}
   // Binding a guest name alone never subscribes a socket to private state.
   if(response.ok&&!watch&&c.sync===true&&c.tabId&&c.leaseEpoch&&data.leaseEpoch===c.leaseEpoch){
    if(data.layoutVersion!=null&&data.hand&&data.layout){
     data.layoutSlots=layoutSlots(data.hand,data.layout)
     delete data.layout
    }
    const current=ws.deserializeAttachment() as Connection
    if(current.binding&&!current.binding.sync){
     current.binding.sync=true
     ws.serializeAttachment(current)
    }
   }
   const frame=JSON.stringify({protocol:gameProtocol,build:tag,status:response.status,data})
   ws.send(frame)
   this.metrics?.frame(frame)
  }catch{ws.close(1008,'Invalid message')}
 }
 webSocketClose(ws:WebSocket,code:number){
  ws.close(code===1000?1000:1001)
  this.metrics?.sockets(this.ctx.getWebSockets())
 }
 webSocketError(ws:WebSocket){
  ws.close(1011,'Reconnect')
  this.metrics?.sockets(this.ctx.getWebSockets())
 }
}

async function route(request:Request,env:Env){
 const url=new URL(request.url)
 const ip=request.headers.get('CF-Connecting-IP')
 if(url.pathname==='/health')return json({build:tag,ready:env.GAME_DRAIN!=='1'},env.GAME_DRAIN==='1'?503:200)
 if(!['/api/game','/api/game/socket'].includes(url.pathname))return json({error:'Unknown endpoint.'},404)
 if(env.GAME_DRAIN==='1')return json({error:'Game server is restarting.'},503)
 // Existing tabs sent a UUID build tag before the protocol was explicitly versioned.
 const protocol=url.searchParams.get('protocol')
 const legacy=protocol===null&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(url.searchParams.get('build')??'')
 if(protocol!==gameProtocol&&!legacy)return json({error:'Game updated. Reload this room.',protocol:gameProtocol,build:tag,reload:true},409)
 if(url.pathname.endsWith('/socket')){
  const code=normalizeCode(url.searchParams.get('room'))
  if(!allowedOrigin(request))return new Response(null,{status:403})
  if(!validRoomCode(code))return json({error:'Invalid room.'},400)
  if(!(await directory(env).admit('socket',undefined,ip,false)).ok)return slowDown()
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request)
 }
 if(request.method!=='POST')return json({error:'POST required.'},405)
 check(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json','JSON required.')
 const c=await readCommand(request)
 if(c.action==='deleteData'&&!allowedOrigin(request))return json({error:'Browser confirmation required.'},403)
 const guest=await identity(c)
 if(!['view','spectate'].includes(c.action)){
  const admission=await directory(env).admit(c.action,guest,ip,!c.prefs&&['create','join','rejoin'].includes(c.action))
  if(!admission.ok)return admission.deleted?deleted(!!admission.pending):slowDown()
  if(admission.prefs)c.prefs=admission.prefs
 }
 if(globalActions.has(c.action))return directory(env).account(c,guest)
 if(c.action==='create'){
  check(!c.code,'Choose Create room from the home screen.')
  for(let n=0;n<4;n++){
   const code=roomCode()
   const response=await env.ROOMS.get(env.ROOMS.idFromName(code)).command(code,c,guest)
   if(response.status!==409)return response
   await response.body?.cancel()
  }
  return json({error:'Try creating the room again.'},503)
 }
 check(c.code&&validRoomCode(c.code),'Enter a valid 7-character room code.')
 return env.ROOMS.get(env.ROOMS.idFromName(c.code)).command(c.code,c,guest)
}

const worker={
 async fetch(request:Request,env:Env,ctx:ExecutionContext){
  const origin=allowedOrigin(request)
  if(request.headers.has('Origin')&&!origin)return new Response(null,{status:403})
  if(new URL(request.url).pathname==='/telemetry'){
   if(!origin)return new Response(null,{status:403})
   // Allow the browser to see a disabled POST and stop reporting for this page.
   const result=request.method==='OPTIONS'?new Response(null,{status:204}):
    !enabled(env)?new Response(null,{status:404}):
    await receive(request,env,tag,r=>intake(env,r)).catch(()=>{
     notice('transport')
     return new Response(null,{status:503})
    })
   const output=gameResponse(result,origin)
   output.headers.set('Cache-Control','no-store')
   output.headers.set('Access-Control-Expose-Headers','Retry-After')
   return output
  }
  if(request.method==='OPTIONS')return gameResponse(new Response(null,{status:204}),origin)
  const response=await route(request,env).catch(failure)
  if(response.status>=500)warn(env,ctx,'worker.failure')
  if(response.status===101)return response
  const output=gameResponse(response,origin)
  output.headers.set('X-Game-Build',tag)
  output.headers.set('X-Game-Protocol',gameProtocol)
  output.headers.set('Access-Control-Expose-Headers','X-Game-Build, X-Game-Protocol')
  return output
 }
}

export default worker
