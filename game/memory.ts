import type {Room,Seat} from './engine.ts'
import {actors} from './entities.ts'
import {faceUp} from './pile.ts'
import type {Key} from './model.ts'

// A bot owns one sparse map of positions it has actually seen. Neither
// deducing a missing card from the server deck nor sharing maps is allowed.
export type Memory=Record<string,Record<number,Key>>
export function remember(r:Room,p:Seat,keys:Key[],offset=0){
 if(!p.bot&&!p.away){
   const team=r.teams?.find(t=>t.id===p.id)
   if(!team||!r.players.some(q=>team.members.includes(q.id)&&(q.bot||q.away)))return
 }
 const map=(r.known??={})[p.id]??={}
 keys.forEach((k,i)=>{map[offset+i]=k})
}
export function forgetPile(r:Room){
 delete r.known
 delete r.watchedBooms
}
export const afterRemoval=(at:number)=>(i:number)=>i===at?-1:i>at?i-1:i
export const afterInsertion=(at:number)=>(i:number)=>i>=at?i+1:i
// A negative index drops the entry. A flip or Raising Heck can move
// cards in bot memory while clearing the affected Clairvoyance markers.
export function remap(r:Room,move:(i:number)=>number,watchMove=move){
 if(r.watchedBooms){
  for(const [who,positions] of Object.entries(r.watchedBooms)){
   const next=positions.map(watchMove).filter(i=>i>=0).sort((a,b)=>a-b)
   if(next.length)r.watchedBooms[who]=next
   else delete r.watchedBooms[who]
  }
  if(!Object.keys(r.watchedBooms).length)delete r.watchedBooms
 }
 for(const [who,known] of Object.entries(r.known||{})){
  const next:Record<number,Key>={}
  for(const [pos,k] of Object.entries(known)){
   const i=move(Number(pos))
   if(i>=0)next[i]=k
  }
  r.known![who]=next
 }
}
export function placement(r:Room,at:number,k:Key,witnesses:string[],placer:string){
 for(const who of Object.keys(r.known||{}))if(!witnesses.includes(who))delete r.known![who]
 // A secret insertion would reveal its depth if other players saw their markers move.
 for(const who of Object.keys(r.watchedBooms??{}))if(!witnesses.includes(who))delete r.watchedBooms![who]
 remap(r,afterInsertion(at))
 if(k==='boom')for(const who of witnesses)if(who!==placer){
  const positions=(r.watchedBooms??={})[who]??=[]
  positions.push(at)
  positions.sort((a,b)=>a-b)
 }
 for(const p of actors(r))if(witnesses.includes(p.id))remember(r,p,[k],at)
}
export function known(r:Room,p:Seat,i=0):Key|undefined{
 if((!i||r.choices.includes('flip4'))&&faceUp(r,i))return r.deck[i]
 return r.known?.[p.id]?.[i]
}
export const hazard=(k?:Key)=>k==='up'||k==='boom'
export function threatens(p:Seat,k?:Key){
 return k==='up'||(k==='boom'&&(p.cursed||!p.hand.some(c=>c.k==='streak')||p.hand.some(c=>c.k==='boom')))
}
export function arrange(p:Seat,shown:Key[],owed:number){
 // Leave the first danger for the next player. A pending draw claim
 // changes who will receive the first card, even in an attack chain.
 const safe:number[]=[],danger:number[]=[]
 shown.forEach((k,i)=>(hazard(k)?danger:safe).push(i))
 danger.sort((a,b)=>Number(shown[b]==='up')-Number(shown[a]==='up'))
 const gift=p.claim?danger.splice(0,1):[]
 const mine=safe.splice(0,Math.max(0,owed-gift.length))
 return [...gift,...mine,...danger.reverse(),...safe]
}
