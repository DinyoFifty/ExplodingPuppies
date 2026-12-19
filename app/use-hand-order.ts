'use client'
import type {Act} from './ui'
import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react'
import {label,type View} from '../game/model'
import {handSlots,loadLayout,moveSlot,saveLayout} from './hand-order'
import {bindHandDrag} from './hand-drag'

export function useHandOrder(r:View,sorted:boolean,toggleSort:()=>void,send:Act,busy:boolean){
 // Import layouts from games that only remembered this browser's order.
 const [pending,setPending]=useState<string[]|undefined>(()=>{
   if(r.layout||!r.hand.length)return
   const old=loadLayout(r.match,r.me)
   if(old.length&&r.hand.every(c=>c.id)&&r.hand.some(c=>old.includes(c.id!)))
     return handSlots(r.hand,r.revive,false,old).map(i=>r.hand[i].id!)
 })
 const order=pending??r.layout??[]
 const writing=useRef(false)
 // Keep rapid drags responsive. Only the latest unsent order needs saving.
 useEffect(()=>{
   if(!pending||busy||writing.current)return
   writing.current=true
   void send({action:'arrange',match:r.match,layout:pending}).then(ok=>{
     if(ok)saveLayout(r.match,r.me,pending)
     writing.current=false
     setPending(next=>next===pending?undefined:next)
   })
 },[pending,busy,send,r.match,r.me])
 const [announcement,announce]=useState('')
 const rack=useRef<HTMLDivElement>(null)
 const indices=handSlots(r.hand,r.revive,sorted,order)
 const ids=indices.map(i=>r.hand[i].id)
 const custom=ids.some(id=>id&&order.includes(id))
 const enabled=ids.length>1&&ids.every(Boolean)
 const visible=enabled&&(!r.prompt||r.prompt.kind==='block')?ids.join(','):''
 function change(next:string[]){
  if(sorted)toggleSort()
  setPending(next)
 }
 function move(from:number,to:number){
  if(!enabled||from===to||to<0||to>=ids.length)return
  change(moveSlot(ids as string[],from,to))
  announce(label(r.hand[indices[from]].k,r.revive)+' moved to position '+(to+1)+' of '+ids.length+'.')
 }
 // Polls and other players' turns can update the table mid-drag. Only a
 // change to the visible hand itself or a private decision cancels a drag.
 const latest=useRef(move)
 useLayoutEffect(()=>{latest.current=move})
 useLayoutEffect(()=>{
  if(visible&&rack.current)return bindHandDrag(rack.current,(from,to)=>latest.current(from,to))
 },[visible])
 function onKey(e:KeyboardEvent<HTMLButtonElement>,pos:number){
  if(!visible||!e.altKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return
  e.preventDefault()
  const card=e.currentTarget
  move(pos,pos+(e.key==='ArrowLeft'?-1:1))
  requestAnimationFrame(()=>{if(card.isConnected)card.focus()})
 }
 return {indices,rack,enabled,custom,onKey,announcement,reset:()=>{
  change([])
  announce('Hand restored to dealt order.')
 }}
}
