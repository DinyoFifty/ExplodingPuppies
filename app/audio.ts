import {debug} from '../game/build.ts'
import {clips,soundFile,isMenuSound,menuClips,menuFile,type MenuSound,type Sound} from './sounds.ts'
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
 private voices=new Map<AudioScheduledSourceNode,{release:()=>void;gain:AudioParam;start:number;end:number;ending:boolean;sound?:Sound|'menu'}>()
 private custom=true
 private menu?:AudioBuffer
 private loadingMenu=false
 private recording?:AudioBuffer
 private loading=false
 private idle:GainNode[]=[]
 private clock?:{at:number;time:number}
 private onReady?:(ready:boolean)=>void
 private attempt=''
 private nextBotCue=0
 private cooldown=new Map<string,number>()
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

 get ready(){
  return this.active&&this.enabled&&!this.hidden&&this.volume>0&&
   (!!this.master&&this.ctx?.state==='running'&&!this.stalled()||!!this.media&&!this.media.muted&&!this.unlocking)
 }
 mount(enabled:boolean,volume=1,onReady?:(ready:boolean)=>void){
  if(this.unmount)return this.unmount
  this.active=true
  this.onReady=onReady
  this.enabled=enabled
  this.setVolume(volume)
  document.addEventListener('visibilitychange',this.visibility)
  window.addEventListener('pagehide',this.suspend)
  window.addEventListener('pageshow',this.visibility)
  this.hidden=document.hidden
  this.onReady?.(this.ready)
  this.arm()
  const cleanup=()=>{
   if(this.unmount!==cleanup)return
   this.unmount=undefined
   this.active=false
   this.onReady=undefined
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
  this.clock=undefined
  this.onReady?.(false)
  const ctx=this.ctx
  if(ctx&&ctx.state!=='closed'&&ctx.suspend){
   void ctx.suspend().catch(()=>debug('AudioContext','suspend failed'))
  }
 }
 private visibility=()=>{
  if(document.hidden)this.suspend()
  else{
   const returning=this.hidden
   this.hidden=false
   this.restore(returning)
  }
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
  // The speaker handles its own activation. A capture-phase unlock must
  // never turn a request for sound into a mute on the subsequent click.
  if((e.target as Element|null)?.closest?.('.sound'))return
  if(e.type==='touchstart'&&window.navigator?.userActivation?.isActive===false)return
  if(this.ready)return
  void this.resume(e.type)
 }
 private stalled(){
  const ctx=this.ctx
  if(!ctx||ctx.state!=='running')return false
  const at=performance.now()
  if(!this.clock||ctx.currentTime!==this.clock.time)this.clock={time:ctx.currentTime,at}
  return at-this.clock.at>500
 }
 private unlocked(){
  this.unlocking=false
  if(this.ctx&&this.ready)void this.loadSounds(this.ctx)
  this.onReady?.(this.ready)
  const cue=this.pending
  this.pending=undefined
  if(cue&&performance.now()-cue.at<250)cue.play()
 }
 // Start one same-origin download on unlock. Never replay an event when
 // decoding finishes late. The original tones cover slow or offline loads.
 private async loadSounds(ctx:AudioContext){
  if(!this.custom||this.recording||this.loading||!ctx.decodeAudioData||!ctx.createBufferSource)return
  this.loading=true
  try{
   const file=await fetch(soundFile)
   if(!file.ok)throw Error('Sound file unavailable')
   this.recording=await ctx.decodeAudioData(await file.arrayBuffer())
  }catch{debug('AudioContext','table sounds unavailable')}
  finally{this.loading=false}
 }
 // Decode before the first arrow tap, without starting a speaker or
 // borrowing the live AudioContext before a user gesture on iOS.
 async prepareMenu(){
  if(!this.active||!this.enabled||!this.volume||!this.custom||this.menu||this.loadingMenu)return
  if(!this.ctx&&!window.OfflineAudioContext)return
  this.loadingMenu=true
  try{
   const file=await fetch(menuFile)
   if(!file.ok)throw Error('Menu sounds unavailable')
   const bytes=await file.arrayBuffer()
   if(!this.active||!this.custom||!this.enabled||!this.volume)return
   const decoder=this.ctx??new window.OfflineAudioContext(1,1,44100)
   this.menu=await decoder.decodeAudioData(bytes)
  }catch{debug('AudioContext','menu sounds unavailable')}
  finally{this.loadingMenu=false}
 }
 // Reconnects can restore the same step without producing a new game cue.
 // Reattach the output once, even when WebKit still reports "running".
 restore(returning=false){
  if(!this.active||!this.enabled||this.hidden||document.hidden||!this.volume)return
  this.arm()
  const ctx=this.ctx
  if(!ctx){this.onReady?.(this.ready);return}
  if(this.stalled()||ctx.state==='closed'||!this.master){
   this.dispose()
   this.arm()
  }else{
   this.prune(ctx.currentTime)
   // Connecting an existing edge is idempotent and avoids a gap mid-note.
   try{this.master.connect(ctx.destination)}
   catch{
    debug('AudioContext','output detached')
    this.dispose()
    this.arm()
   }
   if(!returning&&this.ready){this.onReady?.(true);return}
  }
  void this.resume('restore')
 }
 private async resume(source:string){
  if(!this.active||!this.enabled||this.hidden||document.hidden||!this.volume)return
  // A pre-activation resume can hang forever on iOS. A permitted gesture
  // supersedes that promise. Later events from the same tap share one try.
  if(this.unlocking&&source!=='speaker'&&
     !(source!=='restore'&&this.attempt==='restore')&&
     !(source==='touchend'&&['pointerdown','touchstart'].includes(this.attempt))&&
     source!=='pointerdown')return
  if(this.stalled()){this.dispose();this.arm()}
  this.attempt=source
  this.unlocking=true
  const generation=++this.generation
  try{
   const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
   if(!Context){
    // Prime only on user input. Never substitute HTML audio for blocked Web Audio.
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
    this.idle=[]
    this.clock=undefined
    this.master?.disconnect()
    const ctx=this.ctx=new Context()
    const master=this.master=ctx.createGain()
    master.gain.setValueAtTime(this.volume,ctx.currentTime)
    master.connect(ctx.destination)
    ctx.onstatechange=()=>{
     if(ctx!==this.ctx||this.hidden)return
     debug('AudioContext',ctx.state)
     if(ctx.state==='running'){this.unlocked();return}
     this.clock=undefined
     this.onReady?.(false)
     this.stopVoices()
     this.arm()
    }
   }
   const ctx=this.ctx
   await ctx.resume()
   if(generation!==this.generation||this.ctx!==ctx)return
   if(ctx.state==='running')this.unlocked()
   else this.onReady?.(false)
  }catch{
   if(generation===this.generation){
    debug('AudioContext','resume failed')
    if(this.ctx&&!this.master)this.dispose()
    this.onReady?.(false)
    this.arm()
   }
  }finally{if(generation===this.generation)this.unlocking=false}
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
  this.onReady?.(this.ready)
 }
 get customSounds(){return this.custom}
 setCustomSounds(enabled:boolean){
  if(this.custom===enabled)return
  this.custom=enabled
  // Drop queued clips as well as active ones without changing mute or volume.
  this.cancel()
  if(enabled&&this.ctx&&this.ready)void this.loadSounds(this.ctx)
 }
 toggle(enabled:boolean,gesture=true){
  this.enabled=enabled
  if(!enabled){this.dispose();return}
  this.arm()
  if(gesture)void this.resume('speaker')
 }
 cancel(fade=false,keepSounds=false){
  this.pending=undefined
  if(!fade){this.cooldown.clear();this.nextBotCue=0}
  this.stopVoices(fade,keepSounds)
  try{this.media?.pause()}catch{}
 }
 private prune(now:number){
  // WebKit may defer onended while the page is frozen.
  for(const voice of this.voices.values())if(voice.end<=now)voice.release()
 }
 private makeSpace(count:number){
  const remove=this.voices.size+count-12
  if(remove<=0)return
  // Reserve the complete cue before scheduling. Otherwise its last note
  // can steal its own attack when all twelve slots are busy.
  const now=this.ctx!.currentTime
  const oldest=[...this.voices].sort(([,a],[,b])=>
   Number(b.start>=now)-Number(a.start>=now)||a.end-b.end)
  for(const [osc,voice] of oldest.slice(0,remove)){
   osc.stop()
   voice.release()
  }
 }
 private stopVoices(fade=false,keepSounds=false,menuOnly=false){
  const now=this.ctx?.currentTime??0
  for(const [osc,voice] of this.voices){
   if(menuOnly&&voice.sound!=='menu')continue
   if(keepSounds&&voice.sound)continue
   if(fade&&voice.ending)continue
   const gain=voice.gain
   if(fade&&voice.start<now&&voice.end>now&&typeof gain.linearRampToValueAtTime==='function'){
    // Older WebKit has ramps but no cancelAndHoldAtTime.
    if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(now)
    else{
     const level=Math.max(0,Math.min(voice.sound ? .15 : .055,gain.value))
     gain.cancelScheduledValues(now)
     gain.setValueAtTime(level,now)
    }
    gain.linearRampToValueAtTime(0,now+.006)
    osc.stop(now+.006)
    voice.ending=true;voice.end=now+.006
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
  this.idle=[]
  this.clock=undefined
  this.onReady?.(false)
  const ctx=this.ctx
  this.ctx=undefined
  if(ctx){
   ctx.onstatechange=null
   if(ctx.state!=='closed')void ctx.close().catch(()=>debug('AudioContext','close failed'))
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
 private connect(ctx:AudioContext,node:AudioScheduledSourceNode,start:number,end:number,sound?:Sound|'menu'){
  const gain=this.idle.pop()??ctx.createGain()
  const release=()=>{
   if(!this.voices.delete(node))return
   node.onended=null
   node.disconnect();gain.disconnect()
   if(this.ctx===ctx&&ctx.state==='running'&&gain.gain.cancelScheduledValues){
    gain.gain.cancelScheduledValues(0)
    this.idle.push(gain)
   }
  }
  node.onended=release
  this.voices.set(node,{release,gain:gain.gain,start,end,ending:false,sound})
  node.connect(gain);gain.connect(this.master!)
  return gain
 }
 private playSounds(ctx:AudioContext,buffer:AudioBuffer,sounds:Sound[]){
  // Three clips at .15 and at most nine tones at .055 leave headroom.
  const resolved=sounds.some(s=>s==='defuse'||s==='zombie'||s==='blast')
  let remaining=3-sounds.length
  for(const [node,voice] of [...this.voices].reverse()){
   if(!voice.sound)continue
   if(!(resolved&&voice.sound==='fuse')&&remaining>0){remaining--;continue}
   node.stop();voice.release()
  }
  this.makeSpace(sounds.length)
  let start=ctx.currentTime
  for(const sound of sounds){
   const [offset,length]=clips[sound]
   const source=ctx.createBufferSource()
   source.buffer=buffer
   const gain=this.connect(ctx,source,start,start+length/1000,sound)
   gain.gain.setValueAtTime(.15,start)
   source.start(start,offset/1000,length/1000)
   start+=sound==='blast'||sound==='implode' ? .58 : sound==='play' ? .07 : .18
  }
 }
 menuEffect(key:string|null,fallback:'tap'|'toggle',off:boolean){
  if(!key||!isMenuSound(key)||!this.custom)return this.effect(fallback)
  if(!this.menu){
   void this.prepareMenu()
   return this.effect(fallback)
  }
  const cue=effects[fallback]
  this.chime(cue.notes,false,{...cue,menu:key,off})
 }
 private playMenu(ctx:AudioContext,buffer:AudioBuffer,key:MenuSound,off:boolean){
  // Fade out the previous preview when cycling quickly.
  this.stopVoices(true,false,true)
  this.makeSpace(1)
  const [offset,length]=menuClips[key],now=ctx.currentTime
  const rate=off?1.22:1
  const source=ctx.createBufferSource()
  source.buffer=buffer
  source.playbackRate.value=rate
  const gain=this.connect(ctx,source,now,now+length/1000/rate,'menu')
  gain.gain.setValueAtTime(off ? .095 : .14,now)
  source.start(now,offset/1000,length/1000)
 }
 chime(notes:number[],fastBot=false,options?:{length:number;gap:number;menu?:MenuSound;off?:boolean}|{sounds:Sound[]}){
  if(!this.active||!this.enabled||!this.volume||this.hidden||document.hidden||!notes.length)return
  try{
   const ctx=this.ctx
   if(this.media&&!this.media.muted){
    if(!this.media.paused)return
    this.media.currentTime=0
    const media=this.media
    void media.play().catch(()=>{
     if(this.media!==media)return
     debug('AudioContext','media interrupted')
     media.muted=true
     this.onReady?.(false)
     this.arm()
    })
    return
   }
   if(!ctx||!this.master||ctx.state!=='running'||this.stalled()){
    // A click can arrive while Safari is still resuming the first gesture.
    this.onReady?.(false)
    if(this.unlocking)this.pending={at:performance.now(),play:()=>this.chime(notes,fastBot,options)}
    this.arm()
    return
   }
   this.prune(ctx.currentTime)
   const short=options&&'length' in options?options:undefined
   if(short?.menu&&this.custom&&this.menu)return this.playMenu(ctx,this.menu,short.menu,!!short.off)
   const sounds=this.custom&&options&&'sounds' in options?options.sounds:undefined
   if(!short){
    const key='cue:'+(sounds?.length?sounds:notes.slice(0,12)).join(',')
    const now=performance.now()/1000
    if(now<(this.cooldown.get(key)??0))return
    for(const [k,end] of this.cooldown)if(end<=now)this.cooldown.delete(k)
    this.cooldown.set(key,now+.045)
   }
   if(fastBot){
    if(ctx.currentTime<this.nextBotCue)return
    this.nextBotCue=ctx.currentTime+.5
    notes=notes.slice(0,2)
   }
   // Replace the previous event's remaining notes when a new one arrives.
   if(!short)this.stopVoices(true,true)
   if(this.recording&&sounds?.length)return this.playSounds(ctx,this.recording,sounds.slice(0,3))
   this.makeSpace(Math.min(12,notes.length))
   for(const [i,hz] of notes.slice(0,12).entries()){
    const t=ctx.currentTime+i*(short?.gap??.08),osc=ctx.createOscillator()
    const end=t+(short?.length??.18)
    const gain=this.connect(ctx,osc,t,end)
    osc.type=short?'triangle':'sine';osc.frequency.value=hz
    if(short&&short.length<.07){
     osc.frequency.setValueAtTime(hz,t)
     osc.frequency.exponentialRampToValueAtTime(hz*.55,end)
    }
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.exponentialRampToValueAtTime(short ? .036 : .055,t+(short ? .003 : .009))
    gain.gain.exponentialRampToValueAtTime(.0001,end-(short ? .002 : .01))
    gain.gain.setValueAtTime(0,end)
    osc.start(t);osc.stop(end)
   }
  }catch{debug('AudioContext','cue failed');this.dispose();this.arm()}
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
