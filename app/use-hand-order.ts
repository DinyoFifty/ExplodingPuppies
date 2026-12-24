'use client'
import type {Act} from './ui'
import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react'
import {label,zombieFaces,type View} from '../game/model'
import {editOrder,finishOrder,handSlots,loadLayout,moveSlot,orderStatus,saveLayout,type OrderEdit} from './hand-order'
import {bindHandDrag} from './hand-drag'
import type {GameAudio} from './audio'

export function useHandOrder(r:View,sorted:boolean,toggleSort:()=>void,send:Act,busy:boolean,covered:boolean,motion:boolean,effect:GameAudio['effect'],teamSession=0){
 const cursed=!!r.players.find(p=>p.id===r.me)?.cursed
 const version=r.layoutVersion,shared=version!==undefined
 const displaySorted=sorted&&!shared
 const [dragging,setDragging]=useState(false)
 // Import layouts from games that only remembered this browser's order.
 const [pending,setPending]=useState<OrderEdit|undefined>(()=>{
   if(shared||cursed||r.layout||!r.hand.length)return
   const old=loadLayout(r.match,r.me)
   if(old.length&&r.hand.every(c=>c.id)&&r.hand.some(c=>old.includes(c.id!)))
     return {layout:handSlots(r.hand,zombieFaces(r),false,old).map(i=>r.hand[i].id!)}
 })
 const [session,setSession]=useState(teamSession)
 if(session!==teamSession){
  setSession(teamSession)
  setPending(undefined)
 }
 const status=orderStatus(pending,version,r.layout)
 const order=status?pending!.layout:r.layout??[]
 const unchanged=shared&&status==='ready'&&r.hand.every((c,i)=>(order.length?order[i]:c.id)===r.layout?.[i])
 const writing=useRef<OrderEdit|undefined>(undefined)
 // A late reply must not clear an edit made after a successful rejoin.
 useLayoutEffect(()=>{writing.current=undefined},[teamSession])
 // Keep rapid drags responsive. Only the latest unsent order needs saving.
 useEffect(()=>{
   if(cursed||!pending||status!=='ready'||unchanged||busy||writing.current)return
   writing.current=pending
   void send({action:'arrange',match:r.match,layout:pending.layout,...(shared&&{layoutVersion:version})}).then(ok=>{
     if(writing.current!==pending)return
     if(ok&&!shared)saveLayout(r.match,r.me,pending.layout)
     writing.current=undefined
     setPending(next=>finishOrder(pending,next,!!ok))
   })
 },[cursed,pending,status,unchanged,busy,send,r.match,r.me,shared,version])
 const [announcement,announce]=useState('')
 const rack=useRef<HTMLDivElement>(null)
 const indices=handSlots(r.hand,zombieFaces(r),displaySorted,order)
 const ids=indices.map(i=>r.hand[i].id)
 const custom=shared?indices.some((slot,i)=>slot!==i):ids.some(id=>id&&order.includes(id))
 const enabled=!cursed&&ids.length>1&&ids.every(Boolean)
 // The same mounted set survives a drop, including its click suppression
 // and settling frames. A new hand membership still cancels an active drag.
 const visible=enabled&&!covered&&(!r.prompt||r.prompt.kind==='block')?ids.slice().sort().join(','):''
 function change(layout:string[]){
  if(displaySorted)toggleSort()
  if(status==='waiting')setPending({...pending,layout})
  else setPending(editOrder(layout,version,writing.current,r.hand.map(c=>c.id!)))
 }
 function sortHand(){
  if(!shared)return toggleSort()
  if(!enabled)return
  const layout=handSlots(r.hand,zombieFaces(r),true,[]).map(i=>r.hand[i].id!)
  if(layout.some((id,i)=>id!==ids[i]))change(layout)
  announce('Shared hand sorted.')
 }
 function move(from:number,to:number){
  if(!enabled||from===to||to<0||to>=ids.length)return
  change(moveSlot(ids as string[],from,to))
  announce(label(r.hand[indices[from]].k,zombieFaces(r))+' moved to position '+(to+1)+' of '+ids.length+'.')
 }
 // Polls and other players' turns can update the table mid-drag. Only a
 // change to the visible hand itself or a private decision cancels a drag.
 const fast=r.botTier===3
 const latest=useRef({move,motion})
 useLayoutEffect(()=>{latest.current={move,motion:motion&&!fast}})
 const gesture=useRef<ReturnType<typeof bindHandDrag>|undefined>(undefined)
 useLayoutEffect(()=>{
  if(!visible||!rack.current)return
  const drag=bindHandDrag(rack.current,(from,to)=>latest.current.move(from,to),setDragging,effect,()=>latest.current.motion)
  gesture.current=drag
  return ()=>{gesture.current=undefined;drag.dispose()}
 },[visible,effect])
 // Read the entire layout before writing any transforms. A bot-only
 // snapshot has the same ID list and does no geometry work here.
 const positions=useRef(new Map<string,{x:number;y:number}>())
 const signature=ids.join(',')
 // A teammate can move the same cards during a drag. Cancel the captured
 // indices, but keep the listeners and post-drop click suppression in place.
 useLayoutEffect(()=>{if(shared)gesture.current?.cancel()},[shared,signature])
 useLayoutEffect(()=>{
  if(dragging)return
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
  const animations=gesture.current?.land(cards)??[]
  if(before.size&&!root.hasAttribute('data-settling')&&!root.hasAttribute('data-arranging'))for(const {card,x,y,old} of moves){
   if(old&&old.x===x&&old.y===y)continue
   const transform=old?'translate3d('+(old.x-x)+'px,'+(old.y-y)+'px,0)':'translate3d(0,8px,0)'
   animations.push(card.animate([{transform,opacity:old?1:0},{opacity:1}],{duration:180,easing:'cubic-bezier(.2,.7,.3,1)'}))
  }
  if(!animations.length)return
  const cancel=()=>animations.forEach(a=>a.cancel())
  root.addEventListener('pointerdown',cancel,{once:true})
  reduce.addEventListener?.('change',cancel)
  return ()=>{
   cancel()
   root.removeEventListener('pointerdown',cancel)
   reduce.removeEventListener?.('change',cancel)
  }
 },[signature,motion,fast,dragging])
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
 return {indices,rack,enabled,dragging,custom,displaySorted,sortHand,onKey,announcement,reset:()=>{
  change([])
  announce('Hand restored to dealt order.')
 }}
}
