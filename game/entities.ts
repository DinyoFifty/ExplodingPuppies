import type {Room,Seat} from './engine.ts'
import type {Key} from './model.ts'

export {twinsEnabled} from './model.ts'

// Solo seats remain their own gameplay entities. A team owns only match
// state. Membership, in rotation order, is the sole seat-to-team index.
// The first member anchors table position even when another member controls
// play. The rotation cursor survives a temporary change of controller.
export type Team=Pick<Seat,'id'|'hand'|'dead'|'cause'|'outTurn'|'cursed'|'curseUntilDraw'|'hipBat'|'barking'|'claim'>&{
 members:[string,string]|[string,string,string]
 activeMember:string
 rotationIndex:number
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

// Existing rules operate on one seat per turn position. A team uses the
// controlling player's identity and counters, but writes cards and status
// directly to the team. No projected seat is serialized or sent to clients.
const shared=new Set<PropertyKey>(['id','hand','layout','dead','cause','outTurn','cursed','curseUntilDraw','hipBat','barking','claim'])
const projections=new WeakMap<Team,{member:Seat;actor:Seat}>()
export function actorFor(r:Room,owner:Entity):Seat{
 if(!('members' in owner))return owner
 const member=r.players.find(s=>s.id===owner.activeMember)!
 const prior=projections.get(owner)
 if(prior?.member===member)return prior.actor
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
 projections.set(owner,{member,actor})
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
