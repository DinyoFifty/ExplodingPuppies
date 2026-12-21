// Run after npm run build:legacy. Exercise the bundled Worker against local D1,
// including a real isolate restart without touching the preview database.
import {Miniflare} from 'miniflare'
import {readFileSync,globSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'

const cfg=JSON.parse(readFileSync('tests/d1/dist/server/wrangler.json','utf8'))
const files=globSync('tests/d1/dist/server/**/*.js').filter(path=>path!=='tests/d1/dist/server/index.js')
const modules=['tests/d1/dist/server/index.js',...files].map(path=>({type:'ESModule',path:resolve(path)}))
const base='http://test.local/api/game'
test('Built Worker validates sockets, checkpoints before ack, drains and restores the same room',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'puppies-d1-'))
 const start=(drain=false)=>new Miniflare({modules,modulesRoot:resolve('tests/d1/dist/server'),cf:false,
  compatibilityDate:cfg.compatibility_date,compatibilityFlags:cfg.compatibility_flags,
  d1Databases:['DB'],d1Persist:dir,bindings:{GAME_DRAIN:drain?'1':'0'}})
 let mf=start()
 let build
 const playerId=crypto.randomUUID(),tabId=crypto.randomUUID()
 const http=async(action,extra={},status=200)=>{
  const res=await mf.dispatchFetch(base+'?build='+build,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerId,tabId,action,...extra})})
  const data=await res.json()
  assert.equal(res.status,status,data?.error)
  return data
 }
 const socket=async(status=101,origin='http://test.local')=>{
  const res=await mf.dispatchFetch(base+'/socket?build='+build,{headers:{Upgrade:'websocket',Origin:origin}})
  assert.equal(res.status,status)
  res.webSocket?.accept()
  return res.webSocket
 }
 const send=(ws,data,event='message')=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Socket timeout')),4000)
  ws.addEventListener(event,e=>{clearTimeout(timer);resolve(event==='message'?e.data:e.code)},{once:true})
  ws.send(data)
 })
 try{
  const html=await mf.dispatchFetch('http://test.local/')
  assert.equal(html.status,200)
  assert.match(html.headers.get('cache-control'),/no-store/)
  build=html.headers.get('x-game-build')
  assert.match(build,/^[a-f0-9-]{36}$/)
  assert((await html.text()).includes(build))
  assert(globSync('tests/d1/dist/client/**/*.js').some(f=>readFileSync(f,'utf8').includes(build)))
  const worker=await mf.dispatchFetch('http://test.local/sw.js?build='+build)
  assert.match(worker.headers.get('cache-control'),/no-store/)
  const script=await worker.text()
  assert(script.includes(build))
  const handlers={},deleted=[],messages=[]
  let installed=false,claimed=false
  runInNewContext(script,{
   caches:{keys:async()=>['ep-v1','exploding-puppies:v2','other-site'],delete:async name=>deleted.push(name)},
   self:{
    addEventListener:(name,fn)=>{handlers[name]=fn},
    skipWaiting:async()=>{installed=true},
    clients:{claim:async()=>{claimed=true},matchAll:async()=>[{postMessage:m=>messages.push([m.type,m.build])}]}
   }
  })
  for(const name of ['install','activate']){
   let task
   handlers[name]({waitUntil:promise=>{task=promise}})
   await task
  }
  assert(installed&&claimed)
  assert.deepEqual(deleted,['ep-v1','exploding-puppies:v2'])
  assert.deepEqual(messages,[['ep-build',build]])
  assert(!handlers.fetch)
  const old=await mf.dispatchFetch(base+'?build=obsolete',{method:'POST'})
  assert.equal(old.status,409)
  assert.equal((await old.json()).reload,true)
  const db=await mf.getD1Database('DB')
  for(const {tag} of JSON.parse(readFileSync('tests/d1/drizzle/meta/_journal.json','utf8')).entries){
   for(const sql of readFileSync('tests/d1/drizzle/'+tag+'.sql','utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run()
  }
  const {code,leaseEpoch,me,palette}=await http('create',{name:'Test'})
  const settings={sorted:false,tips:false,motion:true,reactions:{rules:{nope:'always',see:'never'},delay:5}}
  await http('savePreferences',{settings})
  const key={code,leaseEpoch}
  await http('bot',key)
  const startGame=await http('start',key)
  const payload=JSON.stringify({action:'view',playerId,tabId,...key})
  const ws=await socket()
  assert.equal(await send(ws,'ping'),'pong')
  const reply=JSON.parse(await send(ws,payload))
  assert.equal(reply.status,200)
  assert.equal(reply.data.me,me)
  assert(reply.data.version>=startGame.version)
  assert.deepEqual(reply.data.hand,startGame.hand)
  assert.equal(reply.data.palette,palette)
  ws.close()
  await socket(403,'http://other.local')
  assert.equal(await send(await socket(),'x'.repeat(2049),'close'),1009)
  assert.equal(await send(await socket(),JSON.stringify({action:'leave'}),'close'),1008)
  const reopened=await socket()
  assert.equal(JSON.parse(await send(reopened,payload)).data.code,code)
  reopened.close()
  await http('disconnect',{...key,visibilitySeq:1})
  await mf.dispose()
  mf=start(true)
  await socket(503)
  await http('view',key,503)
  await mf.dispose()
  mf=start()
  assert.deepEqual(await http('getPreferences'),{playerId,settings})
  const restored=await http('rejoin',{code,tabId:crypto.randomUUID()})
  assert.equal(restored.code,code)
  assert.equal(restored.host,startGame.host)
  assert.equal(restored.palette,palette)
  assert.equal(restored.match,startGame.match)
  assert.deepEqual(restored.hand,startGame.hand)
  assert.deepEqual(restored.players,startGame.players)
  assert(restored.leaseEpoch>leaseEpoch)
 }finally{
  await mf.dispose()
  rmSync(dir,{force:true,recursive:true})
 }
})
