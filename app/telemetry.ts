import {gameBuild,telemetryUrl,expectedWorkerVersion} from '../game/build.ts'
import {clientReport,fingerprint,maxBytes,maxCrumbs,retryAt,schemaVersion,validStep,
 type ClientEvent,type Step} from '../game/telemetry.ts'

type Options={
 endpoint:string
 clientVersion:string
 expectedWorkerVersion:string
 send?:(input:string,init:RequestInit)=>Promise<Response>
 now?:()=>number
 random?:()=>number
}

function exception(value:unknown){
 try{
  if(value instanceof TypeError)return 'type'
  if(value instanceof ReferenceError)return 'reference'
  if(value instanceof RangeError)return 'range'
  if(value instanceof SyntaxError)return 'syntax'
 }catch{} // A rejected proxy may throw even on instanceof.
 return 'other'
}

export function createReporter({endpoint,clientVersion,expectedWorkerVersion,
 send=(url,init)=>fetch(url,init),now=Date.now,random=Math.random}:Options){
 const ring:Step[]=[],last=new Map<string,number>()
 let attempts:number[]=[],total=0,blockedUntil=0,failures=0,busy=false
 function crumb(step:Step){
  if(!endpoint||!validStep(step))return
  if(ring.length===maxCrumbs)ring.shift()
  ring.push(step)
 }
 async function report(event:ClientEvent){
  if(!endpoint)return
  try{
   crumb(event.split('.')[0] as Step)
   const time=now()
   if(time<blockedUntil||busy||total>=20)return
   const clean=clientReport({event,breadcrumbs:ring,schemaVersion,clientVersion,expectedWorkerVersion})
   const key=clean&&fingerprint(clean)
   if(!key||time-(last.get(key)??-Infinity)<30000)return
   attempts=attempts.filter(t=>time-t<60000)
   if(attempts.length>=6)return
   last.set(key,time)
   if((event.startsWith('fetch.')||event==='fallback.transport'||event==='fallback.art')&&random()>=0.25)return
   const body=JSON.stringify(clean)
   if(new TextEncoder().encode(body).length>maxBytes)return
   attempts.push(time)
   total++
   const ctl=new AbortController()
   const timer=setTimeout(()=>ctl.abort(),4000)
   busy=true
   try{
    // Bypass the game fetch hook. No retry queue, cookies or invite referrer.
    const res=await send(endpoint,{method:'POST',body,headers:{'Content-Type':'application/json'},
     credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:ctl.signal})
    if(res.status===429)blockedUntil=retryAt(res.headers.get('Retry-After'),now())
    else if([401,403,404,405,410].includes(res.status))blockedUntil=Infinity
    else if(!res.ok)throw Error('Telemetry unavailable')
    else failures=0
   }catch{
    failures++
    blockedUntil=now()+(failures>=3?300000:5000*failures)
   }finally{clearTimeout(timer);busy=false}
  }catch{} // Diagnostics must never replace an application error.
 }
 async function request(run:()=>Promise<Response>){
  if(!endpoint)return run()
  crumb('request')
  try{
   const res=await run()
   if(res.ok)crumb('response')
   else void report(res.status===429?'fetch.throttled':res.status>=500?'fetch.server':'fetch.client')
   return res
  }catch(error){
   let aborted=false
   try{aborted=error instanceof DOMException&&error.name==='AbortError'}catch{}
   if(!aborted)void report('fetch.network')
   throw error
  }
 }
 function install(target:Window){
  if(!endpoint)return ()=>{}
  const error=(e:ErrorEvent)=>{void report(`error.${exception(e.error)}`)}
  const rejected=(e:PromiseRejectionEvent)=>{void report(`rejection.${exception(e.reason)}`)}
  const life=(e:Event)=>crumb(e.type==='pageshow'?'show':e.type==='pagehide'?'hide':e.type==='online'?'online':'offline')
  const events=['online','offline','pagehide','pageshow']
  crumb('boot')
  target.addEventListener('error',error)
  target.addEventListener('unhandledrejection',rejected)
  for(const event of events)target.addEventListener(event,life)
  return ()=>{
   target.removeEventListener('error',error)
   target.removeEventListener('unhandledrejection',rejected)
   for(const event of events)target.removeEventListener(event,life)
  }
 }
 return {crumb,report,request,install}
}

export const telemetry=createReporter({endpoint:telemetryUrl,clientVersion:gameBuild,expectedWorkerVersion})
