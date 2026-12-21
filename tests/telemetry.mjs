import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createReporter} from '../app/telemetry.ts'
import {clientReport,fingerprint,maxBytes,schemaVersion,serverReport} from '../game/telemetry.ts'
import {deliver,enabled,invariant,issueFor,receive,record} from '../worker/telemetry.ts'
import {handshake} from '../app/transport.ts'
import {releaseId} from '../scripts/release.mjs'

const build=releaseId(),pages=releaseId('pages'),endpoint='https://worker.test/telemetry'
const base={clientVersion:pages,expectedWorkerVersion:build}
const event={...base,event:'error.type',schemaVersion,breadcrumbs:['boot','request']}
const settings={TELEMETRY_ENABLED:'1',GITHUB_ISSUES_ENABLED:'1',TELEMETRY_GITHUB_TOKEN:'test-only',
 TELEMETRY_CLIENT_VERSION:pages}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const emit=(target,name,fields)=>target.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),fields))
const ok=()=>new Response(null,{status:202})
function fixture(overrides={}){
 const requests=[]
 let at=0
 const reporter=createReporter({...base,endpoint,now:()=>at,random:()=>0,
  send:async(url,init)=>{requests.push({url,init,data:JSON.parse(init.body)});return ok()},...overrides})
 return {...reporter,requests,advance:ms=>{at+=ms}}
}
function memory(){
 const map=new Map()
 return {kv:{get:k=>structuredClone(map.get(k)),put:(k,v)=>map.set(k,structuredClone(v)),delete:k=>map.delete(k)},
  transactionSync:run=>run(),sync:async()=>{},map}
}
function post(body,headers={}){
 return new Request(endpoint,{method:'POST',headers:{'content-type':'application/json',...headers},
  body:typeof body==='string'?body:JSON.stringify(body)})
}
const sensitive={
 email:'fake@example.invalid',phone:'555-0101',nickname:'contact-placeholder',playerId:crypto.randomUUID(),
 autofill:{contact:'private-contact',address:'example street'},resumeToken:'secret-placeholder',
 card:'hidden-card',url:'?room=PRIVATE',stack:'at private.js',message:'arbitrary text'
}

test('error and rejection expose only static categories and the last 15 safe breadcrumbs',async()=>{
 const f=fixture(),target=new EventTarget(),stop=f.install(target)
 for(let i=0;i<20;i++)f.crumb(i%2?'show':'hide')
 f.crumb('contact-placeholder')
 const err=Object.assign(new TypeError(),sensitive,{name:'user provided'})
 assert(emit(target,'error',{...sensitive,error:err}))
 await tick()
 assert(emit(target,'unhandledrejection',{reason:sensitive}))
 await tick()
 stop()
 emit(target,'error',{error:err})
 assert.equal(f.requests.length,2)
 const {data,url,init}=f.requests[0]
 assert.equal(url,endpoint)
 assert.deepEqual(data,{...event,breadcrumbs:[...Array.from({length:14},(_,i)=>i%2?'show':'hide'),'error']})
 assert.equal(f.requests[1].data.event,'rejection.other')
 assert.equal(init.credentials,'omit')
 assert.equal(init.referrerPolicy,'no-referrer')
 assert.equal(init.redirect,'error')
 assert(Buffer.byteLength(init.body)<=maxBytes)
 assert(!JSON.stringify(f.requests).includes('placeholder'))
})

test('failed game HTTP calls are observed without consuming their response or swallowing errors',async()=>{
 const f=fixture(),res=Response.json(sensitive,{status:503})
 assert.equal(await f.request(async()=>res),res)
 assert.deepEqual(await res.json(),sensitive)
 const problem=new TypeError('private')
 await assert.rejects(f.request(async()=>{throw problem}),e=>e===problem)
 await assert.rejects(f.request(async()=>{throw new DOMException('private','AbortError')}))
 assert.deepEqual(f.requests.map(r=>r.data.event),['fetch.server','fetch.network'])
 const bad=new Proxy({},{getPrototypeOf(){throw Error('private')}})
 await assert.rejects(f.request(async()=>{throw bad}),e=>e===bad)
 const off=fixture({endpoint:''})
 await off.report('fallback.snapshot')
 assert.equal(off.requests.length,0)
})

test('sampling, per-category suppression, rolling and page budgets cap delivery',async()=>{
 const f=fixture({random:()=>0.25})
 await f.report('fetch.network')
 await f.report('fallback.art')
 await f.report('fallback.snapshot')
 await f.report('fallback.snapshot')
 assert.equal(f.requests.length,1)
 for(const reason of ['protocol','transport','preferences','render','storage','exhausted'])
  await f.report('fallback.'+reason)
 assert.equal(f.requests.length,6)
 f.advance(60000)
 for(let i=0;i<27;i++){await f.report('error.type');f.advance(30000)}
 assert.equal(f.requests.length,20)
})

test('429 honors both Retry-After forms and an open circuit permits a single recovery probe',async()=>{
 for(const value of ['123',new Date(123000).toUTCString()]){
  let count=0
  const f=fixture({send:async()=>++count===1?new Response(null,{status:429,headers:{'Retry-After':value}}):ok()})
  await f.report('error.type')
  f.advance(122999);await f.report('error.other')
  assert.equal(count,1)
  f.advance(1);await f.report('error.type')
  assert.equal(count,2)
 }
 let count=0
 const f=fixture({send:async()=>{if(++count<=3)throw Error('private');return ok()}})
 for(const kind of ['error.type','error.range','error.other']){await f.report(kind);f.advance(30000)}
 await f.report('error.type')
 assert.equal(count,3)
 f.advance(270000)
 await Promise.all([f.report('error.type'),f.report('error.range')])
 assert.equal(count,4)
 await f.report('error.other')
 assert.equal(count,5)
 let absent=0
 const closed=fixture({send:async()=>{absent++;return new Response(null,{status:404})}})
 await closed.report('error.type')
 closed.advance(3600000);await closed.report('error.range')
 assert.equal(absent,1)
})

test('scrub before grouping. Neither extra fields nor forged identifiers reach intake',async()=>{
 const copy={...event,...sensitive,breadcrumbs:['boot',sensitive,'request',sensitive.nickname],fingerprint:sensitive.email}
 assert.deepEqual(clientReport(copy),event)
 assert.equal(fingerprint(clientReport(copy)),fingerprint(event))
 assert.equal(fingerprint({...event,event:sensitive.nickname}),undefined)
 const accept=async r=>{assert.deepEqual(r,event);return true}
 const read=(body,headers)=>receive(post(body,headers),settings,build,accept)
 assert.equal((await read(copy)).status,202)
 for(const bad of [null,'{',{...event,schemaVersion:2},{...event,event:'worker.failure'},
  {...event,clientVersion:'private'}, {...event,breadcrumbs:'private'}])assert.equal((await read(bad)).status,400)
 assert.equal((await read('ü'.repeat(513))).status,413)
 assert.equal((await read(event,{'content-length':'1025'})).status,413)
 assert.equal((await read(event,{'content-type':'text/plain'})).status,415)
 const forged={...event,clientVersion:sensitive.playerId,expectedWorkerVersion:sensitive.playerId}
 assert.equal((await receive(post(forged),settings,build,async r=>{
  assert.deepEqual(r,{...event,clientVersion:'unverified',expectedWorkerVersion:'different'})
  return true
 })).status,202)
 const limited=await receive(post(event),settings,build,async()=>false)
 assert.equal(limited.status,429)
 assert.equal(limited.headers.get('Retry-After'),'60')
})

test('dedup survives cold starts, sends one fenced issue and never edits closed issues',async()=>{
 const storage=memory(),calls=[]
 const send=async(url,init)=>{calls.push({url,init});return new Response(null,{status:201})}
 assert.equal(record(storage,settings,event,build,0),'accepted')
 assert.equal(record(storage,settings,event,build,29999),'accepted')
 assert.equal(record(storage,settings,event,build,30000),'accepted')
 assert.equal(record(storage,settings,event,build,60000),'reserved')
 assert.equal(record(storage,settings,event,build,60000),'accepted')
 await Promise.all([deliver(storage,settings,event,build,send),deliver(storage,settings,event,build,send)])
 const again={...storage,kv:{...storage.kv}}
 assert.equal(record(again,settings,event,build,86400001),'accepted')
 assert.equal(calls.length,1)
 const [{url,init}]=calls
 assert.equal(url,'https://api.github.com/repos/DinyoFifty/ExplodingPuppies/issues')
 assert.equal(init.method,'POST')
 assert.equal(init.redirect,'manual')
 const payload=JSON.parse(init.body)
 assert.deepEqual(Object.keys(payload),['title','body'])
 assert.match(payload.body,/^```text\nChatGPT,[\s\S]+?\n```\n\nFingerprint ep-v1-error\.type/)
 assert(payload.body.includes('docs/telemetry.md'))
 assert(payload.body.includes(pages)&&payload.body.includes(build))
 assert.equal(storage.map.get('issue:'+fingerprint(event)),'filed')
 assert.deepEqual(issueFor({...event,...sensitive,breadcrumbs:[...event.breadcrumbs,sensitive.email]},build,settings),payload)
 assert(!init.body.includes(settings.TELEMETRY_GITHUB_TOKEN))
 assert(!JSON.stringify([...storage.map]).includes(pages))
})

test('threshold window, daily issue cap and independent kill switches fail closed',()=>{
 const count=(env,r,store,times)=>times.map(t=>record(store,env,r,build,t)).at(-1)
 assert.equal(enabled({}),false)
 for(const env of [{...settings,TELEMETRY_ENABLED:'0'},{...settings,GAME_DRAIN:'1'}])
  assert.equal(count(env,event,memory(),[0,30000,60000]),'disabled')
 for(const env of [{...settings,GITHUB_ISSUES_ENABLED:'0'},{...settings,TELEMETRY_GITHUB_TOKEN:''}])
  assert.equal(count(env,event,memory(),[0,30000,60000]),'accepted')
 assert.equal(count(settings,event,memory(),[0,30000,3600000]),'accepted')
 const store=memory()
 for(const e of ['error.type','error.range','error.syntax','error.other'])
  assert.equal(count(settings,{...event,event:e},store,[0,30000,60000]),e==='error.other'?'accepted':'reserved')
 const quotas=memory()
 assert.equal(count(settings,event,quotas,Array(61).fill(0)),'limited')
 assert.equal(record(quotas,settings,serverReport('worker.failure',build),build,0),'accepted')
 assert.equal(record(quotas,settings,event,build,60000),'accepted')
})

test('ambiguous delivery stays reserved. GitHub throttling blocks additional posts',async()=>{
 for(const status of [429,0]){
  const m=memory()
  for(const t of [0,30000,60000])record(m,settings,event,build,t)
  let calls=0
  const send=async()=>{
   calls++
   if(!status)throw Error('private')
   return new Response(null,{status,headers:{'Retry-After':'300'}})
  }
  await deliver(m,settings,event,build,send,()=>60000)
  await deliver(m,settings,event,build,send)
  assert.equal(calls,1)
  assert.equal(m.map.get('issue:'+fingerprint(event)),status===429?undefined:'uncertain')
  if(status)for(const t of [60000,90000,120000])
   assert.equal(record(m,settings,{...event,event:'error.other'},build,t),'accepted')
  assert.equal(record(m,settings,event,build,359999),'accepted')
  assert.equal(record(m,settings,event,build,390000),status===429?'reserved':'accepted')
 }
})

test('invariant warnings are bounded, non-throwing and isolate server-only event names',async()=>{
 const jobs=[],seen=[]
 const ctx={waitUntil:job=>jobs.push(job)}
 const reject=async r=>{seen.push(r);throw Error('private')}
 for(const e of ['worker.version','worker.version','worker.version',sensitive.email])
  invariant(settings,ctx,e,build,reject)
 invariant({},ctx,'worker.deadline',build,reject)
 invariant(settings,ctx,'worker.alarm',build,()=>{throw Error('private')})
 await Promise.all(jobs)
 assert.deepEqual(seen,[serverReport('worker.version',build)])
})

test('independent release stamps do not change protocol 1 or require matching IDs',()=>{
 assert.notEqual(pages,build)
 assert.equal(handshake(pages,'1',build),'changed')
 assert.equal(handshake(build,'2',build),'incompatible')
 assert.equal(handshake('',undefined,undefined),'legacy')
 const previous=process.env.VITE_TELEMETRY_ENABLED
 try{
  process.env.VITE_TELEMETRY_ENABLED='0'
  const off=releaseId('pages')
  process.env.VITE_TELEMETRY_ENABLED='1'
  assert.notEqual(releaseId('pages'),off)
  assert.equal(releaseId(),build)
 }finally{
  if(previous===undefined)delete process.env.VITE_TELEMETRY_ENABLED
  else process.env.VITE_TELEMETRY_ENABLED=previous
 }
})
