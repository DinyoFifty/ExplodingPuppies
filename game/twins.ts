import type {Room,Seat} from './engine.ts'
import {entities,type Entity,type Team} from './entities.ts'
import {checkHandIds} from './integrity.ts'
import {handSlots,twinsEnabled} from './model.ts'
import {takeAt} from './pile.ts'

// A first draw arms a face-down Imploding Puppy. It still supplies exactly
// one elimination. Neither a held bomb nor a dead player's cause is drawable.
function balanced(r:Room,owners:Entity[],remove:number){
 let bombs=0,imploding=0,spare=0,atRisk=0
 for(const k of r.deck){
  if(k==='boom')bombs++
  if(k==='up'||k==='implode')imploding++
  if(k==='streak')spare++
 }
 for(const p of owners){
  // Only a Bark or Devil revival adds a player without returning a lethal card.
  if(!p.dead||r.revive&&(p.cause==='bark'||p.cause==='devil'))atRisk++
  if(p.dead&&!r.revive)continue
  if(p.hand.some(c=>c.k==='streak')&&!p.hand.some(c=>c.k==='boom'))spare++
 }
 // Removing n bombs also reduces the number of opponents by exactly n.
 const enough=(n:number)=>Math.max(0,bombs-n-spare)+imploding>=atRisk-n-1
 return bombs>=remove&&enough(0)&&enough(remove)
}

export function twinsTargets(r:Room,who:string,boosted:boolean):Seat[]{
 if(r.phase!=='play'||r.active!==who)return []
 const owners=entities(r),live=owners.filter(p=>!p.dead),count=boosted?2:1
 if(live.length<=count+1)return []
 const solo=live.filter((p):p is Seat=>!('members' in p))
 if(solo.length<=count||!solo.some(p=>p.id===who)||!balanced(r,owners,count))return []
 return solo.filter(p=>p.id!==who)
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
// Bind this declaration to its own physical play, even after other cards
// have landed on top of it during a Nope window.
export function spentTwins(r:Room,j:Job){
 const i=j.discardAt,seq=j.seq
 return j.type==='block'&&j.k==='twins'&&j.as===undefined&&r.choices.includes('twins')&&
   i!==undefined&&Number.isSafeInteger(i)&&i>=0&&seq?.length===(j.enhanced?2:1)&&
   seq.at(-1)==='twins'&&(!j.enhanced||seq[0]==='plusPlus')&&seq.every((k,n)=>r.discard[i+n]===k)
}

export function mergeTwins(r:Room,j:Job,rand:(n:number)=>number,teamId:string):Team|undefined{
 const {who,twins:targets}=j
 if(!twinsEnabled||!spentTwins(r,j)||!targets||targets.length!==(j.enhanced?2:1)||
   new Set(targets).size!==targets.length||j.aim!==targets[0]||!teamId||
   r.players.some(p=>p.id===teamId)||r.teams?.some(t=>t.id===teamId))throw Error('Invalid Twins merger')
 // A blind Nope can cause a death after a legal declaration. Keep the
 // cards spent and don't take any hazards if the targets are no longer legal.
 const valid=twinsTargets(r,who,!!j.enhanced)
 if(!targets.every(id=>valid.some(p=>p.id===id)))return
 checkHandIds(r)
 const team:Team={id:teamId,members:targets.length===1?[who,targets[0]]:[who,targets[0],targets[1]],
  activeMember:who,rotationIndex:0,hand:[],layout:[],layoutVersion:0,protection:[],dead:false,cause:null}
 const members=team.members.map(id=>r.players.find(p=>p.id===id)!)
 const owner=(id:string)=>team.members.includes(id)?team.id:id
 const slots=new Map<string,number[]>()
 let extra=0
 for(const p of members){
  const positions=p.hand.map(card=>{
   if(card.k==='twins'){extra++;return -1}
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
 // Keep overlapping and newly internal claims intact for later resolution.
 const claims=members.flatMap(p=>p.claim?[{...p.claim,target:p.id}]:[])
 if(claims.length===1&&owner(claims[0].by)!==team.id){
  const {by,card,remaining}=claims[0]
  team.claim=remaining?{by,card,remaining}:{by,card}
 }else if(claims.length)team.inheritedClaims=claims
 const tower=members.some(p=>p.tower!==undefined)
 if(tower)team.protection=r.stash?.slice()??[]
 const queue=pending(r,owner,slots)
 // Sample distinct physical copies before committing any changes to the room.
 const bombs=r.deck.flatMap((k,i)=>k==='boom'?[i]:[])
 const removed=targets.map(()=>{
  const i=rand(bombs.length)
  if(!Number.isInteger(i)||i<0||i>=bombs.length)throw Error('Invalid Twins draw')
  return bombs.splice(i,1)[0]
 })
 for(const i of removed.sort((a,b)=>b-a))takeAt(r,i)
 r.retiredBoom=(r.retiredBoom??0)+removed.length
 delete r.known // A bot cannot infer the positions of the removed bombs.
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
 if(!balanced(r,owners,0))throw Error('Invalid hazard balance after Twins')
 for(const p of owners){
  if(p.claim)p.claim.by=owner(p.claim.by)
  if('members' in p)for(const c of p.inheritedClaims??[])c.by=owner(c.by)
 }
 for(const q of r.shuffles??[]){
  if(owner(q.who)!==q.who){q.controller=q.who;q.who=team.id}
  if(q.target)q.target=owner(q.target)
 }
 for(const link of r.chain??[])link.to=owner(link.to)
 return team
}
