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

const focusTiming={duration:380,easing:'cubic-bezier(.32,.16,.26,1)'}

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

function mix(from:number,to:number,t:number){return from+(to-from)*t}

function ease(start:number,end:number,t:number){
 const x=Math.max(0,Math.min(1,(t-start)/(end-start)))
 return x*x*(3-2*x)
}

// Stretch, compress just past the compact width, then spring back. Only
// close the vertical gap once the inner edges have cleared each other.
function roomProgress(t:number,opening:boolean){
 const p=opening?t:1-t
 const stretch=ease(0,.125,p)-ease(.125,.32,p)
 const squeeze=ease(.47,.68,p)-ease(.68,.86,p)
 const rebound=ease(.72,.86,p)-ease(.86,1,p)
 const across=ease(.125,.625,p)-.045*stretch+.085*squeeze-.015*rebound
 const together=ease(.55,.94,p)
 const lift=1-.045*stretch+.07*squeeze-.025*rebound
 return {across:opening?across:1-across,together:opening?together:1-together,lift}
}

// Capture the painted positions before canceling an interrupted move.
function nameMotion(form:HTMLElement,box:HTMLElement){
 const parts=[box,...form.querySelectorAll<HTMLElement>('.savedGames,.savedRetry,.pickTitle,.picker>*,.breedName>*,label,.big,.warning')]
 const create=parts.findIndex(el=>el.classList.contains('gold'))
 const join=parts.findIndex(el=>el.classList.contains('mint'))
 const labels=parts.map(el=>el.classList.contains('big')?el.querySelector<HTMLElement>('.roomAction'):null)
 function measure(){
  return {paper:form.getBoundingClientRect(),parts:parts.map(el=>el.getBoundingClientRect()),
   labels:labels.map(el=>el?.getBoundingClientRect())}
 }
 const before=measure()
 return ()=>{
  // Revealing the picker on short screens restarts its avatar-selection
  // animation. Measure its settled size so it doesn't bounce a second time.
  const portrait=parts.find(el=>el.classList.contains('portrait'))
  for(const effect of portrait?.getAnimations()??[]){
   if('animationName' in effect&&effect.animationName==='pupIn')effect.finish()
  }
  const after=measure(),start=before.paper,end=after.paper
  if(!start.height||!end.height||!start.width||!end.width)return []
  const stacked=(rects:DOMRect[])=>rects[create].right>rects[join].left
  const pair=create>=0&&join>=0&&[before,after].every(({parts})=>parts[create].width&&parts[join].width)
  const split=pair&&stacked(before.parts)!==stacked(after.parts)
  const opening=split&&stacked(before.parts)
  const gap=(rects:DOMRect[])=>rects[join].top-rects[create].top
  const gapChange=split?gap(after.parts)-gap(before.parts):0
  // Keep the paper behind the lower button as Join comes up alongside
  // Create. Sample the inverse scales once, without per-frame layout reads.
  const frames=Array.from({length:17},(_,i)=>{
   const t=i/16
   const {across,together,lift}=split?roomProgress(t,opening):{across:t,together:t,lift:1}
   const extra=(together-t)*gapChange
   const sx=mix(start.width,end.width,t)/end.width,sy=(mix(start.height,end.height,t)+extra)/end.height
   return {t,across,extra,lift,sx,sy}
  })
  function pose(x:number,y:number,w:number,h:number){
   return {transformOrigin:'0 0',transform:`translate3d(${x}px,${y}px,0) scale(${w},${h})`}
  }
  const animations=[form.animate(frames.map(({t,sx,sy})=>
   pose((start.left-end.left)*(1-t),(start.top-end.top)*(1-t),sx,sy)),focusTiming)]
  parts.forEach((el,i)=>{
   const from=before.parts[i],to=after.parts[i]
   if(!to.width||!to.height)return
   if(!from.width||!from.height){
    // On short screens some rows only fit once the keyboard has closed.
    animations.push(el.animate(frames.map(({t,sx,sy})=>{
     const scale=mix(.72,1,t)
     return {opacity:Math.max(0,2*t-1),transform:`scale(${scale/sx},${scale/sy})`}
    }),focusTiming))
    return
   }
   const action=i===create||i===join
   // Size text by its line height. The title and breed are centered,
   // while Nickname stays aligned to the left of the field.
   const centered=el.tagName==='SPAN'||el.classList.contains('pickTitle')
   const width=centered||el.tagName==='LABEL'?to.width*from.height/to.height:from.width
   const left=from.left-start.left+(centered?(from.width-width)/2:0)
   const caption=labels[i],a=before.labels[i],b=after.labels[i]
   const content:Keyframe[]=[]
   const keys=frames.map(({t,across,extra,lift,sx,sy})=>{
    const natural=mix(width,to.width,t),height=mix(from.height,to.height,t)
    const size=action?mix(width,to.width,across):natural
    // Anchor Create's left edge and Join's right edge to the moving paper.
    const x=mix(left,to.left-end.left,t)+(i===join?natural-size:0)
    const y=mix(from.top-start.top,to.top-end.top,t)+(i===join?extra:0)
    const w=size/to.width,h=height*(action?lift:1)/to.height
    // Counter the stretch and keep the caption inside even on narrow phones.
    if(a&&b&&b.width&&b.height){
     const fit=Math.min(1,(size-10)/mix(a.width,b.width,t))
     content.push({transform:`scale(${mix(a.width/b.width,1,t)*fit/w},${mix(a.height/b.height,1,t)*fit/h})`})
    }
    return pose(x/sx-(to.left-end.left),y/sy-(to.top-end.top),w/sx,h/sy)
   })
   animations.push(el.animate(keys,focusTiming))
   if(caption&&content.length)animations.push(caption.animate(content,focusTiming))
  })
  return animations
 }
}

// Safari can pan without scrolling the document. The pan locates the
// visible rectangle, it does not reduce its height a second time.
export function keyboardFrame(layout:number,viewport:Pick<VisualViewport,'height'|'offsetTop'|'scale'>|null,rest=layout){
 if(viewport&&(viewport.scale!==1||viewport.height<=0))return null
 const height=Math.min(layout,viewport?.height??layout)
 const inset=layout-height
 const pan=Math.max(0,Math.min(inset,viewport?.offsetTop??0))
 return {height,inset,pan,open:rest-height>80}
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
 let pinned=false,origin=0,lastPan=-1,lastHeight=-1
 let restoreName:(()=>void)|undefined
 let logo:Animation|undefined
 let nameBox:HTMLElement|null=null
 let moves:Animation[]=[]
 let firstPaint=0
 function holdStart(group:Animation[]){
  for(const animation of group){
   animation.pause()
   animation.currentTime=0
  }
 }
 function startOnPaint(){
  holdStart(moves)
  if(logo)holdStart([logo])
  // A long keyboard handoff between the first two frames shouldn't
  // consume the spring. Then let the compositor run the rest normally.
  firstPaint=window.requestAnimationFrame(start=>{
   firstPaint=window.requestAnimationFrame(now=>{
    firstPaint=0
    const elapsed=Math.min(32,now-start)
    for(const move of logo?[...moves,logo]:moves){
     move.currentTime=elapsed
     move.play()
    }
   })
  })
 }
 function unpin(){
  if(!pinned)return
  pinned=false
  lastHeight=lastPan=-1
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
  if(!pinned)return
  const view=keyboardFrame(window.innerHeight,viewport)
  if(!view)return
  if(!resting&&!view.open){unpin();return}
  if(lastPan!==view.pan)home!.style.setProperty('--name-pan',view.pan+'px')
  if(lastHeight!==view.height)home!.style.setProperty('--name-height',view.height+'px')
  lastPan=view.pan
  lastHeight=view.height
 }
 function layout(editing:boolean,animate=true,field?:HTMLInputElement){
  const box=home&&form&&!panel.hasAttribute('data-join')?form.querySelector<HTMLElement>('#name')?.parentElement:null
  const motion=animate&&form?.animate&&!document.hidden&&(!viewport||viewport.scale===1)&&
   !panel.closest('.calm')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const play=motion&&box&&form?nameMotion(form,box):null
  const hero=play&&window.innerWidth<=735?panel.querySelector<HTMLElement>('.hero'):null
  const mark=hero?.querySelector('h1')
  const logoScale=hero&&(firstPaint||logo?.playState==='running')?Number(window.getComputedStyle(hero).opacity):undefined
  if(firstPaint)window.cancelAnimationFrame(firstPaint)
  firstPaint=0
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
    const from=logoScale??(editing?1:0)
    logo=hero.animate([
     {transform:'scale('+from+')',opacity:from},
     {transform:editing?'scale(0)':'scale(1)',opacity:editing?0:1}
    ],focusTiming)
   }
   if(field&&moves.length)startOnPaint()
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
  return touch.matches&&(!large||!!keyboardFrame(window.innerHeight,viewport)?.open)
 }
 function resize(){
  if(document.hidden||viewport&&viewport.scale!==1)return
  pan()
  if(!resting){
   if(keyboardFrame(window.innerHeight,viewport)?.open)focus()
   return
  }
  if(width!==window.innerWidth){
   if(pinned)home!.style.removeProperty('--name-safe')
   lastSpace=-1
   width=window.innerWidth
   resting=window.innerHeight
   shrunk=false
  }
  const view=keyboardFrame(window.innerHeight,viewport,resting)
  if(!view)return
  if(view.open)shrunk=true
  // Android Back can dismiss the keyboard without blurring the field.
  else if(shrunk&&!buttons.held){reset();return}
  // The panel moves with the visible origin. Use layout offsets so a
  // scroll-only event cannot change the available space or its breakpoints.
  const available=Math.max(0,Math.floor(view.height-panel.offsetTop-(pinned?home!.offsetTop:0)))
  // A suggestion bar can retract and expand again while typing. Keep
  // the tighter row layout until dismissal or rotation to avoid a drop.
  const space=pinned&&shrunk&&lastSpace>=0?Math.min(lastSpace,available):available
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
   if(firstPaint)holdStart(moves)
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
  else if(keyboardFrame(window.innerHeight,viewport)?.open)focus()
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
 const lobby=!dialog&&viewport&&window.CSS?.supports('-webkit-touch-callout','none')&&
  window.matchMedia('(any-pointer:coarse)').matches?surface.closest<HTMLElement>('main.lobby'):null
 const header=lobby?.querySelector<HTMLElement>('.nav')
 const anchor=lobby&&field.form?.hasAttribute('data-keyboard-anchor')?field.form:field
 const controller=new AbortController()
 const options={signal:controller.signal}
 const buttons=keepButtonPosition(surface,options,()=>document.activeElement===field,schedule)
 let frame=0,fitted=false,pinnedWidth=0,closingUntil=0
 // Safari pans the visible rectangle independently of the lobby's own
 // scroll position. Cancel that displacement without animating the header.
 function pin(offset:number){
  if(!lobby)return
  if(pinnedWidth!==window.innerWidth)unpin()
  if(!lobby.hasAttribute('data-setup-keyboard')){
   pinnedWidth=window.innerWidth
   lobby.style.setProperty('--setup-safe',getComputedStyle(lobby).getPropertyValue('--safe-top'))
   lobby.setAttribute('data-setup-keyboard','')
  }
  const pan=offset+'px'
  if(lobby.style.getPropertyValue('--setup-pan')!==pan)lobby.style.setProperty('--setup-pan',pan)
 }
 function unpin(){
  if(!lobby?.hasAttribute('data-setup-keyboard'))return
  lobby.removeAttribute('data-setup-keyboard')
  lobby.style.removeProperty('--setup-pan')
  lobby.style.removeProperty('--setup-safe')
 }
 function reset(){
  unpin()
  if(!fitted)return
  fitted=false
  if(dialog)fitSheet(dialog,window.innerHeight)
  else surface!.style.removeProperty('--keyboard-gap')
 }
 function fit(){
  frame=0
  if(document.hidden)return
  const view=keyboardFrame(window.innerHeight,viewport)
  const active=document.activeElement===field
  // While closing, follow only genuine keyboard pans. Bound cleanup
  // even if WebKit omits the final resize. Never scroll on blur.
  if(!active&&!buttons.held){
   if(lobby&&fitted&&view?.open&&performance.now()<closingUntil){
    pin(view.pan)
    schedule()
   }else reset()
   return
  }
  if(!view){if(viewport?.scale!==1)unpin();return}
  if(lobby)pin(view.pan)
  if(buttons.held)return
  fitted=true
  const height=Math.floor(view.height)
  if(dialog)fitSheet(dialog,height)
  else{
   const gap=view.inset+'px'
   if(surface!.style.getPropertyValue('--keyboard-gap')!==gap)surface!.style.setProperty('--keyboard-gap',gap)
   if(!view.inset||getComputedStyle(surface!).overflowY!=='auto')return
  }
  const area=surface!.getBoundingClientRect(),input=anchor.getBoundingClientRect()
  const bottom=Math.min(area.bottom,height+view.pan)-8
  const top=Math.max(area.top,view.pan,header?.getBoundingClientRect().bottom??0)+8
  if(lobby&&input.bottom-input.top>bottom-top)return
  if(input.top<top)surface!.scrollTop+=input.top-top
  else if(input.bottom>bottom)surface!.scrollTop+=input.bottom-bottom
 }
 function schedule(){
  if(!frame&&(fitted||document.activeElement===field))frame=window.requestAnimationFrame(fit)
 }
 field.addEventListener('focus',schedule,options)
 field.addEventListener('blur',()=>{
  if(lobby)closingUntil=performance.now()+focusTiming.duration
  schedule()
 },options)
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
