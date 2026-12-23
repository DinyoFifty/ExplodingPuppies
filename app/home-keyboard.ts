// Make space before Safari pans to the focused input. Only the entry panel
// needs the remaining height. Safari can report a stale pan even after Done.
export function bindHomeKeyboard(panel:HTMLElement){
 const viewport=window.visualViewport
 const touch=window.matchMedia('(any-pointer:coarse)')
 const controller=new AbortController()
 const options={signal:controller.signal}
 const form=panel.querySelector<HTMLElement>('.entry')
 let resting=0,shrunk=false,frame=0
 let pressed:number|undefined
 let fade:Animation|undefined
 function layout(editing:boolean,animate=true){
  fade?.cancel()
  if(editing){
   panel.setAttribute('data-editing','')
   resize()
  }else{
   panel.removeAttribute('data-editing')
   panel.style.removeProperty('--entry-space')
  }
  // WebKit can pan to the field's first painted position. Keep the field
  // and all its ancestors at their final coordinates throughout focus.
  if(animate&&form?.animate&&!document.hidden&&(!viewport||viewport.scale===1)&&
     !panel.closest('.calm')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   fade=form.animate([{opacity:.55},{opacity:1}],{duration:130,easing:'ease-out'})
  }
 }
 function reset(animate=true){
  window.cancelAnimationFrame(frame)
  pressed=undefined
  if(!resting&&animate)return
  resting=0
  shrunk=false
  layout(false,animate)
 }
 function resize(){
  if(!resting||document.hidden||viewport&&viewport.scale!==1)return
  const visible=Math.min(window.innerHeight,viewport?.height??window.innerHeight)
  if(!visible)return
  if(visible<resting-80)shrunk=true
  // Android Back can dismiss the keyboard without blurring the field.
  else if(shrunk&&pressed===undefined){reset();return}
  panel.style.setProperty('--entry-space',Math.max(0,Math.floor(visible-panel.offsetTop))+'px')
 }
 function begin(){
  window.cancelAnimationFrame(frame)
  if(resting){resize();return}
  resting=window.innerHeight
  layout(true)
 }
 function focus(){
  if(touch.matches&&panel.querySelector('input:focus'))begin()
 }
 // Prepare the compact layout before Safari chooses the keyboard's scroll
 // target. Keep native selection and never activate a canceled gesture.
 panel.addEventListener('mousedown',e=>{
  if(resting||!touch.matches||e.button!==0||!(e.target instanceof HTMLInputElement))return
  panel.setAttribute('data-focusing','')
  try{
   begin()
   e.target.focus({preventScroll:true})
  }finally{
   panel.removeAttribute('data-focusing')
   if(!panel.querySelector('input:focus'))reset(false)
  }
 },options)
 panel.addEventListener('focusin',focus,options)
 panel.addEventListener('click',focus,options)
 // WebKit can blur the field on mouse down. Keep the button under the
 // pointer until release, without synthesizing a click or capturing a swipe.
 function blur(){
  window.cancelAnimationFrame(frame)
  frame=window.requestAnimationFrame(()=>{if(pressed===undefined&&!panel.querySelector('input:focus'))reset()})
 }
 panel.addEventListener('pointerdown',e=>{
  if(resting&&e.isPrimary&&e.button===0&&(e.target as Element).closest('button'))pressed=e.pointerId
 },options)
 function release(e:PointerEvent){
  if(pressed!==e.pointerId)return
  pressed=undefined
  blur()
 }
 panel.addEventListener('focusout',blur,options)
 window.addEventListener('pointerup',release,options)
 window.addEventListener('pointercancel',release,options)
 viewport?.addEventListener('resize',resize,options)
 window.addEventListener('resize',resize,options)
 window.addEventListener('pagehide',()=>reset(false),options)
 window.addEventListener('pageshow',focus,options)
 focus()
 return()=>{controller.abort();reset(false)}
}
