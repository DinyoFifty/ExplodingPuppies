'use client'
import {useLayoutEffect,useRef,useSyncExternalStore,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {X} from 'lucide-react'

type Layer={root:HTMLDialogElement;priority:number;tableSheet:boolean;boardPrompt:boolean;dismiss:()=>void;focus?:HTMLElement;scroll:number}
const layers:Layer[]=[]
let active:Layer|undefined,original:Element|null=null
let restoreScroll:(()=>void)|undefined
let tracking=false
let backPending=false

// Native dialogs make the board inert. A minimized reaction must remain
// reachable from the private choice or preferences sheet underneath it.
const changes=new Set<()=>void>()
function subscribe(fn:()=>void){
 changes.add(fn)
 return ()=>{changes.delete(fn)}
}
const topLayer=()=>active
export function ResumeDecision({title,resume}:{title:string;resume:()=>void}){
 const sheet=useSyncExternalStore(subscribe,topLayer,()=>undefined)
 const button=<button type="button" className="big gold returnDecision" onClick={resume}>Resume {title}</button>
 if(!sheet)return button
 const slot=sheet.root.querySelector('[data-resume]')
 return slot&&sheet.priority<3?createPortal(button,slot):null
}

function armBack(){
 try{
  if(!history.state?.epDialog&&!backPending)history.pushState({...history.state,epDialog:true},'',location.href)
 }catch{} // Embedded browsers can deny navigation.
}
function back(){
 if(backPending)return
 active?.dismiss()
 queueMicrotask(()=>{if(active)armBack()})
}
function lockScroll(){
 const html=document.documentElement,body=document.body
 const before=[html.style.overflow,body.style.overflow,html.style.overscrollBehavior]
 html.style.overflow=body.style.overflow='hidden'
 html.style.overscrollBehavior='none'
 restoreScroll=()=>{
  ;[html.style.overflow,body.style.overflow,html.style.overscrollBehavior]=before
 }
}
function lock(){
 tracking=true
 original=document.activeElement
 window.addEventListener('popstate',back)
 armBack()
}
function unlock(){
 tracking=false
 window.removeEventListener('popstate',back)
 try{
  if(history.state?.epDialog&&!backPending){
   backPending=true
   window.addEventListener('popstate',()=>queueMicrotask(()=>{backPending=false;if(active)armBack()}),{once:true})
   history.back()
  }
 }catch{backPending=false}
 const target=original
 original=null
 queueMicrotask(()=>{
  if(!active&&target instanceof HTMLElement&&target.isConnected&&!target.closest('[inert]'))target.focus({preventScroll:true})
 })
}
// Keep only the top sheet in the browser's modal layer. Native modal
// containment covers the entire document, including controls outside React.
function sync(){
 const next=layers.at(-1)
 if(active===next)return
 if(active){
  const el=active.root
  const focused=document.activeElement
  if(focused instanceof HTMLElement&&el.contains(focused))active.focus=focused
  active.scroll=el.firstElementChild?.scrollTop??0
  el.close()
 }
 active=next
 for(const fn of changes)fn()
 if(!next)return
 const root=next.root,previous=next.focus
 // A top-layer dialog cuts off the board's native scroll chain in WebKit.
 // Keep the prompt in the board and retain the same focus trap and tap shield.
 if(next.boardPrompt){
  root.setAttribute('aria-modal','true')
  root.show()
 }else root.showModal()
 const box=root.firstElementChild as HTMLElement
 box.focus({preventScroll:true})
 box.scrollTop=next.scroll
 // React may still be re-enabling the lower sheet's controls in this commit.
 queueMicrotask(()=>{
  if(active===next&&previous?.isConnected&&!previous.matches(':disabled'))previous.focus({preventScroll:true})
 })
}
export function Modal({title,close,children,wide=false,priority=1,tableSheet=false}:{title:string;close?:()=>void;children:ReactNode;wide?:boolean;priority?:number;tableSheet?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 const dismiss=useRef(close),outside=useRef(false)
 useLayoutEffect(()=>{dismiss.current=close})
 useLayoutEffect(()=>{
  const root=ref.current!
  const board=root.closest('main.play')
  const boardPrompt=!!(board&&root.querySelector('.decision')&&getComputedStyle(board).overflowY==='auto')
  const layer:Layer={root,priority,tableSheet,boardPrompt,scroll:0,dismiss:()=>dismiss.current?.()}
  if(!tracking)lock()
  const boundary=boardPrompt?root.firstElementChild as HTMLElement:root
  // Short sheets and the backdrop have no scroll range to contain a gesture.
  const contain=(e:WheelEvent|TouchEvent)=>{
   if(!e.cancelable||e.ctrlKey||('touches' in e&&e.touches.length!==1))return
   // A near-edge touch can be retargeted to the panel from the backdrop.
   if('touches' in e){
    const {clientX,clientY}=e.touches[0]
    if(document.elementFromPoint(clientX,clientY)===root)return e.preventDefault()
   }
   for(const node of e.composedPath()){
    if(node===root)break
    if(node instanceof HTMLElement&&node.scrollHeight>node.clientHeight&&getComputedStyle(node).overflowY==='auto')return
   }
   e.preventDefault()
  }
  if(board){
   boundary.addEventListener('wheel',contain,{passive:false})
   boundary.addEventListener('touchmove',contain,{passive:false})
  }else if(!tableSheet&&!restoreScroll)lockScroll()
  layers.push(layer)
  layers.sort((a,b)=>a.priority-b.priority)
  sync()
  return()=>{
   boundary.removeEventListener('wheel',contain)
   boundary.removeEventListener('touchmove',contain)
   layers.splice(layers.indexOf(layer),1)
   sync()
   queueMicrotask(()=>{
    if(restoreScroll&&!layers.some(l=>!l.tableSheet)){
     restoreScroll()
     restoreScroll=undefined
    }
    if(!layers.length&&tracking)unlock()
   })
  }
 },[priority,tableSheet])
 return <dialog className="shade" data-layer={priority} data-table-sheet={tableSheet||undefined} ref={ref} aria-label={title}
  onFocusCapture={e=>{if(active&&active.root===ref.current)active.focus=e.target as HTMLElement}}
  onCancel={e=>{e.preventDefault();if(active?.root===ref.current)close?.()}}
  onPointerDown={e=>{outside.current=e.target===e.currentTarget;e.stopPropagation()}}
  onPointerCancel={()=>{outside.current=false}}
  onClick={e=>{
   e.stopPropagation()
   if(outside.current&&e.target===e.currentTarget&&active?.root===ref.current)close?.()
   outside.current=false
  }} onKeyDown={e=>{
   const el=ref.current
   if(!el||active?.root!==el)return
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!e.repeat)close?.();return}
   if(e.key!=='Tab')return
   const items=Array.from(el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]'))
    .filter(x=>x.tabIndex>=0&&!x.matches(':disabled')&&!x.closest('[inert]')&&x.getClientRects().length)
   const index=items.indexOf(document.activeElement as HTMLElement)
   if(index<0||index===(e.shiftKey?0:items.length-1)){
    e.preventDefault()
    const next=(e.shiftKey?items.at(-1):items[0])??el.firstElementChild as HTMLElement
    next.focus()
   }
  }}>
  <div className={'paper modal '+(wide?'wide':'')} tabIndex={-1}>
   <div data-resume=""/>
   <div className="modalHead"><h2>{title}</h2>{close&&<button className="circle little" aria-label="Close" onClick={close}><X/></button>}</div>
   {children}
  </div>
 </dialog>
}
