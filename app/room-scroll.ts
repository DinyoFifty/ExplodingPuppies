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
const coastMs=700
export function preserveRoomScroll(el:HTMLElement){
 if(getComputedStyle(el).overflowY!=='auto')return
 const listeners=new AbortController()
 const options={passive:true,signal:listeners.signal}
 const viewport=window.visualViewport
 const board=viewport&&el.matches('main.play:has(.hand)')
 if(board)fitBoardViewport(el,viewport)
 let width=el.clientWidth,height=el.clientHeight,top=el.scrollTop
 let until=0,panUntil=0,clamped:number|undefined

 function release(event:Event){
  panUntil=event.type==='touchmove'?performance.now()+coastMs:0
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
   // Toolbar resize can coincide with a flick reaching the top. If the
   // scroll range still exists, don't scroll back against that momentum.
   const coasting=y===0&&end>0&&performance.now()<panUntil
   if(!coasting&&(y===0||y===clamped||Math.abs(y-end)<1)){
    const target=Math.min(top,end)
    if(target>y)el.scrollTop=target
    clamped=target
    return
   }
  }
  clamped=undefined
  top=Math.max(0,y)
 }
 function transition(event:Event){
  if(event.type!=='resize')panUntil=0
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

// One damped spring excursion, stopped at its first return to rest. Sample
// the two halves once so the browser can run the bounce without a JS loop.
const damping=2.4
const apex=Math.atan(Math.PI/damping)/Math.PI
function springEase(start:number,end:number,fallback:string){
 if(typeof CSS==='undefined'||!CSS.supports('animation-timing-function','linear(0, 1)'))return fallback
 const displacement=(t:number)=>Math.exp(-damping*t)*Math.sin(Math.PI*t)
 const from=displacement(start),span=displacement(end)-from
 const samples=Array.from({length:25},(_,i)=>{
  const t=start+(end-start)*i/24
  return ((displacement(t)-from)/span).toFixed(5)
 })
 return 'linear('+samples.join(',')+')'
}
const outward=springEase(0,apex,'cubic-bezier(.2,.55,.55,1)')
const inward=springEase(apex,1,'cubic-bezier(.33,0,.48,.91)')

// Observe the browser's own pan. Never capture a pointer or cancel a swipe.
export function bindBoardPull(main:HTMLElement,puppy:HTMLElement,request:()=>BoardRefresh|undefined,tap?:()=>void){
 const scroller=getComputedStyle(main).overflowY==='auto'?main:document.scrollingElement
 const listeners=new AbortController()
 const options={passive:true,signal:listeners.signal}
 const deadZone=12,faceAt=88,threshold=176,pawOverhang=6
 let start:{identifier:number,clientX:number,clientY:number,peak:number,low:number,notified:boolean,
  short:HTMLElement|null,lifting:boolean,hand:boolean,button:boolean,vertical:boolean,sideScroll:boolean,
  flick?:{edgeY?:number,y:number,time:number,speed:number,stretch:number}}|undefined
 let timer:number|undefined
 let uninterrupted=false
 let draggedButton=false,release:(()=>void)|undefined
 let coast:{until:number,time:number,y:number,speed:number}|undefined,peek:Animation|undefined
 function stopPeek(){
  coast=undefined
  if(!peek)return
  peek.onfinish=null
  peek.cancel()
  peek=undefined
  delete puppy.dataset.peek
  puppy.style.removeProperty('--peek-scale')
 }
 // Only the native scroller can complete a flick. The animation never
 // owns a touch, sets a pull state, fires feedback or calls request().
 // Use the short side so small phones and landscape keep the same proportions.
 function peekHeight(){
  const viewport=window.visualViewport
  const side=Math.min(viewport?.width??main.clientWidth,viewport?.height??main.clientHeight)
  return Math.round(Math.max(16,Math.min(26,side*.049)))
 }
 function showPeek(time:number,from=0){
  if(!coast)return
  if(time>coast.until){coast=undefined;return}
  if(!scroller||time<coast.time)return
  // Estimate the speed left at the edge, in CSS px/ms. The last scroll
  // sample is clipped at zero, so decay the previous speed for that frame.
  const y=scroller.scrollTop,dt=time-coast.time
  const speed=coast.speed*Math.exp(-dt/500)
  if(y>0){
   if(y>coast.y){coast=undefined;return}
   if(dt>=8&&y<coast.y){
    coast.speed=.4*speed+.6*(coast.y-y)/dt
    coast.time=time
    coast.y=y
   }
   return
  }
  coast=undefined
  if(!canTrack())return
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||main.matches('.calm'))return
  const inner=scroller===main
  const strip=inner?puppy:puppy.querySelector<HTMLElement>('.pullEdge')
  if(!strip)return
  // The artwork has a 6px paw overhang and 48px from ears to ledge, plus clearance.
  const light=speed<=.3
  const energy=Math.min(1,speed/1.25)
  const peak=Math.round(peekHeight()*energy*(2-energy))
  if(peak<=from||light&&from>0)return
  if(!light)puppy.style.setProperty('--peek-scale',String(peak/50))
  const frame=(y:number)=>inner?{height:y+pawOverhang+'px'}:{transform:'translateY('+y+'px)'}
  const closed=frame(inner?0:-pawOverhang)
  puppy.dataset.peek=light?'light':''
  peek=strip.animate([{...(from?frame(from):closed),easing:outward},
   {...frame(peak),offset:apex,easing:inward},closed],320+190*energy)
  peek.onfinish=stopPeek
 }
 // Safari can paint a rubber-band frame before the first scroll event at
 // zero. Disable that spring on the approach, including the coast after
 // release. Keep native panning and restore the bottom spring on reversal.
 let lastOffset=main.scrollTop,towardTop=false,panY:number|undefined
 function edge(offset:number,approaching:boolean){
  lastOffset=offset
  // Safari reports positions beyond the last row while stretched. Changing
  // overscroll-behavior there snaps the board back under a resting finger.
  if(approaching&&!towardTop&&offset>0&&offset>main.scrollHeight-main.clientHeight)approaching=false
  towardTop=offset>0&&approaching
  const bounce=offset>0&&!towardTop
  if(bounce===('scrolled' in puppy.dataset))return
  if(bounce)puppy.dataset.scrolled=''
  else delete puppy.dataset.scrolled
 }
 if(scroller===main){
  edge(lastOffset,false)
  main.addEventListener('scroll',()=>{
   const y=main.scrollTop
   const movingUp=panY!==undefined&&y<lastOffset
   edge(y,movingUp||towardTop&&y<=lastOffset)
  },options)
 }
 const scrollTarget=scroller===main?main:window
 scrollTarget.addEventListener('scroll',e=>showPeek(e.timeStamp),options)
 function canTrack(){
  return !document.hidden&&
   (window.visualViewport?.scale??1)===1&&!main.querySelector('dialog[open],[data-dragging],[data-arranging]')
 }
 function available(){
  return scroller&&scroller.scrollTop<=0&&canTrack()
 }
 function unlift(){
  if(start?.lifting&&start.short){
   delete start.short.dataset.lifting
   start.short.style.removeProperty('--lift')
   start.lifting=false
  }
 }
 function closePull(){
  if(!puppy.dataset.pull)return
  if(start)start.peak=start.low=0
  delete puppy.dataset.pull
  puppy.style.removeProperty('--pull')
  puppy.style.removeProperty('--tension')
  puppy.style.removeProperty('--stretch')
 }
 function clear(){
  unlift()
  closePull()
  start=undefined
 }
 function cancel(){
  stopPeek()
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
  window.addEventListener(event,()=>{uninterrupted=false;stopPeek()},{...options,capture:true})
 }
 main.addEventListener('touchstart',e=>{
  cancel()
  if(scroller===main){
   panY=e.touches.length===1?e.touches[0].clientY:undefined
   edge(main.scrollTop,false)
  }
  release?.()
  draggedButton=false
  if(puppy.dataset.pull||e.touches.length!==1||!scroller||!canTrack())return
  const target=e.target as Element
  if(target.closest('.actionDock,.reactionTray,input,select,textarea,a,dialog'))return
  const short=scroller===main&&main.scrollHeight<=main.clientHeight?main.querySelector<HTMLElement>('.board'):null
  const offset=scroller.scrollTop
  // A swipe from lower in the hand can scroll to the edge. A held card
  // still belongs to the reorder gesture, which claims its touchmove.
  const inHand=!!target.closest('.hand')
  const hand=offset<=0&&inHand
  const {identifier,clientX,clientY}=e.touches[0]
  start={identifier,clientX,clientY,peak:0,low:0,notified:false,short,lifting:false,hand,vertical:false,
   sideScroll:inHand||!!target.closest('.tableplayers,.links,.faceUpStrip'),
   button:!hand&&!!target.closest('button,[role=button]'),
   flick:offset>0?{edgeY:clientY+offset,y:clientY,time:e.timeStamp,speed:0,stretch:0}:undefined}
 },options)
 main.addEventListener('touchmove',e=>{
  const point=e.touches[0]
  // Guard light pans before the pull threshold and outside refresh targets.
  // Only actual scrolling back down can restore the bottom spring mid-pan.
  if(panY!==undefined&&e.touches.length===1&&!e.defaultPrevented){
   if(point.clientY>panY&&!towardTop)edge(main.scrollTop,true)
   panY=point.clientY
  }
  if(!start)return
  if(e.defaultPrevented||e.touches.length!==1||point.identifier!==start.identifier)return cancel()
  let dy=point.clientY-start.clientY
  if(!start.vertical){
   const dx=Math.abs(point.clientX-start.clientX)
   if(Math.max(dx,Math.abs(dy))<deadZone)return
   // Protect the button even if the pull reverses before touchend.
   draggedButton=start.button
   // Only competing gestures need an axis lock. Elsewhere a thumb can
   // move across the whole board without losing its downward travel.
   if(start.sideScroll&&dx>Math.abs(dy)){
    if(dx>=2*deadZone)return cancel()
    return
   }
   if(Math.abs(dy)<deadZone)return
   // A sideways lead can turn into a pull. Use the same edge handoff
   // as a scroll so one coalesced jump cannot arm a refresh by itself.
   if(dx>=2*deadZone&&dy>0&&dy<2*deadZone){
    start.flick??={edgeY:start.clientY,y:point.clientY,time:e.timeStamp,speed:0,stretch:0}
    return
   }
   start.vertical=true
  }
  const offset=scroller?.scrollTop??0
  // Leaving the edge ends only this pull. Keep the finger, click guard
  // and feedback flag through every reversal. Safari can deliver the
  // first returning move before scrollTop has left zero.
  const away=offset>0||(!start.short&&point.clientY<(start.flick?.edgeY??start.clientY))
  if(away&&start.flick?.edgeY===undefined){
   unlift()
   closePull()
   start.flick={y:point.clientY,time:e.timeStamp,speed:0,stretch:0,edgeY:point.clientY}
  }
  const flick=start.flick
  if(flick?.edgeY!==undefined){
   flick.speed=(point.clientY-flick.y)/Math.max(8,e.timeStamp-flick.time)
   flick.y=point.clientY
   flick.time=e.timeStamp
   if(away){
    if(offset>0)start.hand=false
    // A late scroll sample must not push the estimated edge farther
    // away on approach. Never credit travel while still in the list.
    const projected=flick.y+Math.max(0,offset)
    flick.edgeY=flick.speed>0?Math.max(flick.y,Math.min(flick.edgeY,projected)):projected
    return
   }
   if(!canTrack())return cancel()
   // Count only the part of this move beyond the edge. A coalesced
   // scroll sample can reveal the face but cannot arm a reload by itself.
   dy=Math.max(0,Math.min(faceAt,point.clientY-flick.edgeY))
   start.clientY=point.clientY-dy
   flick.edgeY=undefined
   if(dy<deadZone)return
  }
  // With no scroll range Safari has no bottom edge to spring back from.
  // Lift just the board, never the HUD, a held card or the scroll position.
  if(start.short&&dy<0){
   if(!available())return cancel()
   // While the strip closes it can temporarily make a short board scrollable.
   const overflow=main.scrollHeight-main.clientHeight
   if(overflow>0&&overflow>(puppy.offsetHeight??0)-pawOverhang)return cancel()
   closePull()
   const pull=Math.max(0,-dy-deadZone)
   if(!start.lifting)start.short.dataset.lifting=''
   start.lifting=true
   start.short.style.setProperty('--lift',-160*pull/(320+pull)+'px')
   return
  }
  unlift()
  if(start.hand||dy<=0){
   closePull()
   return
  }
  const distance=Math.max(0,dy-deadZone)
  const progress=Math.min(1,distance/(faceAt-deadZone))
  // The first part yields easily, then settles to .625 px per finger px.
  // Keep the wink at 105px and taper smoothly to zero slope at 180px.
  const extra=Math.min(1,Math.max(0,dy-threshold)/240)
  const stretch=dy<=threshold
   ?distance*.625+2.5*(1-(1-progress)**4)
   :105+75*extra*(2-extra)
  if(flick){
   if(stretch<flick.stretch||progress===1)start.flick=undefined
   else flick.stretch=stretch
  }
  puppy.style.setProperty('--pull',String(progress))
  puppy.style.setProperty('--stretch',stretch+'px')
  puppy.style.setProperty('--tension',String(Math.min(1,stretch/105)))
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
  panY=undefined
  if(draggedButton){
   draggedButton=false
   release=suppressRelease()
  }
  if(!start)return
  const last=e.changedTouches[0]
  if(e.defaultPrevented||e.touches.length||last?.identifier!==start.identifier)return cancel()
  const flick=start.flick
  if(flick&&scroller&&flick.speed>0&&e.timeStamp-flick.time<100&&last.clientY>=flick.y&&canTrack()){
   clear()
   coast={until:e.timeStamp+coastMs,time:e.timeStamp,y:scroller.scrollTop,speed:flick.speed}
   showPeek(e.timeStamp,flick.stretch)
   return
  }
  if(!start.peak||!available())return cancel()
  const dy=last.clientY-start.clientY
  if(dy<threshold||start.peak-dy>=deadZone)return cancel()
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
 main.addEventListener('touchcancel',()=>{panY=undefined;cancel()},options)
 window.addEventListener('orientationchange',cancel,options)
 window.addEventListener('pagehide',cancel,options)
 document.addEventListener('visibilitychange',cancel,options)
 return ()=>{
  listeners.abort()
  stopPeek()
  window.clearTimeout(timer)
  release?.()
  delete puppy.dataset.scrolled
  clear()
 }
}
