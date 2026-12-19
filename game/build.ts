declare const __EP_BUILD__:string
declare const __EP_BASE__:string
declare const __EP_SERVER__:string
declare const __EP_DEBUG__:boolean

export const gameBuild=typeof __EP_BUILD__==='string'?__EP_BUILD__:'local'
export const basePath=typeof __EP_BASE__==='string'?__EP_BASE__:'/'
const server=typeof __EP_SERVER__==='string'?__EP_SERVER__:''
export const configured=basePath==='/'||!!server
const version=basePath==='/'?'build='+gameBuild:'protocol=1'
export const gameUrl=server+'/api/game?'+version
export const socketUrl=server.replace(/^http/,'ws')+'/api/game/socket?'+version
export function debug(event:string,...details:unknown[]){
 if(typeof __EP_DEBUG__!=='undefined'&&__EP_DEBUG__)console.debug('[EP '+gameBuild.slice(0,8)+']',event,...details)
}
