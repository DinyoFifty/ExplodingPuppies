import {debug} from '../game/build.ts'
// One owner per mounted game. Never fall through from blocked Web Audio to
// media playback, which can override the phone's silent-mode policy.
export class GameAudio{
 private ctx?:AudioContext
 private voices=new Map<OscillatorNode,()=>void>()
 private nextBotCue=0
 private hooks?:AbortController
 private active=false
 private enabled=true
 private media?:HTMLAudioElement
 private generation=0

 mount(enabled:boolean){
  this.active=true
  this.enabled=enabled
  document.addEventListener('visibilitychange',this.visibility)
  this.arm()
  return ()=>{
   this.active=false
   document.removeEventListener('visibilitychange',this.visibility)
   this.dispose()
  }
 }
 private visibility=()=>{
  if(document.hidden){this.cancel();this.hooks?.abort()}
  else this.arm()
 }
 private arm=()=>{
  if(!this.active||!this.enabled||document.hidden)return
  if(this.hooks&&!this.hooks.signal.aborted)return
  this.hooks=new AbortController()
  const opts={capture:true,passive:true,once:true,signal:this.hooks.signal}
  for(const event of ['pointerdown','touchstart','keydown','click'])
   window.addEventListener(event,this.unlock,opts)
 }
 private unlock=()=>{void this.resume()}
 private async resume(){
  this.hooks?.abort()
  if(!this.active||!this.enabled||document.hidden)return
  const generation=this.generation
  try{
   const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
   if(!Context){
    // HTML-only browsers can prime a short local clip on the first gesture.
    // No asset request or looping silent track.
    this.media??=new Audio(softTone())
    this.media.muted=true
    await this.media.play()
    if(generation!==this.generation)return
    this.media.pause()
    this.media.currentTime=0
    this.media.muted=false
    return
   }
   if(!this.ctx||this.ctx.state==='closed'){
    const ctx=this.ctx=new Context()
    debug('AudioContext',ctx.state)
    ctx.onstatechange=()=>{
     debug('AudioContext',ctx.state)
     if(ctx!==this.ctx||ctx.state==='running')return
     this.cancel()
     this.arm()
    }
   }
   const audioCtx=this.ctx
   await audioCtx.resume()
   if(generation===this.generation&&audioCtx.state!=='running')this.arm()
  }catch{if(generation===this.generation)this.arm()}
 }
 toggle(enabled:boolean){
  this.enabled=enabled
  if(enabled)void this.resume()
  else this.dispose()
 }
 cancel(){
  for(const [osc,release] of this.voices){
   try{osc.stop()}catch{}
   release()
  }
  try{this.media?.pause()}catch{}
 }
 private dispose(){
  this.nextBotCue=0
  this.generation++
  this.hooks?.abort()
  this.cancel()
  this.media=undefined
  const ctx=this.ctx
  this.ctx=undefined
  if(ctx){
   ctx.onstatechange=null
   try{void ctx.close().then(()=>debug('AudioContext',ctx.state)).catch(()=>{})}catch{}
  }
 }
 exit(){this.dispose();this.arm()}
 chime(notes:number[],fastBot=false){
  if(!this.active||!this.enabled||document.hidden||!notes.length)return
  try{
   const ctx=this.ctx
   if(this.media&&!this.media.muted){
    if(!this.media.paused)return
    this.media.currentTime=0
    const media=this.media
    void media.play().catch(()=>{if(this.media===media)this.arm()})
    return
   }
   if(!ctx||ctx.state!=='running'){this.arm();return}
   if(fastBot){
    if(ctx.currentTime<this.nextBotCue)return
    this.nextBotCue=ctx.currentTime+.5
    notes=notes.slice(0,2)
   }
   for(const [i,hz] of notes.entries()){
    if(this.voices.size>=12)break
    const t=ctx.currentTime+i*.08,osc=ctx.createOscillator(),gain=ctx.createGain()
    const release=()=>{
     this.voices.delete(osc)
     osc.onended=null
     try{osc.disconnect();gain.disconnect()}catch{}
    }
    osc.onended=release
    this.voices.set(osc,release)
    osc.type='sine';osc.frequency.value=hz;osc.connect(gain);gain.connect(ctx.destination)
    gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(.055,t+.009);gain.gain.exponentialRampToValueAtTime(.0001,t+.17)
    osc.start(t);osc.stop(t+.18)
   }
  }catch{this.cancel();this.arm()}
 }
}

// A quiet 100 ms mono PCM note for engines without an AudioContext.
function softTone(){
 const size=800,bytes=new Uint8Array(44+size),view=new DataView(bytes.buffer)
 const put=(at:number,n:number)=>view.setUint32(at,n,true)
 const encoder=new TextEncoder()
 bytes.set(encoder.encode('RIFF'),0)
 bytes.set(encoder.encode('WAVEfmt '),8)
 bytes.set(encoder.encode('data'),36)
 put(4,size+36);put(16,16);view.setUint16(20,1,true);view.setUint16(22,1,true)
 put(24,8000);put(28,8000);view.setUint16(32,1,true);view.setUint16(34,8,true);put(40,size)
 for(let i=0;i<size;i++)bytes[i+44]=Math.round(128+7*(1-i/size)*Math.sin(i*Math.PI*2*523/8000))
 return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...bytes))
}
