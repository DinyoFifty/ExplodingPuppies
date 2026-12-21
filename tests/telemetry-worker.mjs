// Run the actual Pages reporter against the dry-run Worker. The only
// outbound handler is a local GitHub substitute. No real token or network.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {runInNewContext} from 'node:vm'
import {Miniflare,Response as LocalResponse} from 'miniflare'
import {build as bundle} from 'vite'
import config from '../vite.pages.ts'
import {releaseId} from '../scripts/release.mjs'

const origin='https://dinyofifty.github.io',server='https://worker.test',url=server+'/telemetry'
const script=readFileSync('work/worker-bundle/cloudflare.js','utf8')
const harness=`
import handler,{PlayerDirectory,GameRoom} from './cloudflare.js'
export class TestRoom extends GameRoom{
 async dropAlarm(){await this.ctx.storage.deleteAlarm()}
}
export class TestDirectory extends PlayerDirectory{
 // Only the test wrapper can advance the dedup interval or read counters.
 async sample(age){
  const kv=this.ctx.storage.kv,key='ep-v1-error.type',bucket=kv.get(key)
  if(age&&bucket){bucket.last-=31000;kv.put(key,bucket)}
  return {count:bucket?.count,issue:kv.get('issue:'+key),alarm:kv.get('ep-v1-worker.alarm')?.count}
 }
}
export default {async fetch(req,env,ctx){
 const u=new URL(req.url)
 if(u.pathname==='/drop'){
  await env.ROOMS.getByName(u.searchParams.get('code')).dropAlarm()
  return new Response(null,{status:204})
 }
 if(u.pathname==='/sample')return Response.json(await env.DIRECTORY.getByName('telemetry-v1').sample(u.searchParams.has('age')))
 return handler.fetch(req,env,ctx)
}}`
function start(bindings,dir,posts){
 return new Miniflare({modules:[
  {type:'ESModule',path:resolve('work/worker-bundle/intake-harness.js'),contents:harness},
  {type:'ESModule',path:resolve('work/worker-bundle/cloudflare.js'),contents:script}
 ],bindings,cf:false,compatibilityDate:'2026-05-15',durableObjects:{
  ROOMS:{className:'TestRoom',useSQLite:true},DIRECTORY:{className:'TestDirectory',useSQLite:true}
 },durableObjectsPersist:dir,outboundService:async req=>{
  posts.push({method:req.method,url:req.url,body:await req.json(),token:req.headers.get('Authorization')==='Bearer mock-only'})
  return new LocalResponse(null,{status:201})
 }})
}
async function compile(active){
 const env=process.env,previous=[env.VITE_TELEMETRY_ENABLED,env.VITE_BACKEND_URL]
 try{
  env.VITE_BACKEND_URL=server
  env.VITE_TELEMETRY_ENABLED=active?'1':'0'
  const {define}=config({mode:'production'})
  const result=await bundle({configFile:false,envFile:false,logLevel:'silent',define,
   build:{write:false,lib:{entry:resolve('app/telemetry.ts'),name:'diagnostics',formats:['iife']}}
  })
  const out=Array.isArray(result)?result[0]:result
  const code=out.output.find(item=>item.type==='chunk').code
  return {pages:releaseId('pages'),install:(fetch,target)=>{
   const context={fetch,setTimeout,clearTimeout,TypeError,TextEncoder,AbortController}
   runInNewContext(code,context)
   return context.diagnostics.telemetry.install(target)
  }}
 }finally{
  for(const [i,name] of ['VITE_TELEMETRY_ENABLED','VITE_BACKEND_URL'].entries()){
   if(previous[i]===undefined)delete env[name]
   else env[name]=previous[i]
  }
 }
}
const headers={Origin:origin,'Content-Type':'application/json'}
const simulate=target=>target.dispatchEvent(Object.assign(new Event('error'),{
 error:new TypeError('discard-this'),filename:'?room=PRIVATE',contactAutoFill:'discard-this'
}))
test('Pages synthetic error to Worker to mock GitHub, including a storage restart',async()=>{
 const posts=[],dir=mkdtempSync(join(tmpdir(),'ep-telemetry-'))
 const off=await compile(false),on=await compile(true),target=new EventTarget()
 let attempted=false
 off.install(()=>{attempted=true},target)
 simulate(target)
 assert.equal(attempted,false)
 const bindings={TELEMETRY_ENABLED:'1',GITHUB_ISSUES_ENABLED:'1',TELEMETRY_GITHUB_TOKEN:'mock-only',
  TELEMETRY_CLIENT_VERSION:on.pages}
 let mf=start(bindings,dir,posts)
 const sample=async(age=false)=>(await mf.dispatchFetch(server+'/sample'+(age?'?age':''))).json()
 try{
  const pre=await mf.dispatchFetch(url,{method:'OPTIONS',headers})
  assert.equal(pre.status,204)
  assert.equal(pre.headers.get('access-control-allow-origin'),origin)
  assert.equal(pre.headers.get('access-control-allow-methods'),'POST, OPTIONS')
  assert.equal((await mf.dispatchFetch(url,{headers})).status,405)
  for(const extra of [{},{Origin:'https://elsewhere.invalid'}])
   assert.equal((await mf.dispatchFetch(url,{method:'POST',headers:extra,body:'{}'})).status,403)
  let body
  for(let i=0;i<3;i++){
   const calls=[]
   const stop=on.install((dest,init)=>{
    body=init.body
    const response=mf.dispatchFetch(dest,{method:init.method,body,headers:{...init.headers,Origin:origin}})
    calls.push({dest,response})
    return response
   },target)
   simulate(target)
   stop()
   assert.equal(calls.length,1)
   assert.equal(calls[0].dest,url)
   assert.deepEqual(JSON.parse(body),{schemaVersion:1,event:'error.type',clientVersion:on.pages,
    expectedWorkerVersion:releaseId(),breadcrumbs:['boot','error']})
   const reply=await calls[0].response
   assert.equal(reply.status,202)
   assert.equal(reply.headers.get('Cache-Control'),'no-store')
   assert.equal((await sample(true)).count,i+1)
   if(i<2)assert.equal(posts.length,0)
   if(i===1){await mf.dispose();mf=start(bindings,dir,posts)}
  }
  for(let i=0;i<50&&(await sample()).issue!=='filed';i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal((await sample()).issue,'filed')
  assert.equal(posts.length,1)
  assert.equal(posts[0].method,'POST')
  assert(posts[0].token)
  assert.match(posts[0].body.body,/^```text\nChatGPT,/)
  assert(posts[0].body.body.includes(on.pages))
  assert(!/discard-this|PRIVATE|mock-only/.test(JSON.stringify(posts)))
  const send=()=>mf.dispatchFetch(url,{method:'POST',body,headers})
  for(let i=0;i<57;i++)assert.equal((await send()).status,202)
  const limited=await send()
  assert.equal(limited.status,429)
  assert.equal(limited.headers.get('Retry-After'),'60')
  assert.equal(limited.headers.get('Access-Control-Expose-Headers'),'Retry-After')
  assert.equal(posts.length,1)
  assert.equal((await mf.dispatchFetch(server+'/health')).status,200)
  await mf.dispose()
  mf=start({},dir,posts)
  assert.equal((await send()).status,404)
  assert.equal((await sample()).issue,'filed')
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})

test('an absent alarm on a persisted room after a cold start warns once and keeps the 404',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-alarm-')),posts=[],env={TELEMETRY_ENABLED:'1'}
 let mf=start(env,dir,posts)
 const actor={playerId:crypto.randomUUID(),tabId:crypto.randomUUID()}
 const request=fields=>mf.dispatchFetch(server+'/api/game?protocol=1',{
  method:'POST',headers,body:JSON.stringify({...actor,...fields})})
 const sample=async()=>(await mf.dispatchFetch(server+'/sample')).json()
 try{
  assert.equal((await request({action:'rejoin',code:'ZZZZZZZ'})).status,404)
  assert.equal((await sample()).alarm,undefined)
  const res=await request({action:'create',name:'Test',dog:0})
  assert.equal(res.status,200)
  const {code}=await res.json()
  assert.equal((await mf.dispatchFetch(server+'/drop?code='+code)).status,204)
  await mf.dispose()
  mf=start(env,dir,posts)
  for(let n=0;n<2;n++)assert.equal((await request({action:'rejoin',code})).status,404)
  for(let n=0;n<50&&!(await sample()).alarm;n++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal((await sample()).alarm,1)
  assert.equal(posts.length,0)
 }finally{await mf.dispose();rmSync(dir,{recursive:true,force:true})}
})
