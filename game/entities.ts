import type {Room,Seat} from './engine.ts'
import type {Key} from './model.ts'

export {twinsEnabled} from './model.ts'

// Solo seats remain their own gameplay entities. A team owns only match
// state. Membership, in rotation order, is the sole seat-to-team index.
// The first member anchors table position even when another member controls
// play. The rotation cursor survives a temporary change of controller.
export type Team=Pick<Seat,'id'|'hand'|'dead'|'cause'|'outTurn'|'placement'|'cursed'|'curseUntilDraw'|'hipBat'|'barking'|'claim'>&{
 members:[string,string,...string[]]
 activeMember:string
 rotationIndex:number
 botSince?:number
 layout:string[]
 layoutVersion:number
 protection:Key[]
 extraBarking?:boolean
 inheritedClaims?:(NonNullable<Seat['claim']>&{target:string})[]
}
export type Entity=Seat|Team

// Resolve a trusted roster entry, never a player ID submitted by a client.
export function entityFor(r:Room,player:Seat):Entity{
 return r.teams?.find(t=>t.members.includes(player.id))??player
}

export function entities(r:Room):Entity[]{
 if(!r.teams)return r.players
 const result:Entity[]=[]
 for(const player of r.players){
  const owner=entityFor(r,player)
  if(!('members' in owner)||owner.members[0]===player.id)result.push(owner)
 }
 return result
}

// Availability comes from the authenticated presence snapshot for this
// request. A missing socket must never be stored as a permanent bot.
const availability=new WeakMap<Room,Set<string>>()
export function availableMembers(r:Room,team:Team){
 const current=availability.get(r)
 return team.members.flatMap(id=>{
  const member=r.players.find(p=>p.id===id)
  return member&&(!current||current.has(id))?[member]:[]
 })
}
function nextMember(r:Room,t:Team,from:string){
 const index=t.members.indexOf(from),available=availability.get(r)
 for(let i=1;i<=t.members.length;i++){
  const id=t.members[(index+i)%t.members.length]
  if(!available||available.has(id))return id
 }
}
export function rotateTeam(r:Room){
 const t=r.teams?.find(t=>t.id===r.active)
 if(!t)return
 // If the entire team is offline, keep advancing its normal rotation
 // on completed turns. Don't manufacture a new turn on reconnection.
 const next=nextMember(r,t,t.activeMember)
 t.rotationIndex=next?t.members.indexOf(next):(t.rotationIndex+1)%t.members.length
 t.activeMember=t.members[t.rotationIndex]
}

export function setTeamAvailability(r:Room,available:(member:Seat)=>boolean,now=r.time){
 if(!r.teams||r.phase!=='play')return false
 const online=new Set(r.players.filter(available).map(p=>p.id))
 availability.set(r,online)
 let changed=false
 for(const t of r.teams){
  const switched=(id:string)=>{
   changed=true
   if(r.players.some(s=>s.id===id&&s.bot))t.botSince=now
  }
  if(!online.has(t.activeMember)){
   const next=nextMember(r,t,t.activeMember)
   if(next){t.activeMember=next;switched(next)}
  }
  for(const j of r.queue){
   if(j.who!==t.id||!j.controller||online.has(j.controller))continue
   const next=nextMember(r,t,j.controller)
   if(next){j.controller=next;switched(next)}
  }
 }
 return changed
}

export function queuedFor(r:Room,member:Seat){
 const owner=entityFor(r,member)
 return r.shuffles?.find(q=>q.who===owner.id&&
   (q.controller??('members' in owner?owner.activeMember:owner.id))===member.id)
}

// Existing rules operate on one seat per turn position. A team uses the
// controlling player's identity and counters, but writes cards and status
// directly to the team. No projected seat is serialized or sent to clients.
const shared=new Set<PropertyKey>(['id','hand','layout','dead','cause','outTurn','placement','cursed','curseUntilDraw','hipBat','barking','claim'])
const projections=new WeakMap<Team,WeakMap<Seat,Seat>>()
const identities=new WeakMap<Seat,Seat>()
export const individual=(actor:Seat)=>identities.get(actor)??actor
export function actorFor(r:Room,owner:Entity,controller?:string):Seat{
 if(!('members' in owner))return owner
 const id=controller??owner.activeMember
 if(!owner.members.includes(id))throw Error('Invalid team controller')
 const member=r.players.find(s=>s.id===id)!
 let cache=projections.get(owner)
 if(!cache){cache=new WeakMap();projections.set(owner,cache)}
 const prior=cache.get(member)
 if(prior)return prior
 const actor=new Proxy(member,{
  get(seat,key){
   if(key==='tower'&&owner.protection.length)return owner.protection.length
   return Reflect.get(shared.has(key)?owner:seat,key)
  },
  set(seat,key,value){return Reflect.set(shared.has(key)?owner:seat,key,value)},
  deleteProperty(seat,key){
   if(key==='layout'){owner.layout=[];return true}
   return Reflect.deleteProperty(shared.has(key)?owner:seat,key)
  }
 })
 cache.set(member,actor)
 identities.set(actor,member)
 return actor
}
export function actors(r:Room){
 return r.teams?entities(r).map(o=>actorFor(r,o)):r.players
}
export function displaySeat(r:Room,id:string){
 return r.teams?.find(t=>t.id===id)?.activeMember??id
}

// Resolve only from an authenticated guest. An entity ID is never a credential.
// This scopes ownership, not card legality or eligibility for reactions.
export function accessFor(r:Room,guest:string){
 const player=r.players.find(p=>p.guest===guest)
 if(!player||player.bot||player.away||player.removed)return
 const entity=entityFor(r,player)
 const current=r.queue[0]
 const pending=current?.who===entity.id?current:undefined
 const controller=pending?.controller??('members' in entity?entity.activeMember:player.id)
 const controls=r.phase==='play'&&(current?.who??r.active)===entity.id&&controller===player.id
 return {player,entity,pending,controls,isHost:r.host===player.id}
}
