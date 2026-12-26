// WebKit can blur a field on mouse down. Keep its neighboring buttons
// under the pointer until release without capturing swipes or faking clicks.
function keepButtonPosition(panel:HTMLElement,options:AddEventListenerOptions,editing:()=>boolean,resume:()=>void){
 let pressed:number|undefined
 panel.addEventListener('pointerdown',e=>{
  if(editing()&&e.isPrimary&&e.button===0&&(e.target as Element).closest('button'))pressed=e.pointerId
 },options)
 function release(e:PointerEvent){
  if(pressed!==e.pointerId)return
  pressed=undefined
  resume()
 }
 window.addEventListener('pointerup',release,options)
 window.addEventListener('pointercancel',release,options)
 return {get held(){return pressed!==undefined},reset(){pressed=undefined}}
}

// Animate the measured boxes, not the viewport. The input changes position
// inside the form when the buttons switch rows, so undo the parent's scale
// for that first frame. Measuring before cancellation also handles reversals.
function nameMotion(form:HTMLElement,box:HTMLElement){
 const start=form.getBoundingClientRect(),field=box.getBoundingClientRect()
 return ()=>{
  const end=form.getBoundingClientRect(),target=box.getBoundingClientRect()
  if([start,end,field,target].some(r=>!r.width||!r.height))return []
  const sx=start.width/end.width,sy=start.height/end.height
  function move(el:HTMLElement,x:number,y:number,w:number,h:number){
   return el.animate([
    {transformOrigin:'0 0',transform:`translate3d(${x}px,${y}px,0) scale(${w},${h})`},
    {transformOrigin:'0 0',transform:'translate3d(0,0,0) scale(1,1)'}
   ],{duration:260,easing:'cubic-bezier(.22,.72,.2,1)'})
  }
  return [
   move(form,start.left-end.left,start.top-end.top,sx,sy),
   move(box,(field.left-start.left)/sx-(target.left-end.left),
    (field.top-start.top)/sy-(target.top-end.top),field.width/target.width/sx,field.height/target.height/sy)
  ]
 }
}

// Make space before Safari pans to the focused input. Only the entry panel
// needs the remaining height. Safari can report a stale pan even after Done.
export function bindHomeKeyboard(panel:HTMLElement){
 const viewport=window.visualViewport
 const touch=window.matchMedia('(any-pointer:coarse)')
 const controller=new AbortController()
 const options={signal:controller.signal}
 const form=panel.querySelector<HTMLElement>('.entry')
 let resting=0,width=0,shrunk=false,frame=0,lastSpace=-1
 const buttons=keepButtonPosition(panel,options,()=>!!resting,blur)
 const home=viewport&&window.CSS?.supports('-webkit-touch-callout','none')?panel.closest<HTMLElement>('main.home'):null
 let pinned=false
 let nameBox:HTMLElement|null=null
 let moves:Animation[]=[]
 function unpin(){
  if(!pinned)return
  pinned=false
  nameBox=null
  home!.removeAttribute('data-name-keyboard')
  home!.style.removeProperty('--name-pan')
  home!.style.removeProperty('--name-safe')
 }
 function pan(){
  if(!pinned||!viewport||viewport.scale!==1)return
  // Ignore stale offsets after Done. The same displacement applies to the
  // header and panel, never to dialogs or to the available height twice.
  const hidden=Math.max(0,window.innerHeight-viewport.height)
  if(!resting&&hidden<=1){unpin();return}
  home!.style.setProperty('--name-pan',Math.max(0,Math.min(hidden,viewport.offsetTop))+'px')
 }
 function layout(editing:boolean,animate=true,field?:HTMLInputElement){
  const box=home&&form&&!panel.hasAttribute('data-join')?form.querySelector<HTMLElement>('#name')?.parentElement:null
  const motion=animate&&form?.animate&&!document.hidden&&(!viewport||viewport.scale===1)&&
   !panel.closest('.calm')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const play=motion&&box&&form?nameMotion(form,box):null
  for(const move of moves)move.cancel()
  moves=[]
  if(editing&&home&&box){
   pinned=true
   nameBox=motion?box:null
   home.style.setProperty('--name-safe',window.getComputedStyle(home).getPropertyValue('--safe-top'))
   home.setAttribute('data-name-keyboard','')
  }
  if(editing){
   panel.setAttribute('data-editing','')
   resize()
   // Let Safari choose its scroll target at the final layout coordinates,
   // before applying any visual transform to the input or its ancestors.
   field?.focus({preventScroll:true})
  }else{
   lastSpace=-1
   panel.removeAttribute('data-editing')
   panel.style.removeProperty('--entry-space')
  }
  if(play){
   moves=play()
   const hero=!editing&&panel.querySelector<HTMLElement>('.hero')
   if(hero)moves.push(hero.animate([{opacity:0},{opacity:1}],{duration:180,delay:80,fill:'backwards'}))
  }else if(motion&&form)moves=[form.animate([{opacity:.55},{opacity:1}],{duration:130,easing:'ease-out'})]
  if(!animate)unpin()
  else if(!editing)pan()
 }
 function reset(animate=true){
  window.cancelAnimationFrame(frame)
  buttons.reset()
  if(!resting&&animate)return
  resting=0
  shrunk=false
  layout(false,animate)
 }
 // Touch laptops also report a coarse pointer. Pre-size only on phone
 // layouts. Larger screens can wait for a real keyboard inset.
 function compact(){
  const large=window.innerWidth>735&&(window.innerHeight>500||window.innerWidth>960)
  return touch.matches&&(!large||!!viewport&&viewport.scale===1&&viewport.height<window.innerHeight-80)
 }
 function resize(){
  if(document.hidden||viewport&&viewport.scale!==1)return
  pan()
  if(!resting){
   if(viewport&&viewport.height<window.innerHeight-80)focus()
   return
  }
  const visible=Math.min(window.innerHeight,viewport?.height??window.innerHeight)
  if(visible<=0)return
  if(width!==window.innerWidth){
   if(pinned)home!.style.removeProperty('--name-safe')
   width=window.innerWidth
   resting=window.innerHeight
   shrunk=false
  }
  if(visible<resting-80)shrunk=true
  // Android Back can dismiss the keyboard without blurring the field.
  else if(shrunk&&!buttons.held){reset();return}
  // The panel moves with the visible origin. Use layout offsets so a
  // scroll-only event cannot change the available space or its breakpoints.
  const space=Math.max(0,Math.floor(visible-panel.offsetTop-(pinned?home!.offsetTop:0)))
  if(space===lastSpace)return
  // A short keyboard viewport can remove the picker. Retarget only when
  // the actual row layout changes, never on every keyboard animation frame.
  const box=lastSpace>=0&&pinned?nameBox:null
  const before=box?.offsetTop
  const play=form&&box?nameMotion(form,box):null
  panel.style.setProperty('--entry-space',space+'px')
  if(play&&box?.offsetTop!==before){
   for(const move of moves)move.cancel()
   moves=play()
  }
  lastSpace=space
 }
 function begin(field?:HTMLInputElement){
  window.cancelAnimationFrame(frame)
  if(resting){resize();return}
  resting=window.innerHeight
  width=window.innerWidth
  layout(true,true,field)
 }
 function focus(){
  if(compact()&&panel.querySelector('input:focus'))begin()
 }
 // Prepare the compact layout before Safari chooses the keyboard's scroll
 // target. Keep native selection and never activate a canceled gesture.
 panel.addEventListener('mousedown',e=>{
  if(resting||!compact()||e.button!==0||!(e.target instanceof HTMLInputElement))return
  panel.setAttribute('data-focusing','')
  try{
   begin(e.target)
  }finally{
   panel.removeAttribute('data-focusing')
   if(!panel.querySelector('input:focus'))reset(false)
  }
 },options)
 panel.addEventListener('focusin',focus,options)
 panel.addEventListener('click',focus,options)
 function blur(){
  window.cancelAnimationFrame(frame)
  frame=window.requestAnimationFrame(()=>{if(!buttons.held&&!panel.querySelector('input:focus'))reset()})
 }
 panel.addEventListener('focusout',blur,options)
 if(home)viewport?.addEventListener('scroll',pan,options)
 viewport?.addEventListener('resize',resize,options)
 window.addEventListener('resize',resize,options)
 window.addEventListener('pagehide',()=>reset(false),options)
 function resume(){
  if(document.hidden)return
  buttons.reset()
  if(!panel.querySelector('input:focus'))reset(false)
  else if(resting)resize()
  else if(viewport&&viewport.height<window.innerHeight-80)focus()
 }
 window.addEventListener('pageshow',resume,options)
 document.addEventListener('visibilitychange',resume,options)
 focus()
 return()=>{controller.abort();reset(false)}
}

// Use the visible rectangle once. A browser that has already resized its
// layout viewport must not lose the keyboard height a second time.
function fitSheet(dialog:HTMLDialogElement,height:number){
 const hidden=window.innerHeight-height
 const top=Math.max(0,Math.min(hidden,window.visualViewport?.offsetTop??0))
 const size=hidden>1?height+'px':''
 const offset=size?top+'px':''
 if(dialog.style.height!==size){
  dialog.style.height=size
  dialog.toggleAttribute?.('data-fitted',!!size)
 }
 if(dialog.style.top!==offset)dialog.style.top=offset
}

// A React callback ref shared by lobby presets and gameplay card search.
// Scroll only the owning surface, leaving native gestures and zoom alone.
export function bindEditor(field:HTMLInputElement|null){
 if(!field)return
 const dialog=field.closest('dialog')
 const surface=field.closest<HTMLElement>('.modal,.lobbyScroll')
 if(!surface)return
 const viewport=window.visualViewport
 const controller=new AbortController()
 const options={signal:controller.signal}
 const buttons=keepButtonPosition(surface,options,()=>document.activeElement===field,schedule)
 let frame=0,fitted=false
 function reset(){
  if(!fitted)return
  fitted=false
  if(dialog)fitSheet(dialog,window.innerHeight)
  else surface!.style.removeProperty('--keyboard-gap')
 }
 function fit(){
  frame=0
  if(buttons.held||document.hidden)return
  if(document.activeElement!==field){reset();return}
  if(viewport&&viewport.scale!==1)return
  const height=Math.floor(Math.min(window.innerHeight,viewport?.height??window.innerHeight))
  if(height<=0)return
  fitted=true
  if(dialog)fitSheet(dialog,height)
  else{
   const gap=Math.max(0,window.innerHeight-height)
   surface!.style.setProperty('--keyboard-gap',gap+'px')
   if(!gap||getComputedStyle(surface!).overflowY!=='auto')return
  }
  const area=surface!.getBoundingClientRect(),input=field!.getBoundingClientRect()
  const bottom=Math.min(area.bottom,height+(viewport?.offsetTop??0))-8
  const top=Math.max(area.top,viewport?.offsetTop??0)+8
  if(input.top<top)surface!.scrollTop+=input.top-top
  else if(input.bottom>bottom)surface!.scrollTop+=input.bottom-bottom
 }
 function schedule(){
  if(!frame&&(fitted||document.activeElement===field))frame=window.requestAnimationFrame(fit)
 }
 field.addEventListener('focus',schedule,options)
 field.addEventListener('blur',schedule,options)
 viewport?.addEventListener('resize',schedule,options)
 viewport?.addEventListener('scroll',schedule,options)
 window.addEventListener('resize',schedule,options)
 window.addEventListener('pageshow',schedule,options)
 document.addEventListener('visibilitychange',()=>{buttons.reset();schedule()},options)
 return()=>{controller.abort();window.cancelAnimationFrame(frame);reset()}
}

// A fixed dialog stays as tall as Safari's layout viewport while the
// keyboard shrinks and pans the visible part of the screen independently.
export function bindDeleteKeyboard(box:HTMLElement,field:HTMLInputElement){
 const dialog=box.closest('dialog')!
 const actions=box.querySelector<HTMLElement>('.eraseActions')!
 const viewport=window.visualViewport
 const controller=new AbortController()
 const options={signal:controller.signal}
 let frame=0,resting=0,width=0,shrunk=false
 const buttons=keepButtonPosition(box,options,()=>!!resting,schedule)
 function editing(on:boolean){
  if(on===!!resting)return
  resting=on?window.innerHeight:0
  width=window.innerWidth
  shrunk=false
  box.toggleAttribute('data-typing',on)
  box.scrollTop=0
 }
 function begin(){
  editing(true)
  schedule()
 }
 function reset(){
  fitSheet(dialog,window.innerHeight)
 }
 function fit(){
  frame=0
  if(buttons.held||document.hidden)return
  if(document.activeElement!==field)editing(false)
  if(viewport&&viewport.scale!==1)return
  const height=Math.floor(viewport?.height??window.innerHeight)
  if(height<=0)return
  fitSheet(dialog,height)
  if(!resting)return
  // Back can dismiss a software keyboard without blurring the field.
  // Rotation changes the resting height even while the keyboard stays up.
  if(width!==window.innerWidth){
   width=window.innerWidth
   resting=window.innerHeight
   shrunk=false
  }
  if(height<resting-80)shrunk=true
  else if(shrunk){editing(false);return}
  const area=box.getBoundingClientRect(),input=field.getBoundingClientRect()
  const bottom=area.bottom-10
  // Scroll the sheet only. In short landscape windows prioritize the
  // typing field over the buttons if they cannot fit together.
  const reveal=Math.max(0,actions.getBoundingClientRect().bottom-bottom)
  const available=input.top-area.top-10
  const move=Math.max(input.bottom-bottom,Math.min(reveal,available))
  if(move)box.scrollTop+=move
 }
 function schedule(){
  if(!frame)frame=window.requestAnimationFrame(fit)
 }
 // Collapse synchronously on focus. Keep the same input and caret mounted.
 field.addEventListener('focus',begin,options)
 field.addEventListener('click',begin,options)
 field.addEventListener('input',begin,options)
 field.addEventListener('blur',schedule,options)
 viewport?.addEventListener('resize',schedule,options)
 viewport?.addEventListener('scroll',schedule,options)
 window.addEventListener('resize',schedule,options)
 window.addEventListener('pageshow',schedule,options)
 document.addEventListener('visibilitychange',()=>{buttons.reset();schedule()},options)
 schedule()
 return()=>{
  controller.abort()
  window.cancelAnimationFrame(frame)
  editing(false)
  reset()
 }
}
