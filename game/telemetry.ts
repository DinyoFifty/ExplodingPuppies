// Project both boundaries onto a finite vocabulary. No user text, arbitrary
// fields, stack frames, DOM events, URLs or IDs are inputs to the fingerprint.
export const schemaVersion=1, maxBytes=1024, maxCrumbs=15
export function retryAt(header:string|null,now:number){
 const seconds=header&&/^\d+$/.test(header)?Number(header):NaN
 const when=Number.isFinite(seconds)?now+seconds*1000:Date.parse(header??'')
 return Math.max(now+60000,Number.isFinite(when)?when:0)
}
const clientEvents=[
 'error.type','error.range','error.syntax','error.reference','error.other',
 'rejection.type','rejection.range','rejection.syntax','rejection.reference','rejection.other',
 'fetch.network','fetch.timeout','fetch.client','fetch.throttled','fetch.server',
 'fallback.snapshot','fallback.protocol','fallback.render','fallback.transport',
 'fallback.preferences','fallback.art','fallback.storage','fallback.exhausted'
] as const
const serverEvents=[
 'worker.failure','worker.alarm','worker.deadline','worker.attachment',
 'worker.version','worker.quarantine','worker.summary','worker.sync'
] as const
const steps=[
 'boot','show','hide','online','offline','request','response','socket','retry',
 'home','lobby','playing','finished','fallback','error','rejection','fetch','worker'
] as const
export type ClientEvent=typeof clientEvents[number]
export type ServerEvent=typeof serverEvents[number]
export type Step=typeof steps[number]
export type Report={
 schemaVersion:typeof schemaVersion
 event:ClientEvent|ServerEvent
 clientVersion:string
 expectedWorkerVersion:string
 breadcrumbs:Step[]
}
export function validStep(value:unknown):value is Step{
 return steps.includes(value as Step)
}
export function release(value:unknown):value is string{
 return typeof value==='string'&&value.length===36&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)
}
export function clientReport(input:unknown):Report|undefined{
 if(!input||typeof input!=='object')return
 const r=input as Report
 if(r.schemaVersion!==schemaVersion||!clientEvents.includes(r.event as ClientEvent)||
    !release(r.clientVersion)||!release(r.expectedWorkerVersion)||!Array.isArray(r.breadcrumbs))return
 return {schemaVersion,event:r.event,clientVersion:r.clientVersion,expectedWorkerVersion:r.expectedWorkerVersion,
  breadcrumbs:r.breadcrumbs.slice(-maxCrumbs).filter(validStep)}
}
export function serverReport(event:ServerEvent,build:string):Report|undefined{
 if(serverEvents.includes(event)&&release(build))
  return {schemaVersion,event,clientVersion:'worker',expectedWorkerVersion:build,breadcrumbs:['worker']}
}
// Stable across rollouts and retries. Never hash raw values, even locally.
export function fingerprint({event}:Report){
 if(!clientEvents.includes(event as ClientEvent)&&!serverEvents.includes(event as ServerEvent))return
 return 'ep-v'+schemaVersion+'-'+event
}
