'use client'
import {useLayoutEffect,useRef,useSyncExternalStore,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {X} from 'lucide-react'
import {containDialogScroll} from './input'

type Layer={root:HTMLDialogElement;priority:number;tableSheet:boolean;dismiss:()=>void;focus?:HTMLElement;scroll:number}
const layers:Layer[]=[]
let active:Layer|undefined,original:Element|null=null
let restoreScroll:(()=>void)|undefined
let tracking=false
let backPending=false
let scrollMode:ScrollRestoration|undefined
let restorePage:(()=>void)|undefined
let trigger:HTMLElement|undefined

// A pointer click in Safari need not focus its button. Remember it for
// this event only, never for a later server-driven prompt.
export function rememberTrigger(button:HTMLElement){
 trigger=button
 setTimeout(()=>{if(trigger===button)trigger=undefined},0)
}
function available(el:HTMLElement){
 return el.isConnected&&!el.matches(':disabled')&&!el.closest('[inert],[hidden],[aria-hidden=true]')&&
  el.getClientRects().length>0&&getComputedStyle(el).visibility==='visible'
}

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
 original=trigger??document.activeElement
 // Safari can restore the page offset from a previous dialog history
 // entry after focus has already returned. Keep the board and page separate.
 scrollMode??=history.scrollRestoration
 const page=document.scrollingElement,inner=document.querySelector('main.play:has(.hand),.lobbyScroll,#game:has(.results,.paused,.spectating)')
 const saved=[page,inner].map(el=>({el,top:el?.scrollTop??0}))
 const main=document.querySelector('main'),screen=main?.classList[0]
 try{history.scrollRestoration='manual'}catch{}
 restorePage=()=>{
  if(!main?.isConnected||main.classList[0]!==screen)return
  for(const {el,top} of saved)if(el?.isConnected&&el.scrollTop!==top)el.scrollTop=top
 }
 window.addEventListener('popstate',back)
 armBack()
}
function restoreMode(){
 if(tracking||backPending||!scrollMode)return
 try{history.scrollRestoration=scrollMode}catch{}
 scrollMode=undefined
}
function unlock(){
 tracking=false
 window.removeEventListener('popstate',back)
 try{
  if(history.state?.epDialog&&!backPending){
   backPending=true
   window.addEventListener('popstate',()=>queueMicrotask(()=>{backPending=false;if(active)armBack();else restoreMode()}),{once:true})
   history.back()
  }
 }catch{backPending=false}
 restoreMode()
 restorePage?.()
 restorePage=undefined
 const target=original
 original=null
 queueMicrotask(()=>{
  if(!active&&target instanceof HTMLElement&&available(target))target.focus({preventScroll:true})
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
  if(trigger&&el.contains(trigger))active.focus=trigger
  else if(focused instanceof HTMLElement&&el.contains(focused))active.focus=focused
  active.scroll=el.firstElementChild?.scrollTop??0
  el.close()
 }
 active=next
 for(const fn of changes)fn()
 if(!next)return
 const root=next.root,previous=next.focus
 root.showModal()
 const box=root.firstElementChild as HTMLElement
 box.focus({preventScroll:true})
 box.scrollTop=next.scroll
 // React may still be re-enabling the lower sheet's controls in this commit.
 queueMicrotask(()=>{
  if(active===next&&previous&&root.contains(previous)&&available(previous))previous.focus({preventScroll:true})
 })
}
export function Modal({title,close,children,dock,wide=false,collapseTitle=false,priority=1,tableSheet=false}:{title:string;close?:()=>void;children:ReactNode;dock?:ReactNode;wide?:boolean;collapseTitle?:boolean;priority?:number;tableSheet?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 const heading=useRef<HTMLDivElement>(null)
 const dismiss=useRef(close),outside=useRef<{x:number;y:number}|null>(null)
 useLayoutEffect(()=>{dismiss.current=close})
 useLayoutEffect(()=>{
  const root=ref.current!
  const board=root.closest('main.play')
  const layer:Layer={root,priority,tableSheet,scroll:0,dismiss:()=>dismiss.current?.()}
  if(!tracking)lock()
  root.addEventListener('wheel',containDialogScroll,{passive:false})
  root.addEventListener('touchmove',containDialogScroll,{passive:false})
  if(!board&&!tableSheet&&!restoreScroll)lockScroll()
  // Reclaim focus after a pending choice removes or disables the focused
  // button. A newly opened higher-priority reaction always wins.
  function recover(){
   if(active===layer&&!document.hidden&&!root.contains(document.activeElement))
    (root.firstElementChild as HTMLElement)?.focus({preventScroll:true})
  }
  const blur=()=>queueMicrotask(recover)
  root.addEventListener('focusout',blur)
  document.addEventListener('visibilitychange',recover)
  layers.push(layer)
  layers.sort((a,b)=>a.priority-b.priority)
  sync()
  return()=>{
   root.removeEventListener('focusout',blur)
   document.removeEventListener('visibilitychange',recover)
   root.removeEventListener('wheel',containDialogScroll)
   root.removeEventListener('touchmove',containDialogScroll)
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
 return <dialog className="shade" data-layer={priority} data-table-sheet={tableSheet||undefined} ref={ref} aria-modal="true" aria-label={title}
  onFocusCapture={e=>{if(active&&active.root===ref.current)active.focus=e.target as HTMLElement}}
  onCancel={e=>{e.preventDefault();if(active?.root===ref.current)close?.()}}
  onPointerDown={e=>{
   outside.current=e.target===e.currentTarget&&e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY}:null
   e.stopPropagation()
  }}
  onPointerMove={e=>{
   const start=outside.current
   if(start&&Math.hypot(start.x-e.clientX,start.y-e.clientY)>10)outside.current=null
  }}
  onPointerCancel={()=>{outside.current=null}}
  onClick={e=>{
   e.stopPropagation()
   const start=outside.current
   outside.current=null
   if(start&&e.target===e.currentTarget&&active?.root===ref.current&&
      Math.hypot(start.x-e.clientX,start.y-e.clientY)<=10)close?.()
  }} onKeyDown={e=>{
   const el=ref.current
   if(!el||active?.root!==el)return
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!e.repeat)close?.();return}
   if(e.key!=='Tab')return
   const items=Array.from(el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]'))
    .filter(x=>x.tabIndex>=0&&available(x))
   const index=items.indexOf(document.activeElement as HTMLElement)
   if(index<0||index===(e.shiftKey?0:items.length-1)){
    e.preventDefault()
    const next=(e.shiftKey?items.at(-1):items[0])??el.firstElementChild as HTMLElement
    next.focus({preventScroll:next===el.firstElementChild})
   }
  }}>
  <div className={'paper modal '+(wide?'wide':'')} tabIndex={-1} data-reading={collapseTitle||undefined}
   onScroll={collapseTitle?e=>{
    const style=heading.current?.style
    if(!style)return
    // Scale the lettering only. Changing layout height here would feed back into scrollTop.
    const progress=Math.min(1,Math.max(0,e.currentTarget.scrollTop/56))
    if(progress===1&&style.getPropertyValue('--collapse')==='1')return
    style.setProperty('--collapse',String(progress))
   }:undefined}>
   <div data-resume=""/>
   <div className="modalHead" ref={heading} key={collapseTitle?title:undefined}><h2>{title}</h2>{close&&<button type="button" className="circle little" aria-label="Close" onClick={close}><X/></button>}</div>
   {children}
  </div>
  {dock}
 </dialog>
}
