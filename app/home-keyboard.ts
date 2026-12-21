// Make space before Safari pans to the focused input. Only the entry panel
// needs the remaining height. Safari can report a stale pan even after Done.
export function bindHomeKeyboard(panel:HTMLElement){
 const viewport=window.visualViewport
 const touch=window.matchMedia('(any-pointer:coarse)')
 const controller=new AbortController()
 const options={signal:controller.signal}
 let resting=0,shrunk=false,frame=0
 function reset(){
  window.cancelAnimationFrame(frame)
  resting=0
  shrunk=false
  panel.removeAttribute('data-editing')
  panel.style.removeProperty('--entry-space')
 }
 function resize(){
  if(!resting||document.hidden||viewport&&viewport.scale!==1)return
  const visible=Math.min(window.innerHeight,viewport?.height??window.innerHeight)
  if(!visible)return
  if(visible<resting-80)shrunk=true
  // Android Back can dismiss the keyboard without blurring the field.
  else if(shrunk){reset();return}
  panel.style.setProperty('--entry-space',Math.max(0,Math.floor(visible-panel.offsetTop))+'px')
 }
 function focus(){
  if(!touch.matches||!panel.querySelector('input:focus'))return
  window.cancelAnimationFrame(frame)
  resting||=window.innerHeight
  panel.setAttribute('data-editing','')
  resize()
 }
 panel.addEventListener('focusin',focus,options)
 panel.addEventListener('click',focus,options)
 panel.addEventListener('focusout',()=>{
  frame=window.requestAnimationFrame(()=>{if(!panel.querySelector('input:focus'))reset()})
 },options)
 viewport?.addEventListener('resize',resize,options)
 window.addEventListener('resize',resize,options)
 window.addEventListener('pagehide',reset,options)
 window.addEventListener('pageshow',focus,options)
 focus()
 return()=>{controller.abort();reset()}
}
