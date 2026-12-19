'use client'
import type {Act} from './ui'
import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react'
import {label,type View} from '../game/model'
import {handSlots,loadLayout,moveSlot,saveLayout} from './hand-order'
import {bindHandDrag} from './hand-drag'
import type {GameAudio} from './audio'

export function useHandOrder(r:View,sorted:boolean,toggleSort:()=>void,send:Act,busy:boolean,covered:boolean,motion:boolean,effect:GameAudio['effect']){
 const cursed=!!r.players.find(p=>p.id===r.me)?.cursed
 const [dragging,setDragging]=useState(false)
 // Import layouts from games that only remembered this browser's order.
 const [pending,setPending]=useState<string[]|undefined>(()=>{
   if(cursed||r.layout||!r.hand.length)return
   const old=loadLayout(r.match,r.me)
   if(old.length&&r.hand.every(c=>c.id)&&r.hand.some(c=>old.includes(c.id!)))
     return handSlots(r.hand,r.revive,false,old).map(i=>r.hand[i].id!)
 })
 const order=pending??r.layout??[]
 const writing=useRef(false)
 // Keep rapid drags responsive. Only the latest unsent order needs saving.
 useEffect(()=>{
   if(cursed||!pending||busy||writing.current)return
   writing.current=true
   void send({action:'arrange',match:r.match,layout:pending}).then(ok=>{
     if(ok)saveLayout(r.match,r.me,pending)
     writing.current=false
     setPending(next=>next===pending?undefined:next)
   })
 },[cursed,pending,busy,send,r.match,r.me])
 const [announcement,announce]=useState('')
 const rack=useRef<HTMLDivElement>(null)
 const indices=handSlots(r.hand,r.revive,sorted,order)
 const ids=indices.map(i=>r.hand[i].id)
 const custom=ids.some(id=>id&&order.includes(id))
 const enabled=!cursed&&ids.length>1&&ids.every(Boolean)
 // The same mounted set survives a drop, including its click suppression
 // and settling frames. A new hand membership still cancels an active drag.
 const visible=enabled&&!covered&&(!r.prompt||r.prompt.kind==='block')?ids.slice().sort().join(','):''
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
  if(visible&&rack.current)return bindHandDrag(rack.current,(from,to)=>latest.current(from,to),setDragging,effect)
 },[visible,effect])
 // Read the entire layout before writing any transforms. A bot-only
 // snapshot has the same ID list and does no geometry work here.
 const positions=useRef(new Map<string,{x:number;y:number}>())
 const signature=ids.join(',')
 const fast=r.botTier===3
 useLayoutEffect(()=>{
  const root=rack.current
  const before=positions.current
  positions.current=new Map()
  if(!root||!motion||fast||!root.animate)return
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  if(reduce.matches)return
  const cards=Array.from(root.querySelectorAll<HTMLElement>('[data-card-id]'))
  const moves=cards.map(card=>{
   const id=card.dataset.cardId!,x=card.offsetLeft,y=card.offsetTop
   positions.current.set(id,{x,y})
   return {card,x,y,old:before.get(id)}
  })
  if(!before.size||root.hasAttribute('data-settling')||root.hasAttribute('data-arranging'))return
  const animations:Animation[]=[]
  for(const {card,x,y,old} of moves){
   if(old&&old.x===x&&old.y===y)continue
   const transform=old?'translate3d('+(old.x-x)+'px,'+(old.y-y)+'px,0)':'translate3d(0,8px,0)'
   animations.push(card.animate([{transform,opacity:old?1:0},{opacity:1}],{duration:180,easing:'cubic-bezier(.2,.7,.3,1)'}))
  }
  const cancel=()=>animations.forEach(a=>a.cancel())
  root.addEventListener('pointerdown',cancel,{once:true})
  reduce.addEventListener?.('change',cancel)
  return ()=>{
   cancel()
   root.removeEventListener('pointerdown',cancel)
   reduce.removeEventListener?.('change',cancel)
  }
 },[signature,motion,fast])
 const focusFrame=useRef<number|undefined>(undefined)
 useLayoutEffect(()=>()=>{if(focusFrame.current!==undefined)cancelAnimationFrame(focusFrame.current)},[])
 function onKey(e:KeyboardEvent<HTMLDivElement>,pos:number){
  if(e.repeat||!visible||!e.altKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return
  e.preventDefault()
  const card=(e.target as Element).closest('button')
  if(!card)return
  move(pos,pos+(e.key==='ArrowLeft'?-1:1))
  if(focusFrame.current!==undefined)cancelAnimationFrame(focusFrame.current)
  focusFrame.current=requestAnimationFrame(()=>{if(card.isConnected)card.focus({preventScroll:true})})
 }
 return {indices,rack,enabled,dragging,custom,onKey,announcement,reset:()=>{
  change([])
  announce('Hand restored to dealt order.')
 }}
}
