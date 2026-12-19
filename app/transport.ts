import {socketUrl,debug} from '../game/build.ts'
import {normalizeCode,validRoomCode,type View} from '../game/model.ts'

export function roomLink(search:string,hash:string){
 const raw=hash.replace(/^#\??/,'')
 const value=new URLSearchParams(search).get('room')||new URLSearchParams(raw).get('room')||raw.replace(/^\/?room\//i,'')
 let code=''
 try{code=normalizeCode(decodeURIComponent(value))}catch{}
 return validRoomCode(code)?code:''
}

export const retryLimit=6
export function retryDelay(attempt:number,random=Math.random()){
 return Math.min(15000,500*2**Math.min(attempt,5))*(.75+.25*random)
}
export const clockOffset=(server:number,start:number,end:number)=>server-(start+end)/2
export const remainingMs=(until:number,offset:number,now=Date.now())=>Math.max(0,until-now-offset)

// One diagnostic per category per 30 s. No payloads, identifiers or
// extra requests during an outage. Limit the categories to a fixed set.
export function diagnostics(write:(kind:string)=>void){
 const last=new Map<string,number>()
 return (kind:'transport'|'preferences'|'art',now=Date.now())=>{
  if(now-(last.get(kind)??-Infinity)<30000)return
  last.set(kind,now)
  write(kind)
 }
}
export const diagnostic=diagnostics(kind=>debug('Game fallback',kind))

type Reply={status:number;data:unknown}
export class RoomSocket{
 private code:string
 constructor(code=''){this.code=code}
 private socket?:WebSocket
 private failed=0
 private next=0
 private heartbeat?:ReturnType<typeof setInterval>
 private pending?:{resolve:(v:Reply)=>void;reject:()=>void}
 private lastPong=0
 private full=true
 needsSnapshot(){return this.full&&this.socket?.readyState===1}
 retry(){this.failed=0;this.next=0}
 private connect(){
  if(this.socket||this.failed>=retryLimit||Date.now()<this.next||typeof WebSocket==='undefined')return
  try{
   const url=socketUrl.startsWith('ws')?socketUrl:(location.protocol==='https:'?'wss://':'ws://')+location.host+socketUrl
   const ws=this.socket=new WebSocket(url+'&room='+encodeURIComponent(this.code))
   this.lastPong=Date.now()
   ws.onopen=()=>{this.full=true;this.lastPong=Date.now()}
   ws.onmessage=event=>{
    if(this.socket!==ws)return
    this.lastPong=Date.now()
    if(event.data==='pong')return
    try{
     const response=JSON.parse(event.data)
     if(!Number.isInteger(response.status)||!response.data)throw Error()
     this.failed=0
     this.pending?.resolve(response)
    }catch{this.stop(true)}
   }
   ws.onerror=ws.onclose=()=>{if(this.socket===ws)this.stop(true)}
   this.heartbeat=setInterval(()=>{
    if(Date.now()-this.lastPong>35000){this.stop(true);return}
    if(ws.readyState===1)try{ws.send('ping')}catch{this.stop(true)}
   },15000)
  }catch{this.stop(true)}
 }
 // HTTP polling remains available while the socket opens or backs off.
 async read(body:string,timeout=4500):Promise<Reply|undefined>{
  this.connect()
  const ws=this.socket
  if(ws?.readyState!==1||this.pending)return
  const timer=setTimeout(()=>this.stop(true),timeout)
  try{
   const result=await new Promise<Reply>((resolve,reject)=>{
    this.pending={resolve,reject}
    ws.send(body)
   })
   if(result.status===200)this.full=false
   return result
  }catch{if(this.socket===ws)this.stop(true);return}
  finally{clearTimeout(timer);this.pending=undefined}
 }
 stop(failed=false){
  const ws=this.socket
  this.socket=undefined
  clearInterval(this.heartbeat)
  this.pending?.reject()
  if(failed)this.next=Date.now()+retryDelay(this.failed++)
  if(ws){
   ws.onmessage=ws.onopen=ws.onclose=ws.onerror=null
   try{ws.close()}catch{}
  }
  this.full=true
 }
}

// Versions are durable per room, independent of decision steps, turns and
// client clocks. Only a deliberate claim may change the active seat lease.
export function acceptSnapshot(prev:View|null,next:View,claim=false){
 if(next.version==null||!Number.isSafeInteger(next.version)||next.version<1)return false
 if(!prev||prev.code!==next.code)return claim
 if(next.version<(prev.version??0))return false
 if(claim)return (next.leaseEpoch??0)>=(prev.leaseEpoch??0)
 return prev.leaseEpoch===next.leaseEpoch&&prev.me===next.me&&
  !!prev.spectator===!!next.spectator&&next.step>=prev.step
}
export function boundedView<T extends View>(v:T){
 return {...v,log:v.log.slice(0,55),history:v.history.slice(0,40),
  cues:v.cues?.slice(-8),steals:v.steals.slice(0,128)}
}
