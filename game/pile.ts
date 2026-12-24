import type {Room} from './engine.ts'
import type {Key} from './model.ts'
import {entities} from './entities.ts'

// A pile is still an array of keys for saved games. Positions refer to physical
// copies, so two identical cards can move independently in either orientation.
export function faceUp(r:Room,i:number){
 return r.deck[i]==='up'||!!r.exposed?.includes(i)
}
export function flip(r:Room,count:number){
 const n=Math.min(count,r.deck.length)
 // Turn each card over at its old position, then move its face with it.
 const shown=new Set(r.exposed)
 for(let i=0;i<n;i++){
  const k=r.deck[i]
  if(k==='implode'||k==='up'){
   r.deck[i]=k==='implode'?'up':'implode'
   for(const memory of Object.values(r.known??{}))if(i in memory)memory[i]=r.deck[i]
  }else if(shown.has(i))shown.delete(i)
  else shown.add(i)
 }
 r.exposed=[...shown]
 const order=Array.from({length:n},(_,i)=>n-1-i)
 reorder(r,order)
 return order
}
export function reorder(r:Room,order:number[]){
 const cards=order.map(i=>r.deck[i])
 if(r.exposed?.length){
  const shown=new Set(r.exposed)
  r.exposed=r.exposed.filter(i=>i>=order.length)
  order.forEach((old,i)=>{if(shown.has(old))r.exposed!.push(i)})
 }
 r.deck.splice(0,order.length,...cards)
}
export function takeAt(r:Room,i:number){
 if(r.exposed?.length)r.exposed=r.exposed.filter(x=>x!==i).map(x=>x>i?x-1:x)
 return r.deck.splice(i,1)[0]
}
export function putAt(r:Room,i:number,k:Key){
 if(r.exposed?.length)r.exposed=r.exposed.map(x=>x>=i?x+1:x)
 r.deck.splice(i,0,k)
}

// A team counts once. Keep the setup flag intact for round stats and rematches.
export function finalTwins(r:Room){
 return r.revive&&!!r.teams?.length&&entities(r).filter(p=>!p.dead).length<=2
}
export const needsDead=(k?:Key)=>k==='feed'||k==='grave'||k==='haunt'
export const autoDiscard=(r:Room,k:Key)=>needsDead(k)&&finalTwins(r)
const excluded=new Set<Key>(['boom','implode','up','streak','god','devil','archaeology','twins'])
export function recoverable(r:Room,committed?:Set<number>){
 const counts=new Map<Key,number>()
 r.discard.forEach((k,i)=>{
  if(!committed?.has(i)&&!excluded.has(k)&&!autoDiscard(r,k)&&!r.archaeologyClones?.includes(i))counts.set(k,(counts.get(k)??0)+1)
 })
 return counts
}
// Only Clone copies of Archaeology are ineligible during this stay in discard.
export function removeDiscard(r:Room,i:number){
 if(r.archaeologyClones?.length)r.archaeologyClones=r.archaeologyClones.filter(x=>x!==i).map(x=>x>i?x-1:x)
 return r.discard.splice(i,1)[0]
}
