// Imported only for eligible prints. Vite emits URLs here, not in Home or the table.
const films=import.meta.env?import.meta.glob<string>('./motion/*.mp4',{eager:true,import:'default',query:'?url'}):{}

export function motionPath(print:string){
 // Resolve from visible artwork only. Both blind duel positions use duel.mp4.
 const match=/^(?:cards\/([\w-]+)|backs\/(duel))\.webp$/.exec(print)
 return match?'./motion/'+(match[1]||match[2])+'.mp4':undefined
}

type Print={node:HTMLElement;url:string;visible:boolean;seen?:boolean;failed?:boolean}
type Player={video:HTMLVideoElement;dispose:()=>void;play:()=>void}
const prints=new Map<HTMLElement,Print>(),players=new Map<Print,Player>()
const clips=new Map<string,Promise<Blob>>()
const reduced=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)')
const touch=typeof window!=='undefined'&&window.matchMedia('(pointer:coarse)')
let observer:IntersectionObserver|undefined,changes:MutationObserver|undefined
let timer:number|undefined,frame:number|undefined
let autoplayBlocked=false

// Share a complete file between duplicate prints instead of issuing ranges
// on every replay. Retain at most 12 compressed clips, never decoded frames.
function clip(url:string){
 let result=clips.get(url)
 if(result)clips.delete(url)
 else{
  if(clips.size>=12)clips.delete(clips.keys().next().value!)
  result=fetch(url,{cache:'force-cache',priority:'low'}).then(response=>{
   if(!response.ok)throw Error('Motion unavailable')
   return response.blob()
  }).catch(error=>{
   if(clips.get(url)===result)clips.delete(url)
   throw error
  })
 }
 clips.set(url,result)
 return result
}

function release(p:Print){
 players.get(p)?.dispose()
 players.delete(p)
}
function cancel(){
 window.clearTimeout(timer)
 timer=undefined
 if(frame!==undefined)cancelAnimationFrame(frame)
 frame=undefined
}
function stop(){
 cancel()
 document.documentElement.removeAttribute('data-card-rest')
 for(const p of players.keys())release(p)
}
function blocked(){
 return document.hidden||!reduced||reduced.matches||autoplayBlocked
}
// Wait for input to settle. The first paint always uses the static artwork.
// Scrolling pauses decoding without tearing down and rebuilding the players.
function schedule(){
 cancel()
 if(blocked())return stop()
 timer=window.setTimeout(()=>{
  frame=requestAnimationFrame(()=>{
   frame=requestAnimationFrame(update)
  })
 },touch&&touch.matches&&!document.querySelector('dialog[open]')?420:260)
}
function pause(){
 document.documentElement.toggleAttribute('data-card-rest',true)
 for(const {video} of players.values())if(!video.paused)video.pause()
 schedule()
}
function priority({node,seen}:Print,hover:boolean){
 if(hover&&node.closest('.inhand:hover'))return 4
 if(node.closest('.readingCard,.inhand.chosen,.inhand:focus-visible'))return 3
 return !seen&&node.closest('.pile')?2:1
}
function update(){
 timer=undefined
 frame=undefined
 if(blocked()||document.querySelector('.board[data-dragging]'))return stop()
 const dialog=document.querySelector('dialog[open]')
 document.documentElement.toggleAttribute('data-card-rest',!!dialog)
 const limit=!dialog&&touch&&touch.matches?1:2
 const hover=matchMedia('(hover:hover)').matches
 const pool=[...prints.values()].filter(({node,visible,failed})=>
  visible&&!failed&&node.isConnected&&node.closest('dialog')===dialog&&
  !node.closest('details:not([open])')&&node.querySelector('img')?.naturalWidth
 )
 const chosen=pool.sort((a,b)=>priority(b,hover)-priority(a,hover)).slice(0,limit)
 for(const p of players.keys())if(!chosen.includes(p))release(p)
 for(const p of chosen){
  const player=players.get(p)
  if(!player)start(p)
  else if(player.video.paused)player.play()
 }
}

function start(p:Print){
 const video=document.createElement('video')
 const events=new AbortController(),{signal}=events
 let src:string|undefined
 function dispose(){
  events.abort()
  video.remove()
  if(src){
   video.pause()
   video.removeAttribute('src')
   video.load()
   URL.revokeObjectURL(src)
  }
 }
 function failed(){
  if(signal.aborted)return
  p.failed=true
  release(p)
  schedule()
 }
 function play(){
  if(src&&!signal.aborted&&timer===undefined)void video.play().catch(error=>{
   // A scroll pause can interrupt a pending play request.
   if(signal.aborted||error.name==='AbortError')return
   // When iOS disallows autoplay, don't try downloading every other card.
   if(error.name==='NotAllowedError'){
    autoplayBlocked=true
    stop()
   }else failed()
  })
 }
 players.set(p,{video,dispose,play})
 video.className='cardMotion'
 video.setAttribute('aria-hidden','true')
 video.tabIndex=-1
 video.muted=video.defaultMuted=video.playsInline=video.disablePictureInPicture=true
 video.disableRemotePlayback=true
 video.addEventListener('error',failed,{signal})
 video.addEventListener('playing',()=>video.classList.add('playing'),{signal})
 video.addEventListener('ended',()=>{
  // Keep a focused preview playing, otherwise rotate through the visible hand.
  p.seen=true
  prints.delete(p.node)
  prints.set(p.node,p)
  schedule()
 },{signal})
 void clip(p.url).then(blob=>{
  if(signal.aborted)return
  src=URL.createObjectURL(blob)
  video.src=src
  p.node.appendChild(video)
  play()
 }).catch(failed)
}

export function watchPrint(node:HTMLElement,file:string){
 const path=motionPath(file),url=path&&films[path]
 if(!url||!reduced||!window.IntersectionObserver)return
 if(!observer){
  observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    const p=prints.get(entry.target as HTMLElement)
    if(!p)continue
    p.visible=entry.isIntersecting&&entry.intersectionRatio>=.5
    if(!p.visible)release(p)
   }
   schedule()
  },{threshold:.5})
  changes=new MutationObserver(records=>{
   // Remove covered video layers before a modal's enter animation starts.
   if(records.some(change=>change.attributeName==='open')){
    const dialog=document.querySelector('dialog[open]')
    for(const p of players.keys())if(p.node.closest('dialog')!==dialog)release(p)
   }
   pause()
  })
  changes.observe(document.body,{subtree:true,attributeFilter:['open','aria-pressed','data-dragging']})
  reduced.addEventListener('change',schedule)
  document.addEventListener('visibilitychange',schedule)
  document.addEventListener('focusin',schedule)
  document.addEventListener('scroll',pause,{capture:true,passive:true})
  window.addEventListener('pagehide',stop)
  window.addEventListener('pageshow',schedule)
 }
 const p:Print={node,url,visible:false}
 prints.set(node,p)
 observer.observe(node)
 node.addEventListener('load',schedule,true)
 const button=node.closest('.inhand')
 button?.addEventListener('pointerenter',schedule)
 return ()=>{
  node.removeEventListener('load',schedule,true)
  button?.removeEventListener('pointerenter',schedule)
  observer?.unobserve(node)
  release(p)
  prints.delete(node)
  if(prints.size)return schedule()
  stop()
  autoplayBlocked=false
  clips.clear()
  observer?.disconnect()
  observer=undefined
  changes?.disconnect()
  reduced.removeEventListener('change',schedule)
  document.removeEventListener('visibilitychange',schedule)
  document.removeEventListener('focusin',schedule)
  document.removeEventListener('scroll',pause,true)
  window.removeEventListener('pagehide',stop)
  window.removeEventListener('pageshow',schedule)
 }
}
