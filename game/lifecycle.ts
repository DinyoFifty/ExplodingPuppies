import type {GameDatabase} from './database.ts'
import {boundEvents,checkHandIds} from './integrity.ts'
import {entities,type Entity,type Team} from './entities.ts'
import {enhancedCard,plusEffects,validExtras,roomSchema,cards,capacity,hostGraceMs,hourMs,idleCapMs,normalizeCode,packList,paletteFor,presenceGraceMs,roomHours,type Command,type View,type SavedRoom} from './model.ts'
import {view,type Room,type Seat} from './engine.ts'
import {validPlayerId} from './profile.ts'

export type Row={version:number;code:string;data:string;stamp:string;touched:number;expires_at:number|null;checkpoint:string|null;presence:string|null;quarantined:number}
type Peer={resumeToken?:string;actionSeq?:number;epoch:number;tab:string;at:number;seq:number;hidden:boolean}
export type Presence={next:number;seats:Record<string,Peer>;sleep?:number;absent?:number}
export const expiresAt=(phase:Room['phase'],now:number)=>now+Math.min(idleCapMs,roomHours[phase]*hourMs)
export function transition(event:'delete'|'recover'|'disconnect'|'pause'|'wake'|'host'|'quarantine',now:number){
 console.info('room',JSON.stringify({event,at:now}))
}
const jobs=new Set('batDiscard claim recover block danger deal dig duel end give heck insert mix order peek request revive steal target watch wild'.split(' '))
const card=(k:string)=>typeof k==='string'&&Object.hasOwn(cards,k)
const strings=(list:unknown)=>Array.isArray(list)&&list.every(x=>typeof x==='string')
function validPrompt(j:Room['queue'][number],players:Entity[],owners:Set<string>){
 if(!jobs.has(j.type)||!owners.has(j.who)||j.to&&!owners.has(j.to)||j.aim&&!owners.has(j.aim))return false
 if(j.controller!==undefined){
  const owner=players.find(p=>p.id===j.who)
  if(!owner||!('members' in owner)||!owner.members.includes(j.controller))return false
 }
 if((j.k!=null&&!card(j.k))||(j.seq!=null&&(!Array.isArray(j.seq)||!j.seq.every(card)))||
   (j.until!=null&&!Number.isFinite(j.until))||(j.v!=null&&typeof j.v!=='string')||
   [j.pass,j.eligible,j.seen,j.ids].some(list=>list!=null&&!strings(list))||
   (j.auto!=null&&(typeof j.auto!=='object'||!Object.values(j.auto).every(Number.isFinite))))return false
 if(j.enhanced!=null&&(typeof j.enhanced!=='boolean'||j.enhanced&&(!j.k||!plusEffects[j.k]||
   j.type==='block'&&enhancedCard(j.seq??[])!==j.k)))return false
 if(j.cloneOK!=null&&typeof j.cloneOK!=='boolean')return false
 switch(j.type){
  case 'claim':return !!j.pass&&(j.k==='defuse'||j.k==='zombie')
  case 'batDiscard':return j.k==='hipBat'
  case 'recover':return j.k==='archaeology'
  case 'block':case 'watch':return !!j.pass
  case 'peek':case 'order':return !!j.k&&!!j.seq&&(j.type!=='peek'||j.k!=='share'||!!j.to)
  case 'wild':return !!j.ids
  case 'request':case 'deal':case 'duel':return !!j.to
  case 'steal':{
   const target=players.find(p=>p.id===j.to)
   return !!target&&!!j.ids&&j.ids.every(id=>!!target.hand[Number(id)])
  }
  case 'give':return !!j.k&&(j.k!=='feed'||!!j.to)
  case 'insert':case 'danger':return !!j.k
  default:return true
 }
}
// No guest credentials, profiles, connection leases or personal statistics
// belong in a team's saved state.
const teamFields=new Set<string>([
 'id','members','activeMember','rotationIndex','hand','layout','layoutVersion','protection',
 'dead','cause','outTurn','cursed','curseUntilDraw','barking','hipBat','claim'
] satisfies (keyof Team)[])
function validSharedHand(t:Team){
 if(!Array.isArray(t.hand)||!t.hand.every(c=>typeof c.id==='string'&&c.id&&card(c.k)&&(c.mark===undefined||typeof c.mark==='boolean'))||
   !Array.isArray(t.protection)||!t.protection.every(card)||!strings(t.layout)||
   !Number.isSafeInteger(t.layoutVersion)||t.layoutVersion<0)return false
 // An empty layout uses physical hand order. Otherwise require a permutation.
 const held=new Set(t.hand.map(c=>c.id))
 return !t.layout.length||t.layout.length===t.hand.length&&t.layout.every(id=>held.delete(id))
}
function validTeams(r:Room,seats:Set<string>){
 const teams=r.teams
 if(!Array.isArray(teams)||!teams.length||teams.length*2>seats.size||r.phase==='lobby'||!r.match)return false
 const remaining=new Set(seats),ids=new Set<string>()
 for(const t of teams){
  if(Object.keys(t).some(key=>!teamFields.has(key))||typeof t.id!=='string'||!t.id||seats.has(t.id)||ids.has(t.id)||!Array.isArray(t.members)||
    ![2,3].includes(t.members.length)||!t.members.every(id=>remaining.delete(id))||
    !t.members.includes(t.activeMember)||!Number.isSafeInteger(t.rotationIndex)||
    t.rotationIndex<0||t.rotationIndex>=t.members.length)return false
  ids.add(t.id)
  if(!validSharedHand(t)||typeof t.dead!=='boolean'||t.cause!==null&&!card(t.cause)||
    [t.cursed,t.curseUntilDraw,t.barking].some(x=>x!==undefined&&typeof x!=='boolean')||
    t.outTurn!==undefined&&(!Number.isSafeInteger(t.outTurn)||t.outTurn<0))return false
 }
 // Empty seat defaults must never turn into a second hand or status store.
 return r.players.every(p=>!('members' in p)&&!('protection' in p)&&(remaining.has(p.id)||
  !p.hand.length&&p.dead===false&&p.cause===null&&
  [p.layout,p.tower,p.claim,p.cursed,p.curseUntilDraw,p.barking,p.hipBat,p.outTurn].every(x=>x===undefined)))
}
function validOwnership(r:Room){
 const seats=new Set(r.players.map(p=>p.id))
 if(seats.size!==r.players.length||new Set(r.players.map(p=>p.guest)).size!==r.players.length||
   !seats.has(r.host)||!r.players.some(p=>p.id===r.host&&!p.bot&&!p.away))return false
 if(r.teams!==undefined&&!validTeams(r,seats))return false
 const players=entities(r)
 const owners=r.teams?new Set(players.map(p=>p.id)):seats
 if(r.phase==='play'&&!owners.has(r.active))return false
 if(!players.every(p=>(p.hipBat==null||!p.dead&&Number.isSafeInteger(p.hipBat)&&p.hipBat>0)&&
   (!p.claim||owners.has(p.claim.by)&&card(p.claim.card)&&(p.claim.remaining==null||[1,2].includes(p.claim.remaining)))))return false
 if(!r.queue.every(j=>validPrompt(j,players,owners))||
   (r.shuffles&&!r.shuffles.every(q=>owners.has(q.who)&&typeof q.cardId==='string'&&
    (q.plusId==null||typeof q.plusId==='string'&&!!q.plusId&&!!plusEffects[q.kind??'now']))))return false
 if(r.teams){
  for(const j of r.queue){
   for(const ids of [j.pass,j.eligible,j.seen,Object.keys(j.auto??{})])if(ids?.some(id=>!owners.has(id)))return false
  }
  // Only one queued play per entity. Stale IDs may expire in drain, but
  // an ID still held by another entity must never authorize a queued play.
  const queued=new Set<string>()
  for(const q of r.shuffles??[]){
   if(queued.has(q.who)||q.target!==undefined&&!owners.has(q.target)||
     players.some(p=>p.id!==q.who&&p.hand.some(c=>c.id===q.cardId||q.plusId!==undefined&&c.id===q.plusId)))return false
   queued.add(q.who)
  }
 }
 return true
}
export function serializeRoom(r:Room){
 if(r.teams!==undefined){
  if(!validOwnership(r))throw Error('Invalid team ownership')
  // JSON would silently duplicate aliased piles, including face-only cards
  // that have no hand IDs to check.
  const piles=r.teams.flatMap(t=>[t.hand,t.layout,t.protection])
  if(r.stash)piles.push(r.stash)
  if(new Set(piles).size!==piles.length)throw Error('Shared team storage')
  checkHandIds(r)
 }
 return JSON.stringify(r)
}
function decode(value:string|null,code:string){
 if(!value)return
 try{
  const r=JSON.parse(value) as Room
  if(r.schemaVersion==null||r.schemaVersion===0){
   r.schemaVersion=roomSchema
   r.palette??=paletteFor(code)
   r.queue??=[]
  }
  if(r.schemaVersion!==roomSchema||!validExtras(r.extraPuppies))return
  if(normalizeCode(r.code)!==code||!Object.hasOwn(roomHours,r.phase)||!Number.isSafeInteger(r.step)||
    ![r.turn,r.round,r.debt,r.serial].every(Number.isSafeInteger)||!['lagoon','indigo','forest'].includes(r.palette??'lagoon')||
    (r.leaseCounter!=null&&!Number.isSafeInteger(r.leaseCounter))||(r.pausedAt!=null&&!Number.isFinite(r.pausedAt))||
    !Number.isFinite(r.time)||typeof r.match!=='string'||!Array.isArray(r.players)||!r.players.length||r.players.length>capacity()||
    ![r.queue,r.deck,r.discard,r.packs,r.choices,r.log].every(Array.isArray))return
  for(const [indices,pile] of [[r.exposed,r.deck],[r.archaeologyClones,r.discard]] as const){
   if(indices!=null&&(!Array.isArray(indices)||indices.length>pile.length||new Set(indices).size!==indices.length||
     indices.some(i=>!Number.isSafeInteger(i)||i<0||i>=pile.length)))return
  }
  if(r.archaeologyClones?.some(i=>r.discard[i]!=='clone')||r.exposed?.some(i=>['up','implode'].includes(r.deck[i])))return
  if(r.queue.length>64||(r.shuffles?.length??0)>capacity())return
  if(!r.players.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&typeof p.guest==='string'&&typeof p.bot==='boolean'&&
    Array.isArray(p.hand)&&p.hand.every(c=>card(c.k))&&(!p.layout||strings(p.layout)))||!validOwnership(r)||!r.packs.every(p=>packList.includes(p))||
    !r.deck.every(card)||!r.discard.every(card)||!r.choices.every(card)||(r.stash&&!r.stash.every(card))||
    !r.log.every(n=>typeof n.text==='string'&&(!n.key||card(n.key))&&(n.revealUntil==null||Number.isFinite(n.revealUntil)))||
    (r.chain&&!r.chain.every(l=>Number.isFinite(l.remaining)&&Number.isFinite(l.added)&&(!l.k||card(l.k))))||
    (r.cues&&!r.cues.every(c=>Number.isFinite(c.seq)&&(!c.k||card(c.k))))||
    (r.steals&&!r.steals.every(s=>card(s.card)))||
    (r.invites&&!r.invites.every(p=>typeof p.guest==='string'))||
    (r.known&&!Object.values(r.known).every(map=>Object.values(map).every(card)))||
    (r.study&&(!r.study.waits||!r.study.out||!Object.values(r.study.users).every(u=>u.held.every(card)&&u.played.every(card)))))return
  checkHandIds(r)
  boundEvents(r)
  r.code=code
  r.palette??=paletteFor(code)
  return r
 }catch{return}
}
export function snapshot(row:Row){
 const primary=decode(row.data,row.code)
 return {room:primary??decode(row.checkpoint,row.code),recovered:!primary}
}
// Only public seat metadata crosses from a room to the player directory.
export function directorySeats(row:Row|undefined){
 const seats:{guest:string;summary:SavedRoom}[]=[]
 const room=row&&!row.quarantined?snapshot(row).room:null
 if(room&&row){
  const state=presence(row)
  const {phase,turn,round,pausedAt,players}=room
  for(const p of players)if(!p.bot&&!p.away&&!p.removed)seats.push({guest:p.guest,summary:{
   code:row.code,phase,turn,round,pausedAt,total:players.length,name:p.name,dog:p.dog,
   leaseEpoch:state.seats[p.id]?.epoch,sleeping:state.sleep!=null
  }})
 }
 return seats
}
export async function quarantine(db:GameDatabase,row:Row,now:number){
 const out=await db.prepare('UPDATE rooms SET quarantined=1 WHERE code=? AND stamp=? AND quarantined=0').bind(row.code,row.stamp).run()
 if(out.meta.changes)transition('quarantine',now)
 return !!out.meta.changes
}
export function presence(row?:Row):Presence{
 if(!row?.presence)return {next:0,seats:{}}
 try{
  const p=JSON.parse(row.presence) as Presence
  if(Number.isSafeInteger(p.next)&&p.seats&&!Array.isArray(p.seats)&&typeof p.seats==='object'&&
    (p.sleep==null||Number.isFinite(p.sleep))&&(p.absent==null||Number.isFinite(p.absent))&&
    Object.values(p.seats).every(s=>Number.isSafeInteger(s.epoch)&&Number.isFinite(s.at)&&
      (s.resumeToken==null||validPlayerId(s.resumeToken))&&
      (s.actionSeq==null||Number.isSafeInteger(s.actionSeq))&&Number.isSafeInteger(s.seq)&&typeof s.tab==='string'&&typeof s.hidden==='boolean'))return p
 }catch{}
 // Keep a valid game even if transport metadata was damaged. Require a
 // fresh lease and freeze timers until the next successful rebind.
 return {next:row.touched,seats:{},sleep:row.touched}
}
const online=(peer:Peer|undefined,now:number)=>!!peer&&!peer.hidden&&now-peer.at<presenceGraceMs
export const connected=(p:Presence,s:Seat,now:number)=>!s.bot&&!s.away&&online(p.seats[s.id],now)
export const sleeping=(p:Presence,at:number,now:number)=>p.sleep!=null||now-at>=presenceGraceMs
export function ownsLease(peer:Peer|undefined,c:Command){
 if(!peer?.tab)return !c.tabId||c.action==='join'||c.action==='rejoin'
 if(c.action==='forget'&&!c.tabId)return peer.epoch===c.leaseEpoch
 if(!validPlayerId(c.tabId))return false
 if((c.action==='join'||c.action==='rejoin')&&c.leaseEpoch==null)return true
 return c.tabId===peer.tab&&c.leaseEpoch===peer.epoch
}
export function touch(r:Room,p:Presence,s:Seat,c:Command,now:number){
 // Keep the high-water mark in the checkpoint as well. A damaged presence
 // record must never cause a lower or duplicate lease on a fresh claim.
 p.next=Math.max(p.next,r.leaseCounter??0)
 const tab=c.tabId??''
 const old=p.seats[s.id]
 const epoch=old?.tab===tab?old.epoch:(tab?Math.max(now,p.next+1):0)
 p.next=Math.max(p.next,epoch)
 if(p.next)r.leaseCounter=p.next
 const hidden=['disconnect','pause','save'].includes(c.action)
 // This private capability lives only in the room's presence record. Keep it
 // stable across retries and tab transfers. Never put it in a public Seat.
 const enroll=tab&&c.reclaim&&['create','join','rejoin','view'].includes(c.action)
 p.seats[s.id]={tab,epoch,at:now,seq:c.visibilitySeq??0,hidden,
  resumeToken:r.phase==='end'?undefined:old?.resumeToken??(enroll?crypto.randomUUID():undefined),
  actionSeq:old?.epoch===epoch?old.actionSeq:undefined}
}
// Only count continuous time with a live alternative host. A room-wide
// outage never transfers ownership on the first returning poll.
export function updateHost(r:Room,p:Presence,now:number,waking:boolean){
 const active=r.players.filter(s=>connected(p,s,now))
 if(!active.length){
  p.sleep??=now
  delete p.absent
  return false
 }
 delete p.sleep
 if(active.some(s=>s.id===r.host)){delete p.absent;return false}
 if(waking||p.absent==null)p.absent=now
 if(now-p.absent<hostGraceMs)return false
 r.host=active[0].id
 delete p.absent
 return true
}
export function playerView(r:Room,guest:string|null,p:Presence,now:number,version:number,issue=false):View{
 const v=view(r,guest,now)
 v.version=version
 v.leaseEpoch=p.seats[v.me]?.epoch
 if(issue&&guest!==null&&r.phase!=='end')v.resumeToken=p.seats[v.me]?.resumeToken
 v.sleeping=p.sleep!=null
 for(const [i,s] of r.players.entries())if(!s.bot)v.players[i].connected=connected(p,s,now)
 return v
}
