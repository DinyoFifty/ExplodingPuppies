declare const __EP_BUILD__:string
declare const __EP_BASE__:string
declare const __EP_SERVER__:string
declare const __EP_DEBUG__:boolean
declare const __EP_EXPECTED_WORKER__:string
declare const __EP_TELEMETRY__:boolean

export const gameBuild=typeof __EP_BUILD__==='string'?__EP_BUILD__:'local'
const base=typeof __EP_BASE__==='string'?__EP_BASE__:'/'
// Resolve the Pages directory once so invites, cookies and the service worker
// keep an absolute path even when the home page was opened with a room query.
export const basePath=base==='./'&&typeof location!=='undefined'?new URL('./',location.href).pathname:base
const server=typeof __EP_SERVER__==='string'?__EP_SERVER__:''
// Diagnostic metadata only. A different live Worker never gates gameplay.
export const expectedWorkerVersion=typeof __EP_EXPECTED_WORKER__==='string'?__EP_EXPECTED_WORKER__:''
export const telemetryUrl=typeof __EP_TELEMETRY__!=='undefined'&&__EP_TELEMETRY__&&server?server+'/telemetry':''
export const configured=basePath==='/'||!!server
const version=basePath==='/'?'build='+gameBuild:'protocol=1'
export const gameUrl=server+'/api/game?'+version
export const socketUrl=server.replace(/^http/,'ws')+'/api/game/socket?'+version
export function debug(event:string,...details:unknown[]){
 if(typeof __EP_DEBUG__!=='undefined'&&__EP_DEBUG__)console.debug('[EP '+gameBuild.slice(0,8)+']',event,...details)
}
