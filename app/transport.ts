import {socketUrl,debug} from '../game/build.ts'
import {cards,capacity,normalizeCode,validRoomCode,type View} from '../game/model.ts'
import {validAvatar} from '../game/profile.ts'

export function roomLink(search:string,hash:string){
 const raw=hash.replace(/^#\??/,'')
 const query=new URLSearchParams(search),fragment=new URLSearchParams(raw)
 const params=query.has('room')?query:fragment
 if(params.getAll('room').length>1)return ''
 // URLSearchParams already percent-decodes query and key/value fragments.
 let value=params.get('room')
 if(value===null)try{value=decodeURIComponent(raw.replace(/^\/?room\//i,''))}catch{return ''}
 const code=normalizeCode(value)
 return validRoomCode(code)?code:''
}

export const retryLimit=6
export function retryDelay(attempt:number,random=Math.random()){
 return Math.min(15000,500*2**Math.min(attempt,5))*(.75+.25*random)
}
export const clockOffset=(server:number,start:number,end:number)=>server-(start+end)/2
export function remainingMs(until:number,offset:number,now=Date.now()){
 const left=until-now-offset
 return Number.isFinite(left)?Math.max(0,left):0
}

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
 async read(body:string,timeout=4500,signal?:AbortSignal):Promise<Reply|undefined>{
  if(signal?.aborted)return
  this.connect()
  const ws=this.socket
  if(ws?.readyState!==1||this.pending)return
  // A cancelled read has no request ID on the wire. Close its socket so a
  // delayed response cannot be consumed by the next poll.
  const abort=()=>{if(this.socket===ws)this.stop()}
  signal?.addEventListener('abort',abort,{once:true})
  const timer=setTimeout(()=>{if(this.socket===ws)this.stop(true)},timeout)
  try{
   const result=await new Promise<Reply>((resolve,reject)=>{
    this.pending={resolve,reject}
    ws.send(body)
   })
   if(this.socket===ws&&result.status===200)this.full=false
   return result
  }catch{if(this.socket===ws)this.stop(true);return}
  finally{
   clearTimeout(timer)
   signal?.removeEventListener('abort',abort)
   if(this.socket===ws)this.pending=undefined
  }
 }
 stop(failed=false){
  const ws=this.socket
  this.socket=undefined
  clearInterval(this.heartbeat)
  this.pending?.reject()
  this.pending=undefined
  if(failed)this.next=Date.now()+retryDelay(this.failed++)
  if(ws){
   ws.onmessage=ws.onopen=ws.onclose=ws.onerror=null
   try{ws.close()}catch{}
  }
  this.full=true
 }
}

const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
const card=(k:unknown)=>typeof k==='string'&&Object.hasOwn(cards,k)
// Reject incomplete snapshots as a failed read. Never invent a hand, a
// deadline or a placement bound to make a damaged response render.
export function validView(v:View){
 if(!v||typeof v.code!=='string'||!validRoomCode(v.code)||!['play','lobby','end'].includes(v.phase)||
    ![v.version,v.step,v.round,v.turn,v.debt,v.pile,v.discard,v.time,v.now].every(n=>n!=null&&count(n))||
    !v.version||v.botTier!=null&&(!count(v.botTier)||v.botTier>3)||
    v.leaseEpoch!=null&&!count(v.leaseEpoch)||v.pausedAt!=null&&!count(v.pausedAt))return false
 const rows=v.players
 if(!Array.isArray(rows)||!rows.length||rows.length>capacity()||
    !rows.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&validAvatar(p.dog)&&
     [p.count,p.draws,p.wins,p.saves,p.played].every(count)&&Array.isArray(p.marks)&&p.marks.every(card))||
    !v.spectator&&!rows.some(p=>p.id===v.me)||
    v.phase==='play'&&!rows.some(p=>p.id===v.active))return false
 if(![v.log,v.history,v.steals,v.packs,v.hand,v.legal,v.choices].every(Array.isArray)||
    !v.hand.every(c=>c&&card(c.k))||!v.history.every(card)||!v.choices.every(card)||
    v.top!=null&&!card(v.top)||v.reactionUntil!=null&&!count(v.reactionUntil)||
    !v.log.every(e=>e&&typeof e.text==='string'&&count(e.seq)&&(e.key==null||card(e.key)))||
    !v.steals.every(s=>s&&count(s.seq)&&count(s.turn)&&card(s.card))||
    v.chain!=null&&(!Array.isArray(v.chain)||!v.chain.every(l=>l&&count(l.added)&&count(l.remaining)))||
    v.cues!=null&&(!Array.isArray(v.cues)||!v.cues.every(c=>c&&count(c.seq)&&
     typeof c.from==='string'&&typeof c.to==='string'&&(c.k==null||card(c.k)))))return false
 const m=v.prompt
 if(m&&(typeof m.kind!=='string'||typeof m.title!=='string'||typeof m.desc!=='string'||
    !count(m.until)||m.passAt!=null&&!count(m.passAt)||!Array.isArray(m.options)||
    !m.options.every(o=>o&&typeof o.v==='string'&&typeof o.label==='string'&&(o.card==null||card(o.card)))||
    m.cards!=null&&(!Array.isArray(m.cards)||!m.cards.every(card))))return false
 return !v.pending||count(v.pending.until)&&count(v.pending.n)&&Array.isArray(v.pending.cards)&&v.pending.cards.every(card)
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
