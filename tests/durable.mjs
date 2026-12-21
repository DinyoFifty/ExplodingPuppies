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
const dir=mkdtempSync(join(tmpdir(),'ep-rooms-'))
const bundle=readFileSync('work/worker-bundle/cloudflare.js','utf8')
const harness=`
import handler,{GameRoom,PlayerDirectory} from './cloudflare.js'
export class TestDirectory extends PlayerDirectory{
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
  if(u.pathname==='/samples'){
   await env.DIRECTORY.getByName('players-v1').insertSamples(u.searchParams.get('code'))
   return new Response('ok')
  }
  if(u.pathname==='/inspect')return Response.json(await env.ROOMS.getByName(u.searchParams.get('code')).inspect(u.searchParams.has('expire')))
  return handler.fetch(req,env,ctx)
 }
}`
const start=()=>new Miniflare({modules:[
 {type:'ESModule',path:resolve('work/worker-bundle/harness.js'),contents:harness},
 {type:'ESModule',path:resolve('work/worker-bundle/cloudflare.js'),contents:bundle}
],cf:false,compatibilityDate:'2026-05-15',durableObjects:{
 ROOMS:{className:'TestRoom',useSQLite:true},DIRECTORY:{className:'TestDirectory',useSQLite:true}
},durableObjectsPersist:dir})
let mf
const alice={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
const bob={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
const call=async(actor,action,fields={},expected=200)=>{
 const res=await mf.dispatchFetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({...actor,action,...fields})})
 const text=await res.text()
 assert.equal(res.status,expected,action+' '+text.slice(0,300))
 assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin)
 assert.equal(res.headers.get('X-Game-Build'),build)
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
 mf=start()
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
  await call(alice,'bot',key)
  const play=await call(alice,'start',key)
  assert.equal(play.phase,'play')
  const active=await inspect(code)
  assert.equal(active.alarm-active.row.touched,24*3600000)
  await socket(code,'https://not-allowed.example',403)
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
  mf=start()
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
  const summaries=(await call(bob,'saved')).rooms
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
  mf=start()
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
