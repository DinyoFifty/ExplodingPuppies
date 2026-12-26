import type {ChangeEvent,KeyboardEvent,MouseEvent,PointerEvent} from 'react'

// Keep held keys from activating a new button after a prompt changes.
export function stopRepeat(e:KeyboardEvent){
 if(e.repeat&&['Enter',' ','Escape'].includes(e.key)&&
  (e.key!==' '||(e.target as Element).closest('button,summary,input[type=checkbox]'))){
  e.preventDefault()
  e.stopPropagation()
 }
}
// Give the press instant feedback, but leave the action on native click.
// A scroll, pointercancel or hand drag must never submit a decision.
export function showPress(e:PointerEvent){
 if(!e.isPrimary||e.button!==0)return
 const button=(e.target as Element).closest<HTMLElement>('button,summary')
 if(!button||button.matches(':disabled,[aria-disabled=true],.inhand')||
    button.closest(button.matches('.pile,.pickerSlot')?'.stillCards':'.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 // Clip the wave to the button. Never delay a click until it finishes.
 const ripple=button.matches('[data-ripple]')&&button.querySelector('i')
 if(ripple){
  const rect=button.getBoundingClientRect()
  const x=e.clientX-rect.left,y=e.clientY-rect.top
  const radius=Math.hypot(Math.max(x,rect.width-x),Math.max(y,rect.height-y))
  const origin='translate('+(x-button.clientLeft)+'px,'+(y-button.clientTop)+'px) '
  ripple.animate?.([{transform:origin+'scale(12)',opacity:1},
   {transform:origin+'scale('+radius*.58+')',opacity:.84,offset:.32},
   {transform:origin+'scale('+radius+')',opacity:0}],{duration:400,easing:'ease-out'})
  return
 }
 // The switches and speed controls have their own feedback.
 if(button.matches('[role=switch]')||button.closest('.botSpeed'))return
 button.animate?.([{opacity:.84},{opacity:1}],{duration:100,easing:'ease-out'})
}
// A release over the original button can still generate a click. The next
// press (or a keyboard click) should immediately work as usual.
export function suppressRelease(){
 const guard=new AbortController()
 const timer=window.setTimeout(stop,450)
 function stop(){window.clearTimeout(timer);guard.abort()}
 window.addEventListener('click',e=>{
  if(e.detail){e.preventDefault();e.stopImmediatePropagation()}
  stop()
 },{capture:true,signal:guard.signal})
 window.addEventListener('pointerdown',stop,{capture:true,signal:guard.signal})
 return stop
}

export function guardClicks(){
 let last:HTMLButtonElement|undefined,at=-Infinity,x=0,y=0,pointer=false
 let lastScroll:number|undefined
 return (e:MouseEvent)=>{
  const button=(e.target as Element).closest('button')
  if(!button)return
  const now=performance.now()
  // A draw or choice may replace its button before the second tap lands.
  const sameSpot=pointer&&e.detail>0&&Math.hypot(e.clientX-x,e.clientY-y)<12
  // Scrolling the page or the extra card list can bring a different
  // switch under the same fingertip. Keep guarding the original switch.
  const scroll=button.matches?.('.rules .switch')?e.pageY-e.clientY+(button.closest('.extraList')?.scrollTop??0):undefined
  const scrolled=scroll!==undefined&&lastScroll!==undefined&&Math.abs(scroll-lastScroll)>=12
  // A completed speed step can immediately be followed by another one.
  // Its separate in-flight lock and displayed tier reject duplicate writes.
  // A bot X can slide into the previous bot's slot. Keep the guard when
  // that slot instead becomes a human's X, Start, or another action.
  const bot=button.dataset?.botAction
  const repeatBot=(bot==='add'||bot==='remove')&&bot===last?.dataset?.botAction
  // Allow deliberate repeats of the same local control, never of a
  // different control that moved under the finger between taps.
  const local=button.dataset?.repeat!==undefined||button.dataset?.confirmRemove==='true'
  const intentionalRepeat=repeatBot||button===last&&(scroll!==undefined?!scrolled:local)
  if(!intentionalRepeat&&(button===last||sameSpot&&!scrolled)&&now-at<280&&!button.closest?.('.botSpeed')){
   // A continuous run of X taps must pause before it can kick a human.
   if(sameSpot&&last?.dataset?.botAction==='remove')at=now
   e.preventDefault()
   e.stopPropagation()
   return
  }
  pointer=e.detail>0
  lastScroll=scroll
  x=e.clientX;y=e.clientY
  last=button
  at=now
 }
}

// WebKit can run microtasks between focusout and focusin on a tap. Wait
// until the native focus transfer finishes before recovering a lost focus.
export function bindDialogFocus(root:HTMLDialogElement,active:()=>boolean){
 let frame=0
 function recover(){
  if(active()&&!document.hidden&&!root.contains(document.activeElement))
   (root.firstElementChild as HTMLElement)?.focus({preventScroll:true})
 }
 function blur(){
  if(!frame)frame=window.requestAnimationFrame(()=>{frame=0;recover()})
 }
 root.addEventListener('focusout',blur)
 document.addEventListener('visibilitychange',recover)
 return ()=>{
  root.removeEventListener('focusout',blur)
  document.removeEventListener('visibilitychange',recover)
  window.cancelAnimationFrame(frame)
 }
}

// A press anywhere on the track starts the drag immediately, including on iOS.
// Keep the native range for keyboard and assistive technology changes.
export const depthThumb=26
export function sliderEvents(setValue:(value:number)=>void,thumb:number){
 function drag(e:PointerEvent<HTMLInputElement>){
  const input=e.currentTarget
  if(input.disabled||!e.isPrimary)return
  if(e.type==='pointerdown'){
   if(e.button!==0)return
   // Capture the drag without forcing the dialog's keyboard focus outline.
   input.setPointerCapture(e.pointerId)
  }else if(!input.hasPointerCapture(e.pointerId))return
  e.preventDefault()
  const {left,width}=input.getBoundingClientRect()
  if(width<=thumb)return
  const fraction=Math.max(0,Math.min(1,(e.clientX-left-thumb/2)/(width-thumb)))
  const min=Number(input.min),max=Number(input.max),step=Number(input.step)||1
  const value=min+Math.round(fraction*(max-min)/step)*step
  if(value!==input.valueAsNumber)setValue(value)
 }
 return {onPointerDown:drag,onPointerMove:drag,onChange:(e:ChangeEvent<HTMLInputElement>)=>setValue(e.currentTarget.valueAsNumber)}
}

// Short sheets and the backdrop have no scroll range to contain a gesture.
export function containDialogScroll(e:WheelEvent|TouchEvent){
 const root=e.currentTarget
 if(!e.cancelable||e.ctrlKey||('touches' in e&&e.touches.length!==1))return
 if('touches' in e){
  // The slider owns the whole drag, even if a finger leaves its track.
  if(e.target instanceof HTMLInputElement&&e.target.type==='range'&&!e.target.disabled)return
  // A near-edge touch can be retargeted to the panel from the backdrop.
  const {clientX,clientY}=e.touches[0]
  if(document.elementFromPoint(clientX,clientY)===root)return e.preventDefault()
 }
 for(const node of e.composedPath()){
  if(node===root)break
  if(node instanceof HTMLElement&&node.scrollHeight>node.clientHeight&&getComputedStyle(node).overflowY==='auto')return
 }
 e.preventDefault()
}
