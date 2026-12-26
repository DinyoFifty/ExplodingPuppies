import {extendedClip,loopStarts,passes} from './clip-loop.ts'

// Imported only for eligible prints. Vite emits URLs here, not in Home or the table.
const films=import.meta.env?import.meta.glob<string>('./motion/*.mp4',{eager:true,import:'default',query:'?url'}):{}
const compact=import.meta.env?import.meta.glob<string>('./compact/*.mp4',{eager:true,import:'default',query:'?url'}):{}

export function fitsCompact(width:number,height:number,ratio:number){
 return width>0&&height>0&&width*ratio<=250&&height*ratio<=350
}

export function motionPath(print:string){
 // Resolve from visible artwork only. Both blind duel positions use duel.mp4.
 const match=/^(?:cards\/([\w-]+)|backs\/(duel))\.webp$/.exec(print)
 return match?'./motion/'+(match[1]||match[2])+'.mp4':undefined
}

type Print={node:HTMLElement;url:string;small?:string;file:string;visible:boolean;urgent:boolean;list?:boolean;failed?:boolean;lead?:HTMLImageElement;began?:number;settled?:boolean;resumeAt?:number}
type Player={dispose:()=>void;pause:()=>boolean;resume:()=>void}
const prints=new Map<HTMLElement,Print>(),players=new Map<Print,Player>()
// Keep scroll work proportional to the visible hand, even with a long history.
const inView=new Set<Print>()
const parked=new Set<Print>()
type Clip={source:Blob;movie:Blob}
const clips=new Map<string,Promise<Clip>>()
const reduced=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)')
let observer:IntersectionObserver|undefined
let frame:number|undefined
let listFrame:number|undefined,listTimer:number|undefined
let autoplayBlocked=false
const starts=new Map<string,string>()
let warming=false

// A small, identical set for every match. These are the actual opening
// frames, so a new discard or blind duel needn't wait for the network.
export function warmStarts(){
 if(warming||starts.size||blocked())return
 warming=true
 void import('./motion-starts.json').then(data=>{
  // Cache the same bytes for everyone. Only decode an opening if a print
  // actually needs it, rather than starting 55 animated images at rejoin.
  for(const [file,src] of Object.entries(data.default))starts.set(file,src)
  if(!blocked())for(const p of inView)if(players.has(p)&&!p.node.querySelector('.playing'))opening(p)
 })
  .catch(()=>{/* The full movies still work without the fast start. */})
  .finally(()=>{warming=false})
}

function prepare(src:string){
 const lead=new Image()
 lead.className='motionStart'
 lead.draggable=false
 lead.alt=''
 lead.decoding='sync'
 lead.onerror=()=>lead.remove()
 lead.src=src
 return lead
}
function opening(p:Print){
 // A landing uses the full movie from its first visible frame. Never
 // stretch the compact preview across a high-density discard.
 if(p.resumeAt!==undefined||p.node.closest('.discarded'))return
 const key=p.settled?p.file+'#loop':p.file
 const src=starts.get(key)
 if(!src||p.lead)return
 // The compact opening is only 110px wide. A cached hand or enlarged
 // print should stay at full resolution while its video decodes.
 const print=p.node.querySelector('picture img')
 if(print instanceof HTMLImageElement&&print.complete&&print.naturalWidth&&
    p.node.closest('.face,.back')&&!p.node.closest('.flyingCard'))return
 p.lead=prepare(src)
 p.began=performance.now()
 p.node.appendChild(p.lead)
}
function clearOpening(p:Print){
 p.lead?.remove()
 p.lead=undefined
}

// Fetch only visible prints. Duplicate cards share the same low-priority
// download, including while it's in progress.
function clip(url:string,urgent:boolean,entrance:number){
 let result=clips.get(url)
 if(result)clips.delete(url)
 else{
  if(clips.size>=24)clips.delete(clips.keys().next().value!)
  result=fetch(url,{cache:'force-cache',priority:urgent?'auto':'low'}).then(response=>{
   if(!response.ok)throw Error('Motion unavailable')
   return response.blob()
  }).then(async source=>({source,movie:await extendedClip(source,entrance)})).catch(error=>{
   if(clips.get(url)===result)clips.delete(url)
   throw error
  })
 }
 clips.set(url,result)
 return result
}

function release(p:Print){
 parked.delete(p)
 players.get(p)?.dispose()
 players.delete(p)
 clearOpening(p)
}
function cancelListWait(){
 if(listFrame!==undefined)cancelAnimationFrame(listFrame)
 listFrame=undefined
 window.clearTimeout(listTimer)
 listTimer=undefined
}
function stop(){
 if(frame!==undefined)cancelAnimationFrame(frame)
 frame=undefined
 cancelListWait()
 for(const p of prints.values())release(p)
}
function blocked(){
 return document.hidden||!reduced||reduced.matches||autoplayBlocked
}
function schedule(){
 if(blocked())return stop()
 if(frame===undefined)frame=requestAnimationFrame(update)
}

// IntersectionObserver accounts for clipping by the hand and modal scrollers.
// Scrolling never restarts a clip that is still on screen.
export function visiblePrints(entries:Iterable<Print>,panel?:HTMLElement){
 const active=new Set<Print>()
 const cover=panel?.getBoundingClientRect()
 for(const p of entries){
  if(!p.visible||p.failed||!p.node.isConnected)continue
  if(panel&&cover&&!panel.contains(p.node)){
   // Stay inside the opaque paper, including its rounded corners.
   const r=p.node.getBoundingClientRect()
   const x=Math.min(r.left-cover.left,cover.right-r.right)
   const y=Math.min(r.top-cover.top,cover.bottom-r.bottom)
   if(x>=1&&y>=1&&(x>=24||y>=24))continue
  }
  active.add(p)
 }
 return active
}

let paper:HTMLElement|undefined
let sheetSize:ResizeObserver|undefined
let sheets:MutationObserver|undefined
function setPaper(next?:HTMLElement){
 if(paper===next)return
 sheetSize?.disconnect()
 paper?.removeEventListener('animationend',settledSheet)
 window.removeEventListener('resize',schedule)
 document.removeEventListener('scroll',boardScroll,true)
 paper=next
 if(next){
  sheetSize??=new ResizeObserver(schedule)
  sheetSize.observe(next)
  const board=next.closest('main')?.querySelector('.board')
  if(board)sheetSize.observe(board)
  next.addEventListener('animationend',settledSheet)
  window.addEventListener('resize',schedule)
  document.addEventListener('scroll',boardScroll,true)
 }
 schedule()
}
function settledSheet(event:AnimationEvent){
 if(event.target===paper)schedule()
}
function boardScroll(event:Event){
 if(event.target instanceof Node&&!paper?.contains(event.target))schedule()
}
function checkSheet(){
 // Translucent decision sheets and reaction trays still show the table.
 const panel=document.querySelector<HTMLElement>('dialog.shade[open]:not([data-table-sheet]) > .modal.paper')
 setPaper(panel&&!panel.querySelector('.decision')?panel:undefined)
}
// Keep at most one recently scrolled hand, with room for the visible
// table. A large hand or history always gets every visible player.
export function parkedLimit(visible:number){
 return Math.max(0,Math.min(16,24-visible))
}
// If a long list displaces a paused video, save its position in the
// original clip. A subsequent decoder can use either MP4 index.
export function clipPosition(time:number,duration:number,entrance:number,copies:number){
 const period=(duration-entrance)/copies
 return time<=entrance||!(period>0)?time:entrance+(time-entrance)%period
}
function update(){
 frame=undefined
 if(blocked())return stop()
 const active=visiblePrints(inView,paper)
 if(!starts.size&&active.size)warmStarts()
 for(const [p,player] of players){
  if(active.has(p)){
   if(parked.delete(p))player.resume()
  }else if(!parked.has(p)){
   if(p.node.isConnected&&player.pause())parked.add(p)
   else release(p)
  }
 }
 const limit=parkedLimit(active.size)
 for(const p of parked){
  if(parked.size<=limit)break
  release(p)
 }
 // Resume parked frames immediately. Spread cold decoder starts over
 // paints, giving a new discard or a short-lived prompt first priority.
 let budget=2
 for(const p of active){
  if(players.has(p)||p.list&&(listFrame!==undefined||listTimer!==undefined))continue
  if(!p.urgent){
   if(!budget){schedule();continue}
   budget--
  }
  start(p)
 }
}

// Inside the first frame of a 30 fps clip. Starting at exactly zero
// can make WebKit replay the first few frames after a handoff.
const firstFrame=.025
let handoff=0
function detach(video:HTMLVideoElement){
 surfaces.get(video)?.()
 video.onwaiting=video.onseeking=null
 video.onerror=video.ontimeupdate=video.onended=video.onplaying=null
 video.pause()
 video.remove()
 // Detach the source without forcing a synchronous reload. WebKit can
 // block the whole UI here if a preview closes before metadata arrives.
 video.removeAttribute('src')
}
function player(entrance:number){
 const video=document.createElement('video')
 video.className='cardMotion'
 video.setAttribute('aria-hidden','true')
 video.tabIndex=-1
 video.muted=video.defaultMuted=video.playsInline=video.disablePictureInPicture=true
 // Native looping is the fallback if a replacement decoder is unavailable.
 // Never rewind a one-time entrance, even on the original, unextended file.
 video.loop=!entrance
 if(entrance)video.onended=()=>{
  video.currentTime=entrance
  void video.play().catch(()=>{/* A hidden or detached player may be paused. */})
 }
 video.disableRemotePlayback=true
 return video
}
// "playing" can precede the first painted video frame in Safari. Wait for
// the compositor, including after a seek past a one-time entrance. Older
// browsers can use two successive paints with decoded, advancing media.
export function whenPainted(video:HTMLVideoElement,minimum:number,valid:()=>boolean,show:()=>void){
 const ready=()=>video.readyState>=2&&!video.seeking&&!video.paused
 if(video.requestVideoFrameCallback){
  const check:VideoFrameRequestCallback=(_,frame)=>{
   if(!valid())return
   if(ready()&&frame.mediaTime+.001>=minimum)show()
   else video.requestVideoFrameCallback(check)
  }
  video.requestVideoFrameCallback(check)
 }else{
  let previous=-1
  function check(){
   if(!valid())return
   const current=ready()&&video.currentTime>=minimum?video.currentTime:-1
   if(previous>=0&&current>previous)return show()
   previous=current
   requestAnimationFrame(check)
  }
  requestAnimationFrame(check)
 }
}
// Chromium treats concurrent video surfaces as a conference, pacing even
// unrelated transforms at the clips' 30 Hz. Present decoded frames on a
// separate layer only in that case. Keep native playback as the fallback.
const chromium=typeof navigator!=='undefined'&&/Chrom(?:e|ium)\//.test(navigator.userAgent)
const surfaces=new WeakMap<HTMLVideoElement,()=>void>()
function present(video:HTMLVideoElement){
 video.classList.add('playing')
 if(chromium&&players.size>1&&typeof video.requestVideoFrameCallback==='function')projectFrames(video)
}
export function projectFrames(video:HTMLVideoElement){
 if(surfaces.has(video))return
 const canvas=video.ownerDocument.createElement('canvas')
 canvas.className='cardSurface'
 const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})
 if(!ctx)return
 let next:number|undefined
 function stopDrawing(){
  if(surfaces.get(video)!==stopDrawing)return
  size.disconnect()
  if(next!==undefined)video.cancelVideoFrameCallback(next)
  canvas.remove()
  surfaces.delete(video)
 }
 const draw=()=>{
  if(surfaces.get(video)!==stopDrawing)return
  try{
   // Use the decoder's current frame without asking the media element
   // to paint itself. Never retain a decoder buffer between callbacks.
   const decoded=typeof VideoFrame==='function'?new VideoFrame(video):undefined
   try{ctx.drawImage(decoded??video,0,0,canvas.width,canvas.height)}
   finally{decoded?.close()}
   if(!canvas.parentNode)video.parentNode?.insertBefore(canvas,video)
   next=video.requestVideoFrameCallback(draw)
  }catch{stopDrawing()}
 }
 // Size the backing store to the displayed pixels, capped at the source.
 // This avoids layout reads on the frame path, including during drag.
 const size=new ResizeObserver(([{contentRect:{width,height}}])=>{
  if(!width||!height)return
  if(next!==undefined)video.cancelVideoFrameCallback(next)
  canvas.width=Math.min(video.videoWidth,Math.ceil(width*devicePixelRatio))
  canvas.height=Math.min(video.videoHeight,Math.ceil(height*devicePixelRatio))
  draw()
 })
 surfaces.set(video,stopDrawing)
 canvas.addEventListener('contextlost',stopDrawing,{once:true})
 size.observe(video)
}

// Drop only a lost media layer, never the underlying print. A normal
// pause on scroll keeps the already-composited frame and the same decoder.
export function showFrame(video:HTMLVideoElement){
 present(video)
 const recover=()=>{
  if(!video.seeking&&video.readyState>=2)return
  if(!video.classList.contains('playing'))return
  surfaces.get(video)?.()
  video.classList.remove('playing')
  whenPainted(video,0,()=>video.isConnected&&video.onwaiting===recover,
   ()=>present(video))
 }
 video.onwaiting=video.onseeking=recover
}

function start(p:Print){
 const entrance=loopStarts[p.file]??0
 let video=player(entrance),standby:HTMLVideoElement|undefined
 const events=new AbortController(),{signal}=events
 opening(p)
 let src:string|undefined,timer:number|undefined
 let copies=1,leadMs=0
 function dispose(){
  events.abort()
  window.clearTimeout(timer)
  if(standby)detach(standby)
  if(src){
   if(entrance&&video.currentTime>=entrance)p.settled=true
   if(video.classList.contains('playing'))
    p.resumeAt=clipPosition(video.currentTime,video.duration,entrance,copies)
   detach(video)
   URL.revokeObjectURL(src)
  }
  // A quick scroll can interrupt even the very first decode.
  if(!p.visible)p.resumeAt??=p.settled?entrance:0
 }
 function failed(){
  if(signal.aborted)return
  p.failed=true
  release(p)
 }
 function pause(){
  if(standby||!video.classList.contains('playing')||video.readyState<2||video.seeking||video.ended)return false
  video.pause()
  return true
 }
 function resume(){
  // Do not seek or swap the video element. The paused frame is already
  // sharp, even if WebKit needs a moment to restart its decoder.
  void video.play().catch(error=>{
   if(!signal.aborted&&!parked.has(p)&&error.name!=='AbortError')failed()
  })
 }
 players.set(p,{dispose,pause,resume})
 // WebKit can hold a frame when it seeks back to zero. For long-lived
 // prints, prime the next player just before a complete cycle ends.
 // Spread the work across cycles and leave the old loop running on failure.
 function continueLoop(){
  const cycle=passes-4+handoff++%4
  video.ontimeupdate=()=>{
   const boundary=entrance+(video.duration-entrance)*cycle/passes
   const remaining=boundary-video.currentTime
   if(!(remaining>0&&remaining<.8)||!src||video.seeking||video.paused)return
   video.ontimeupdate=null
   const next=standby=player(entrance)
   function cancel(){
    if(standby!==next)return
    detach(next)
    standby=undefined
   }
   timer=window.setTimeout(()=>{
    if(!src||signal.aborted||standby!==next)return
    // Start directly. Preloading a paused standby can replay its first
    // frames when WebKit switches to the new player.
    next.src=src
    next.currentTime=entrance+firstFrame
    p.node.appendChild(next)
    const deadline=performance.now()+250
    let painted=false
    whenPainted(next,entrance,()=>!signal.aborted&&standby===next,()=>{painted=true})
    function swap(){
     if(signal.aborted||standby!==next)return
     if(!painted||next.currentTime<=entrance+firstFrame||next.readyState<2||video.currentTime<boundary){
      if(performance.now()>=deadline)return cancel()
      requestAnimationFrame(swap)
      return
     }
     showFrame(next)
     next.onerror=video.onerror
     detach(video)
     video=next
     standby=undefined
     continueLoop()
    }
    void next.play().then(swap,cancel)
   },Math.max(0,remaining*1000-leadMs))
  }
 }
 function play(media:Clip){
  if(signal.aborted)return
  const {movie,source}=media
  const url=URL.createObjectURL(movie)
  src=url
  copies=movie===source?1:passes
  const requested=performance.now()
  surfaces.get(video)?.()
  video.onwaiting=video.onseeking=null
  video.classList.remove('playing')
  video.src=url
  const retry=()=>{
   if(signal.aborted||src!==url)return
   if(movie===source)return failed()
   // A decoder that rejects the extended index gets the original movie.
   window.clearTimeout(timer)
   video.ontimeupdate=null
   if(standby)detach(standby)
   standby=undefined
   media.movie=source
   URL.revokeObjectURL(url)
   play(media)
  }
  video.onerror=retry
  if(movie!==source)continueLoop()
  // Set the start before play. Seeking a playing movie during metadata
  // delivery can briefly discard the first decoded frame.
  const landing=p.node.closest('[data-landing]')
  const elapsed=p.node.closest('.discarded')?firstFrame:
   p.lead&&p.began!==undefined?Math.min(.4,(performance.now()-p.began)/1000):0
  if(p.resumeAt!==undefined)video.currentTime=p.resumeAt
  else if(p.settled||elapsed)video.currentTime=(p.settled?entrance:0)+elapsed
  if(!video.parentNode)p.node.appendChild(video)
  video.onplaying=()=>{
   video.onplaying=null
   const valid=()=>!signal.aborted&&src===url
   // Allow a frame of rounding at 30 fps, never a replay of the entrance.
   // WebKit may report the initial frame while the clock is still at
   // zero. Start the flight only once the movie has advanced.
   const minimum=Math.max(p.settled?entrance:0,(p.resumeAt??0)-.04,landing?1/30:0)
   whenPainted(video,minimum,valid,()=>{
    leadMs=Math.min(100,Math.max(0,performance.now()-requested-55))
    showFrame(video)
    landing?.dispatchEvent(new Event('cardpainted'))
    // Keep the moving preview underneath for the first composited paint.
    if(p.lead)requestAnimationFrame(()=>{if(valid())clearOpening(p)})
   })
  }
  void video.play().catch(error=>{
   if(signal.aborted||src!==url)return
   if(error.name==='NotAllowedError'){
    autoplayBlocked=true
    stop()
   }else retry()
  })
 }
 // Fetch immediately, but a quick peek can use the opening alone without
 // creating a decoder. Network time counts towards that grace period.
 const load=()=>clip(p.url,p.urgent,entrance)
 const request=p.small?clip(p.small,p.urgent,entrance).catch(load):load()
 void request.then(media=>{
  if(signal.aborted)return
  const wait=p.lead&&p.began!==undefined&&p.node.closest('.readingCard')
   ?320-(performance.now()-p.began):0
  if(wait>0)timer=window.setTimeout(()=>play(media),wait)
  else play(media)
 }).catch(failed)
}

type Attach=(node:HTMLElement)=>()=>void
export type DiscardSlot={take?:(file:string,node:HTMLElement)=>ReturnType<Attach>|undefined}

// Changing blind status remounts the board. Give the replacement public
// pile one synchronous commit to claim the same print before cleanup.
export function holdDiscard(slot:DiscardSlot,file:string,attach:Attach,dispose:()=>void){
 let claimed=false
 const take:DiscardSlot['take']=(next,node)=>{
  if(next!==file||slot.take!==take)return
  slot.take=undefined
  claimed=true
  return attach(node)
 }
 slot.take=take
 queueMicrotask(()=>{
  if(slot.take===take)slot.take=undefined
  if(!claimed)dispose()
 })
}

export function watchPrint(node:HTMLElement,file:string,slot?:DiscardSlot){
 const path=motionPath(file),url=path&&films[path]
 if(!url||!reduced||!window.IntersectionObserver)return
 // Deal copies fade away in 120–300 ms. Use the opening only, since the
 // last few invisible flight nodes can stay mounted between turns.
 if(node.closest('.flyingCard')){
  const p={node,url,file,visible:false,urgent:false}
  if(!blocked())opening(p)
  return ()=>clearOpening(p)
 }
 if(!observer){
  observer=new IntersectionObserver(entries=>{
   let changed=false
   let leavingList=false
   for(const entry of entries){
    const p=prints.get(entry.target as HTMLElement)
    if(!p)continue
    // Choose once on decoder start. Never swap a playing video on resize or drag.
    const {width,height}=entry.boundingClientRect
    const path=fitsCompact(width,height,devicePixelRatio)&&motionPath(p.file)
    p.small=path?compact[path.replace('./motion/','./compact/')]:undefined
    const visible=entry.isIntersecting&&entry.intersectionRatio>0
    if(p.visible===visible)continue
    p.visible=visible
    changed=true
    if(visible)inView.add(p)
    else{
     inView.delete(p)
     if(p.list)leavingList=true
    }
   }
   // A fast swipe can expose dozens of deck or history thumbnails.
   // Leave their sharp prints in place until the visible rows settle.
   if(leavingList){
    // Start the quiet period on the next paint. A slow frame can
    // outlast the timer before the observer sees the next scroll step.
    cancelListWait()
    listFrame=requestAnimationFrame(()=>{
     listFrame=undefined
     listTimer=window.setTimeout(()=>{listTimer=undefined;schedule()},120)
    })
   }
   // The observer already batches clipped rectangles after layout. Pause
   // departing rows now, without waiting for another scroll paint.
   if(changed){
    if(frame!==undefined)cancelAnimationFrame(frame)
    update()
   }
  },{threshold:.001})
  sheets=new MutationObserver(checkSheet)
  sheets.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']})
  checkSheet()
  reduced.addEventListener('change',schedule)
  document.addEventListener('visibilitychange',schedule)
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',schedule)
 }
 const immediate=node.isConnected&&!!node.closest('.discarded,.duelBacks,.readingCard')
 const urgent=immediate||!!node.closest('.pickerSlot,.actionDock,.journal,.orderline,.facepair,.reactionBar,.reactChoices')
 const list=!urgent&&!!node.closest('.decklist,.historyScroll,.extraList')
 const p:Print={node,url,file,visible:immediate,urgent,list}
 prints.set(node,p)
 if(immediate)inView.add(p)
 // Prompt and discard openings are immediate. Long lists wait for the
 // observer before decoding even the small animated preview.
 if(immediate&&!blocked())start(p)
 observer.observe(node)
 const dispose=()=>{
  release(p)
  inView.delete(p)
  prints.delete(p.node)
  if(prints.size)return schedule()
  sheets?.disconnect()
  setPaper()
  stop()
  autoplayBlocked=false
  clips.clear()
  observer?.disconnect()
  observer=undefined
  reduced.removeEventListener('change',schedule)
  document.removeEventListener('visibilitychange',schedule)
  window.removeEventListener('pagehide',stop)
  window.removeEventListener('pageshow',schedule)
 }
 function disconnect():void{
  observer?.unobserve(p.node)
  if(!slot||!players.has(p)||blocked())return dispose()
  holdDiscard(slot,file,next=>{
   prints.delete(p.node)
   const arrival=next.closest<HTMLElement>('.arrive')
   if(arrival)arrival.style.animation='none'
   for(const media of p.node.querySelectorAll('.motionStart,.cardSurface,.cardMotion'))next.appendChild(media)
   p.node=next
   prints.set(next,p)
   observer?.observe(next)
   return disconnect
  },dispose)
 }
 return disconnect
}
