import type {GameDatabase} from './database.ts'
import {boundEvents,checkHandIds} from './integrity.ts'
import {entities,type Entity,type Team} from './entities.ts'
import {spentTwins,twinsTargets} from './twins.ts'
import {enhancedCard,extraCards,plusEffects,validExtras,roomSchema,cards,capacity,hostGraceMs,hourMs,idleCapMs,normalizeCode,packList,paletteFor,presenceGraceMs,roomHours,type Command,type View,type SavedRoom} from './model.ts'
import {validSavedDraft,view,type Room,type Seat} from './engine.ts'
import {validPlayerId} from './profile.ts'

export type Row={version:number;code:string;data:string;stamp:string;touched:number;expires_at:number|null;checkpoint:string|null;presence:string|null;quarantined:number}
type Peer={resumeToken?:string;actionSeq?:number;epoch:number;tab:string;at:number;seq:number;hidden:boolean}
export type Presence={next:number;seats:Record<string,Peer>;sleep?:number;absent?:number}
export const expiresAt=(phase:Room['phase'],now:number)=>now+Math.min(idleCapMs,roomHours[phase]*hourMs)
export function transition(event:'delete'|'recover'|'disconnect'|'pause'|'wake'|'host'|'quarantine',now:number){
 console.info('room',JSON.stringify({event,at:now}))
}
const jobs=new Set('batDiscard claim recover block danger deal dig duel end give heck insert mix order peek request revive steal target watch wild'.split(' '))
const registered=(k:string)=>typeof k==='string'&&Object.hasOwn(cards,k)
const beforeTwins=(k:string)=>k!=='twins'&&registered(k)
// A newer deal may be stored while a build with Twins disabled is running.
// Validate the saved format here and enforce the release flag at dispatch.
const cardCheck=(r:Room)=>Number.isSafeInteger(r.deckVersion)&&r.deckVersion!>=13?registered:beforeTwins
const strings=(list:unknown)=>Array.isArray(list)&&list.every(x=>typeof x==='string')
type Job=Room['queue'][number]
function validTwinsPrompt(r:Room,j:Job){
 const picks=j.twins,needed=j.enhanced?2:1
 if(!picks||!strings(picks)||new Set(picks).size!==picks.length)return false
 if(j.type==='block'){
  // A cursed responder may be resolving a save or may already have died.
  // Live targets and hazards are checked again once all responses finish.
  const solos=new Set(entities(r).filter(p=>!('members' in p)).map(p=>p.id))
  return !!j.pass&&spentTwins(r,j)&&solos.delete(j.who)&&picks.length===needed&&
   j.aim===picks[0]&&picks.every(id=>solos.has(id))
 }
 if(j.type!=='target'||j.v!=='twins'||picks.length>=needed||j.aim!==undefined||j.ids?.length!==needed||j.as!==undefined)return false
 const eligible=twinsTargets(r,j.who,!!j.enhanced)
 if(!eligible.length||!picks.every(id=>eligible.some(p=>p.id===id)))return false
 const hand=r.players.find(p=>p.id===j.who)!.hand
 const held=j.ids.map(id=>String(Number(id))===id?hand[Number(id)]?.k:undefined)
 return held.includes('twins')&&(!j.enhanced||held.includes('plusPlus'))
}
function validPrompt(r:Room,j:Job,players:Entity[],owners:Set<string>,card:typeof registered){
 if(!jobs.has(j.type)||!owners.has(j.who)||j.to&&!owners.has(j.to)||j.aim&&!owners.has(j.aim))return false
 if(j.draft!==undefined&&!validSavedDraft(r,j))return false
 if(j.controller!==undefined){
  const owner=players.find(p=>p.id===j.who)
  if(!owner||!('members' in owner)||!owner.members.includes(j.controller))return false
 }
 if((j.k!=null&&!card(j.k))||(j.seq!=null&&(!Array.isArray(j.seq)||!j.seq.every(card)))||
   (j.until!=null&&!Number.isFinite(j.until))||(j.v!=null&&typeof j.v!=='string')||
   [j.pass,j.eligible,j.seen,j.ids].some(list=>list!=null&&!strings(list))||
   (j.auto!=null&&(typeof j.auto!=='object'||!Object.values(j.auto).every(Number.isFinite))))return false
 if(r.teams||j.k==='twins'){
  for(const ids of [j.pass,j.eligible,j.seen,Object.keys(j.auto??{})])if(ids?.some(id=>!owners.has(id)))return false
 }
 if(j.cloneOK!=null&&typeof j.cloneOK!=='boolean')return false
 if(j.enhanced!=null&&typeof j.enhanced!=='boolean')return false
 if(j.k==='twins')return validTwinsPrompt(r,j)
 if(j.twins!==undefined||j.type==='target'&&j.v==='twins')return false
 if(j.enhanced&&(!j.k||!plusEffects[j.k]||j.type==='block'&&enhancedCard(j.seq??[])!==j.k))return false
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
 'id','members','activeMember','rotationIndex','botSince','hand','layout','layoutVersion','protection',
 'dead','cause','outTurn','cursed','curseUntilDraw','barking','extraBarking','hipBat','claim','inheritedClaims'
] satisfies (keyof Team)[])
function validSharedHand(t:Team,card:typeof registered){
 if(!Array.isArray(t.hand)||!t.hand.every(c=>typeof c.id==='string'&&c.id&&card(c.k)&&(c.mark===undefined||typeof c.mark==='boolean'))||
   !Array.isArray(t.protection)||!t.protection.every(card)||!strings(t.layout)||
   !Number.isSafeInteger(t.layoutVersion)||t.layoutVersion<0)return false
 // An empty layout uses physical hand order. Otherwise require a permutation.
 const held=new Set(t.hand.map(c=>c.id))
 return !t.layout.length||t.layout.length===t.hand.length&&t.layout.every(id=>held.delete(id))
}
function validTeams(r:Room,seats:Set<string>,card:typeof registered){
 const teams=r.teams
 if(!Array.isArray(teams)||!teams.length||teams.length*2>seats.size||r.phase==='lobby'||!r.match)return false
 const remaining=new Set(seats),ids=new Set<string>()
 for(const t of teams){
  if(Object.keys(t).some(key=>!teamFields.has(key))||typeof t.id!=='string'||!t.id||seats.has(t.id)||ids.has(t.id)||!Array.isArray(t.members)||
    t.members.length<2||t.members.length>5||!t.members.every(id=>remaining.delete(id))||
    !t.members.includes(t.activeMember)||!Number.isSafeInteger(t.rotationIndex)||
    t.rotationIndex<0||t.rotationIndex>=t.members.length||t.botSince!==undefined&&!Number.isFinite(t.botSince))return false
  ids.add(t.id)
  if(!validSharedHand(t,card)||typeof t.dead!=='boolean'||t.cause!==null&&!card(t.cause)||
    [t.cursed,t.curseUntilDraw,t.barking,t.extraBarking].some(x=>x!==undefined&&typeof x!=='boolean')||
    t.extraBarking&&!t.barking||
    t.outTurn!==undefined&&(!Number.isSafeInteger(t.outTurn)||t.outTurn<0))return false
 }
 // Empty seat defaults must never turn into a second hand or status store.
 return r.players.every(p=>!('members' in p)&&!('protection' in p)&&!('inheritedClaims' in p)&&!('extraBarking' in p)&&(remaining.has(p.id)||
  !p.hand.length&&p.dead===false&&p.cause===null&&
  [p.layout,p.tower,p.claim,p.cursed,p.curseUntilDraw,p.barking,p.hipBat,p.outTurn].every(x=>x===undefined)))
}
function validOwnership(r:Room){
 const card=cardCheck(r)
 const seats=new Set(r.players.map(p=>p.id))
 if(seats.size!==r.players.length||new Set(r.players.map(p=>p.guest)).size!==r.players.length||
   !seats.has(r.host)||!r.players.some(p=>p.id===r.host&&!p.bot&&!p.away))return false
 if(r.teams!==undefined&&!validTeams(r,seats,card))return false
 if(r.teamTurnAt!==undefined&&(!Number.isFinite(r.teamTurnAt)||r.teamTurnAt>r.time||
    !r.teams?.some(t=>t.id===r.active)))return false
 const players=entities(r)
 const owners=r.teams?new Set(players.map(p=>p.id)):seats
 if((r.retiredBoom!==undefined||r.teams&&(r.deckVersion??0)>=13)&&r.retiredBoom!==seats.size-owners.size)return false
 if((r.deckVersion??0)>=13&&r.phase!=='lobby'){
  // The starting roster fixes supply. Neither a merger nor a refill can
  // create a new copy. Quick Game and Tower never set Extra Puppies aside.
  const extras=r.extraPuppies
  const dealt=extras?.enabled&&!extras.excluded.includes('twins')?extraCards.twins.copies(seats.size):0
  const spent=r.discard.filter(k=>k==='twins').length
  const held=players.reduce((n,p)=>n+p.hand.filter(c=>c.k==='twins').length,0)
  if(r.choices.includes('twins')!==!!dealt||spent+held+r.deck.filter(k=>k==='twins').length!==dealt||
    r.stash?.includes('twins')||r.teams?.some(t=>t.protection.includes('twins'))||
    spent<(r.teams?.length??0)+r.queue.filter(j=>j.type==='block'&&j.k==='twins').length)return false
 }
 if(r.phase==='play'&&!owners.has(r.active))return false
 const validClaim=(c:NonNullable<Seat['claim']>)=>owners.has(c.by)&&card(c.card)&&(c.remaining==null||[1,2].includes(c.remaining))
 if(!players.every(p=>p.cause!=='twins'&&(p.hipBat==null||!p.dead&&Number.isSafeInteger(p.hipBat)&&p.hipBat>0)&&
   (!p.claim||validClaim(p.claim))))return false
 if(!r.queue.every(j=>validPrompt(r,j,players,owners,card))||
   (r.shuffles&&!r.shuffles.every(q=>owners.has(q.who)&&typeof q.cardId==='string'&&
    (q.controller===undefined||r.teams?.some(t=>t.id===q.who&&t.members.includes(q.controller!)))&&
    (q.plusId==null||typeof q.plusId==='string'&&!!q.plusId&&!!plusEffects[q.kind??'now']))))return false
 if(r.teams){
  for(const t of r.teams){
   if(t.inheritedClaims===undefined)continue
   const members=new Set(t.members)
   if(t.claim||!Array.isArray(t.inheritedClaims)||!t.inheritedClaims.length||
     !t.inheritedClaims.every(c=>members.delete(c.target)&&validClaim(c)))return false
  }
  // A merge can preserve one reservation per original member. A card ID
  // can belong to only one reservation, including a queued Plus Plus.
  const requests=r.shuffles??[],queued=new Set<string>(),reserved=new Set<string>()
  for(const q of requests){
   const controller=q.controller??q.who
   if(queued.has(controller)||q.target!==undefined&&!owners.has(q.target)||
     !q.controller&&requests.some(other=>other.who===q.who&&other.controller!==undefined))return false
   queued.add(controller)
   for(const id of [q.cardId,q.plusId]){
    if(id===undefined)continue
    if(!id||reserved.has(id)||players.some(p=>p.id!==q.who&&p.hand.some(c=>c.id===id)))return false
    reserved.add(id)
   }
  }
 }
 return true
}
export function serializeRoom(r:Room){
 if(((r.deckVersion??0)>=13||r.teams!==undefined||r.retiredBoom!==undefined||r.queue.some(j=>j.k==='twins'||j.twins!==undefined))&&
   !validOwnership(r))throw Error('Invalid team ownership')
 if(r.teams!==undefined){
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
  const card=cardCheck(r)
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
