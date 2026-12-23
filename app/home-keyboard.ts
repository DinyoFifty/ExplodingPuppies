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
 let slides:Animation[]=[]
 // Change the layout once, then move the live form from its previous
 // position. A quick reversal starts where the form is on screen now.
 function layout(editing:boolean,animate=true){
  const move=animate&&form?.animate&&!document.hidden&&(!viewport||viewport.scale===1)&&
   !panel.closest('.calm')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const parts=move?[form,...form.children]:[]
  const from=parts.map(el=>el.getBoundingClientRect())
  for(const slide of slides)slide.cancel()
  slides=[]
  if(editing){
   panel.setAttribute('data-editing','')
   resize()
  }else{
   panel.removeAttribute('data-editing')
   panel.style.removeProperty('--entry-space')
  }
  if(!move)return
  const to=parts.map(el=>el.getBoundingClientRect())
  if(!from[0].height||!to[0].height)return
  const center=(r:DOMRect)=>r.top+r.height/2
  const scale=from[0].height/to[0].height
  const travel=center(from[0])-center(to[0])
  if(Math.abs(travel)<1&&Math.abs(from[0].height-to[0].height)<1)return
  // Scale the card shell, counter the scale on its contents and move each
  // row from its own center. The focused field stays live throughout.
  const timing={duration:260,easing:'cubic-bezier(.38,.05,.36,1)'}
  parts.forEach((part,i)=>{
   if(!to[i].height)return
   // The actions change from two rows to one. Fade the new layout in
   // together instead of moving the buttons through one another.
   if(!from[i].height||part.matches('.big')&&Math.abs(from[i].width-to[i].width)>40){
    slides.push(part.animate([{opacity:0},{opacity:1}],{
     delay:editing?35:105,duration:120,fill:'backwards',easing:'ease-out'
    }))
    return
   }
   if(part.matches('.picker')){
    const pup=part.querySelector('.portrait')
    if(pup)slides.push(pup.animate([{scale:String(from[i].height/to[i].height)},{scale:'1'}],timing))
   }
   const y=i?(center(from[i])-center(from[0]))/scale-(center(to[i])-center(to[0])):travel
   const k=i?1/scale:scale
   slides.push(part.animate([
    {transform:`translateY(${y}px) scaleY(${k})`},
    {transform:'translateY(0) scaleY(1)'}
   ],timing))
  })
  // Let WebKit paint the starting geometry before the motion clock runs.
  // A blur, refocus or navigation can replace the group before that paint.
  const group=slides
  for(const slide of group)slide.pause()
  window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>{
   if(group===slides)for(const slide of group)slide.play()
  }))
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
 function focus(){
  if(!touch.matches||!panel.querySelector('input:focus'))return
  window.cancelAnimationFrame(frame)
  if(resting){resize();return}
  resting=window.innerHeight
  layout(true)
 }
 // Use the trusted mouse down (including the one following a touch tap).
 // Leave selection, the native keyboard and canceled gestures to the browser.
 panel.addEventListener('mousedown',e=>{
  if(!resting&&touch.matches&&e.button===0&&e.target instanceof HTMLInputElement)
   e.target.focus({preventScroll:true})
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
