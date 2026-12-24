import {moveSlot,nearestSlot} from './hand-order.ts'

type Point={clientX:number;clientY:number}
type Gesture={
 card:HTMLButtonElement;id:number;touch:boolean;startX:number;startY:number;x:number;y:number
 timer?:number;frame?:number;lifted?:HTMLElement;last?:number;fraction:number
 cards:HTMLButtonElement[];centers:{x:number;y:number}[]
 from:number;to:number;gripX:number;gripY:number;tilt:number;paintedX:number
}

// A release over the original button can still generate a click. The next
// press (or a keyboard click) should immediately work as usual.
function suppressRelease(){
 const guard=new AbortController()
 const timer=window.setTimeout(stop,450)
 function stop(){window.clearTimeout(timer);guard.abort()}
 window.addEventListener('click',e=>{
  if(e.detail){e.preventDefault();e.stopImmediatePropagation()}
  stop()
 },{capture:true,signal:guard.signal})
 window.addEventListener('pointerdown',stop,{capture:true,signal:guard.signal})
 return stop
}

export function bindHandDrag(rack:HTMLDivElement,commit:(from:number,to:number)=>void,dragging:(active:boolean)=>void,effect:(cue:'lift'|'swap'|'drop')=>void,motion=()=>true){
 const listeners=new AbortController()
 const {signal}=listeners
 const table=rack.closest('main')
 const scroller=table&&getComputedStyle(table).overflowY==='auto'?table:window
 let g:Gesture|undefined
 let settling:number|undefined,release:(()=>void)|undefined
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')
 let dropPoint:{card:HTMLButtonElement;to:number;left:number;top:number;tilt:number}|undefined

 // React has put the real card into its slot by the time this runs.
 // Move only the artwork so the button is immediately tappable.
 function land(cards:HTMLElement[]){
  const point=dropPoint
  dropPoint=undefined
  if(!point||cards[point.to]!==point.card)return []
  const face=point.card.querySelector('.face')
  if(!face)return []
  const rect=face.getBoundingClientRect()
  const transform=pose(point.left-rect.left,point.top-rect.top,point.tilt)
  return [
   point.card.animate([{zIndex:2},{zIndex:2}],140),
   face.animate([{transform},{}],{duration:140,easing:'cubic-bezier(.18,.9,.32,1.16)'})
  ]
 }
 function pose(x:number,y:number,tilt:number){
  return 'translate3d('+x+'px,'+y+'px,0) rotate('+tilt+'deg) scale(1.06)'
 }

 function preview(s:Gesture,to:number){
  if(s.to===to)return
  if(g===s&&to>=0&&s.to>=0)effect('swap')
  s.to=to
  const order=moveSlot(s.cards,s.from,to)
  const centers=s.centers
  order.forEach((card,i)=>{
   if(card===s.card)return
   const old=centers[s.cards.indexOf(card)]
   card.style.transform='translate3d('+(centers[i].x-old.x)+'px,'+(centers[i].y-old.y)+'px,0)'
  })
  s.lifted!.classList.toggle('outside',to<0)
 }

 function paint(s:Gesture,now?:number,dropping=false){
  const bounds=rack.getBoundingClientRect()
  const x=s.x-bounds.left,y=s.y-bounds.top
  const over=x>=-18&&x<=bounds.width+18&&y>=-24&&y<=bounds.height+24
  const moved=Math.hypot(s.x-s.startX,s.y-s.startY)>4
  const to=!over?-1:!moved?s.from:nearestSlot(s.centers,x,y)
  preview(s,to)
  // Travel since the last paint lets the lean follow reversals smoothly
  // without waking a stationary drag or depending on the refresh rate.
  const animate=reduce&&!reduce.matches&&motion()
  s.tilt=animate?Math.max(-5,Math.min(5,s.tilt+(s.x-s.paintedX)/7)):0
  s.paintedX=s.x
  const left=s.x-s.gripX,top=s.y-s.gripY-(s.touch?32:8)
  s.lifted!.style.transform=pose(left,top,s.tilt)
  if(dropping&&animate&&to>=0)dropPoint={card:s.card,to,left,top,tilt:s.tilt}
  if(now!==undefined&&over&&moved){
   const edge=64
   const amount=s.y<edge&&bounds.top<0?s.y-edge:
    s.y>innerHeight-edge&&bounds.bottom>innerHeight?s.y-innerHeight+edge:0
   if(amount){
    // Preserve the 60 Hz speed across refresh rates. Carry fractional
    // pixels for integer scrollports and cap jumps after a late frame.
    const elapsed=Math.max(0,Math.min(34,now-(s.last??now)))
    const speed=Math.sign(amount)*Math.min(14,Math.ceil(Math.abs(amount)/4))
    const distance=s.fraction+speed*elapsed*60/1000
    const pixels=Math.round(distance)
    s.fraction=distance-pixels
    s.last=now
    if(pixels)scroller.scrollBy(0,pixels)
    schedule()
    return
   }
  }
  s.last=undefined
  s.fraction=0
 }
 // A stationary drag needs no layout reads unless the viewport moves.
 function schedule(){
  const s=g
  if(!s?.lifted||s.frame!==undefined)return
  s.last??=performance.now()
  s.frame=requestAnimationFrame(now=>{
   s.frame=undefined
   if(g===s)paint(s,now)
  })
 }
 function lift(s:Gesture){
  if(g!==s||!s.card.isConnected)return
  // Lift the live face in place. The button reserves its original slot and
  // the movie keeps its decoder, time and object URL throughout the drag.
  const face=s.card.querySelector<HTMLElement>('.face')
  if(!face)return
  s.centers=s.cards.map(c=>({x:c.offsetLeft+c.offsetWidth/2,y:c.offsetTop+c.offsetHeight/2}))
  const width=face.getBoundingClientRect().width
  s.card.style.height=s.card.offsetHeight+'px'
  face.style.width=width+'px'
  face.classList.add('handFloat')
  s.lifted=face
  effect('lift')
  dragging(true)
  rack.dataset.arranging=''
  s.card.dataset.gap=''
  paint(s)
  schedule()
 }
 function finish(drop=false){
  const s=g
  if(!s)return
  g=undefined
  window.clearTimeout(s.timer)
  if(!s.lifted)return
  if(s.frame!==undefined)cancelAnimationFrame(s.frame)
  if(drop)paint(s,undefined,true)
  s.lifted.classList.remove('handFloat','outside')
  s.lifted.style.removeProperty('width')
  s.lifted.style.removeProperty('transform')
  s.card.style.removeProperty('height')
  // Do not animate the preview offsets back from the new DOM positions.
  rack.dataset.settling=''
  if(settling!==undefined)cancelAnimationFrame(settling)
  settling=requestAnimationFrame(()=>{settling=requestAnimationFrame(()=>{delete rack.dataset.settling})})
  delete rack.dataset.arranging
  delete s.card.dataset.gap
  for(const c of s.cards)c.style.removeProperty('transform')
  dragging(false)
  release?.()
  release=suppressRelease()
  if(drop&&s.to>=0&&s.from!==s.to){
   commit(s.from,s.to)
   effect('drop')
  }
 }
 function start(target:EventTarget|null,point:Point,id:number,touch:boolean){
  const card=target instanceof Element?target.closest<HTMLButtonElement>('.inhand'):null
  if(!card||g)return
  dropPoint=undefined
  const cards=Array.from(rack.querySelectorAll<HTMLButtonElement>('.inhand'))
  const from=cards.indexOf(card)
  if(cards.length<2||from<0)return
  const rect=card.getBoundingClientRect(),x=point.clientX,y=point.clientY
  const s:Gesture={card,id,touch,x,y,startX:x,startY:y,gripX:x-rect.left,gripY:y-rect.top,
   cards,from,to:from,centers:[],fraction:0,paintedX:x,tilt:0}
  g=s
  if(touch)s.timer=window.setTimeout(()=>lift(s),320)
 }
 function move(s:Gesture,point:Point){
  s.x=point.clientX;s.y=point.clientY
  if(s.lifted)return schedule()
  const travel=Math.hypot(s.x-s.startX,s.y-s.startY)
  if(s.touch){if(travel>9)finish()}
  else if(travel>=5)lift(s)
 }
 const cancel=()=>finish()
 rack.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||!e.isPrimary||e.button!==0)return
  start(e.target,e,e.pointerId,false)
 },{signal})
 window.addEventListener('pointermove',e=>{
  if(!g||g.touch||g.id!==e.pointerId)return
  if(!(e.buttons&1))return cancel()
  move(g,e)
 },{signal})
 window.addEventListener('pointerup',e=>{
  if(!g||g.touch||g.id!==e.pointerId)return
  g.x=e.clientX;g.y=e.clientY
  finish(true)
 },{signal})
 window.addEventListener('pointercancel',e=>{if(g&&!g.touch&&g.id===e.pointerId)cancel()},{signal})
 // Let swipes scroll the page normally. Only claim the touch after a hold.
 rack.addEventListener('touchstart',e=>{
  if(e.touches.length!==1)return cancel()
  // A browser interruption can lose touchend and reuse the identifier.
  // This is a fresh press, so release the old drag and its click guard.
  if(g?.touch){cancel();release?.()}
  start(e.target,e.touches[0],e.touches[0].identifier,true)
 },{passive:true,signal})
 rack.addEventListener('touchmove',e=>{
  if(!g?.touch)return
  if(e.touches.length!==1||e.touches[0].identifier!==g.id)return cancel()
  if(g.lifted&&e.cancelable)e.preventDefault()
  move(g,e.touches[0])
 },{passive:false,signal})
 rack.addEventListener('touchend',e=>{
  if(!g?.touch)return
  const last=Array.from(e.changedTouches).find(t=>t.identifier===g?.id)
  if(!last)return cancel()
  if(g.lifted&&e.cancelable)e.preventDefault()
  g.x=last.clientX;g.y=last.clientY
  finish(true)
 },{passive:false,signal})
 rack.addEventListener('touchcancel',cancel,{signal})
 rack.addEventListener('contextmenu',e=>{if(g?.touch||g?.lifted)e.preventDefault()},{signal})
 rack.addEventListener('dragstart',e=>e.preventDefault(),{signal})
 window.addEventListener('blur',cancel,{signal})
 // Mobile browser chrome changes the viewport height while auto-scrolling.
 scroller.addEventListener('scroll',schedule,{passive:true,signal})
 let width=rack.clientWidth
 window.addEventListener('resize',()=>{
  if(rack.clientWidth!==width)cancel()
  else schedule()
  width=rack.clientWidth
 },{signal})
 document.addEventListener('visibilitychange',cancel,{signal})
 window.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()},{signal})
 function dispose(){
  listeners.abort()
  cancel()
  if(settling!==undefined)cancelAnimationFrame(settling)
  delete rack.dataset.settling
  release?.()
 }
 return {dispose,cancel,land}
}
