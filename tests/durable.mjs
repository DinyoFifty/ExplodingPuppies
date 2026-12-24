// Run against Wrangler's dry-run bundle with isolated SQLite storage.
// Only the test module can inspect storage or force a deadline.
import {Miniflare} from 'miniflare'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {releaseId} from '../scripts/release.mjs'
const origin='https://dinyofifty.github.io'
const build=releaseId(),base='https://worker.test/api/game'
const url=base+'?protocol=1'
const bundle=readFileSync('work/worker-bundle/cloudflare.js','utf8')
const harness=`
import handler,{GameRoom,PlayerDirectory} from './cloudflare.js'
export class TestDirectory extends PlayerDirectory{
 async eraseFixture(seed,retry){
  if(retry)await this.alarm()
  const sql=this.ctx.storage.sql
  if(seed){
   const match=crypto.randomUUID()
   for(const {guest} of sql.exec('SELECT guest FROM player_profiles').toArray())
    sql.exec('INSERT INTO results VALUES(?,?,?,?,?,?,?,?,?,?)',guest,match,1,2,3,4,5,'{}','{}',1)
  }
  return ['player_profiles','player_preferences','results','seats','retired_guests','pending_erasure']
   .map(name=>sql.exec('SELECT count(*) AS n FROM '+name).one().n)
 }
 async ageIndex(code,ms){
  this.ctx.storage.sql.exec('UPDATE seats SET touched=touched-? WHERE code=?',ms,code)
 }
 async insertSamples(code){
  const sql=this.ctx.storage.sql
  const {guest,summary,touched,expires}=sql.exec('SELECT * FROM seats WHERE code=?',code).one()
  const seat=JSON.parse(summary)
  const insert=(id,raw)=>sql.exec('INSERT INTO seats VALUES (?,?,?,?,?)',id,guest,raw,touched,expires)
  insert('AAAAAAA','{')
  insert('BBBBBBB','null')
  insert('CCCCCCC',JSON.stringify({...seat,code:'CCCCCCC',total:-1}))
  insert('DDDDDDD',JSON.stringify({...seat,code:'DDDDDDD',schemaVersion:9}))
  insert('EEEEEEE',JSON.stringify({...seat,code:'FFFFFFF'}))
  const legacy={...seat,code:'GGGGGGG',extra:'private'}
  delete legacy.schemaVersion
  insert('GGGGGGG',JSON.stringify(legacy))
 }
}
export class TestRoom extends GameRoom{
 async deal(data){
  this.ctx.storage.sql.exec('UPDATE rooms SET data=?,checkpoint=?',data,data)
 }
 async storedRoom(){
  return this.ctx.storage.sql.exec('SELECT * FROM rooms').one()
 }
 async inspect(expire){
  if(expire)this.ctx.storage.sql.exec('UPDATE rooms SET expires_at=1')
  await this.alarm()
  const row=this.ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE name='rooms'").toArray().length?
    this.ctx.storage.sql.exec('SELECT touched,expires_at FROM rooms').toArray()[0]:null
  return {row:row??null,alarm:await this.ctx.storage.getAlarm()}
 }
}
export default {
 async fetch(req,env,ctx){
  const u=new URL(req.url)
  if(u.pathname==='/erase-fixture')return Response.json(await env.DIRECTORY.getByName('players-v1').eraseFixture(u.searchParams.has('seed'),u.searchParams.has('retry')))
  if(u.pathname==='/stored')return Response.json(await env.ROOMS.getByName(u.searchParams.get('code')).storedRoom())
  if(u.pathname==='/deal'){
   await env.ROOMS.getByName(u.searchParams.get('code')).deal(await req.text())
   return new Response('ok')
  }
  if(u.pathname==='/age-index'){
   await env.DIRECTORY.getByName('players-v1').ageIndex(u.searchParams.get('code'),Number(u.searchParams.get('ms')))
   return new Response('ok')
  }
  if(u.pathname==='/samples'){
   await env.DIRECTORY.getByName('players-v1').insertSamples(u.searchParams.get('code'))
   return new Response('ok')
  }
  if(u.pathname==='/inspect')return Response.json(await env.ROOMS.getByName(u.searchParams.get('code')).inspect(u.searchParams.has('expire')))
  return handler.fetch(req,env,ctx)
 }
}`
const start=(dir,drain=false)=>new Miniflare({modules:[
 {type:'ESModule',path:resolve('work/worker-bundle/harness.js'),contents:harness},
 {type:'ESModule',path:resolve('work/worker-bundle/cloudflare.js'),contents:bundle}
],cf:false,compatibilityDate:'2026-05-15',durableObjects:{
 ROOMS:{className:'TestRoom',useSQLite:true},DIRECTORY:{className:'TestDirectory',useSQLite:true}
},durableObjectsPersist:dir,bindings:{GAME_DRAIN:drain?'1':'0'}})
let mf
const alice={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
const bob={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
const call=async(actor,action,fields={},expected=200)=>{
 const res=await mf.dispatchFetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({...actor,action,...fields})})
 const text=await res.text()
 assert.equal(res.status,expected,action+' returned '+res.status)
 assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin)
 assert.equal(res.headers.get('X-Game-Build'),build)
 assert.match(res.headers.get('Cache-Control'),/^(private, )?no-store$/)
 assert.equal(res.headers.get('X-Content-Type-Options'),'nosniff')
 assert.equal(res.headers.get('Referrer-Policy'),'no-referrer')
 return JSON.parse(text)
}
const inspect=async(code,expire=false)=>(await mf.dispatchFetch('https://worker.test/inspect?code='+code+(expire?'&expire':''))).json()
const socket=async(code,site=origin,status=101)=>{
 const res=await mf.dispatchFetch(base+'/socket?room='+code+'&protocol=1',{headers:{Upgrade:'websocket',Origin:site}})
 assert.equal(res.status,status)
 res.webSocket?.accept()
 return res.webSocket
}
const send=(ws,data,event='message')=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('Socket timeout')),5000)
 ws.addEventListener(event,e=>{clearTimeout(timer);resolve(event==='message'?e.data:e.code)},{once:true})
 ws.send(data)
})
test('Workers bundle, Pages CORS, private room RPCs, hibernating sockets, alarms and restarts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-rooms-'))
 mf=start(dir)
 try{
  for(const site of [origin,'http://localhost:4173','http://127.0.0.1:5173']){
   const pre=await mf.dispatchFetch(url,{method:'OPTIONS',headers:{origin:site}})
   assert.equal(pre.status,204)
   assert.equal(pre.headers.get('access-control-allow-origin'),site)
  }
  assert.equal((await mf.dispatchFetch(url,{headers:{origin:origin+'.example.org'}})).status,403)
  assert.equal((await mf.dispatchFetch(base+'?build=old',{method:'POST'})).status,409)
  // A previous Pages release can reconnect while the Worker publishes.
  const previous=await mf.dispatchFetch(base+'?build='+crypto.randomUUID(),{
   method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({...alice,action:'saved'})})
  assert.equal(previous.status,200)
  const health=await mf.dispatchFetch('https://worker.test/health?verify=check',{headers:{origin}})
  assert.deepEqual(await health.json(),{ready:true,build})
  assert.equal(health.headers.get('cache-control'),'no-store')
  assert.equal(health.headers.get('x-game-protocol'),'1')
  assert.match(health.headers.get('access-control-expose-headers'),/X-Game-Build, X-Game-Protocol/i)
  const mismatch=await mf.dispatchFetch(base+'?protocol=999',{method:'POST',headers:{origin}})
  assert.equal(mismatch.status,409)
  assert.deepEqual(await mismatch.json(),{error:'Game updated. Reload this room.',protocol:'1',build,reload:true})
  await call(alice,'saveProfile',{nickname:'Luna',avatarId:0})
  await call(alice,'savePreferences',{settings:{reactions:{rules:{},delay:5},tips:false,sorted:false,motion:true}})
  await call(alice,'rejoin',{code:'ZZZZZZZ'},404)
  assert.deepEqual((await call(alice,'saved')).rooms,[])
  const lobby=await call(alice,'create',{name:'Luna',dog:0})
  const {code,leaseEpoch}=lobby
  const key={code,leaseEpoch}
  const other=await call(bob,'create',{name:'Max'})
  assert.notEqual(other.code,code)
  const initial=await inspect(code)
  assert.equal(initial.alarm-initial.row.touched,2*3600000)
  const seat=await call(bob,'join',{code,name:'Max',dog:1})
  assert.equal(seat.players.length,2)
  await call(bob,'extraPuppies',{code,leaseEpoch:seat.leaseEpoch,step:seat.step,v:'on'},400)
  const enabled=await call(alice,'extraPuppies',{...key,step:seat.step,v:'on'})
  const selection=await call(alice,'extraPuppies',{...key,step:enabled.step,target:'flip4',v:'off'})
  assert.deepEqual(selection.extraPuppies,{enabled:true,excluded:['flip4']})
  await mf.dispose()
  mf=start(dir)
  const guestSocket=await socket(code)
  const synced=JSON.parse(await send(guestSocket,JSON.stringify({...bob,code,leaseEpoch:seat.leaseEpoch,action:'view'})))
  assert.deepEqual(synced.data.extraPuppies,selection.extraPuppies)
  guestSocket.close()
  await call(alice,'bot',key)
  const play=await call(alice,'start',key)
  assert.equal(play.phase,'play')
  assert.deepEqual(play.extraPuppies,selection.extraPuppies)
  await call(alice,'extraPuppies',{...key,step:play.step,v:'off'},400)
  const active=await inspect(code)
  assert.equal(active.alarm-active.row.touched,24*3600000)
  await socket(code,'https://not-allowed.example',403)
  for(const headers of [{},{Origin:'null'}]){
   const denied=await mf.dispatchFetch(base+'/socket?room='+code+'&protocol=1',{headers:{...headers,Upgrade:'websocket'}})
   assert.equal(denied.status,403)
   assert.equal(denied.headers.has('Access-Control-Allow-Origin'),false)
   assert(!denied.webSocket)
  }
  const opaque=await mf.dispatchFetch(url,{method:'OPTIONS',headers:{Origin:'null'}})
  assert.equal(opaque.status,403)
  assert.equal(opaque.headers.has('Access-Control-Allow-Origin'),false)
  const ws=await socket(code)
  assert.equal(await send(ws,'ping'),'pong')
  const view={...alice,...key,action:'view'}
  const reply=JSON.parse(await send(ws,JSON.stringify(view)))
  assert.equal(reply.status,200)
  assert.deepEqual(reply.data.hand,play.hand)
  assert.equal(await send(ws,JSON.stringify({...view,code:other.code}),'close'),1008)
  assert.equal(await send(await socket(code),JSON.stringify({...view,action:'draw'}),'close'),1008)
  assert.equal(await send(await socket(code),'x'.repeat(2049),'close'),1009)
  for(const botTier of [1,2,3,0]){
   const next=await call(alice,'botSpeed',{...key,match:play.match,v:String((botTier+3)%4)})
   assert.equal(next.botTier??0,botTier)
  }
  for(const [botTier,v,expected] of [[0,'-',0],[0,'+',1],[1,'+',3],[3,'+',3],[3,'-',1],[1,'-',0]]){
   const next=await call(alice,'botSpeed',{...key,match:play.match,v,botTier})
   assert.equal(next.botTier,expected)
   assert.equal(next.step,play.step)
   assert.equal(next.time,play.time)
  }
  await mf.dispose()
  mf=start(dir)
  assert.equal((await call(alice,'profile')).nickname,'Luna')
  assert.equal((await call(alice,'getPreferences')).settings.tips,false)
  const fresh={...alice,tabId:crypto.randomUUID()}
  const resumed=await call(fresh,'rejoin',{code})
  assert.equal(resumed.match,play.match)
  assert.equal(resumed.me,lobby.me)
  assert.deepEqual(resumed.hand,play.hand)
  assert.ok(resumed.leaseEpoch>leaseEpoch)
  await call(alice,'view',key,409)
  await call(bob,'leave',{code,leaseEpoch:seat.leaseEpoch})
  await call(bob,'rejoin',{code},410)
  assert.deepEqual((await call(bob,'saved')).rooms.map(r=>r.code),[other.code])
  assert.deepEqual(await inspect(code,true),{row:null,alarm:null})
  await call(fresh,'rejoin',{code},404)
  assert.deepEqual((await call(fresh,'saved')).rooms,[])
  assert.equal((await call(bob,'view',{code:other.code,leaseEpoch:other.leaseEpoch})).phase,'lobby')
  assert.equal((await mf.dispatchFetch('https://worker.test/samples?code='+other.code)).status,200)
  const directory=await call(bob,'saved')
  const summaries=directory.rooms
  for(const summary of summaries){
   assert(summary.expiresAt>directory.now)
   assert(summary.expiresAt<=directory.now+2*3600000)
  }
  assert.deepEqual(summaries.map(s=>s.code).sort(),[other.code,'GGGGGGG'].sort())
  assert(!JSON.stringify(summaries).includes('private'))
  assert.deepEqual((await call(alice,'saved')).rooms,[])
  await call(bob,'leave',{code:other.code,leaseEpoch:other.leaseEpoch})
  assert.deepEqual((await call(bob,'saved')).rooms.map(s=>s.code),['GGGGGGG'])
  const room=await call(alice,'create',{name:'A',reclaim:true})
  const nextCode=room.code
  const keys={code:nextCode,leaseEpoch:room.leaseEpoch}
  await call(bob,'join',{code:nextCode,name:'B',dog:1,reclaim:true})
  const started=await call(alice,'start',keys)
  await mf.dispose()
  mf=start(dir)
  const reader=await socket(nextCode)
  const read=async(ws,who,extra={})=>JSON.parse(await send(ws,JSON.stringify({...who,action:'view',...keys,...extra})))
  const first=await read(reader,alice,{step:started.step,version:started.version})
  assert.equal(first.build,build)
  assert.equal(first.protocol,'1')
  assert.deepEqual(first.data.hand,started.hand)
  assert(!('resumeToken' in first.data))
  const retired=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Old socket still open')),5000)
   reader.addEventListener('close',e=>{clearTimeout(timer);resolve(e.code)},{once:true})
  })
  const claim={code:nextCode,reclaim:true,resumeEpoch:keys.leaseEpoch,resumeToken:room.resumeToken}
  const [one,two]=await Promise.all([call(fresh,'rejoin',claim),call(fresh,'rejoin',claim)])
  assert.equal(await retired,4001)
  assert.equal(one.version,two.version)
  assert.equal(one.leaseEpoch,two.leaseEpoch)
  const rebound=await socket(nextCode)
  const full=await read(rebound,fresh,{leaseEpoch:one.leaseEpoch,step:one.step,version:one.version,extraField:'ignored'})
  assert.equal(full.data.me,room.me)
  assert.deepEqual(full.data.hand,started.hand)
  const audience=await socket(nextCode)
  const spectator=await read(audience,bob,{action:'spectate',leaseEpoch:undefined})
  assert(spectator.data.spectator)
  assert.deepEqual(spectator.data.hand,[])
  assert(!JSON.stringify(spectator.data).includes('resumeToken'))
  assert.equal(await send(audience,JSON.stringify({...fresh,...keys,leaseEpoch:one.leaseEpoch,action:'view'}),'close'),1008)
  assert.equal(await send(rebound,JSON.stringify({...fresh,...keys,leaseEpoch:one.leaseEpoch,action:'spectate'}),'close'),1008)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('Rejected commands preserve the room, and a drained Worker restores the full saved seat',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-restart-'))
 mf=start(dir)
 try{
  const lobby=await call(alice,'create',{name:'Host',reclaim:true})
  const {code,leaseEpoch}=lobby
  const key={code,leaseEpoch}
  const settings={sorted:false,tips:false,motion:true,reactions:{rules:{nope:'always',see:'never'},delay:5}}
  await call(alice,'savePreferences',{settings})
  const member=await call(bob,'join',{code,name:'Guest',dog:1})
  const game=await call(alice,'start',key)
  const stored=async()=>(await mf.dispatchFetch('https://worker.test/stored?code='+code)).json()
  const before=await stored()
  const view=JSON.stringify({...alice,...key,action:'view'})
  const bad=await mf.dispatchFetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:'{'})
  assert.equal(bad.status,400)
  await call(alice,'play',{...key,step:game.step,actionSeq:1,slots:[99]},400)
  await call(bob,'draw',{code,leaseEpoch:member.leaseEpoch,step:game.step,actionSeq:1},400)
  await call(alice,'view',{...key,pad:'ü'.repeat(1025)},413)
  await call(alice,'arrange',{...key,layout:Array(321).fill('x')},400)
  await call(alice,'arrange',{...key,pad:'x'.repeat(16384)},413)
  await call(alice,'savePreferences',{settings:{...settings,extra:true}},400)
  for(const [data,close] of [['{',1008],[JSON.stringify({...alice,...key,action:'leave'}),1008],
   [new Uint8Array([1]),1009],['ü'.repeat(1025),1009],[view.padEnd(2049),1009]]){
   assert.equal(await send(await socket(code),data,'close'),close)
  }
  assert.deepEqual(await stored(),before)
  for(let i=0;i<2;i++){
   const ws=await socket(code)
   const reply=JSON.parse(await send(ws,view.padEnd(2048)))
   assert.equal(reply.status,200)
   assert.equal(reply.data.code,code)
   assert.equal(reply.data.me,lobby.me)
   assert(reply.data.version>=game.version)
   assert.deepEqual(reply.data.hand,game.hand)
   assert.equal(reply.data.palette,lobby.palette)
   ws.close()
  }
  const played=await call(alice,'draw',{...key,step:game.step,actionSeq:1})
  assert(played.version>game.version)
  await call(alice,'disconnect',{...key,visibilitySeq:1})
  await mf.dispose()
  mf=start(dir,true)
  await socket(code,origin,503)
  await call(alice,'view',key,503)
  await mf.dispose()
  mf=start(dir)
  assert.deepEqual(await call(alice,'getPreferences'),{playerId:alice.playerId,settings})
  assert.deepEqual((await call(alice,'saved')).rooms.map(r=>r.code),[code])
  const fresh={...alice,tabId:crypto.randomUUID()}
  const restored=await call(fresh,'rejoin',{code,reclaim:true,resumeToken:lobby.resumeToken,resumeEpoch:leaseEpoch})
  for(const field of ['code','me','host','palette','match','hand','players'])assert.deepEqual(restored[field],played[field],field)
  assert(restored.leaseEpoch>leaseEpoch)
  const resumed=await stored()
  await call(alice,'view',key,409)
  assert.deepEqual(await stored(),resumed)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('Deleting a guest clears directory records, solo rooms, leases and both snapshots without erasing other players',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-delete-'))
 mf=start(dir)
 const counts=async(seed=false)=>(await mf.dispatchFetch('https://worker.test/erase-fixture'+(seed?'?seed':''))).json()
 const guest={playerId:alice.playerId}
 const erase=()=>call(guest,'deleteData',{v:'DELETE'})
 try{
  for(const [actor,name] of [[alice,'QA Sun'],[bob,'QA Moon']]){
   await call(actor,'saveProfile',{nickname:name,avatarId:0})
   await call(actor,'savePreferences',{settings:{reactions:{rules:{},delay:5},tips:false,sorted:false,motion:true}})
  }
  const solo=await call(alice,'create',{name:'QA Sun',reclaim:true})
  const waiting=await call(alice,'create',{name:'QA Sun'})
  const remaining=await call(bob,'join',{code:waiting.code,name:'QA Moon'})
  const shared=await call(alice,'create',{name:'QA Sun',reclaim:true})
  const {code,leaseEpoch}=shared
  const other=await call(bob,'join',{code,name:'QA Moon',reclaim:true})
  const started=await call(alice,'start',{code,leaseEpoch})
  const paused=await call(alice,'pause',{code,leaseEpoch,step:started.step})
  assert(paused.pausedAt)
  const archived=JSON.parse((await (await mf.dispatchFetch('https://worker.test/stored?code='+code)).json()).data)
  archived.earlierLog=[{seq:0,text:'QA Sun drew a card.'},{seq:1,text:'Private earlier draw',for:shared.me},
   {seq:2,text:'Another player’s earlier draw',for:other.me}]
  await mf.dispatchFetch('https://worker.test/deal?code='+code,{method:'POST',body:JSON.stringify(archived)})
  assert.deepEqual(await counts(true),[2,2,2,5,0,0])
  for(const fields of [{},{v:'no'},{v:'DELETE',target:bob.playerId},{v:'DELETE',code},{v:'DELETE',token:bob.playerId}])
   await call(guest,'deleteData',fields,400)
  const noOrigin=await mf.dispatchFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...guest,action:'deleteData',v:'DELETE'})})
  assert.equal(noOrigin.status,403)
  assert.deepEqual(await counts(),[2,2,2,5,0,0])
  const reader=await socket(code)
  const live=JSON.parse(await send(reader,JSON.stringify({...alice,code,leaseEpoch,action:'view'})))
  assert.equal(live.status,200)
  const closed=new Promise(resolve=>reader.addEventListener('close',e=>resolve(e.code),{once:true}))
  assert.deepEqual(await erase(),{deleted:true})
  assert.equal(await Promise.race([closed,new Promise(resolve=>setTimeout(resolve,3000))]),4001)
  assert.deepEqual(await counts(),[1,1,1,2,1,0])
  assert.equal((await inspect(solo.code)).row,null)
  const stored=await (await mf.dispatchFetch('https://worker.test/stored?code='+code)).json()
  assert.equal(stored.data,stored.checkpoint)
  assert.deepEqual(JSON.parse(stored.data).earlierLog.map(n=>n.text),['Former player drew a card.','Another player’s earlier draw'])
  for(const value of ['QA Sun',alice.playerId,alice.tabId,shared.resumeToken])assert(value&&!JSON.stringify(stored).includes(value))
  assert(stored.presence.includes(other.resumeToken))
  const view=await call(bob,'view',{code,leaseEpoch:other.leaseEpoch})
  assert.equal(view.host,other.me)
  assert.equal(view.pausedAt,paused.pausedAt)
  assert(view.players.some(p=>p.id===shared.me&&p.bot&&p.name==='Former player'))
  const lobby=await call(bob,'view',{code:waiting.code,leaseEpoch:remaining.leaseEpoch})
  assert.equal(lobby.players.length,1)
  assert.equal(lobby.host,remaining.me)
  await call(bob,'resume',{code,leaseEpoch:other.leaseEpoch,step:view.step})
  assert.equal((await call(bob,'stats')).games,1)
  assert.equal((await call(bob,'profile')).nickname,'QA Moon')
  assert.equal((await call(bob,'saved')).rooms.length,2)
  await mf.dispose()
  mf=start(dir)
  assert.deepEqual(await erase(),{deleted:true})
  for(const action of ['profile','saveProfile','saved','stats','getPreferences','rejoin']){
   const gone=await call(alice,action,{code,nickname:'QA Sun',avatarId:0},410)
   assert.equal(gone.deleted,true)
  }
  assert.deepEqual(await counts(),[1,1,1,2,1,0])
  assert.equal((await call(bob,'view',{code,leaseEpoch:other.leaseEpoch})).me,other.me)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('Erasure confirms only after the last batch of saved rooms, including after a restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-delete-batch-'))
 mf=start(dir)
 const guest={playerId:alice.playerId}
 try{
  const rooms=[]
  for(let i=0;i<9;i++)rooms.push((await call(alice,'create',{name:'QA Lake'})).code)
  assert.equal((await call(guest,'saved')).rooms.length,9)
  assert.deepEqual(await call(guest,'deleteData',{v:'DELETE'},202),{pending:true})
  const pending=await call(guest,'profile',{},409)
  assert.equal(pending.deleted,undefined)
  await mf.dispose()
  mf=start(dir)
  // Run the directory alarm with no client present.
  const counts=await (await mf.dispatchFetch('https://worker.test/erase-fixture?retry')).json()
  assert.equal(counts.at(-1),0)
  assert.deepEqual(await call(guest,'deleteData',{v:'DELETE'}),{deleted:true})
  for(const code of rooms)assert.equal((await inspect(code)).row,null)
  assert.equal((await call(guest,'saved',{},410)).deleted,true)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('An active room never appears paused merely because its directory entry is older than grace',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-index-'))
 mf=start(dir)
 try{
  const {code,leaseEpoch}=await call(alice,'create',{name:'Host'})
  const key={code,leaseEpoch}
  await call(alice,'bot',key)
  const live=await call(alice,'start',key)
  for(const ms of [9000,21000,29000]){
   assert((await mf.dispatchFetch('https://worker.test/age-index?code='+code+'&ms='+ms)).ok)
   assert.equal((await call(alice,'view',key)).sleeping,false)
   assert(!(await call(alice,'saved')).rooms[0].sleeping)
  }
  await call(alice,'pause',{...key,step:live.step})
  assert((await call(alice,'saved')).rooms[0].pausedAt)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('Cold restarts preserve an active turn, a private Nope and a Favor selection exactly once',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-rejoin-'))
 mf=start(dir)
 try{
  const enroll={reclaim:true,ordered:true}
  const host=await call(alice,'create',{...enroll,name:'Host'})
  const {code}=host
  const guest=await call(bob,'join',{...enroll,code,name:'Guest'})
  const key={code,leaseEpoch:host.leaseEpoch}
  await call(alice,'reaction',{...key,step:guest.step,v:'120'},400)
  const lobby=await call(alice,'reaction',{...key,step:guest.step,v:'120',actionSeq:1})
  // Keep Tower's random stash out of this fixed two-person deal.
  const setup=await call(alice,'pack',{...key,step:lobby.step,actionSeq:2,pack:'bark'})
  const startView=await call(alice,'start',{...key,step:setup.step,actionSeq:3})
  const {match,step}=startView
  const stored=async()=>(await mf.dispatchFetch('https://worker.test/stored?code='+code)).json()
  const r=JSON.parse((await stored()).data)
  // Redistribute the actual deal. Every physical copy stays in its original round.
  for(const p of r.players)r.deck.push(...p.hand.splice(0).map(c=>c.k))
  const deal=(i,k,id)=>{
   const slot=r.deck.indexOf(k)
   assert(slot>=0)
   r.players[i].hand.push({k:r.deck.splice(slot,1)[0],id})
  }
  deal(0,'favor','private-favor')
  deal(1,'nope','private-nope')
  deal(1,'dog4','private-gift')
  assert((await mf.dispatchFetch('https://worker.test/deal?code='+code,{method:'POST',body:JSON.stringify(r)})).ok)
  const returned=async(actor,prior)=>{
   await call(actor,'disconnect',{code,leaseEpoch:prior.leaseEpoch})
   await mf.dispose()
   mf=start(dir)
   const next={playerId:actor.playerId,tabId:crypto.randomUUID()}
   const back=await call(next,'rejoin',{...enroll,code,resumeEpoch:prior.leaseEpoch,resumeToken:prior.resumeToken})
   assert(back.leaseEpoch>prior.leaseEpoch)
   assert.equal(back.me,prior.me)
   assert.equal(back.match,match)
   await call(actor,'view',{code,leaseEpoch:prior.leaseEpoch},409)
   return [next,back]
  }
  const [a,turn]=await returned(alice,host)
  assert.equal(turn.step,step)
  assert.equal(turn.active,host.me)
  assert.equal(turn.time,startView.time)
  assert.deepEqual(turn.hand,r.players[0].hand)
  const aKey={code,leaseEpoch:turn.leaseEpoch,match}
  const move={...aKey,step,actionSeq:1,slots:[0],target:guest.me}
  const unchanged=await stored()
  assert.equal((await call(a,'play',{...move,match:'old'})).outcome,'conflict')
  await call(a,'play',{...move,match:undefined},400)
  assert.deepEqual(await stored(),unchanged)
  const played=await call(a,'play',move)
  assert.equal(played.outcome,'applied')
  assert.equal(played.actionSeq,1)
  const before=await call(bob,'view',{code,leaseEpoch:guest.leaseEpoch})
  assert.equal(before.prompt.kind,'block')
  assert(before.prompt.windowId)
  assert(!JSON.stringify(played).includes('private-nope'))
  assert.equal(played.prompt,null)
  const [b,window]=await returned(bob,guest)
  assert.deepEqual(window.prompt,before.prompt)
  assert.deepEqual(window.hand,before.hand)
  const pass={code,leaseEpoch:window.leaseEpoch,match,step:window.step,actionSeq:1,v:'pass',
   window:window.prompt.until,windowId:window.prompt.windowId}
  const pending=await stored()
  for(const delta of [{windowId:undefined},{windowId:pass.windowId-1},{window:pass.window-1}]){
   assert.equal((await call(b,'choose',{...pass,...delta})).outcome,'conflict')
  }
  assert.deepEqual(await stored(),pending)
  const give=await call(b,'choose',pass)
  assert.equal(give.prompt.kind,'give')
  const [c,choice]=await returned(b,window)
  assert.deepEqual(choice.prompt,give.prompt)
  assert.equal(choice.time,give.time)
  assert.deepEqual(choice.hand,give.hand)
  const watcher={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
  for(const v of [await call(a,'view',aKey),await call(watcher,'spectate',{code})]){
   assert.equal(v.prompt,null)
   assert.deepEqual(v.hand,[])
   assert(!/private-nope|private-gift|dog4|"supply"|"eligible"/.test(JSON.stringify(v)))
   assert.equal(v.step,choice.step)
  }
  const submit={code,leaseEpoch:choice.leaseEpoch,step:choice.step,match,v:'1',actionSeq:2}
  const gift=await call(c,'choose',submit)
  assert.equal(gift.outcome,'applied')
  assert.deepEqual(gift.hand.map(c=>c.k),['nope'])
  const committed=await stored()
  await mf.dispose()
  mf=start(dir)
  assert.equal((await call(c,'choose',submit)).outcome,'duplicate')
  assert.equal((await call(c,'choose',{...submit,actionSeq:1})).outcome,'stale')
  assert.deepEqual(await stored(),committed)
  const final=await call(a,'view',aKey)
  assert.equal(final.step,gift.step)
  assert.deepEqual(final.hand.map(c=>c.k),['dog4'])
  assert.notEqual(final.hand[0].id,'private-gift')
  assert.equal(final.discard,1)
  // Lose a handoff acknowledgement, then explicitly reclaim from a fresh tab.
  const third={playerId:a.playerId,tabId:crypto.randomUUID()}
  const claim={...enroll,code,resumeEpoch:turn.leaseEpoch,resumeToken:turn.resumeToken}
  await call(third,'rejoin',claim)
  const fresh={playerId:a.playerId,tabId:crypto.randomUUID()}
  assert((await call(fresh,'rejoin',claim,409)).superseded)
  const row=(await call(fresh,'saved')).rooms.find(s=>s.code===code)
  assert(row.leaseEpoch>claim.resumeEpoch)
  const recovered=await call(fresh,'rejoin',{...claim,resumeEpoch:row.leaseEpoch})
  assert.deepEqual(recovered.hand,final.hand)
  assert.equal(recovered.step,final.step)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('25 concurrent rooms apply one rapid draw each and recover private seats after a cold restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-stress-'))
 const actor=()=>({playerId:crypto.randomUUID(),tabId:crypto.randomUUID()})
 const enroll={ordered:true,reclaim:true}
 mf=start(dir)
 try{
  const rooms=await Promise.all(Array.from({length:25},async()=>{
   const host=actor(),guest=actor()
   const lobby=await call(host,'create',{...enroll,name:'Host'})
   const {code,leaseEpoch}=lobby
   const seat=await call(guest,'join',{...enroll,code,name:'Guest'})
   const key={code,leaseEpoch}
   const game=await call(host,'start',{...key,step:seat.step,actionSeq:1})
   const move={...key,step:game.step,match:game.match,actionSeq:2}
   // Lose the first acknowledgement. An identical in-flight request must
   // return the committed snapshot, never draw a second card.
   const results=await Promise.all([call(host,'draw',move),call(host,'draw',move)])
   assert.deepEqual(results.map(v=>v.outcome).sort(),['applied','duplicate'])
   const saved=results.find(v=>v.outcome==='applied')
   assert.equal(saved.step,game.step+1)
   assert.equal(results[0].version,results[1].version)
   const ws=await socket(code)
   try{
    const reply=JSON.parse(await send(ws,JSON.stringify({...guest,code,leaseEpoch:seat.leaseEpoch,action:'view'})))
    assert.equal(reply.status,200)
    assert.equal(reply.data.me,seat.me)
    assert.equal(reply.data.step,saved.step)
    assert(!saved.hand.some(c=>JSON.stringify(reply.data).includes(c.id)))
   }finally{ws.close()}
   await call(host,'disconnect',{...key,visibilitySeq:1})
   return {host,lobby,saved}
  }))
  assert.equal(new Set(rooms.map(r=>r.lobby.code)).size,rooms.length)
  await mf.dispose()
  mf=start(dir)
  await Promise.all(rooms.map(async({host,lobby,saved})=>{
   const {code,leaseEpoch,resumeToken}=lobby
   const next={...host,tabId:crypto.randomUUID()}
   const back=await call(next,'rejoin',{...enroll,code,resumeEpoch:leaseEpoch,resumeToken})
   assert(back.leaseEpoch>leaseEpoch)
   assert.equal(back.me,lobby.me)
   assert.equal(back.match,saved.match)
   assert.equal(back.step,saved.step)
   assert.deepEqual(back.hand,saved.hand)
   assert((await call(host,'view',{code,leaseEpoch},409)).superseded)
  }))
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})
