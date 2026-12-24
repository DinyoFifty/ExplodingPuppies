import {socketUrl,debug} from '../game/build.ts'
import {validDraft} from '../game/draft.ts'
import type {TeamUpdate} from '../game/model.ts'
import {awardKeys,cards,capacity,normalizeCode,packList,validRoomCode,validExtras,type View} from '../game/model.ts'
import {validAvatar,validPlayerId} from '../game/profile.ts'
import {supportedSchema} from './storage.ts'
import {telemetry} from './telemetry.ts'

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

// One diagnostic per category per 30 s before the shared delivery limits.
type Category='transport'|'preferences'|'art'
export function diagnostics(write:(kind:Category)=>void){
 const last=new Map<string,number>()
 return (kind:Category,now=Date.now())=>{
  if(now-(last.get(kind)??-Infinity)<30000)return
  last.set(kind,now)
  write(kind)
 }
}
export const diagnostic=diagnostics(kind=>{
 debug('Game fallback',kind)
 void telemetry.report(`fallback.${kind}`)
})

// Compare Worker releases across transports, never against the independent
// Pages fingerprint. Legacy protocol 1 Workers omit both metadata fields.
export function handshake(previous:string,protocol:unknown,build:unknown){
 if(protocol!=null&&protocol!=='1')return 'incompatible'
 if(!validPlayerId(build))return 'legacy'
 return previous&&previous!==build?'changed':'compatible'
}
// Safari can swap interfaces without sending offline or pagehide. Coalesce
// its return signals even when the document never became hidden.
export function onRoomWake(wake:()=>void){
 let timer:ReturnType<typeof setTimeout>|undefined
 const schedule=()=>{
  if(timer!==undefined)return
  timer=setTimeout(()=>{
   timer=undefined
   if(!document.hidden&&navigator.onLine)wake()
  },30)
 }
 const events=['online','pageshow','ep-retry']
 for(const event of events)window.addEventListener(event,schedule)
 document.addEventListener('visibilitychange',schedule)
 document.addEventListener('resume',schedule)
 return ()=>{
  clearTimeout(timer)
  for(const event of events)window.removeEventListener(event,schedule)
  document.removeEventListener('visibilitychange',schedule)
  document.removeEventListener('resume',schedule)
 }
}
type Reply={status:number;data:unknown;protocol?:string;build?:string}
export class RoomSocket{
 private code:string
 onSync?:(update:TeamUpdate,build:string)=>void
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
 rebind(){this.stop();this.retry();this.connect()}
 private connect(){
  if(this.socket||this.failed>=retryLimit||Date.now()<this.next||typeof WebSocket==='undefined')return
  try{
   const url=socketUrl.startsWith('ws')?socketUrl:(location.protocol==='https:'?'wss://':'ws://')+location.host+socketUrl
   const ws=this.socket=new WebSocket(url+'&room='+encodeURIComponent(this.code))
   this.lastPong=Date.now()
   ws.onopen=()=>{if(this.socket===ws){this.full=true;this.lastPong=Date.now()}}
   ws.onmessage=event=>{
    if(this.socket!==ws)return
    this.lastPong=Date.now()
    if(event.data==='pong')return
    try{
     const response=JSON.parse(event.data)
     // A team notification may arrive in the middle of a pending read.
     // Only its regular response may settle that promise.
     if(response.sync){
      if(response.protocol!=='1'||!validPlayerId(response.build)||!count(response.sync.version))throw Error()
      this.onSync?.(response.sync,response.build)
      return
     }
     if(!Number.isInteger(response.status)||!response.data)throw Error()
     this.failed=0
     response.data=expandTeamView(response.data)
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
function validHand(hand:View['hand']){
 const ids=new Set<string>()
 for(const item of hand){
  if(!item||!card(item.k)||item.mark!==undefined&&typeof item.mark!=='boolean')return false
  if(item.id==null)continue
  if(typeof item.id!=='string'||!item.id||ids.has(item.id))return false
  ids.add(item.id)
 }
 return true
}
function exactLayout(hand:View['hand'],layout?:string[]){
 if(!Array.isArray(layout)||layout.length!==hand.length)return false
 const held=new Set(hand.map(c=>c.id))
 return layout.every(id=>typeof id==='string'&&held.delete(id))
}
// Expand only against the hand carried by the same snapshot, or the
// validated base version of a delta. Commands always use stable IDs.
function unpack(hand:View['hand'],slots:number[]){
 if(!Array.isArray(slots)||slots.length!==hand.length||!slots.every(i=>count(i)&&i<hand.length))return
 const layout=slots.map(i=>hand[i].id!)
 if(exactLayout(hand,layout))return layout
}
export function expandTeamView(data:View&{layoutSlots?:number[]}){
 if(data.layoutSlots===undefined)return data
 const {layoutSlots,...v}=data
 const layout=v.layout===undefined&&v.layoutVersion!==undefined&&Array.isArray(v.hand)&&unpack(v.hand,layoutSlots)
 if(!layout)throw Error('Invalid shared layout')
 return {...v,layout}
}
// A delta is useful only against the exact snapshot it was computed from.
// Missing versions, changed prompts and public events require a fresh read.
export function teamUpdate<T extends View>(v:T,u:TeamUpdate):T|undefined{
 if(v.spectator||!v.turnSeats||v.phase!=='play'||v.pausedAt!=null||v.match!==u.match||
    v.step!==u.step||u.base!==v.version||u.version!==u.base+1)return
 if(u.layoutSlots!==undefined||u.layout!==undefined){
  if(u.draft!==undefined||v.layoutVersion===undefined||u.layoutVersion!==v.layoutVersion+1)return
  const layout=u.layoutSlots===undefined?u.layout&&exactLayout(v.hand,u.layout)&&u.layout:
   u.layout===undefined&&unpack(v.hand,u.layoutSlots)
  if(layout)return {...v,version:u.version,layout,layoutVersion:u.layoutVersion}
  return
 }
 const m=v.prompt
 if(u.draft&&u.layout===undefined&&m?.readOnly&&m.draft&&
    u.draft.revision===m.draft.revision+1&&validDraft(m,u.draft,v.pile))
  return {...v,version:u.version,prompt:{...m,draft:u.draft}}
}
function validTeamViews(v:View){
 const teams=v.teams
 if(teams===undefined)return true
 if(!Array.isArray(teams)||!teams.length||!v.turnSeats||v.phase==='lobby')return false
 const ids=new Set(v.players.map(p=>p.id)),owners=new Map<string,string>()
 for(const t of teams){
  if(!t||typeof t.id!=='string'||!t.id||ids.has(t.id)||!Array.isArray(t.members)||
    t.members.length<2||t.members.length>5||!t.members.includes(t.activeMember)||
    !count(t.rotationIndex)||t.rotationIndex>=t.members.length)return false
  ids.add(t.id)
  for(const id of t.members){
   if(owners.has(id)||!v.players.some(p=>p.id===id))return false
   owners.set(id,id===t.members[0]?t.activeMember:'')
  }
 }
 const order=v.players.map(p=>owners.get(p.id)??p.id).filter(Boolean)
 return order.length===v.turnSeats.length&&v.turnSeats.every((i,n)=>v.players[i].id===order[n])
}
// Reject incomplete snapshots as a failed read. Never invent a hand, a
// deadline or a placement bound to make a damaged response render.
export function validView(v:View){
 if(!supportedSchema(v)||typeof v.code!=='string'||!validRoomCode(v.code)||!['play','lobby','end'].includes(v.phase)||
    v.resumeToken!=null&&!validPlayerId(v.resumeToken)||
    v.spectator&&(v.me!==''||v.resumeToken!=null||v.leaseEpoch!=null||v.hand?.length!==0||v.prompt!=null||v.layout!=null||v.choices?.length||v.queuedShuffle||v.steals?.length)||
    ![v.match,v.me,v.host,v.first,v.active,v.focus,v.winner,v.waiting,v.risk].every(s=>typeof s==='string')||
    v.spectator!=null&&typeof v.spectator!=='boolean'||
    ![1,-1].includes(v.direction)||!count(v.reaction)||
    ![v.version,v.step,v.round,v.turn,v.debt,v.pile,v.discard,v.time,v.now].every(n=>n!=null&&count(n))||
    !v.version||v.botTier!=null&&(!count(v.botTier)||v.botTier>3)||
    v.leaseEpoch!=null&&!count(v.leaseEpoch)||v.pausedAt!=null&&!count(v.pausedAt))return false
 const rows=v.players
 if(!Array.isArray(rows)||!rows.length||rows.length>capacity()||
    !rows.every(p=>p&&typeof p.id==='string'&&p.id&&typeof p.name==='string'&&validAvatar(p.dog)&&
     (p.hipBat==null||count(p.hipBat)&&p.hipBat>0&&!p.dead)&&
     (p.claim?.remaining==null||count(p.claim.remaining)&&p.claim.remaining>=1&&p.claim.remaining<=((v.deckVersion??0)>=13?4:2))&&
     (p.session==null||[p.session.rounds,p.session.saves,p.session.played].every(count))&&
     (p.tower==null||count(p.tower))&&(p.outTurn==null||count(p.outTurn))&&
     (p.deaths==null||count(p.deaths))&&(p.placement==null||count(p.placement)&&p.placement>0&&p.placement<=rows.length)&&
     [p.count,p.draws,p.wins,p.saves,p.played].every(count)&&Array.isArray(p.marks)&&p.marks.every(card))||
    new Set(rows.map(p=>p.id)).size!==rows.length||
    !v.spectator&&!rows.some(p=>p.id===v.me)||
    !rows.some(p=>p.id===v.host&&!p.bot)||
    v.phase==='play'&&(!v.debt||!rows.some(p=>p.id===v.active&&!p.dead)))return false
 const me=rows.find(p=>p.id===v.me)
 if(me?.cursed&&(v.hand?.length||v.layout!=null||me.marks.length||me.god||v.choices?.length||v.queuedShuffle))return false
 if(v.turnSeats!==undefined&&(!Array.isArray(v.turnSeats)||!v.turnSeats.length||
    !v.turnSeats.every(i=>count(i)&&i<rows.length)||new Set(v.turnSeats).size!==v.turnSeats.length||
    v.phase==='play'&&!v.turnSeats.some(i=>rows[i].id===v.active)))return false
 if(v.awards!==undefined&&(v.phase!=='end'||!Array.isArray(v.awards)||v.awards.length>awardKeys.length||
    v.awards.some(a=>!a||!awardKeys.includes(a.kind)||!count(a.score)||!a.score||!Array.isArray(a.ids)||!a.ids.length||
     a.ids.length>rows.length||!a.ids.every(id=>rows.some(p=>p.id===id)))))return false
 if(!validTeamViews(v))return false
 if(v.revealed!=null&&(!Array.isArray(v.revealed)||v.revealed.length>v.pile||
    !v.revealed.every((x,i)=>x&&count(x.at)&&x.at<v.pile&&card(x.k)&&(!i||x.at>v.revealed![i-1].at))))return false
 if(v.watchedBooms!==undefined&&(v.spectator||v.phase!=='play'||!Array.isArray(v.watchedBooms)||!v.watchedBooms.length||
    v.watchedBooms.length>v.pile||v.watchedBooms.some((at,i)=>!count(at)||at>=v.pile||i>0&&at<=v.watchedBooms![i-1]||
     v.revealed?.some(x=>x.at===at))))return false
 if(![v.log,v.history,v.steals,v.packs,v.hand,v.legal,v.choices].every(Array.isArray)||
    !v.packs.every(k=>packList.includes(k))||new Set(v.packs).size!==v.packs.length||!validExtras(v.extraPuppies)||
    v.revivalsOver!==undefined&&(v.revivalsOver!==true||!v.revive||!v.teams?.length)||
    ![v.revive,v.meter,v.combos,v.quick,v.full,v.curse??false,v.untimed??false].every(b=>typeof b==='boolean')||
    !validHand(v.hand)||
    me&&!me.cursed&&(me.count!==v.hand.length||me.god!==v.hand.some(c=>c.k==='god')||
      me.marks.join()!==v.hand.filter(c=>c.mark).map(c=>c.k).join())||
    v.legal.length!==v.hand.length||!v.legal.every(flag=>typeof flag==='boolean')||
    v.layout!=null&&(!Array.isArray(v.layout)||!v.layout.every(id=>typeof id==='string'))||
    v.layoutVersion!==undefined&&(v.spectator||!v.turnSeats||!count(v.layoutVersion)||!exactLayout(v.hand,v.layout))||
    !v.history.every(card)||!v.choices.every(card)||
    v.top!=null&&!card(v.top)||v.reactionUntil!=null&&!count(v.reactionUntil)||
    !v.log.every(e=>e&&typeof e.text==='string'&&count(e.seq)&&(e.key==null||card(e.key))&&
     (e.revealUntil==null||count(e.revealUntil))&&(!e.placement||card(e.key)&&count(e.placement.slot)&&
      count(e.placement.total)&&e.placement.slot>0&&e.placement.slot<=e.placement.total))||
    !v.steals.every(s=>s&&count(s.seq)&&count(s.turn)&&card(s.card))||
    v.chain!=null&&(!Array.isArray(v.chain)||!v.chain.every(l=>l&&count(l.added)&&count(l.remaining)&&(l.k==null||card(l.k))))||
    v.cues!=null&&(!Array.isArray(v.cues)||!v.cues.every(c=>c&&count(c.seq)&&
     typeof c.from==='string'&&typeof c.to==='string'&&(c.k==null||card(c.k)))))return false
 const watch=v.pausedWatch
 if(watch!==undefined&&(v.spectator||watch?.kind!=='watch'||!v.pending||watch.until!==v.pending.until||
    v.prompt&&v.prompt.kind!=='block'||!['watch','clone'].includes(v.pending.cards?.[0])))return false
 for(const m of [v.prompt,watch])if(m&&(typeof m.kind!=='string'||typeof m.title!=='string'||typeof m.desc!=='string'||
    m.select!=null&&![1,2,3,4].includes(m.select)||!count(m.until)||m.windowId!=null&&(!count(m.windowId)||m.windowId>v.step)||m.passAt!=null&&!count(m.passAt)||!Array.isArray(m.options)||
    !m.options.every(o=>o&&(o.quantity==null||count(o.quantity)&&o.quantity>0)&&typeof o.v==='string'&&typeof o.label==='string'&&(o.card==null||card(o.card))&&(o.dog==null||validAvatar(o.dog)))||
    m.cards!=null&&(!Array.isArray(m.cards)||!m.cards.every(card))||
    m.readOnly!==undefined&&(m.readOnly!==true||!v.turnSeats||v.me===v.focus)||
    m.previewUntil!=null&&(!m.readOnly||!count(m.previewUntil))||
    m.draft!==undefined&&(!v.turnSeats||!validDraft(m,m.draft,v.pile))))return false
 // A stale view must never offer a merger by imitation or put a spent
 // Twins back into play. Requests for a physical card in a hand are fine.
 const m=v.prompt
 if(v.choices.includes('twins')||v.top==='twins'&&v.hand.some((c,i)=>c.k==='clone'&&v.legal[i])||
    (m?.kind==='wild'||m?.kind==='recover')&&m.options.some(o=>o.card==='twins'||o.v==='twins'))return false
 if([v.twinsBoost,v.twinsDiscard,v.godBoost].some(x=>x!==undefined&&typeof x!=='boolean')||
    v.twinsBoost&&v.twinsDiscard||(v.twinsBoost||v.twinsDiscard)&&!v.hand.some(c=>c.k==='twins'))return false
 const sizes=v.twinsSizes,targets=v.pending?.targets
 if(sizes!==undefined&&(!Array.isArray(sizes)||sizes.length>4||new Set(sizes).size!==sizes.length||
    sizes.some(n=>!count(n)||n<2||n>5)||sizes.length&&(v.twinsDiscard||!v.hand.some(c=>c.k==='twins'))))return false
 if(targets!==undefined&&(!Array.isArray(targets)||!targets.length||targets.length>4||new Set(targets).size!==targets.length||
    targets.some(id=>id===v.pending!.who||!rows.some(p=>p.id===id))))return false
 return !v.pending||typeof v.pending.name==='string'&&count(v.pending.until)&&count(v.pending.n)&&Array.isArray(v.pending.cards)&&v.pending.cards.every(card)
}

// A claim restores a seat without advancing the table. Poll once before
// enabling controls if an old choice is already past its server deadline.
export function expiredOnReturn(v:View){
 if(v.spectator||v.pausedAt!=null||v.phase!=='play')return false
 const m=v.prompt
 return v.reactionUntil!=null&&v.now>=v.reactionUntil||!!m&&(
  m.passAt!=null&&v.now>=m.passAt||(!v.untimed||['block','watch','claim'].includes(m.kind))&&v.now>=m.until)
}

// Versions are durable per room, independent of decision steps, turns and
// client clocks. Only a deliberate claim may change the active seat lease.
export function acceptSnapshot(prev:View|null,next:View,claim=false){
 if(next.version==null||!Number.isSafeInteger(next.version)||next.version<1)return false
 if(!prev||prev.code!==next.code)return claim
 if(next.version<(prev.version??0)||next.step<prev.step||next.round<prev.round||
    next.me!==prev.me||!!next.spectator!==!!prev.spectator)return false
 if(next.leaseEpoch!==prev.leaseEpoch&&
    (!claim||(next.leaseEpoch??0)<=(prev.leaseEpoch??0)||next.version===prev.version))return false
 if(next.version===prev.version){
  if(next.step!==prev.step||next.botTier!==prev.botTier||next.queuedShuffle!==prev.queuedShuffle||
     next.layoutVersion!==prev.layoutVersion)return false
  for(const key of ['hand','layout','teams','chain','pending'] as const)
   if(JSON.stringify(next[key])!==JSON.stringify(prev[key]))return false
  if(JSON.stringify(next.prompt)!==JSON.stringify(prev.prompt))return false
  if(next.players?.some((p,i)=>{
   const q=prev.players?.[i]
   return !q||p.id!==q.id||p.dead!==q.dead||p.cursed!==q.cursed||p.count!==q.count||p.god!==q.god||
    p.marks?.join()!==q.marks?.join()
  }))return false
 }
 // A heartbeat, speed change or new lease can advance the version alone.
 // The deal and setup can change only on a new decision step, in either direction.
 if(next.step===prev.step){
  if(next.players?.length!==prev.players?.length||next.packs?.join()!==prev.packs?.join()||
     JSON.stringify(next.extraPuppies)!==JSON.stringify(prev.extraPuppies))return false
  for(const key of ['phase','match','round','host','first','active','focus','turn','direction','attacked','debt','reaction','reactionUntil','pausedAt','pile','discard','revive','curse','meter','combos','full','quick','untimed','deckVersion'] as const)
   if(next[key]!==prev[key])return false
 }
 return true
}
export function boundedView<T extends View>(v:T){
 return {...v,log:v.phase==='end'?v.log:v.log.slice(0,55),history:v.phase==='end'?v.history:v.history.slice(0,40),
  cues:v.cues?.slice(-8),steals:v.steals.slice(0,128)}
}
