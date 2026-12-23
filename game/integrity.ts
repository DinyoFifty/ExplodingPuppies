import type {Room} from './engine.ts'
import {entities} from './entities.ts'
import {cards,type Key} from './model.ts'

// Piles store faces, not public IDs. IDs identify a single stay in a hand.
// Include physical cards temporarily outside the deck, even during a revive.
export function inventory(r:Room){
 const counts:Partial<Record<Key,number>>={}
 const add=(k:Key,n=1)=>{
  if(!Object.hasOwn(cards,k))throw Error('Unknown card')
  if(k==='god'||k==='devil')return // these two return to the mat
  if(k==='up')k='implode'
  counts[k]=(counts[k]??0)+n
 }
 for(const pile of [r.deck,r.discard,r.stash??[]])for(const k of pile)add(k)
 if(r.barkSpent)add('bark',2)
 for(const p of entities(r)){
  for(const c of p.hand)add(c.k)
  if('protection' in p)for(const k of p.protection)add(k)
  if(p.barking)add('bark')
  if(p.claim&&!p.claim.remaining)add(p.claim.card)
  if(p.cause&&p.dead){
   if(p.cause!=='bark')add(p.cause)
   else if(r.revive)add('bark',2)
  }
 }
 for(const j of r.queue){
  if(j.type==='insert')add(j.k!)
  if(j.type==='danger')add(j.k!,j.k==='bark'?2:1)
 }
 return counts
}
export function assertInventory(r:Room,expected:ReturnType<typeof inventory>){
 const actual=inventory(r)
 for(const k of Object.keys(cards) as Key[])if((expected[k]??0)!==(actual[k]??0))throw Error('Card count changed')
}
export function checkHandIds(r:Room,assign=false){
 const seen=new Set<string>()
 for(const p of entities(r))for(const card of p.hand){
  if(assign)card.id??=crypto.randomUUID()
  if(card.id==null)continue
  if(typeof card.id!=='string'||!card.id||seen.has(card.id))throw Error('Invalid or duplicate card ID')
  seen.add(card.id)
 }
}
export function boundEvents(r:Room){
 if(r.queue.length>64||(r.shuffles?.length??0)>r.players.length)throw Error('Invalid decision queue')
 if(r.log.length>55)r.log.length=55
 if(r.cues&&r.cues.length>8)r.cues=r.cues.slice(-8)
 if(r.steals&&r.steals.length>128)r.steals.length=128
 // Preserve all outstanding debt. Collapse the oldest links only for display.
 if(r.chain&&r.chain.length>64){
  const earlier=r.chain.splice(0,r.chain.length-63)
  r.chain.unshift({to:earlier.at(-1)!.to,added:earlier.reduce((n,x)=>n+x.added,0),
   remaining:earlier.reduce((n,x)=>n+x.remaining,0)})
 }
}
