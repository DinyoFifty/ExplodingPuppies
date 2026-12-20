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
