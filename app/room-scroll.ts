// Turn changes keep updating the highlighted seat during a gesture. Read the
// current seat once on release instead of replaying the turns that went by.
export function bindPlayerScroll(strip:HTMLElement,center:()=>void){
 const listeners=new AbortController()
 const options={passive:true,capture:true,signal:listeners.signal}
 let browsing=false,touching=false,pointer:number|undefined
 let timer:ReturnType<typeof setTimeout>|undefined
 function begin(){
  clearTimeout(timer)
  if(browsing||strip.scrollWidth<=strip.clientWidth)return
  browsing=true
  // Stop a smooth move that started just before the user took control.
  strip.scrollTo({left:strip.scrollLeft,behavior:'instant'})
 }
 function finish(){
  clearTimeout(timer)
  if(!browsing)return
  browsing=false
  center()
 }
 // A flick can keep moving after touchend. Wait for the strip to settle
 // so momentum cannot carry it away again. Ignore our own centering scrolls.
 function settle(){
  if(!browsing||touching||pointer!==undefined)return
  clearTimeout(timer)
  timer=setTimeout(finish,100)
 }
 strip.addEventListener('scroll',settle,options)
 // Safari can send pointercancel when it takes over a native pan. The
 // touch is still down, even if the user holds still for several turns.
 strip.addEventListener('touchstart',()=>{touching=true;begin()},options)
 function endTouch(e:TouchEvent){
  if(e.touches.length)return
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
  finish()
 }
 window.addEventListener('blur',reset,{signal:listeners.signal})
 window.addEventListener('pagehide',reset,options)
 document.addEventListener('visibilitychange',reset,options)
 return {follow(){if(!browsing)center()},dispose(){listeners.abort();clearTimeout(timer)}}
}

// A temporary viewport expansion can clamp the hand or lobby all the way
// to the top. Keep the pre-resize offset while Safari settles.
const settleMs=1200
export function preserveRoomScroll(el:HTMLElement){
 if(getComputedStyle(el).overflowY!=='auto')return
 const listeners=new AbortController()
 const options={passive:true,signal:listeners.signal}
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
 }
}
