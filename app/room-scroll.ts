import {suppressRelease} from './input.ts'

// A swipe can start while the host's switch is still saving, before the
// panel exists. Don't start (or restart) a reveal after the user takes over.
export function watchExtraInput(){
 const controller=new AbortController()
 const options={passive:true,capture:true,signal:controller.signal}
 const stop=()=>controller.abort()
 for(const event of ['pointerdown','touchstart','touchmove','wheel','keydown','resize','pagehide']){
  window.addEventListener(event,stop,options)
 }
 return controller
}

// Reveal the panel, leaving its own list at the first card. Safari scrolls
// the lobby behind its HUD, other browsers scroll the document.
export function revealExtraCards(panel:HTMLDetailsElement,pending?:AbortController){
 if(pending?.signal.aborted)return
 pending?.abort()
 const lobby=panel.closest<HTMLElement>('.lobbyScroll')
 const scroller=lobby?.clientHeight?lobby:document.scrollingElement
 if(!scroller||!panel.open)return
 const {top,bottom}=panel.getBoundingClientRect()
 const height=window.visualViewport?.height??window.innerHeight
 if(bottom<=height-12)return
 const hud=panel.closest('main')?.querySelector('.nav')
 const edge=(hud?.getBoundingClientRect().bottom??0)+8
 const toggle=panel.previousElementSibling?.getBoundingClientRect().top??top
 // Reach the bottom when possible. Keep the switch below the HUD if
 // it fits and avoid following an expanded More settings section.
 const limit=bottom-toggle<=height-edge-12?toggle:top
 const start=scroller.scrollTop
 const end=scroller.scrollHeight-scroller.clientHeight-start
 const distance=Math.min(end,limit-edge,panel.nextElementSibling?.hasAttribute('open')?bottom+24-height:end)
 if(distance<=0)return
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
 // A native pan stays with the scroller under the initial touch. Put the
 // list under the finger immediately instead of sliding it into the swipe.
 if(window.matchMedia('(pointer: coarse)').matches||panel.closest('.calm')||reduced.matches){
  scroller.scrollTop=start+distance
  return
 }
 const listeners=watchExtraInput()
 let frame:number,begin:number|undefined
 const stop=()=>listeners.abort()
 listeners.signal.addEventListener('abort',()=>window.cancelAnimationFrame(frame),{once:true})
 reduced.addEventListener('change',stop,{signal:listeners.signal})
 const bounce=Math.min(13,distance*.07)
 const move=(now:number)=>{
  begin??=now
  const elapsed=now-begin
  // Ease down to the end, lift slightly, then settle within the real
  // scroll range even when there is no space left for an overshoot.
  const progress=Math.min(1,elapsed/470)
  const settle=Math.max(0,Math.min(1,(elapsed-470)/250))
  scroller.scrollTop=start+distance*(1-(1-progress)**3)-bounce*Math.sin(Math.PI*settle)**2
  if(settle<1)frame=window.requestAnimationFrame(move)
  else stop()
 }
 frame=window.requestAnimationFrame(move)
 return stop
}

// Turn changes keep updating the highlighted seat during a gesture. Read the
// current seat once on release instead of replaying the turns that went by.
export function bindPlayerScroll(strip:HTMLElement,center:()=>void){
 const listeners=new AbortController()
 const options={passive:true,capture:true,signal:listeners.signal}
 let browsing=false,touching=false,mine=false,pointer:number|undefined
 let timer:ReturnType<typeof setTimeout>|undefined
 function cancelReturn(){
  clearTimeout(timer)
  timer=undefined
 }
 function begin(){
  cancelReturn()
  if(browsing||strip.scrollWidth<=strip.clientWidth)return
  browsing=true
  // Stop a smooth move that started just before the user took control.
  strip.scrollTo({left:strip.scrollLeft,behavior:'instant'})
 }
 function finish(){
  cancelReturn()
  if(!browsing)return
  browsing=false
  center()
 }
 // The 1.5 seconds start at release, including on my turn. Expiry on
 // my turn only removes the delay for the eventual handoff.
 function settle(){
  if(!browsing||touching||pointer!==undefined)return
  timer=setTimeout(()=>{
   timer=undefined
   if(!mine)finish()
  },1500)
 }
 function follow(ownTurn=false){
  const changed=mine!==ownTurn
  mine=ownTurn
  if(!browsing){center();return}
  if(!changed||touching||pointer!==undefined)return
  // Entering my turn still brings my seat into view. Leaving it
  // preserves any time left on the most recent gesture.
  if(mine||timer===undefined)finish()
 }
 // Safari can send pointercancel when it takes over a native pan. The
 // touch is still down, even if the user holds still for several turns.
 strip.addEventListener('touchstart',()=>{touching=true;begin()},options)
 function endTouch(e:TouchEvent){
  if(!touching||e.touches.length)return
  touching=false
  settle()
 }
 window.addEventListener('touchend',endTouch,options)
 window.addEventListener('touchcancel',endTouch,options)
 strip.addEventListener('pointerdown',e=>{
  if(e.isPrimary&&e.button===0){pointer=e.pointerId;begin()}
 },options)
 function endPointer(e:PointerEvent){
  if(e.pointerId!==pointer)return
  pointer=undefined
  settle()
 }
 window.addEventListener('pointerup',endPointer,options)
 window.addEventListener('pointercancel',endPointer,options)
 strip.addEventListener('wheel',e=>{
  if(!e.deltaX&&!(e.shiftKey&&e.deltaY))return
  begin()
  settle()
 },options)
 function reset(){
  touching=false
  pointer=undefined
  if(!mine)finish()
 }
 window.addEventListener('blur',reset,{signal:listeners.signal})
 window.addEventListener('pagehide',reset,options)
 document.addEventListener('visibilitychange',reset,options)
 return {follow,dispose(){listeners.abort();cancelReturn()}}
}

// Cap only the inner board. Safari can keep 100dvh at its expanded value
// while its bars cover the last row. Leave the outer artwork extended.
function fitBoardViewport(el:HTMLElement,viewport:VisualViewport){
 if(viewport.scale!==1||!(viewport.height>0))return
 const size=Math.floor(viewport.height)+'px'
 if(el.style.getPropertyValue('--board-viewport')!==size)
  el.style.setProperty('--board-viewport',size)
}

// A temporary viewport expansion can clamp the hand or lobby all the way
// to the top. Keep the pre-resize offset while Safari settles.
const settleMs=1200
export function preserveRoomScroll(el:HTMLElement){
 if(getComputedStyle(el).overflowY!=='auto')return
 const listeners=new AbortController()
 const options={passive:true,signal:listeners.signal}
 const viewport=window.visualViewport
 const board=viewport&&el.matches('main.play:has(.hand)')
 if(board)fitBoardViewport(el,viewport)
 let width=el.clientWidth,height=el.clientHeight,top=el.scrollTop
 let until=0,clamped:number|undefined

 function release(){
  until=0
  clamped=undefined
  top=Math.max(0,el.scrollTop)
 }
 function check(){
  // A scroll event can arrive before resize or ResizeObserver.
  if(el.clientWidth!==width||el.clientHeight!==height){
   width=el.clientWidth
   height=el.clientHeight
   until=performance.now()+settleMs
  }
  const y=el.scrollTop
  if(top>y&&y>=0&&performance.now()<until){
   const end=Math.max(0,el.scrollHeight-height)
   // The previous bottom can be mid-page on the next resize.
   if(y===0||y===clamped||Math.abs(y-end)<1){
    const target=Math.min(top,end)
    if(target>y)el.scrollTop=target
    clamped=target
    return
   }
  }
  clamped=undefined
  top=Math.max(0,y)
 }
 function transition(){
  if(board)fitBoardViewport(el,viewport)
  until=performance.now()+settleMs
  check()
 }
 const observer=new ResizeObserver(check)
 observer.observe(el)
 el.addEventListener('scroll',check,options)
 for(const event of ['resize','orientationchange','pageshow','pagehide','focus','blur']){
  window.addEventListener(event,transition,options)
 }
 window.visualViewport?.addEventListener('resize',transition,options)
 document.addEventListener('visibilitychange',transition,options)
 for(const event of ['pointerdown','touchstart','touchmove','wheel','keydown']){
  window.addEventListener(event,release,{...options,capture:true})
 }
 return ()=>{
  listeners.abort()
  observer.disconnect()
  if(board)el.style.removeProperty('--board-viewport')
 }
}

// Run once when a selection opens. The hand keeps its natural height so
// clearing a selection immediately removes its scroll range, even at the end.
export function revealHandPrompt(panel:HTMLElement|null){
 const main=panel?.closest('main')
 if(!main||!panel||main.querySelector('dialog[open]'))return
 const style=getComputedStyle(main)
 const inner=style.overflowY==='auto'
 const scroller=inner?main:document.scrollingElement
 if(!scroller)return
 const viewport=window.visualViewport
 const edge=viewport?.offsetTop??0
 const hud=main.querySelector('.nav')?.getBoundingClientRect().bottom??0
 const tray=main.querySelector(':scope > .reactionTray')?.getBoundingClientRect().top??Infinity
 // Safari extends the board under the toolbar with matching bottom padding.
 const end=inner?main.getBoundingClientRect().bottom-parseFloat(style.paddingBottom):Infinity
 const start=Math.max(edge,hud)+8
 const limit=Math.min(end,tray,edge+(viewport?.height??window.innerHeight))-12
 const {top,bottom}=panel.getBoundingClientRect()
 const delta=top<start?top-start:Math.min(top-start,Math.max(0,bottom-limit))
 if(Math.abs(delta)<1)return
 const instant=main.classList.contains('calm')||window.matchMedia('(prefers-reduced-motion: reduce)').matches
 scroller.scrollBy({top:delta,behavior:instant?'instant':'smooth'})
}

// A docked Nope choice leaves the board usable. Other decisions can have
// private drafts that should not be interrupted by a manual snapshot.
export function allowsBoardPull(room:import('../game/model').View){
 return room.phase==='play'&&!room.spectator&&room.pausedAt==null&&
  (!room.prompt||room.prompt.kind==='block'&&!!room.pending)
}

// A presentation hint on this history entry only. Never stash a hand,
// snapshot or seat credential to paint the next document.
export function reloadBoard(){
 try{
  const {history,location}=window
  const previous=history.state
  history.replaceState({...previous,puppyReload:Date.now()},'')
  try{location.reload()}catch{history.replaceState(previous,'');return false}
  return true
 }catch{return false}
}
export function takeBoardReload(){
 try{
  const {history}=window
  if(!history.state?.puppyReload)return false
  const {puppyReload,...rest}=history.state
  history.replaceState(rest,'')
  const age=Date.now()-puppyReload
  return Number.isFinite(puppyReload)&&age>=0&&age<30000
 }catch{return false}
}

export type BoardRefresh=Promise<void>|{reload:()=>void}
// Observe the browser's own pan. Never capture a pointer or cancel a swipe.
export function bindBoardPull(main:HTMLElement,puppy:HTMLElement,request:()=>BoardRefresh|undefined,tap?:()=>void){
 const scroller=getComputedStyle(main).overflowY==='auto'?main:document.scrollingElement
 const listeners=new AbortController()
 const options={passive:true,signal:listeners.signal}
 const deadZone=12,faceAt=88,threshold=176
 let start:{identifier:number,clientX:number,clientY:number,peak:number,low:number,notified:boolean,
  short:HTMLElement|null,lifting:boolean,hand:boolean}|undefined
 let timer:number|undefined
 let uninterrupted=false
 let draggedButton=false,release:(()=>void)|undefined
 // Only the top edge needs to suppress native rubber-banding. Let the
 // Safari scrollport handle momentum and bottom bounce, including on cards.
 function edge(){
  const away=main.scrollTop>0
  if(away===('scrolled' in puppy.dataset))return
  if(away)puppy.dataset.scrolled=''
  else delete puppy.dataset.scrolled
 }
 if(scroller===main){
  edge()
  main.addEventListener('scroll',edge,options)
 }
 function available(){
  return scroller&&scroller.scrollTop<=0&&!document.hidden&&
   (window.visualViewport?.scale??1)===1&&!main.querySelector('dialog[open],[data-dragging],[data-arranging]')
 }
 function clear(){
  if(start?.lifting&&start.short){
   delete start.short.dataset.lifting
   start.short.style.removeProperty('--lift')
  }
  start=undefined
  delete puppy.dataset.pull
  puppy.style.removeProperty('--pull')
  puppy.style.removeProperty('--stretch')
 }
 function cancel(){
  uninterrupted=false
  if(start)clear()
 }
 function finish(reload?:()=>void){
  clear()
  // Recheck after the read and the flight. Never probe by scrolling, reset
  // the document or change a board the player has already started using.
  if(!uninterrupted)return
  uninterrupted=false
  if(!main.isConnected||!available()||!main.matches('main.play:has(.hand)'))return
  if(scroller===main&&main.scrollTop===0){
   const viewport=window.visualViewport
   if(viewport)fitBoardViewport(main,viewport)
   // Only restore a stale inline lock on the normally auto-scrolling board.
   if(main.style.overflowY==='hidden'||main.style.overflowY==='clip')
    main.style.removeProperty('overflow-y')
  }
  reload?.()
 }
 for(const event of ['pointerdown','touchstart','wheel','keydown']){
  window.addEventListener(event,()=>{uninterrupted=false},{...options,capture:true})
 }
 main.addEventListener('touchstart',e=>{
  cancel()
  release?.()
  draggedButton=false
  if(puppy.dataset.pull||e.touches.length!==1||!available())return
  const target=e.target as Element
  if(target.closest('.actionDock,.reactionTray,input,select,textarea,a,dialog'))return
  const short=scroller===main&&main.scrollHeight<=main.clientHeight?main.querySelector<HTMLElement>('.board'):null
  const hand=!!target.closest('.hand')
  if(hand&&!short)return
  const {identifier,clientX,clientY}=e.touches[0]
  start={identifier,clientX,clientY,peak:0,low:0,notified:false,short,lifting:false,hand}
 },options)
 main.addEventListener('touchmove',e=>{
  if(!start)return
  const point=e.touches[0]
  if(e.touches.length!==1||point.identifier!==start.identifier)return cancel()
  const dy=point.clientY-start.clientY,dx=Math.abs(point.clientX-start.clientX)
  if(!puppy.dataset.pull&&!start.lifting){
   if(Math.max(dx,Math.abs(dy))<deadZone)return
   // A button can begin a pull. Protect its release even if the finger
   // reverses and the pull is cancelled before touchend.
   draggedButton=!start.hand&&!!(e.target as Element).closest('button,[role=button]')
  }
  // With no scroll range Safari has no bottom edge to spring back from.
  // Lift just the board, never the HUD, a held card or the scroll position.
  if(start.short&&dy<0&&!puppy.dataset.pull){
   if(dx>-dy*.65||!available()||main.scrollHeight>main.clientHeight)return cancel()
   const pull=Math.max(0,-dy-deadZone)
   if(!start.lifting)start.short.dataset.lifting=''
   start.lifting=true
   start.short.style.setProperty('--lift',-160*pull/(320+pull)+'px')
   return
  }
  const offset=scroller?.scrollTop??0
  if(start.lifting||start.hand||dy<=0||dx>dy*.65||offset>0)return cancel()
  const distance=Math.max(0,dy-deadZone)
  const progress=Math.min(1,distance/(faceAt-deadZone))
  // Safari's scroll offset can lag or snap to zero mid-pull. Use it only
  // for eligibility. Keep the original reveal, wink at 105px of yellow.
  const stretch=progress*50+Math.max(0,dy-faceAt)*.625
  puppy.style.setProperty('--pull',String(progress))
  puppy.style.setProperty('--stretch',Math.min(180,stretch)+'px')
  // A deliberate reversal disarms even a deep pull. Ignore finger jitter
  // until the player pulls down again, and signal at most once per touch.
  if(start.peak&&(dy<threshold||start.peak-dy>=deadZone)){
   start.peak=0
   start.low=dy
  }
  start.low=Math.min(start.low,dy)
  if(dy>=threshold&&dy-start.low>=deadZone)start.peak=Math.max(start.peak,dy)
  const state=start.peak?'ready':'pulling'
  if(puppy.dataset.pull!==state)puppy.dataset.pull=state
  if(start.peak&&!start.notified){
   start.notified=true
   let buzz=false
   try{buzz=window.navigator?.vibrate?.(14)}catch{/* Vibration may be blocked. */}
   if(!buzz)tap?.()
  }
 },options)
 main.addEventListener('touchend',e=>{
  if(draggedButton){
   draggedButton=false
   release=suppressRelease()
  }
  if(!start)return
  const last=e.changedTouches[0]
  if(e.touches.length||last?.identifier!==start.identifier||!start.peak||!available())return cancel()
  const dy=last.clientY-start.clientY
  if(dy<threshold||start.peak-dy>=deadZone||Math.abs(last.clientX-start.clientX)>dy*.65)return cancel()
  start=undefined
  const refresh=request()
  if(!refresh)return clear()
  puppy.dataset.pull='syncing'
  uninterrupted=true
  // Finish the flight before navigating. A stuck poll must not delay reload.
  if('reload' in refresh){
   timer=window.setTimeout(()=>finish(refresh.reload),520)
   return
  }
  const hideAfter=performance.now()+520
  const settle=()=>{
   if(!listeners.signal.aborted)timer=window.setTimeout(finish,Math.max(0,hideAfter-performance.now()))
  }
  void refresh.then(settle,settle)
 },options)
 main.addEventListener('touchcancel',cancel,options)
 window.addEventListener('orientationchange',cancel,options)
 window.addEventListener('pagehide',cancel,options)
 document.addEventListener('visibilitychange',cancel,options)
 return ()=>{
  listeners.abort()
  window.clearTimeout(timer)
  release?.()
  delete puppy.dataset.scrolled
  clear()
 }
}
