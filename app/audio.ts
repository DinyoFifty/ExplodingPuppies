import {debug} from '../game/build.ts'
const effects={
 tap:{notes:[560],length:.035,gap:0},
 toggle:{notes:[420,630],length:.045,gap:.036},
 join:{notes:[392,523],length:.12,gap:.08},
 leave:{notes:[523,392],length:.11,gap:.065},
 lift:{notes:[430,650],length:.055,gap:.032},
 swap:{notes:[870],length:.032,gap:.06},
 drop:{notes:[335,205],length:.063,gap:.026},
 sort:{notes:[470,580,685,835,990],length:.032,gap:.029},
 prefs:{notes:[587,880],length:.12,gap:.065},
 react:{notes:[740,554],length:.11,gap:.075},
 pass:{notes:[330],length:.075,gap:.04}
}
// One owner per mounted game. Never fall through from blocked Web Audio to
// media playback, which can override the phone's silent-mode policy.
export class GameAudio{
 private ctx?:AudioContext
 private master?:GainNode
 private voices=new Map<OscillatorNode,{release:()=>void;gain:AudioParam;start:number;ending:boolean}>()
 private nextBotCue=0
 private cooldown=new Map<keyof typeof effects,number>()
 private hooks?:AbortController
 private active=false
 private unmount?:()=>void
 private enabled=true
 private media?:HTMLAudioElement
 private scaledClip=false
 private hidden=false
 private generation=0
 private unlocking=false
 private volume=1
 private pending?:{at:number;play:()=>void}

 mount(enabled:boolean,volume=1){
  if(this.unmount)return this.unmount
  this.active=true
  this.enabled=enabled
  this.setVolume(volume)
  document.addEventListener('visibilitychange',this.visibility)
  window.addEventListener('pagehide',this.suspend)
  window.addEventListener('pageshow',this.visibility)
  this.hidden=document.hidden
  this.arm()
  const cleanup=()=>{
   if(this.unmount!==cleanup)return
   this.unmount=undefined
   this.active=false
   document.removeEventListener('visibilitychange',this.visibility)
   window.removeEventListener('pagehide',this.suspend)
   window.removeEventListener('pageshow',this.visibility)
   this.dispose()
  }
  this.unmount=cleanup
  return cleanup
 }
 private suspend=()=>{
  if(this.hidden)return
  this.hidden=true
  this.generation++
  this.unlocking=false
  this.cancel()
  this.hooks?.abort()
 }
 private visibility=()=>{
  if(document.hidden)this.suspend()
  else if(this.hidden){this.hidden=false;this.arm()}
 }
 private arm=()=>{
  if(!this.active||!this.enabled||this.hidden||document.hidden)return
  if(this.hooks&&!this.hooks.signal.aborted)return
  this.hooks=new AbortController()
  const opts={capture:true,passive:true,signal:this.hooks.signal}
  for(const event of ['pointerdown','touchstart','touchend','keydown','click'])
   window.addEventListener(event,this.unlock,opts)
 }
 private unlock=(e:Event)=>{
  // Some touch browsers grant activation only at touchend. An earlier
  // suspended resume must not block the first permitted gesture.
  if(e.type==='pointerdown'&&(e as PointerEvent).pointerType==='touch')return
  if(e.type==='touchstart'&&window.navigator?.userActivation?.isActive===false)return
  void this.resume()
 }
 private unlocked(){
  this.hooks?.abort()
  const cue=this.pending
  this.pending=undefined
  if(cue&&performance.now()-cue.at<250)cue.play()
 }
 private async resume(){
  if(!this.active||!this.enabled||this.hidden||document.hidden)return
  if(this.unlocking)return
  this.unlocking=true
  const generation=this.generation
  try{
   const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
   if(!Context){
    this.hooks?.abort()
    // HTML-only browsers can prime a short local clip on the first gesture.
    // No asset request or looping silent track.
    this.media??=new Audio(softTone())
    this.media.muted=true
    this.mediaLevel()
    await this.media.play()
    if(generation!==this.generation)return
    this.media.pause()
    this.media.currentTime=0
    this.media.muted=this.volume===0
    this.unlocked()
    return
   }
   if(!this.ctx||this.ctx.state==='closed'){
    this.stopVoices()
    this.master?.disconnect()
    const ctx=this.ctx=new Context()
    const master=this.master=ctx.createGain()
    master.gain.setValueAtTime(this.volume,ctx.currentTime)
    master.connect(ctx.destination)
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
   if(generation!==this.generation)return
   if(audioCtx.state==='running')this.unlocked()
   else this.arm()
  }catch{if(generation===this.generation){this.pending=undefined;this.hooks?.abort();this.arm()}}
  finally{if(generation===this.generation)this.unlocking=false}
 }
 private mediaLevel(){
  const el=this.media
  if(!el)return
  if(!this.scaledClip){
   try{
    el.volume=this.volume
    if(Math.abs(el.volume-this.volume)<.0001)return
   }catch{}
   // Some mobile players expose a read-only volume. Scale the local
   // sample itself so a quiet cue can never play at the original level.
   this.scaledClip=true
   try{el.volume=1}catch{}
  }
  el.pause()
  el.src=softTone(this.volume)
 }
 setVolume(value:number){
  const level=Number.isFinite(value)?Math.max(0,Math.min(1,value)):1
  if(level===this.volume)return
  this.volume=level
  if(this.master&&this.ctx){
   const gain=this.master.gain,now=this.ctx.currentTime
   gain.cancelScheduledValues(now)
   if(this.volume&&this.voices.size)gain.setTargetAtTime(this.volume,now,.004)
   else gain.setValueAtTime(this.volume,now)
  }
  if(this.media){
   this.mediaLevel()
   this.media.muted=this.unlocking||this.volume===0
  }
  if(!this.volume)this.cancel()
 }
 toggle(enabled:boolean,gesture=true){
  this.enabled=enabled
  if(!enabled){this.dispose();return}
  this.arm()
  if(gesture)void this.resume()
 }
 cancel(){
  this.pending=undefined
  this.cooldown.clear()
  this.stopVoices()
  try{this.media?.pause()}catch{}
 }
 private stopVoices(fade=false){
  const now=this.ctx?.currentTime??0
  for(const [osc,voice] of this.voices){
   if(fade&&voice.ending)continue
   if(fade&&voice.start<now&&typeof voice.gain.cancelAndHoldAtTime==='function'){
    // Fade the live note over one short tail. Drop unstarted notes now.
    voice.gain.cancelAndHoldAtTime(now)
    voice.gain.linearRampToValueAtTime(0,now+.006)
    osc.stop(now+.006)
    voice.ending=true
    continue
   }
   try{osc.stop()}catch{}
   voice.release()
  }
 }
 private dispose(){
  this.nextBotCue=0
  this.generation++
  this.unlocking=false
  this.hooks?.abort()
  this.cancel()
  if(this.media)this.media.muted=true
  this.media=undefined
  this.scaledClip=false
  this.master?.disconnect()
  this.master=undefined
  const ctx=this.ctx
  this.ctx=undefined
  if(ctx){
   ctx.onstatechange=null
   try{void ctx.close().then(()=>debug('AudioContext',ctx.state)).catch(()=>{})}catch{}
  }
 }
 exit(){this.dispose();this.arm()}
 effect=(name:keyof typeof effects)=>{
  if(!this.active||!this.enabled||this.hidden||document.hidden||!this.volume)return
  const now=performance.now()/1000
  if(now<(this.cooldown.get(name)??0))return
  const cue=effects[name]
  this.cooldown.set(name,now+Math.max(.06,cue.length+cue.gap*(cue.notes.length-1)))
  if(name==='lift')this.cooldown.set('swap',now+.06)
  this.chime(cue.notes,false,cue)
 }
 chime(notes:number[],fastBot=false,short?:{length:number;gap:number}){
  if(!this.active||!this.enabled||!this.volume||this.hidden||document.hidden||!notes.length)return
  try{
   const ctx=this.ctx
   if(this.media&&!this.media.muted){
    if(!this.media.paused)return
    this.media.currentTime=0
    const media=this.media
    void media.play().catch(()=>{if(this.media===media)this.arm()})
    return
   }
   if(!ctx||!this.master||ctx.state!=='running'){
    // A click can arrive while Safari is still resuming the first gesture.
    if(this.unlocking)this.pending={at:performance.now(),play:()=>this.chime(notes,fastBot,short)}
    this.arm()
    return
   }
   if(fastBot){
    if(ctx.currentTime<this.nextBotCue)return
    this.nextBotCue=ctx.currentTime+.5
    notes=notes.slice(0,2)
   }
   // Replace the previous event's remaining notes when a new one arrives.
   if(!short)this.stopVoices(true)
   for(const [i,hz] of notes.entries()){
    // Include fading tails in the limit. Peak sum <= 12 × .055 = .66.
    if(this.voices.size>=12)break
    const t=ctx.currentTime+i*(short?.gap??.08),osc=ctx.createOscillator(),gain=ctx.createGain()
    const end=t+(short?.length??.18)
    const release=()=>{
     this.voices.delete(osc)
     osc.onended=null
     try{osc.disconnect();gain.disconnect()}catch{}
    }
    osc.onended=release
    this.voices.set(osc,{release,gain:gain.gain,start:t,ending:false})
    osc.type=short?'triangle':'sine';osc.frequency.value=hz;osc.connect(gain);gain.connect(this.master)
    if(short&&short.length<.07){
     osc.frequency.setValueAtTime(hz,t)
     osc.frequency.exponentialRampToValueAtTime(hz*.55,end)
    }
    gain.gain.setValueAtTime(.001,t)
    gain.gain.exponentialRampToValueAtTime(short ? .036 : .055,t+(short ? .003 : .009))
    gain.gain.exponentialRampToValueAtTime(.0001,end-(short ? .002 : .01))
    osc.start(t);osc.stop(end)
   }
  }catch{this.cancel();this.arm()}
 }
}

// 16-bit PCM keeps the lowest 5% setting audible even with read-only volume.
function softTone(level=1){
 const samples=800,size=samples*2,bytes=new Uint8Array(44+size),view=new DataView(bytes.buffer)
 const put=(at:number,n:number)=>view.setUint32(at,n,true)
 const encoder=new TextEncoder()
 bytes.set(encoder.encode('RIFF'),0)
 bytes.set(encoder.encode('WAVEfmt '),8)
 bytes.set(encoder.encode('data'),36)
 put(4,size+36);put(16,16);view.setUint16(20,1,true);view.setUint16(22,1,true)
 put(24,8000);put(28,16000);view.setUint16(32,2,true);view.setUint16(34,16,true);put(40,size)
 for(let i=0;i<samples;i++){
  const sample=1792*level*(1-i/samples)*Math.sin(i*Math.PI*2*523/8000)
  view.setInt16(44+2*i,Math.round(sample),true)
 }
 return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...bytes))
}
