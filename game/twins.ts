import type {Room,Seat} from './engine.ts'
import {entities,type Team} from './entities.ts'
import {checkHandIds,invariantFailure} from './integrity.ts'
import {boostCount,enhancedCard,godBoostEnabled,handSlots,isDefuse,twinsEnabled,type Key} from './model.ts'
import {afterInsertion,afterRemoval,remap} from './memory.ts'
import {putAt,takeAt} from './pile.ts'

// A first draw arms a face-down Imploding Puppy. It still supplies exactly
// one elimination. Neither a held bomb nor a dead player's cause is drawable.
export function hazardBalance(r:Room,remove=0,pending?:Key){
 if(!Number.isSafeInteger(remove)||remove<0)return false
 let bombs=0,imploding=0,spare=0,atRisk=0
 for(const k of r.deck){
  if(k==='boom')bombs++
  if(k==='up'||k==='implode')imploding++
  if(k==='streak')spare++
 }
 // A pending save or revival owns the card until placement completes.
 // It can still supply a future elimination but cannot be retired by Twins.
 if(bombs<remove)return false
 if(pending==='boom')bombs++
 if(pending==='up')imploding++
 // Grave Robber can free a Streaking Puppy without freeing its bomb.
 if(pending==='streak')spare++
 for(const j of r.queue){
  if((j.type==='danger'||j.type==='insert')&&j.k==='boom')bombs++
  if(j.type==='insert'&&(j.k==='up'||j.k==='implode'))imploding++
 }
 for(const p of entities(r)){
  // Only a Bark or Devil revival adds a player without returning a lethal card.
  if(!p.dead||r.revive&&(p.cause==='bark'||p.cause==='devil'))atRisk++
  if(p.dead&&!r.revive)continue
  if(p.hand.some(c=>c.k==='streak')&&!p.hand.some(c=>c.k==='boom'))spare++
 }
 // Removing n bombs also reduces the number of opponents by exactly n.
 const enough=(n:number)=>Math.max(0,bombs-n-spare)+imploding>=atRisk-n-1
 return enough(0)&&enough(remove)
}

function legalSize(boosts:number,size:number){
 return Number.isInteger(boosts)&&boosts>=0&&boosts<=3&&Number.isInteger(size)&&size>=2&&size<=boosts+2
}

// If any merger is possible, the smallest one is possible. A boost still
// requires four living entities even when only one partner is selected.
export function twinsTargets(r:Room,who:string,boosts:number,size=2):Seat[]{
 if(r.phase!=='play'||r.active!==who||!legalSize(boosts,size))return []
 const live=entities(r).filter(p=>!p.dead)
 if(live.length<=size||boosts>0&&live.length<=3)return []
 const solo=live.filter((p):p is Seat=>!('members' in p))
 if(solo.length<size||!solo.some(p=>p.id===who)||!hazardBalance(r,size-1))return []
 return solo.filter(p=>p.id!==who)
}

export function twinsSizes(r:Room,who:string,boosts:number){
 return [2,3,4,5].filter(size=>twinsTargets(r,who,boosts,size).length)
}

// Pending choices keep their original controller and queue position. Slot
// strings refer to physical hand indices, unlike queued NOW plays' card IDs.
function pending(r:Room,owner:(id:string)=>string,slots:Map<string,number[]>){
 const ids=(list:string[])=>[...new Set(list.map(owner))]
 return r.queue.map(job=>{
  const j={...job,who:owner(job.who)}
  if(j.who!==job.who)j.controller=job.who
  if(j.to)j.to=owner(j.to)
  if(j.aim)j.aim=owner(j.aim)
  if(j.type==='duel'&&j.v)j.v=owner(j.v)
  if(j.pass)j.pass=ids(j.pass)
  if(j.seen)j.seen=ids(j.seen)
  if(j.eligible)j.eligible=ids(j.eligible)
  if(j.auto){
   const times:Record<string,number>={}
   for(const [id,at] of Object.entries(j.auto)){
    const key=owner(id)
    times[key]=Math.min(times[key]??at,at)
   }
   j.auto=times
  }
  const positions=slots.get(job.type==='steal'?job.to!:job.who)
  if(j.ids&&positions)j.ids=j.ids.map(id=>positions[Number(id)]).filter(i=>i>=0).map(String)
  return j
 })
}

type Job=Room['queue'][number]
export function twinsStack(r:Room,keys:Key[],boosts:number){
 return keys.length===boosts+1&&r.choices.includes('twins')&&(boosts===0?keys[0]==='twins':
  r.choices.includes('plusPlus')&&enhancedCard(keys,godBoostEnabled(r))==='twins')
}
// Bind this declaration to its own physical play, even after other cards
// have landed on top during a Nope window. God Dog returns to the mat,
// so only the physical modifiers and base occupy consecutive discard slots.
export function spentTwins(r:Room,j:Job){
 const i=j.discardAt,seq=j.seq,boosts=boostCount(j)
 if(j.type!=='block'||j.k!=='twins'||j.as!==undefined||i===undefined||!Number.isSafeInteger(i)||i<0||
   !seq||!legalSize(boosts,j.teamSize??boosts+2)||!twinsStack(r,seq,boosts)||seq.at(-1)!=='twins')return false
 if(seq.includes('god')&&(seq.at(-2)!=='god'||entities(r).some(p=>p.hand.some(c=>c.k==='god'))))return false
 return seq.filter(k=>k!=='god').every((k,n)=>r.discard[i+n]===k)
}

// Old unsequenced claims predate the recorded steps. Use the table order
// as their deterministic tiebreaker and finish one claim before the next.
export function promoteClaim(r:Room,team:Team){
 const claims=team.inheritedClaims
 if(!claims?.length||team.claim)return
 const position=(id:string)=>r.players.findIndex(p=>p.id===id)
 claims.sort((a,b)=>(a.playedAt??-1)-(b.playedAt??-1)||position(a.target)-position(b.target))
 // In older saves even internal claims may still be parked on the team.
 // Boosted costs were already discarded. God Dog went back to the mat.
 const external=claims.filter(c=>{
  if(c.by!==team.id)return true
  if(!c.remaining&&c.card!=='god')r.discard.push(c.card)
  return false
 })
 const first=external.shift()
 if(first){
  const {by,card,remaining,playedAt}=first
  team.claim={by,card}
  if(remaining!==undefined)team.claim.remaining=remaining
  if(playedAt!==undefined)team.claim.playedAt=playedAt
 }
 if(external.length)team.inheritedClaims=external
 else delete team.inheritedClaims
}

export function mergeTwins(r:Room,j:Job,rand:(n:number)=>number,teamId:string):Team|undefined{
 const {who,twins:targets}=j,boosts=boostCount(j),size=j.teamSize??boosts+2
 if(!twinsEnabled||!spentTwins(r,j)||!targets||targets.length!==size-1||
   new Set(targets).size!==targets.length||j.aim!==targets[0]||!teamId||
   r.players.some(p=>p.id===teamId)||r.teams?.some(t=>t.id===teamId))invariantFailure('ownership','Invalid Twins merger')
 // A blind Nope can cause a death after a legal declaration. Keep the
 // cards spent and don't take any hazards if the targets are no longer legal.
 const valid=twinsTargets(r,who,boosts,size)
 if(!targets.every(id=>valid.some(p=>p.id===id)))return
 checkHandIds(r)
 const team:Team={id:teamId,members:[who,targets[0],...targets.slice(1)],
  activeMember:who,rotationIndex:0,hand:[],layout:[],layoutVersion:0,protection:[],dead:false,cause:null}
 const members=team.members.map(id=>r.players.find(p=>p.id===id)!)
 // Plan all random choices before changing either pile or any hand.
 const draw=(n:number)=>{
  const i=rand(n)
  if(!Number.isInteger(i)||i<0||i>=n)throw Error('Invalid Twins draw')
  return i
 }
 const bombs=r.deck.flatMap((k,i)=>k==='boom'?[i]:[])
 const removed=targets.map(()=>bombs.splice(draw(bombs.length),1)[0])
 // Keep one physical save at formation only. Neither seating order nor
 // manual sorting decides which copy (and any mark on it) survives.
 const saves=members.flatMap(p=>p.hand.filter(c=>isDefuse(c.k)))
 const keep=saves.length>1?saves[draw(saves.length)]:saves[0]
 const returns:{k:Key;at:number}[]=[]
 const owner=(id:string)=>team.members.includes(id)?team.id:id
 const slots=new Map<string,number[]>()
 let extra=0
 for(const p of members){
  const positions=p.hand.map(card=>{
   if(card.k==='twins'){extra++;return -1}
   if(isDefuse(card.k)&&card!==keep){
    returns.push({k:card.k,at:draw(r.deck.length-removed.length+returns.length+1)})
    return -1
   }
   return team.hand.push(card.id?card:{...card,id:crypto.randomUUID()})-1
  })
  slots.set(p.id,positions)
  for(const i of handSlots(p.hand,r.revive,false,p.layout??[])){
   if(positions[i]>=0)team.layout.push(team.hand[positions[i]].id!)
  }
  if(p.cursed)team.cursed=true
  if(p.curseUntilDraw)team.curseUntilDraw=true
  if(p.hipBat)team.hipBat=(team.hipBat??0)+p.hipBat
  if(p.barking){
   if(team.barking)team.extraBarking=true
   team.barking=true
  }
 }
 const claims=members.flatMap(p=>p.claim?[{...p.claim,target:p.id}]:[])
 if(claims.length)team.inheritedClaims=claims
 const tower=members.some(p=>p.tower!==undefined)
 if(tower)team.protection=r.stash?.slice()??[]
 const queue=pending(r,owner,slots)
 // The random changes invalidate bot memory. Private markers follow each
 // surviving physical copy through removals and returned saves in order.
 delete r.known
 for(const i of removed.sort((a,b)=>b-a)){
  takeAt(r,i)
  remap(r,afterRemoval(i))
 }
 for(const {at,k} of returns){
  putAt(r,at,k)
  remap(r,afterInsertion(at))
 }
 r.retiredBoom=(r.retiredBoom??0)+removed.length
 const watched=r.watchedBooms
 if(watched){
  const shared=new Set(team.members.flatMap(id=>watched[id]??[]))
  for(const id of team.members)delete watched[id]
  if(shared.size)watched[team.id]=[...shared].sort((a,b)=>a-b)
 }
 if(tower)delete r.stash
 for(const p of members){
  p.hand=[];p.cause=null
  delete p.layout;delete p.tower;delete p.hipBat;delete p.barking;delete p.claim
  delete p.cursed;delete p.curseUntilDraw;delete p.outTurn
 }
 for(let i=0;i<extra;i++)r.discard.push('twins')
 r.teams??=[]
 r.teams.push(team)
 r.active=team.id
 r.queue=queue
 const owners=entities(r)
 if(!hazardBalance(r))invariantFailure('hazards','Invalid hazard balance after Twins')
 for(const p of owners){
  if(p.claim)p.claim.by=owner(p.claim.by)
  if('members' in p)for(const c of p.inheritedClaims??[])c.by=owner(c.by)
 }
 promoteClaim(r,team)
 for(const q of r.shuffles??[]){
  if(owner(q.who)!==q.who){q.controller=q.who;q.who=team.id}
  if(q.target)q.target=owner(q.target)
 }
 for(const link of r.chain??[])link.to=owner(link.to)
 return team
}
