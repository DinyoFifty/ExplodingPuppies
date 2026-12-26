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

const focusTiming={duration:260,easing:'cubic-bezier(.22,.72,.2,1)'}

// Safari may choose its scroll target after focus() returns. Keep the real
// editor out of that measurement during the move. Only paint text in its
// place, never another focusable control or a second autofill field.
function presentName(field:HTMLInputElement){
 const box=field.parentElement
 const text=document.createElement('span')
 text.className='namePreview'
 text.setAttribute('aria-hidden','true')
 text.textContent=field.value||field.placeholder
 field.insertAdjacentElement('afterend',text)
 function restore(){
  text.remove()
  field.removeEventListener('beforeinput',restore)
  field.removeEventListener('input',restore)
  box?.removeEventListener('pointerdown',restore)
 }
 field.addEventListener('beforeinput',restore)
 field.addEventListener('input',restore)
 box?.addEventListener('pointerdown',restore)
 return restore
}

// Measure before canceling an interrupted transition. The paper changes
// aspect ratio, so compensate its children individually to keep the puppy
// round and the label and actions clear of the nickname field.
function nameMotion(form:HTMLElement,box:HTMLElement){
 const start=form.getBoundingClientRect()
 const parts=[box,...form.querySelectorAll<HTMLElement>('.pickTitle,.picker>*,.breedName>*,label,.big,.warning')]
 const before=parts.map(el=>el.getBoundingClientRect())
 return ()=>{
  const end=form.getBoundingClientRect()
  if(!start.height||!end.height||!start.width||!end.width)return []
  const sx=start.width/end.width,sy=start.height/end.height
  const after=parts.map(el=>el.getBoundingClientRect())
  function move(el:HTMLElement,x:number,y:number,w:number,h:number){
   return el.animate([
    {transformOrigin:'0 0',transform:`translate3d(${x}px,${y}px,0) scale(${w},${h})`},
    {transformOrigin:'0 0',transform:'translate3d(0,0,0) scale(1,1)'}
   ],focusTiming)
  }
  const animations=[move(form,start.left-end.left,start.top-end.top,sx,sy)]
  parts.forEach((el,i)=>{
   const from=before[i],to=after[i]
   if(!from.width||!to.width||!from.height||!to.height)return
   // The action buttons change from stacked to side by side. Keep their
   // new columns, and reveal the stacked rows as room opens below the field.
   if(el.classList.contains('big')&&to.width>from.width*1.5){
    animations.push(el.animate([{opacity:0},{opacity:0,offset:.42},{opacity:1}],focusTiming))
    return
   }
   if(el.classList.contains('big')&&from.width>to.width*1.5){
    animations.push(move(el,0,0,1,1/sy))
    return
   }
   // The breed name is centered in a flexible column. Match the font
   // height, not the width of the empty space around the text.
   const height=from.height/to.height
   const width=el.tagName==='SPAN'?height:from.width/to.width
   const x=from.left+(from.width-to.width*width)/2
   animations.push(move(el,(x-start.left)/sx-(to.left-end.left),
    (from.top-start.top)/sy-(to.top-end.top),width/sx,height/sy))
  })
  return animations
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
 let pinned=false,origin=0
 let restoreName:(()=>void)|undefined
 let logo:Animation|undefined
 let nameBox:HTMLElement|null=null
 let moves:Animation[]=[]
 function unpin(){
  if(!pinned)return
  pinned=false
  nameBox=null
  home!.removeAttribute('data-name-keyboard')
  home!.style.removeProperty('--name-pan')
  home!.style.removeProperty('--name-safe')
  home!.style.removeProperty('--name-height')
  // Safari can leave the outer artwork scrolled to its bottom after Done.
  // Recover the pre-focus extent behind the toolbar, without scrolling a modal.
  if(home!.isConnected&&viewport?.scale===1&&window.scrollY!==origin&&!home!.querySelector('dialog[open]'))
   window.scrollTo({top:origin,behavior:'instant'})
 }
 function pan(){
  if(!pinned||!viewport||viewport.scale!==1||viewport.height<=0)return
  // Ignore stale offsets after Done. The same displacement applies to the
  // header and panel, never to dialogs or to the available height twice.
  const hidden=Math.max(0,window.innerHeight-viewport.height)
  if(!resting&&hidden<=80){unpin();return}
  const offset=Math.max(0,Math.min(hidden,viewport.offsetTop))
  home!.style.setProperty('--name-pan',offset+'px')
  home!.style.setProperty('--name-height',viewport.height+'px')
 }
 function layout(editing:boolean,animate=true,field?:HTMLInputElement){
  const box=home&&form&&!panel.hasAttribute('data-join')?form.querySelector<HTMLElement>('#name')?.parentElement:null
  const motion=animate&&form?.animate&&!document.hidden&&(!viewport||viewport.scale===1)&&
   !panel.closest('.calm')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const play=motion&&box&&form?nameMotion(form,box):null
  const hero=play&&window.innerWidth<=735?panel.querySelector<HTMLElement>('.hero'):null
  const mark=hero?.querySelector('h1')
  const progress=logo?.effect?.getComputedTiming().progress
  logo?.cancel()
  logo=undefined
  restoreName?.()
  restoreName=undefined
  if(editing&&mark)panel.style.setProperty('--mark-height',mark.offsetHeight+'px')
  else panel.style.removeProperty('--mark-height')
  for(const move of moves)move.cancel()
  moves=[]
  if(editing&&home&&box){
   if(!pinned)origin=window.scrollY
   pinned=true
   nameBox=motion?box:null
   home.style.setProperty('--name-safe',window.getComputedStyle(home).getPropertyValue('--safe-top'))
   home.setAttribute('data-name-keyboard','')
  }
  if(editing){
   panel.setAttribute('data-editing','')
   resize()
   if(field&&play)restoreName=presentName(field)
   field?.focus({preventScroll:true})
  }else{
   lastSpace=-1
   panel.removeAttribute('data-editing')
   panel.style.removeProperty('--entry-space')
  }
  if(play){
   moves=play()
   const restore=restoreName
   if(restore){
    if(moves.length)moves[0].finished.then(restore,restore)
    else restore()
   }
   if(hero&&mark){
    // Keep the emblem's top edge under the header while the form takes
    // its space. Reverse from the current scale on a quick second tap.
    const from=progress==null?(editing?1:0):editing?progress:1-progress
    logo=hero.animate([
     {transform:'scale('+from+')',opacity:from},
     {transform:editing?'scale(0)':'scale(1)',opacity:editing?0:1}
    ],focusTiming)
   }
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
 function activate(field:HTMLInputElement){
  panel.setAttribute('data-focusing','')
  try{
   begin(field)
  }finally{
   panel.removeAttribute('data-focusing')
   if(!panel.querySelector('input:focus'))reset(false)
  }
 }
 // Handle the first completed tap in the user gesture, before Safari's
 // synthetic mouse sequence can focus the original, low field a second time.
 if(home){
  let tap:Touch|undefined,down=0
  panel.addEventListener('touchstart',e=>{
   tap=e.touches.length===1?e.touches[0]:undefined
   down=e.timeStamp
  },options)
  panel.addEventListener('touchcancel',()=>{tap=undefined},options)
  panel.addEventListener('touchend',e=>{
   const start=tap,end=e.changedTouches[0]
   tap=undefined
   if(!start||!end||e.defaultPrevented||e.timeStamp-down>450||start.identifier!==end.identifier||e.touches.length||!e.cancelable||
      Math.hypot(end.clientX-start.clientX,end.clientY-start.clientY)>10||
      resting||!compact()||viewport?.scale!==1||panel.hasAttribute('data-join')||
      !(e.target instanceof HTMLInputElement)||e.target.id!=='name')return
   activate(e.target)
   if(document.activeElement===e.target)e.preventDefault()
  },{...options,passive:false})
 }
 panel.addEventListener('mousedown',e=>{
  if(resting||!compact()||e.button!==0||!(e.target instanceof HTMLInputElement))return
  activate(e.target)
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
