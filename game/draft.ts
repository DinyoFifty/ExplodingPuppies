import type {Draft,Prompt} from './model.ts'
export type {Draft}

// Positions refer to the original reveal, even when two cards have the
// same face. A draft never mutates the draw pile or the canonical hand.
export function validOrder(order:number[]|undefined,size:number){
 return Array.isArray(order)&&size>0&&size<=8&&order.length===size&&new Set(order).size===size&&
   order.every(i=>Number.isInteger(i)&&i>=0&&i<size)
}
export function initialDraft(m:Prompt):Draft|undefined{
 if(m.kind==='order')return {revision:0,order:m.cards!.map((_,i)=>i)}
 if(m.kind==='insert'||m.select)return {revision:0,v:m.kind==='insert'?'0':''}
}
export function validDraft(m:Prompt,d:Draft,pile:number){
 if(!d||!Number.isSafeInteger(d.revision)||d.revision<0||
    Object.keys(d).some(k=>k!=='revision'&&k!=='order'&&k!=='v'))return false
 if(m.kind==='order')return d.v===undefined&&validOrder(d.order,m.cards?.length??0)
 if(d.order!==undefined||typeof d.v!=='string')return false
 if(m.kind==='insert')return /^(0|[1-9]\d*)$/.test(d.v)&&Number(d.v)<=pile
 if(!m.select||m.select>4)return false
 const picks=d.v?d.v.split(','):[]
 return picks.length<=m.select&&picks.every(v=>{
  const option=m.options.find(o=>o.v===v)
  return option&&picks.filter(x=>x===v).length<=(option.quantity??1)
 })
}
