import {decodeLocal,encodeLocal} from './storage.ts'
export {handSlots} from '../game/model.ts'

export function moveSlot<T>(items:T[],from:number,to:number){
 const next=items.slice()
 if(from>=0&&to>=0&&from<items.length&&to<items.length)next.splice(to,0,next.splice(from,1)[0])
 return next
}

// Save just opaque hand IDs for the most recent layouts on this device.
type Layout={match:string;seat:string;ids:string[]}
const key='ep.handLayouts'
function layouts(){
 try{
  const rows=decodeLocal(localStorage.getItem(key)||'[]')
  if(Array.isArray(rows))return rows.slice(0,24).filter((v):v is Layout=>typeof v?.match==='string'&&
   typeof v.seat==='string'&&Array.isArray(v.ids)&&v.ids.length<=320&&new Set(v.ids).size===v.ids.length&&v.ids.every((id:unknown)=>typeof id==='string'))
 }catch{}
 return []
}
export function loadLayout(match:string,seat:string){
 return layouts().find(l=>l.match===match&&l.seat===seat)?.ids??[]
}
export function saveLayout(match:string,seat:string,ids:string[]){
 const others=layouts().filter(l=>l.match!==match||l.seat!==seat)
 if(ids.length)others.unshift({match,seat,ids})
 try{localStorage.setItem(key,encodeLocal(others.slice(0,24)))}catch{}
}

// Rows are centered, so the last row may have fewer cards. Pick a row
// before picking a column, including when dropping beside its last card.
export function nearestSlot(boxes:{x:number;y:number}[],x:number,y:number){
 let slot=-1,row=Infinity,col=Infinity
 boxes.forEach((box,i)=>{
  const dy=Math.abs(y-box.y),dx=Math.abs(x-box.x)
  if(dy<row||dy===row&&dx<col){slot=i;row=dy;col=dx}
 })
 return slot
}

export function cardSearch(value:string){
 return value.toLowerCase().replaceAll('×','x').replace(/[^a-z0-9]/g,'')
}
