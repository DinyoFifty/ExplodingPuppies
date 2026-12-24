import type {GameDatabase} from './database.ts'
import {assertInventory,boundEvents,checkHandIds,invariantFailure,StateInvariantError} from './integrity.ts'
import {entities,type Entity,type Team} from './entities.ts'
import {hazardBalance,promoteClaim,spentTwins,twinsStack,twinsTargets} from './twins.ts'
import {boostCount,enhancedCard,godBoostEnabled,isQueuedAction,specialPair,extraCards,plusEffects,validExtras,roomSchema,cards,capacity,hostGraceMs,hourMs,idleCapMs,normalizeCode,packList,paletteFor,presenceGraceMs,roomHours,type Key,type Command,type View,type SavedRoom} from './model.ts'
import {validSavedDraft,view,type Room,type Seat} from './engine.ts'
import {validPlayerId} from './profile.ts'

export type Row={version:number;code:string;data:string;stamp:string;touched:number;expires_at:number|null;checkpoint:string|null;presence:string|null;quarantined:number}
type Peer={ordered?:boolean;resumeToken?:string;actionSeq?:number;epoch:number;tab:string;at:number;seq:number;hidden:boolean}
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
function reservedStack(p:Entity,j:Job,count=boostCount(j)+1){
 const keys:Key[]=[]
 if(!j.ids||j.ids.length!==count||new Set(j.ids).size!==j.ids.length||j.as!==undefined)return
 for(const id of j.ids){
  const slot=Number(id),held=p.hand[slot]
  if(!held||String(slot)!==id)return
  keys.push(held.k)
 }
 return keys
}
function validStealPair(r:Room,j:Job,players:Entity[]){
 const seq=j.seq,at=j.discardAt
 if(r.combos!==true||j.k!==undefined||j.as!==undefined||j.enhanced||!seq)return false
 const base=specialPair(seq)
 if(!base||seq[0]!==base||base==='plusPlus'&&!godBoostEnabled(r))return false
 if(j.type==='block')return !!j.pass&&!!j.aim&&j.aim!==j.who&&j.ids===undefined&&
   at!==undefined&&Number.isSafeInteger(at)&&at>=0&&seq.every((k,i)=>r.discard[at+i]===k)
 const held=reservedStack(players.find(p=>p.id===j.who)!,j,2)
 return j.v==='two'&&j.aim===undefined&&at===undefined&&!!held&&specialPair(held)===base&&
   held.includes('clone')===seq.includes('clone')
}
function validTwinsPrompt(r:Room,j:Job){
 const picks=j.twins,boosts=boostCount(j),size=j.teamSize??boosts+2
 if(!picks||!strings(picks)||new Set(picks).size!==picks.length||
   j.boosts!==undefined&&j.teamSize===undefined)return false
 if(j.type==='block'){
  // A cursed responder may be resolving a save or may already have died.
  // Live targets and hazards are checked again once all responses finish.
  const solos=new Set(entities(r).filter(p=>!('members' in p)).map(p=>p.id))
  return !!j.pass&&spentTwins(r,j)&&solos.delete(j.who)&&picks.length===size-1&&
   j.aim===picks[0]&&picks.every(id=>solos.has(id))
 }
 if(j.type!=='target'||j.v!=='twins'||picks.length>=size-1||j.aim!==undefined)return false
 const eligible=twinsTargets(r,j.who,boosts,size)
 if(!eligible.length||!picks.every(id=>eligible.some(p=>p.id===id)))return false
 const held=reservedStack(r.players.find(p=>p.id===j.who)!,j)
 return !!held&&twinsStack(r,held,boosts)&&(!j.seq||
  (boosts?j.seq.includes('god')===held.includes('god'):twinsStack(r,j.seq,0)))
}
// Only declarations contain the stack itself. Later jobs may carry fewer
// boosts after a partial Tower payment, or use seq for a private preview.
function validBoost(r:Room,j:Job,players:Entity[]){
 const boosts=boostCount(j),seq=j.seq
 if(j.enhanced!==undefined&&typeof j.enhanced!=='boolean'||j.boosts===null||
   !Number.isSafeInteger(boosts)||boosts<0||boosts>3||!!j.enhanced!==(boosts>0))return false
 if(j.plusUsed!==undefined){
  if(j.type!=='recover'||!boosts||!Number.isSafeInteger(j.plusUsed)||
    j.plusUsed<boosts-1||j.plusUsed>Math.min(2,boosts))return false
 }else if(j.type==='recover'&&j.boosts)return false
 const declaration=j.type==='block'||j.type==='target'
 // Unboosted Plus Plus declarations are checked as steal pairs below.
 if(!boosts)return !declaration||!seq||!(seq.length>1&&seq[0]==='god'&&j.k!=='god')
 const allowGod=godBoostEnabled(r)
 if(!allowGod&&(boosts>1||j.plusUsed===0||(r.deckVersion??0)>=13)||!j.k||j.k!=='twins'&&!plusEffects[j.k])return false
 if(!declaration||j.k==='twins'&&j.type==='target'&&!seq)return true
 if(!seq||seq.length!==boosts+1||seq.at(-1)!==j.k||enhancedCard(seq,allowGod)!==j.k||
   seq.includes('god')&&seq.at(-2)!=='god')return false
 if(j.type==='block'||j.k==='twins')return true
 const keys=reservedStack(players.find(p=>p.id===j.who)!,j)
 return !!keys&&enhancedCard(keys,allowGod)===j.k&&keys.includes('god')===seq.includes('god')
}
function validPrompt(r:Room,j:Job,players:Entity[],owners:Set<string>,card:typeof registered){
 if(!jobs.has(j.type)||!owners.has(j.who)||j.to&&!owners.has(j.to)||j.aim&&!owners.has(j.aim))return false
 if(j.playedBy!==undefined&&(!['block','watch','claim'].includes(j.type)||!r.teams?.some(t=>t.id===j.who&&t.members.includes(j.playedBy!))))return false
 if(j.fromMember!==undefined){
  const source=j.type==='duel'||j.type==='peek'&&j.k==='share'||j.type==='danger'&&j.k==='boom'||j.type==='insert'&&j.k==='up'
  if(!source||!r.teams?.some(t=>t.id===j.to&&t.members.includes(j.fromMember!)))return false
 }
 if(j.nopeBy!==undefined&&(j.type!=='block'||!j.n||!r.teams?.some(t=>t.id===j.to&&t.members.includes(j.nopeBy!))))return false
 if(j.controller!==undefined){
  const owner=players.find(p=>p.id===j.who)
  if(!owner||!('members' in owner)||!owner.members.includes(j.controller))return false
 }
 if(j.draft!==undefined&&!validSavedDraft(r,j))return false
 if((j.k!=null&&!card(j.k))||(j.seq!=null&&(!Array.isArray(j.seq)||!j.seq.every(card)))||
   (j.until!=null&&!Number.isFinite(j.until))||(j.v!=null&&typeof j.v!=='string')||
   [j.pass,j.eligible,j.seen,j.ids].some(list=>list!=null&&!strings(list))||
   (j.auto!=null&&(typeof j.auto!=='object'||!Object.values(j.auto).every(Number.isFinite))))return false
 for(const ids of [j.pass,j.eligible,j.seen,Object.keys(j.auto??{})])if(ids?.some(id=>!owners.has(id)))return false
 if(j.cloneOK!=null&&typeof j.cloneOK!=='boolean')return false
 if(j.teamSize!==undefined&&!Number.isSafeInteger(j.teamSize)||!validBoost(r,j,players))return false
 if(j.k==='twins')return validTwinsPrompt(r,j)
 if(j.twins!==undefined||j.teamSize!==undefined||j.type==='target'&&j.v==='twins')return false
 if((j.type==='block'||j.type==='target')&&
   (j.seq?.includes('twins')||!j.enhanced&&j.seq?.includes('plusPlus')||
    j.k===undefined&&(j.type==='block'||j.ids)))return validStealPair(r,j,players)
 switch(j.type){
  case 'claim':return !!j.pass&&(j.k==='defuse'||j.k==='zombie')
  case 'batDiscard':return j.k==='hipBat'
  case 'recover':return j.k==='archaeology'
  case 'block':case 'watch':return !!j.pass
  // Even before the first preview, a restored reveal must still describe
  // this pile. Never let an old arrangement reorder a different set of cards.
  case 'peek':case 'order':return !!j.k&&!!j.seq&&j.seq.length<=8&&(j.type!=='peek'||j.k!=='share'||!!j.to)&&
   (!r.teams&&(r.deckVersion??0)<13||j.seq.length>0&&j.seq.every((k,i)=>k===r.deck[i]))
  case 'wild':return !!j.ids
  case 'request':case 'deal':case 'duel':return !!j.to
  case 'steal':{
   const target=players.find(p=>p.id===j.to)
   if(!target||!j.ids)return false
   // Legacy offers could contain a subset of the target's hand.
   if((r.deckVersion??0)>=13){
    const slots=new Set(target.hand.map((_,i)=>String(i)))
    return j.ids.length===slots.size&&j.ids.every(id=>slots.delete(id))
   }
   return j.ids.every(id=>!!target.hand[Number(id)])
  }
  case 'give':return !!j.k&&(j.k!=='feed'&&j.k!=='favor'||!!j.to&&j.to!==j.who)
  case 'insert':return j.k==='up'||j.k==='boom'||j.k==='bark'||j.k==='implode'
  case 'danger':return j.k==='boom'||j.k==='bark'||j.k==='devil'
  default:return true
 }
}
// No guest credentials, profiles, connection leases or personal statistics
// belong in a team's saved state.
const teamFields=new Set<string>([
 'id','members','activeMember','rotationIndex','botSince','hand','layout','layoutVersion','protection',
 'dead','cause','outTurn','placement','cursed','curseUntilDraw','barking','extraBarking','hipBat','claim','inheritedClaims'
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
  [p.layout,p.tower,p.claim,p.cursed,p.curseUntilDraw,p.barking,p.hipBat,p.outTurn,p.placement].every(x=>x===undefined)))
}
function validReservations(r:Room,players:Entity[],owners:Set<string>){
 // A merge can preserve one reservation per original member. A card ID
 // can belong to only one reservation, including every queued modifier.
 const requests=r.shuffles??[],queued=new Set<string>(),reserved=new Set<string>()
 for(const q of requests){
  const controller=q.controller??q.who,base=q.kind??'now',owner=players.find(p=>p.id===q.who)
  if(!owner||!isQueuedAction(base)||typeof q.cardId!=='string'||!q.cardId||queued.has(controller)||
    q.target!==undefined&&!owners.has(q.target)||
    q.controller!==undefined&&(!('members' in owner)||!owner.members.includes(q.controller))||
    !q.controller&&requests.some(other=>other.who===q.who&&other.controller!==undefined))return false
  queued.add(controller)
  if((r.deckVersion??0)>=13&&!owner.hand.some(c=>c.id===q.cardId&&c.k===base))return false
  if(q.plusId!==undefined&&(q.plusIds!==undefined||typeof q.plusId!=='string'||!q.plusId||!plusEffects[base]))return false
  if(q.plusIds!==undefined&&(!strings(q.plusIds)||!q.plusIds.length||q.plusIds.length>3||!godBoostEnabled(r)))return false
  const ids=[...(q.plusIds??(q.plusId?[q.plusId]:[])),q.cardId]
  if(ids.length>1){
   const keys=ids.map(id=>owner.hand.find(c=>c.id===id)?.k)
   if(keys.at(-1)!==base||!keys.every((k):k is Key=>!!k)||enhancedCard(keys,!!q.plusIds)!==base)return false
  }
  for(const id of ids){
   if(reserved.has(id)||players.some(p=>p!==owner&&p.hand.some(c=>c.id===id)))return false
   reserved.add(id)
  }
 }
 return true
}
function validPlacements(r:Room,players:Entity[]){
 const final=!!r.teams&&r.phase==='end'&&!!r.winner
 if(final&&!players.some(p=>p.id===r.winner&&!p.dead))return false
 const assigned=new Set<number>()
 for(const p of players){
  const rank=p.placement
  if(rank===undefined)continue // Older saves predate recorded placement.
  // During play a revival can repeat an elimination rank and a later
  // merger can reduce the number of remaining positions.
  if(r.phase==='lobby'||!Number.isSafeInteger(rank)||rank>(final?players.length:r.players.length))return false
  if(p.dead?rank<2:!final||p.id!==r.winner||rank!==1)return false
  if(final&&assigned.has(rank))return false
  if(final)assigned.add(rank)
 }
 return !assigned.size||assigned.size===players.length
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
 if(!validPlacements(r,players))return false
 const owners=r.teams?new Set(players.map(p=>p.id)):seats
 if((r.retiredBoom!==undefined||r.teams&&(r.deckVersion??0)>=13)&&r.retiredBoom!==seats.size-owners.size)return false
 if((r.deckVersion??0)>=13&&r.phase!=='lobby'){
  // The starting roster fixes supply. Neither a merger nor a refill can
  // create a new copy. Quick Game and Tower never set Extra Puppies aside.
  const extras=r.extraPuppies
  const dealt=extras?.enabled&&!extras.excluded.includes('twins')?extraCards.twins.copies(seats.size):0
  const spent=r.discard.filter(k=>k==='twins').length
  const held=players.reduce((n,p)=>n+p.hand.filter(c=>c.k==='twins').length,0)
  const gods=players.reduce((n,p)=>n+p.hand.filter(c=>c.k==='god').length,r.deck.filter(k=>k==='god').length)
  if(r.deck.includes('devil')||r.discard.includes('devil')||r.stash?.includes('devil')||
    players.some(p=>p.hand.some(c=>c.k==='devil'))||r.teams?.some(t=>t.protection.includes('devil')))return false
  if(gods>1||r.discard.includes('god')||r.stash?.includes('god')||r.teams?.some(t=>t.protection.includes('god'))||
    gods&&r.queue.some(j=>j.type==='block'&&j.enhanced&&j.seq?.includes('god')))return false
  const committed=r.queue.reduce((n,j)=>j.type==='block'?n+(j.seq?.filter(k=>k==='twins').length??0):n,0)
  if(r.choices.includes('twins')!==!!dealt||spent+held+r.deck.filter(k=>k==='twins').length!==dealt||
    r.stash?.includes('twins')||r.teams?.some(t=>t.protection.includes('twins'))||
    spent<(r.teams?.length??0)+committed)return false
 }
 if(r.phase==='play'&&!owners.has(r.active))return false
 const validClaim=(c:NonNullable<Seat['claim']>)=>owners.has(c.by)&&card(c.card)&&
  (c.remaining===undefined||[1,2,3,4].includes(c.remaining))&&
  (c.playedAt===undefined||Number.isSafeInteger(c.playedAt)&&c.playedAt>=0)
 if(!players.every(p=>p.cause!=='twins'&&(p.hipBat==null||!p.dead&&Number.isSafeInteger(p.hipBat)&&p.hipBat>0)&&
   (!p.claim||p.claim.by!==p.id&&validClaim(p.claim))))return false
 if(!r.queue.every(j=>validPrompt(r,j,players,owners,card))||!validReservations(r,players,owners))return false
 for(const t of r.teams??[]){
  if(t.inheritedClaims===undefined)continue
  const members=new Set(t.members)
  if(!Array.isArray(t.inheritedClaims)||!t.inheritedClaims.length||
    t.claim&&t.inheritedClaims.length>=members.size||
    !t.inheritedClaims.every(c=>members.delete(c.target)&&validClaim(c)&&(!t.claim||c.by!==t.id)))return false
 }
 return true
}
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
// Validate settled states only. A multi-card resolution can temporarily hold
// cards outside all stored zones while the engine drains its local work.
export function validateGameState(r:Room,code=r.code){
 try{
  assertState(r,code)
 }catch(e){
  if(e instanceof StateInvariantError)throw e
  invariantFailure('snapshot')
 }
}
function assertState(r:Room,code:string){
 if(!Object.hasOwn(roomHours,r.phase)||![1,-1].includes(r.direction)||
    ![r.step,r.round,r.turn,r.serial,r.time].every(count)||
    typeof r.attacked!=='boolean'||!r.players.length||r.players.length>capacity()||
    (r.pausedAt!=null&&(r.phase!=='play'||!count(r.pausedAt)))||
    ![6,10,15,120].includes(r.reaction)||new Set(r.packs).size!==r.packs.length)
  invariantFailure('phase')
 if(!validOwnership(r))invariantFailure('ownership','Invalid team ownership')
 if(!validStructure(r,code))invariantFailure('snapshot')
 if(!count(r.debt))invariantFailure('attack')
 const owners=entities(r)
 if(r.watchedBooms!==undefined){
  if(r.phase!=='play'||!r.watchedBooms||typeof r.watchedBooms!=='object'||Array.isArray(r.watchedBooms))invariantFailure('snapshot')
  for(const [who,positions] of Object.entries(r.watchedBooms)){
   if(!owners.some(p=>p.id===who)||!Array.isArray(positions)||!positions.length||
      positions.some((at,i)=>!count(at)||r.deck[at]!=='boom'||r.exposed?.includes(at)||i>0&&at<=positions[i-1]))invariantFailure('snapshot')
  }
 }
 if(r.phase==='play'){
  if(!r.match||r.players.length<2||r.winner||!owners.some(p=>p.id===r.active&&!p.dead)||
     r.supply&&(!r.turn||!r.round))invariantFailure('phase')
  if(!r.debt||!r.attacked&&(r.debt!==1||r.chain?.length)||
    r.attacked&&r.supply&&!r.chain?.length||r.chain&&(
     r.chain.some(l=>!count(l.added)||!count(l.remaining)||l.remaining>l.added||!owners.some(p=>p.id===l.to)||
       l.by&&!owners.some(p=>p.id===l.by)&&!r.players.some(p=>p.id===l.by))||
     r.chain.reduce((sum,l)=>sum+l.remaining,0)!==r.debt))invariantFailure('attack')
 }else if(r.active||r.attacked||r.chain?.length||r.queue.length||r.shuffles?.length||
   (r.phase==='lobby'?r.winner||r.supply||r.deck.length||r.discard.length||!r.players.some(p=>p.id===r.first):
    r.debt||r.winner&&(owners.filter(p=>!p.dead).length!==1||!owners.some(p=>p.id===r.winner&&!p.dead))))
   invariantFailure('phase')
 if(![r.revive,r.curse??false,r.quick,r.full,r.combos,r.meter,r.untimed??false].every(x=>typeof x==='boolean')||
    r.players.some(p=>!p.id||!p.guest||typeof p.away!=='boolean'||![p.draws,p.saves,p.wins,p.played,p.deaths].every(count)))
   invariantFailure('status')
 for(const p of owners){
  if(r.phase==='lobby'&&(p.hand.length||p.dead||p.cursed||p.hipBat||p.claim||p.barking)||
    p.outTurn!==undefined&&(!p.dead||!count(p.outTurn))||
    typeof p.dead!=='boolean'||[p.cursed,p.curseUntilDraw,p.barking].some(b=>b!==undefined&&typeof b!=='boolean')||
    p.curseUntilDraw&&!p.cursed||p.cursed&&!r.curse||!p.dead&&p.cause!=null||
    p.cause!=null&&!['boom','up','devil','bark'].includes(p.cause)||
    p.dead&&!r.revive&&p.hand.length||!p.dead&&p.hand.filter(c=>c.k==='boom').length>Number(p.hand.some(c=>c.k==='streak'))||
    p.hand.some(c=>!registered(c.k)||c.mark!==undefined&&typeof c.mark!=='boolean')||
    p.claim&&(p.dead||!owners.some(q=>q.id===p.claim!.by&&!q.dead)))
   invariantFailure('status')
 }
 if(r.queue.length>64||(r.shuffles?.length??0)>r.players.length)invariantFailure('queue')
 for(const j of r.queue){
  if(!['block','watch','claim'].includes(j.type)){
   if(j.windowId!==undefined)invariantFailure('reaction')
   continue
  }
  if((j===r.queue[0]||j.until!==undefined)&&!count(j.until!)||
     j.windowId!==undefined&&(!count(j.windowId)||!j.windowId||j.windowId>r.step)||
     j.type==='block'&&(!count(j.n??0)||!j.to||!j.n&&j.to!==j.who||j.eligible?.includes(j.to))||
     [j.pass,j.eligible].some(ids=>ids&&new Set(ids).size!==ids.length)||
     Object.entries(j.auto??{}).some(([id,at])=>!count(at)||at>j.until!||!j.eligible?.includes(id)))
   invariantFailure('reaction')
 }
 if(r.supply!==undefined){
  if(!r.supply||typeof r.supply!=='object'||Array.isArray(r.supply)||
     !Object.entries(r.supply).every(([k,n])=>registered(k)&&count(n)))invariantFailure('inventory')
  assertInventory(r,r.supply)
  if(r.phase==='play'&&!hazardBalance(r))invariantFailure('hazards')
 }
 if(r.teams!==undefined){
  // JSON would silently duplicate aliased piles, including face-only cards
  // that have no hand IDs to check.
  const piles=r.teams.flatMap(t=>[t.hand,t.layout,t.protection])
  if(r.stash)piles.push(r.stash)
  if(new Set(piles).size!==piles.length)invariantFailure('ownership','Shared team storage')
 }
 checkHandIds(r)
}
export function serializeRoom(r:Room){
 validateGameState(r)
 return JSON.stringify(r)
}
function validStructure(r:Room,code:string){
 const card=cardCheck(r)
 if(r.schemaVersion!==roomSchema||!validExtras(r.extraPuppies))return false
 if(normalizeCode(r.code)!==code||!['lagoon','indigo','forest'].includes(r.palette??'lagoon')||
   (r.leaseCounter!=null&&!Number.isSafeInteger(r.leaseCounter))||
   typeof r.match!=='string'||!Array.isArray(r.players)||
   ![r.queue,r.deck,r.discard,r.packs,r.choices,r.log].every(Array.isArray))return false
 for(const [indices,pile] of [[r.exposed,r.deck],[r.archaeologyClones,r.discard]] as const){
  if(indices!=null&&(!Array.isArray(indices)||indices.length>pile.length||new Set(indices).size!==indices.length||
    indices.some(i=>!Number.isSafeInteger(i)||i<0||i>=pile.length)))return false
 }
 if(r.archaeologyClones?.some(i=>r.discard[i]!=='clone')||r.exposed?.some(i=>['up','implode'].includes(r.deck[i])))return false
 if(!r.players.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&typeof p.guest==='string'&&typeof p.bot==='boolean'&&
   Array.isArray(p.hand)&&p.hand.every(c=>card(c.k))&&(!p.layout||strings(p.layout)))||!r.packs.every(p=>packList.includes(p))||
   !r.deck.every(card)||!r.discard.every(card)||!r.choices.every(card)||(r.stash&&!r.stash.every(card))||
   ![r.log,r.earlierLog??[]].every(list=>Array.isArray(list)&&list.every(n=>typeof n.text==='string'&&
    (!n.key||card(n.key))&&(n.revealUntil==null||Number.isFinite(n.revealUntil))))||
   (r.chain&&!r.chain.every(l=>Number.isFinite(l.remaining)&&Number.isFinite(l.added)&&(!l.k||card(l.k))))||
   (r.cues&&!r.cues.every(c=>Number.isFinite(c.seq)&&(!c.k||card(c.k))))||
   (r.steals&&!r.steals.every(s=>card(s.card)))||
   (r.invites&&!r.invites.every(p=>typeof p.guest==='string'))||
   (r.known&&!Object.values(r.known).every(map=>Object.values(map).every(card)))||
   (r.study&&(!r.study.waits||!r.study.out||!Object.values(r.study.users).every(u=>u.held.every(card)&&u.played.every(card)))))return false
 return true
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
  validateGameState(r,code)
  for(const t of r.teams??[])promoteClaim(r,t)
  boundEvents(r)
  r.code=code
  r.palette??=paletteFor(code)
  return r
 }catch(e){
  if(!(e instanceof StateInvariantError))console.error(JSON.stringify({event:'game.invariant',reason:'snapshot'}))
  return
 }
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
    Object.values(p.seats).every(s=>Number.isSafeInteger(s.epoch)&&s.epoch>=0&&Number.isFinite(s.at)&&
      (s.ordered==null||typeof s.ordered==='boolean')&&
      (s.resumeToken==null||validPlayerId(s.resumeToken))&&
      (s.actionSeq==null||Number.isSafeInteger(s.actionSeq)&&s.actionSeq>0)&&Number.isSafeInteger(s.seq)&&s.seq>=0&&typeof s.tab==='string'&&typeof s.hidden==='boolean'))return p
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
  ordered:old?.epoch===epoch&&old.ordered||tab&&c.ordered&&enroll||undefined,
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
