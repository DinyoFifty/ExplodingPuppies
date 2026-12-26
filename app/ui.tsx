/// <reference types="vite/client" />
'use client'
import {lazy,Suspense,createContext,useCallback,useId,useContext,useMemo,useState,useEffect,useLayoutEffect,useRef,useSyncExternalStore,type CSSProperties as CSS,type ReactNode} from 'react'
import {Info,X,ChevronRight,ChevronLeft,Dices,UsersRound,Plus,ArrowLeft,KeyRound,Trophy,Volume2,VolumeX,BookOpen,Copy,Check,Share2,Link2,Bot,Crown,Eye,PawPrint,Layers3,Play,LogOut,Star,Bone} from 'lucide-react'
import {basePath,gameBuild} from '../game/build'
import type {DiscardSlot} from './card-motion'
import {ActionButton} from './pending'
import {Achievements} from './achievements'
import {Scoreboard} from './scoreboard'
import {Presets} from './presets'
import {deckPreview,pendingToggle,previewSetup,switchQueue,type Toggle,type SwitchDraft} from './setup'
import {botQueue,previewBots,type BotEdit} from './lobby-bots'
import {Modal} from './modal'
import {MovingRows} from './row-motion'
import {bindHomeKeyboard} from './home-keyboard'
import {revealExtraCards,watchExtraInput} from './room-scroll'
import {diagnostic} from './transport'
import {settlePrint,inks,cardPrint,backArt,faceArt,explosionEdition,explosions,printGrid,type BackKind} from './artwork'
import {QrCode,Settings,SlidersHorizontal,Pause,Save,House} from 'lucide-react'
import {deckVersion,extraCards,extraPreview,plusAmount,plusEffects,teamOf,twinsEnabled,type ExtraId} from '../game/model'
import {normalizeCode,validRoomCode,roomHours,type SavedRoom} from '../game/model'
import {read,save} from './identity'
import {limitName,validAvatar,type ProfileFields} from '../game/profile'
import {pups,colors,packs,capacity,type View,type Pack,type Key,type Stats,type Command,label,explain} from '../game/model'
export type Act=(c:Command)=>Promise<boolean|undefined>
export const css=(o:Record<string,unknown>)=>o as CSS
export const devices=['Pongo','Biscuit','Rex','Nugget','Boba','Waffles','Bean','Rascal','Blue','Tater','Bolt','Juno','Cookie','Winston','Nacho','Peanut','Coco','Ziggy','Rufus','Wally','Scout','Mochi']
// All seats share one decoded sprite. Reserve the same square even offline.
const sprite=basePath+'dogs.webp?v=2'
const listeners=new Set<()=>void>()
let spriteState:'idle'|'loading'|'ready'|'failed'='idle'
function loadSprite(){
 if(spriteState==='loading'||spriteState==='ready')return
 spriteState='loading'
 const image=new Image()
 const finish=(ready:boolean)=>{
  spriteState=ready?'ready':'failed'
  if(!ready)diagnostic('art')
  for(const changed of listeners)changed()
 }
 image.onload=()=>{
  if(!image.decode)return finish(true)
  void image.decode().then(()=>finish(true),()=>finish(image.naturalWidth>0))
 }
 image.onerror=()=>finish(false)
 image.src=sprite
}
function subscribeSprite(changed:()=>void){
 listeners.add(changed)
 if(listeners.size===1){
  loadSprite()
  window.addEventListener('online',loadSprite)
 }
 return ()=>{
  listeners.delete(changed)
  if(!listeners.size)window.removeEventListener('online',loadSprite)
 }
}
const spriteReady=()=>spriteState==='ready'
export function Avatar({dog,portrait=false}:{dog:number;portrait?:boolean}){
 const ready=useSyncExternalStore(subscribeSprite,spriteReady,()=>false)
 // Keep the default portrait visible from the first render while the other pups load.
 if(portrait&&dog===0)return <span className="pup corgi" role="img" aria-label={pups[dog]}/>
 return <span className="pup" style={{backgroundPosition:(dog%4)*100/3+'% '+Math.floor(dog/4)*50+'%',backgroundImage:ready?'url('+sprite+')':undefined}} role="img" aria-label={pups[dog]}>
  {!ready&&<PawPrint aria-hidden="true"/>}
 </span>
}
// WebKit can fetch an img's fallback URL before React inserts it into a picture.
// Choose the same URL as the matching preload before assigning src.
const smallLogo=typeof window!=='undefined'&&window.matchMedia?.('(max-width:735px)')
function watchLogo(update:()=>void){
 if(!smallLogo)return()=>{}
 smallLogo.addEventListener('change',update)
 return()=>smallLogo.removeEventListener('change',update)
}
const useSmallLogo=()=>useSyncExternalStore(watchLogo,()=>!!smallLogo&&smallLogo.matches,()=>false)
export function Logo(){
 const small=useSmallLogo()
 const [failed,setFailed]=useState(false)
 if(failed)return <span className="logoFallback">Puppy Panic</span>
 return <picture className="logoArt">
  <img src={basePath+(small?'puppies-small.webp':'puppies.webp')} alt="Puppy Panic" width={1040} height={1040} loading="eager" fetchPriority="high" decoding="sync" onError={()=>setFailed(true)}/>
 </picture>
}
// Duel positions share a single back. Labels only identify publicly known cards.
export function Back({kind='deck'}:{kind?:BackKind}){
 return <span className="back" aria-hidden="true" data-back={kind}>
  <CardImage key={kind} file={backArt[kind]} back={kind}/>
 </span>
}
export function DuelBacks(){
 return <div className="duelBacks">{(['god','devil'] as const).map(k=>
  <figure key={k}><Back kind={k}/><figcaption>{label(k,true)}</figcaption></figure>
 )}</div>
}
export function Scene({home}:{home:boolean}){
 return <div className={'scene '+(home?'bright':'')} aria-hidden="true">
 <div className="rays"/><div className="dots"/>
 {home&&<><div className="floating one"><Back/></div><div className="floating two"><Back/></div>
 {[[8,28,44,-30],[32,9,24,28],[94,68,60,-27],[49,88,46,20],[5,76,30,42],[58,18,39,-20],[83,94,36,55],[79,13,25,34]].map(([left,top,size,a],i)=>{
  const I=[Bone,Star,PawPrint,Bone,Star,PawPrint,Bone,Star][i]
  return <I key={i} className="doodle" size={size} style={{left:left+'%',top:top+'%',transform:'rotate('+a+'deg)'}}/>})}</>}
 </div>
}
const iconMotion={
 trophy:['translateY(-3px) rotate(-9deg)','translateY(1px) rotate(5deg)'],
 sound:['scale(1.18)','scale(.94)'],
 settings:['rotate(38deg)','rotate(25deg)'],
 help:['perspective(60px) rotateY(-28deg)','perspective(60px) rotateY(10deg)'],
}
function animateHeaderIcon(target:EventTarget){
 const button=(target as Element).closest<HTMLElement>('[data-nav-icon]')
 const icon=button?.firstElementChild
 if(!button||!icon?.animate||button.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const steps=iconMotion[button.dataset.navIcon as keyof typeof iconMotion]
 for(const motion of icon.getAnimations())motion.cancel()
 icon.animate({transform:['none',...steps,'none']},{duration:280,easing:'ease-out'})
}
export function Header({room,sound,toggle,show,children}:{children?:ReactNode;room:View|null;sound:boolean;toggle:()=>void;show:(s:string)=>void}){
 const canSave=room&&!room.spectator&&room.pausedAt==null&&(room.phase!=='play'||room.me===room.host)
 return <header className="nav"
  onPointerDown={e=>{if(e.isPrimary&&e.button===0)animateHeaderIcon(e.target)}}
  onClick={e=>{if(!e.detail)animateHeaderIcon(e.target)}}><div className="navgroup">{room?<><button className="glass exitButton" onClick={()=>show('exit')} aria-label={canSave?'Save or leave room':'Leave room'}>{canSave?<Save size={19}/>:<LogOut size={19}/>}<span>{canSave?'Save':'Leave'}</span></button>
 <button className="glass roomid" onClick={()=>show('share')} aria-label={room.code+' · Invite friends'} title="Room details"><Link2 size={17}/>{room.code}</button></>:
 <button className="glass" data-nav-icon="help" onClick={()=>show('help')}><BookOpen/> How to play</button>}</div>
 <div className="navgroup">
 {room&&<button className="glass" data-nav-icon="help" onClick={()=>show('help')} aria-label="How to play"><BookOpen/></button>}
 <button className="glass" data-nav-icon="trophy" onClick={()=>show('stats')} aria-label="My stats"><Trophy/><span className={room?'hideSm':''}> My stats</span></button>
 <button className="glass sound" data-nav-icon="sound" onClick={toggle} title={sound?'Mute sounds':'Enable sounds'} aria-label={sound?'Mute sounds':'Enable sounds'}><span>{sound?<Volume2/>:<VolumeX/>}</span></button>
 {!room&&<button className="glass about" aria-label="About &amp; Legal" title="About &amp; Legal" aria-haspopup="dialog" onClick={()=>show('about')}><Info/></button>}
 {!room&&<button className="glass settings" data-nav-icon="settings" aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={()=>show('settings')}><Settings/></button>}
 </div>
 {children}</header>
}
export {Modal}
function RemoveRoom({room,send,busy}:{room:SavedRoom;send:Act;busy:boolean}){
 const [until,setUntil]=useState(0)
 const button=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  if(!until)return
  const cancel=()=>setUntil(0)
  const outside=(e:Event)=>{if(!button.current?.contains(e.target as Node))cancel()}
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel()}
  const timer=window.setTimeout(cancel,until-Date.now())
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('focusin',outside,true)
  document.addEventListener('keydown',escape)
  document.addEventListener('visibilitychange',cancel)
  return()=>{
   window.clearTimeout(timer)
   document.removeEventListener('pointerdown',outside,true)
   document.removeEventListener('focusin',outside,true)
   document.removeEventListener('keydown',escape)
   document.removeEventListener('visibilitychange',cancel)
  }
 },[until])
 function remove(){
  const now=Date.now()
  if(now>=until){setUntil(now+3000);return}
  setUntil(0)
  void send({action:'forget',code:room.code,leaseEpoch:room.leaseEpoch})
 }
 return <button ref={button} type="button" className="circle little" disabled={busy} onClick={remove}
  data-confirm-remove={!!until||undefined} aria-label={until?'Confirm removal of room '+room.code+'. Solo rooms will be deleted.':'Remove room '+room.code}><X/></button>
}
function remainingTime(expires:number,now:number,phase:SavedRoom['phase']){
 const minutes=Math.min(roomHours[phase]*60,Math.ceil((expires-now)/60000))
 if(minutes<=0)return 'May have expired'
 const h=Math.floor(minutes/60),m=minutes%60
 return 'Expires in '+[h&&h+'h',m&&m+'m'].filter(Boolean).join(' ')
}
function SavedGames({saved,send,busy}:{saved:SavedRoom[];send:Act;busy:boolean}){
 const [now,setNow]=useState(Date.now)
 useEffect(()=>{
  const refresh=()=>setNow(Date.now())
  const timer=setInterval(refresh,15000)
  document.addEventListener('visibilitychange',refresh)
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
 },[])
 const row=(s:SavedRoom)=><div className="savedEntry" key={s.code}><button className="savedRow" disabled={busy} type="button" onClick={()=>send({action:'rejoin',code:s.code})}>
  <Avatar dog={s.dog}/><span>
    <strong>{s.phase==='lobby'?'Return to lobby':s.phase==='end'?'View results':'Resume game'}</strong>
    <small>{s.code} · {s.phase==='play'?(s.pausedAt!=null||s.sleeping?'Paused':'Turn '+s.turn):s.total+(s.total===1?' player':' players')}</small>
    {s.expiresAt!=null&&<small>{remainingTime(s.expiresAt,now,s.phase)}</small>}
  </span><ChevronRight/>
 </button>
 <RemoveRoom key={s.leaseEpoch} room={s} send={send} busy={busy}/></div>
 return <div className="savedGames">
  {row(saved[0])}
  {saved.length>1&&<details><summary>Other rooms ({saved.length-1})</summary>
   <div>{saved.slice(1).map(row)}</div></details>}
 </div>
}
// Keep taps and vertical gestures on the portrait out of the profile write path.
export function pupSwipe(dx:number,dy:number){
 return Math.abs(dx)>=28&&Math.abs(dx)>1.5*Math.abs(dy)?(dx<0?1:-1):0
}
export function Landing({taken,send,error,busy,initial,name0,dog0,back,saved,retry,edit,preview}:{preview?:(breed:string)=>void;edit:(change:Partial<ProfileFields>)=>void;taken:(code:string,ctl:AbortController)=>Promise<{taken:number[];playing:boolean;seated?:boolean}>;send:Act;error:string;busy:boolean;initial:string;name0:string;dog0:number;back:()=>void;saved:SavedRoom[];retry?:()=>void}){
 const [favoriteKey]=useState(()=>'favoritePup.'+read('guest'))
 const [favorite,star]=useState(()=>{
  const value=read(favoriteKey)
  return value&&validAvatar(Number(value))?Number(value):null
 })
 // Server-only recovery may finish after the form is already interactive.
 // A blank edit and an explicit Corgi pick are both real choices.
 const [draft,setName]=useState<string>(),[selection,setChosen]=useState<number|null>(favorite)
 const name=draft??name0,chosen=selection??dog0
 const [join,setJoin]=useState(!!initial),[code,setCode]=useState(initial)
 const [warn,setWarn]=useState<'name'|'code'|''>('')
 const swipe=useRef<PointerEvent|null>(null)
 const [pinned,setPinned]=useState(false)
 const warning=warn==='name'?'Enter a name or roll the dice.':warn==='code'?'Enter the 7-character room code. Codes skip I, O, 0 and 1.':error
 const [availability,setAvailability]=useState<{code:string;ids:number[];playing:boolean;seated?:boolean}>()
 const playing=join&&availability?.code===code&&availability.playing
 const watchOnly=playing&&availability?.seated===false
 const used=join&&availability?.code===code?availability.ids:[]
 // A temporarily occupied pup changes only the proposed seat, never the profile.
 const dog=used.includes(chosen)?Math.max(0,pups.findIndex((_,i)=>!used.includes(i))):chosen
 const full=used.length>=capacity()
 function rename(nickname:string){setName(nickname);edit({nickname});setWarn('')}
 const nameBox=useRef<HTMLInputElement>(null)
 const codeBox=useRef<HTMLInputElement>(null)
 const landing=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{
  if(landing.current)return bindHomeKeyboard(landing.current)
 },[])
 const lookup=useRef(taken)
 useEffect(()=>{
  if(!join||!validRoomCode(code))return
  const ctl=new AbortController()
  lookup.current(code,ctl).then(({taken:ids,playing,seated})=>{
   if(ctl.signal.aborted||!Array.isArray(ids))return
   setAvailability({code,ids,playing,seated})
  }).catch(()=>{if(!ctl.signal.aborted)setAvailability(undefined)})
  return()=>ctl.abort()
 },[join,code])
 function pick(i:number,play=false){
  setPinned(false)
  setChosen(i)
  edit({avatarId:i})
  if(play)preview?.(pups[i])
 }
 function randomPup(){
  const choices=pups.map((_,i)=>i).filter(i=>i!==dog&&!used.includes(i))
  if(!choices.length)return
  pick(choices[Math.floor(Math.random()*choices.length)],true)
 }
 function pin(){
  const next=favorite===dog?null:dog
  setPinned(next!==null)
  star(next)
  save(favoriteKey,next===null?'':String(next))
 }
 function nextPup(by:number){
  for(let n=1;n<pups.length;n++){
   const i=(dog+n*by+pups.length)%pups.length
   if(!used.includes(i))return i
  }
  return dog
 }
 function endSwipe(e:React.PointerEvent){
  const start=swipe.current
  swipe.current=null
  if(full||start?.pointerId!==e.pointerId)return
  const by=pupSwipe(e.clientX-start.clientX,e.clientY-start.clientY)
  if(!by)return
  const i=nextPup(by)
  if(i!==dog)pick(i,true)
 }
 function cycleButton(by:number){
  const i=nextPup(by)
  return <button data-repeat="" className="circle" type="button" disabled={full||i===dog} data-menu-sound={pups[i]}
   onClick={()=>pick(i)} aria-label={by<0?'Previous pup':'Next pup'}>
   {by<0?<ChevronLeft/>:<ChevronRight/>}
  </button>
 }
 function go(){
  if(watchOnly||busy)return
  if(playing){send({action:'rejoin',code});return}
  if(full)return
  const nickname=limitName((nameBox.current?.value??name).trim())
  if(!nickname){setWarn('name');nameBox.current?.focus({preventScroll:true});return}
  if(join&&!validRoomCode(code)){setWarn('code');codeBox.current?.focus({preventScroll:true});return}
  if(nickname!==name.trim())rename(nickname)
  setWarn('');send({action:join?'join':'create',name:nickname,dog,code:join?code:undefined})
 }
 const heading=<>
   {/* Keep the keyboard layout stable until WebKit delivers the click. */}
   {join&&<button type="button" aria-label="Back" onMouseDown={playing?e=>e.preventDefault():undefined}
     onClick={e=>{e.currentTarget.focus({preventScroll:true});setJoin(false);setCode('');setWarn('');back()}} className="circle little goBack"><ArrowLeft/></button>}
   <h2 className="pickTitle">{playing?'Game in progress':join?'Join room':'Pick your pup'}</h2>
 </>
 const capacityHint=<div className="playerRange"><span/><UsersRound size={22}/>2–10 players<span/></div>
 return <section ref={landing} className="landing" data-join={join||undefined}>
  {join?capacityHint:<div className="hero"><h1><Logo/></h1>{capacityHint}</div>}
  <form className="paper entry" onSubmit={e=>{e.preventDefault();go()}}>
   <MovingRows scope={landing} selector=".savedEntry" sequence={saved.map(s=>s.code).join(',')} disabled={join} depart appear>
    {!join&&saved.length>0&&<SavedGames saved={saved} send={send} busy={busy}/>}
   </MovingRows>
   {!join&&retry&&<button type="button" className="savedRetry" onClick={retry}>Couldn’t load saved rooms. Retry</button>}
   {playing?<div className="recoveryHeading">{heading}</div>:heading}
   {!playing&&<><div className="picker">
    {cycleButton(-1)}
    <div className="portrait" key={dog} style={css({'--tone':colors[dog]})}
     onPointerDown={e=>{
      swipe.current=e.isPrimary&&e.button===0&&!full?e.nativeEvent:null
      if(swipe.current&&e.pointerType==='mouse')e.currentTarget.setPointerCapture(e.pointerId)
     }} onPointerCancel={()=>{swipe.current=null}} onPointerUp={endSwipe}><Avatar dog={dog} portrait/></div>
    {cycleButton(1)}
   </div>
   <div className="breedName">
    <button type="button" title="Favorite pup" aria-label="Favorite pup" aria-pressed={dog===favorite} disabled={full} onClick={pin}>
     <Star fill={dog===favorite&&!pinned?'var(--gold)':'none'}/>
     {pinned&&dog===favorite&&<><Star className="pinInk"/><Star className="pinSpark"/><Star className="pinSpark"/></>}
    </button>
    <span aria-live="polite">{full?'Room full':pups[dog]}</span>
    <button data-repeat="" type="button" data-cue="pup" title="Random pup" aria-label="Random pup" disabled={full||used.length>=pups.length-1} onClick={randomPup}><Dices/></button>
   </div>
   {join&&used.length>0&&!full&&<small className="fine">Taken pups are skipped.</small>}
   <label htmlFor="name">Nickname</label>
   <div className="inbox">
   <input id="name" name="nickname" type="text" autoComplete="nickname" maxLength={100} placeholder="Enter your name" ref={nameBox}
    aria-invalid={warn==='name'||undefined} aria-describedby={warn==='name'?'entryWarning':undefined}
    value={name} onChange={e=>rename(limitName(e.target.value))}/>
   <button data-repeat="" className="roll" data-menu-sound="dice" aria-label="Random nickname" type="button" onClick={()=>rename(devices[Math.floor(Math.random()*devices.length)]+(Math.floor(Math.random()*90)+10))}><Dices/></button></div>
   </>}
   {join&&<><label htmlFor="code">Room code</label><div className="inbox">
    <input id="code" className="codeInput" autoComplete="off" maxLength={24} placeholder="7 characters" ref={codeBox}
     aria-invalid={warn==='code'||undefined} aria-describedby={warn==='code'?'entryWarning':full&&!playing?'roomFull':undefined}
     value={code} onChange={e=>{setWarn('');setCode(normalizeCode(e.target.value).replace(/[^A-Z0-9]/g,'').slice(0,7))}}/>
    {full&&!playing&&<span id="roomFull" role="status">Room full</span>}
   </div></>}
   {warning&&<div id="entryWarning" role="alert" className="warning">{warning}</div>}
   {watchOnly?<p>This browser has no seat here. Reopen the original tab or watch until the next round.</p>:
    <button className="big gold" data-ripple="" disabled={busy||full&&!playing} type="submit"><i aria-hidden="true"/><span className="roomAction">{join?<KeyRound/>:<Plus/>}{busy?'Connecting…':playing?'Resume game':join?'Join room':'Create room'}</span></button>}
   {playing&&<button type="button" disabled={busy} className="big mint" onClick={()=>send({action:'spectate',code})}><Eye/>Watch game</button>}
   {!join&&<button type="button" className="big mint" disabled={busy} onClick={()=>{setJoin(true);setWarn('');back()}}><span className="roomAction"><KeyRound/> Join room</span></button>}
  </form>
 </section>
}
type SaveProps={r:View;send:Act;busy:boolean;home:()=>void}
export function Paused({r,send,busy,home,show}:SaveProps&{show:(s:string)=>void}){
 const host=r.players.find(q=>q.id===r.host),active=r.players.find(q=>q.id===r.active)
 return <section className="paper finish paused">
  <div className="pauseIcon"><Avatar dog={active?.dog??0}/><Pause fill="currentColor"/></div>
  <h2>Game paused</h2>
  <p>Round {r.round} · Turn {r.turn} · {r.pile} cards left</p>
  <p>{r.me===r.host?'Wait for your friends to return, then resume play.':'Waiting for '+host?.name+' to resume play.'} All timers are frozen.</p>
  {r.me===r.host&&<ActionButton action="resume" pendingLabel="Resuming…" className="big gold" onClick={()=>send({action:'resume'})} disabled={busy}><Play fill="currentColor"/>Resume play</ActionButton>}
  <button className="big mint" onClick={()=>show('share')}><Link2/>Share room link</button>
  <button className="big plain" disabled={busy} onClick={home}><House/>Back to home</button>
  <small>Reopen in this browser within {roomHours.play} hours after everyone disconnects.</small>
 </section>
}
export function ExitOptions({r,busy,send,home,close}:SaveProps&{close:()=>void}){
 const playing=r.phase==='play',paused=r.pausedAt!=null
 const canPause=playing&&!paused&&r.me===r.host
 const canLeave=!playing||r.players.some(q=>q.id!==r.me&&!q.bot&&!q.away)
 return <>
  <p>{paused?'The game will stay paused. Back to home keeps your seat.':canPause?'Save & exit pauses the game for everyone. Your hand, turn and timers stay where they are.':playing?'The host can pause the game for everyone. If you leave, a bot takes your seat for the rest of the round.':r.phase==='lobby'?'Save & exit keeps your seat and room settings. Leave room gives up your seat. You can rejoin while the lobby is open.':'Return home to keep the results and your seat for the next round.'}</p>
  <p>Return in this browser within {roomHours[r.phase]} hours after everyone disconnects.</p>
  {(canPause||!playing||paused)&&<ActionButton action={canPause?'pause':'save'} pendingLabel="Saving…" className="big gold" disabled={busy} onClick={canPause?()=>send({action:'pause'}):paused?home:()=>send({action:'save'})}><Save/>{paused?'Back to home':'Save & exit'}</ActionButton>}
  {canPause&&canLeave&&<p className="fine">If you leave, a bot takes your seat for the rest of the round. Another player becomes host.</p>}
  {canLeave&&<ActionButton action="leave" pendingLabel="Leaving…" className="big plain" disabled={busy} onClick={()=>send({action:'leave'})}>{playing?<><Bot/>Leave with a bot</>:'Leave room'}</ActionButton>}
  <button className="big plain" disabled={busy} onClick={close}>Stay</button>
 </>
}
// Invite links and room codes stay usable even if the optional QR module fails.
const InviteQR=lazy(()=>import('qrcode.react').then(({QRCodeSVG})=>({
 default:({url,code}:{url:string;code:string})=><>
  <QRCodeSVG title={'Scan to join room '+code} value={url} marginSize={4} level="M" size={205}/>
  <small>Scan with your phone’s camera to join</small>
 </>
}),()=>({default:()=><small>QR unavailable. Share the invite link instead.</small>})))
export function Share({r,expanded=false}:{r:View;expanded?:boolean}){
 const [scanning,scan]=useState(expanded)
 const [copied,setCopied]=useState(''),[manual,setManual]=useState('')
 const url=typeof location==='undefined'?'':location.origin+basePath+'?room='+r.code
 useEffect(()=>{
  if(!copied)return
  const timer=setTimeout(()=>setCopied(''),1800)
  return ()=>clearTimeout(timer)
 },[copied])
 async function copy(value:string,what:string){
  try{await navigator.clipboard.writeText(value);setCopied(what)}catch{setManual(value)}
 }
 return <div className="share">
  <div className="tag">Private room code</div>
  <div className="inviteCode"><button className="roomCode" onClick={()=>copy(r.code,'code')} title="Copy room code">{r.code}{copied==='code'?<Check/>:<Copy/>}</button>
   <button className="pill" aria-label="Invite QR code" aria-expanded={scanning} onClick={()=>scan(!scanning)}><QrCode/>QR</button>
  </div>
  {scanning&&url&&<div className="inviteQR">
   <Suspense fallback={<small role="status">Loading QR code…</small>}><InviteQR url={url} code={r.code}/></Suspense>
  </div>}
  <div className="sharebtns"><button className="big mint" onClick={()=>copy(url,'link')}>{copied==='link'?<Check/>:<Link2/>}{copied==='link'?'Link copied':'Copy invite link'}</button>
  {typeof navigator!=='undefined'&&!!navigator.share&&<button className="big plain icon" aria-label="Share invite" onClick={async()=>{try{await navigator.share({title:'Puppy Panic',text:'Join my room '+r.code,url})}catch{}}}><Share2/></button>}</div>
  {manual&&<input readOnly aria-label={manual===r.code?'Room code':'Invite link'} className="manual" value={manual} onFocus={e=>e.target.select()}/>}
 </div>
}
type Setup={pending:SwitchDraft[];locked:boolean;saving:boolean;change:(c:SwitchDraft)=>void}
export function Switch({name,hint,on,setup,command,children,eligible=true,row}:{name:string;hint:ReactNode;on:boolean;setup:Setup;command:Toggle;children?:ReactNode;eligible?:boolean;row?:number}){
 const description=useId()
 const wait=pendingToggle(setup.pending,command)
 const related=wait?.action==='extraPuppies'&&command.action==='extraPuppies'&&wait.target!==command.target
 const disabled=setup.locked||related||!eligible
 function change(){setup.change({...command,checked:!on})}
 return <button className="switch" role="switch" aria-label={name} aria-checked={on} aria-disabled={disabled}
  data-menu-sound={command.action==='pack'?command.pack:command.action==='extraPuppies'?command.target??command.action:command.action}
  aria-busy={wait&&!related&&eligible?true:undefined} data-related={related&&eligible||undefined}
  aria-describedby={description} onClick={disabled?undefined:change} disabled={disabled&&(!setup.saving||!eligible)}
  style={row===undefined?undefined:css({'--row':row})}>
 {children}<span><strong>{name}</strong><small id={description}>{hint}</small></span><i aria-hidden="true"/></button>
}
function ExtraSetup({r,deck,setup}:{r:View;deck:ReturnType<typeof deckPreview>;setup:Setup}){
 const enabled=!!r.extraPuppies?.enabled
 // Only a local open should move this player's lobby. Joining a saved
 // room and receiving another player's setup changes leave it alone.
 const panel=useRef<HTMLDetailsElement>(null)
 const pending=useRef<AbortController|undefined>(undefined)
 const stop=useRef<(()=>void)|undefined>(undefined)
 function planReveal(open:boolean){
  stop.current?.()
  pending.current?.abort()
  pending.current=open?watchExtraInput():undefined
 }
 function reveal(){
  if(!panel.current?.open||!pending.current)return
  stop.current=revealExtraCards(panel.current,pending.current)
  pending.current=undefined
 }
 useLayoutEffect(()=>()=>planReveal(false),[r.code])
 useLayoutEffect(()=>{
  if(enabled)reveal()
  else planReveal(false)
 },[enabled])
 const master={...setup,change:(choice:SwitchDraft)=>{
  planReveal(!!choice.checked)
  setup.change(choice)
 }}
 const rows=extraPreview(r.extraPuppies,r.players.length)
 const eligible=rows.filter(row=>row.eligible)
 const all=eligible.every(row=>row.selected)
 const change=enabled?deck.total-deckPreview({...r,extraPuppies:undefined}).total:0
 const set=(on:boolean,target?:ExtraId|'all'):Toggle=>({action:'extraPuppies',v:on?'on':'off',target})
 const bulk=set(!all,'all')
 const locked=setup.locked||!!pendingToggle(setup.pending,bulk)
 return <>
  <Switch name="Extra Puppies" hint="Choose which extra cards go in the deck." on={enabled} setup={master} command={set(!enabled)}>
   <CardImage file="setup/extra-puppies.webp"/>
  </Switch>
  {enabled&&<details ref={panel} className="more extraSetup" open onToggle={reveal}>
   <summary onClick={()=>planReveal(!panel.current?.open)}>Extra Puppies cards</summary>
   <div className="extraTools">
    <span aria-live="polite">{eligible.filter(row=>row.selected).length} of {eligible.length} selected
     <small>Deck · {deck.size} cards ({change>0?'+':''}{change}{r.quick?' before cut':''})</small>
    </span>
    <button className="pill" data-menu-sound="all" disabled={locked&&!setup.saving} aria-disabled={locked} onClick={locked?undefined:()=>setup.change(bulk)}>{all?'Exclude All':'Include All'}</button>
   </div>
   {rows.some(row=>row.preview)&&<small>Twins is a preview. Its selection is saved for later.</small>}
   <div className="extraList" role="region" aria-label="Extra Puppies cards" tabIndex={0}
    onScroll={e=>{
     // Don't leave the later rows faded out if the first swipe reaches them early.
     if(e.currentTarget.scrollTop>0)e.currentTarget.dataset.scrolled??=''
    }}>
    {rows.map(({id,eligible,selected,quantity,preview},row)=>{
     const card=extraCards[id]
     return <Switch key={id} row={row} name={card.name} on={selected} setup={setup} eligible={eligible}
      command={set(!selected,id)} hint={<><b>{eligible?preview?'Preview only':quantity+(quantity===1?' copy':' copies'):'Needs 3+ players'}</b> · {card.desc}</>}>
      <CardArt k={id}/>
     </Switch>
    })}
   </div>
  </details>}
 </>
}
export function DeckList({r}:{r:View}){
 const {n,pool,reserve,size,draw,variable}=deckPreview(r)
 const keys=(Object.keys(pool) as Key[]).filter(k=>pool[k]!>0)
 const version=r.phase==='lobby'?deckVersion:r.deckVersion??12
 const boosts=twinsEnabled&&version>=13&&pool.plusPlus?Math.min(2,pool.plusPlus)+Number(r.packs.includes('good')):0
 const maxTeam=Math.min(n-1,boosts+2)
 return <><div className="subtitle">{n} players · {size} cards · {draw} in the draw pile{r.quick&&r.phase!=='lobby'?' before the quick cut':''}</div>
 <p>Each pup gets a {label('zombie',r.revive)} plus seven random cards. {variable&&'Protected cards go back into the pile, so the total depends on the shuffle. '}{r.quick&&'The list below shows copies before the quick cut. '}Tap a card to see its effect.</p>
 {!!reserve&&<p>The Tower holds {reserve} separate cards. Its stash stays hidden until someone steals from it.</p>}
 {r.packs.includes('bark')&&!reserve&&<p>Tower of Power enters at four players or with Full deck. Potluck enters at three.</p>}
 <div className="decklist">{keys.map(k=><details key={k}><summary><CardArt k={k} revive={r.revive}/>{label(k,r.revive)}<b>×{pool[k]}</b></summary><p>{explain(k,r.revive,version)}</p>
  {k==='plusPlus'&&<>
   {boosts>1&&<p>This deck supports up to {boosts} boosts. Each adds one to the effect.</p>}
   <ul className="compatible">{keys.filter(key=>plusEffects[key]).map(key=><li key={key}><b>{label(key,r.revive)}</b> · {
    key==='twins'&&boosts>0?maxTeam<3?'Boosts need at least four players.':'Choose 2 to '+maxTeam+' teammates including yourself. A smaller team still spends every boost.':
    plusEffects[key]!.desc+(boosts>1?' Up to '+plusAmount(key,boosts)+' with all boosts.':'')
   }</li>)}</ul>
  </>}
  {k==='boom'&&<div className="explosionPrints">{explosions.map((file,i)=><CardArt key={file} k={k} offset={i}/>)}</div>}
 </details>)}</div>
 {r.packs.includes('good')&&<><p>God Dog and Devil Dog start on the duel mat, outside the draw pile.</p><DuelBacks/></>}
 <p className="fine">{r.phase!=='lobby'&&(r.deckVersion??9)<11?'This round keeps the deck it started with.':r.full&&n<4?'Full deck uses the five-player card pool with hazards adjusted for this table.':'Two and three players use smaller starter sets. Four players get the same card types as five, with fewer duplicates. Larger groups add copies in steps. Matching dogs come in sets of four.'}</p></>
}
function SetupSelect({id,value,setup,children}:{id:'reaction'|'first';value:number|string;setup:Setup;children:ReactNode}){
 const {locked:disabled,saving}=setup
 function change(next:string){
  if(!disabled)setup.change(id==='first'?{action:id,target:next}:{action:id,v:next})
 }
 // Keep keyboard focus during saves. Later choices replace queued ones.
 return <span className="setupSelect"><select id={id} value={value} aria-disabled={disabled} disabled={disabled&&!saving}
  aria-busy={setup.pending.some(c=>c.action===id)||undefined}
  onPointerDown={e=>{if(disabled)e.preventDefault()}}
  onKeyDown={e=>{if(disabled&&e.key!=='Tab')e.preventDefault()}}
  onChange={e=>change(e.target.value)}>{children}</select></span>
}
// Keep the current number in the accessibility tree. The outgoing value
// is decorative and no intermediate counts are computed, even for a range.
export function useCounter(value:string|number,instant=false){
 const previous=useRef(value)
 const reel=useRef<HTMLSpanElement>(null)
 useLayoutEffect(()=>{
  const node=reel.current
  if(!node)return
  const old=previous.current
  previous.current=value
  if(old===value||instant||!node.animate||document.hidden||node.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const step=parseInt(String(value))<parseInt(String(old))?-100:100
  const outgoing=node.firstElementChild as HTMLElement
  outgoing.dataset.old=String(old)
  outgoing.style.top=-step+'%'
  const animation=node.animate([{transform:'translateY('+step+'%)'},{transform:'translateY(0)'}],
   {duration:165,easing:'cubic-bezier(.2,.7,.3,1)'})
  return ()=>animation.cancel()
 },[value,instant])
 return <span className="counter"><span ref={reel}><i aria-hidden="true"/>{value}</span></span>
}
export function Lobby({r:room,send,show,busy:pendingAction,savingBots=false,savingSetup,readRoom}:{
 r:View;send:Act;show:(s:string)=>void;busy:boolean;savingBots?:boolean;savingSetup:boolean;readRoom:()=>View|null
}){
 const host=room.host===room.me
 const [cardsOpen,openCards]=useState(false)
 const [drafts,setDrafts]=useState<SwitchDraft[]>([])
 const [queue]=useState(()=>switchQueue(setDrafts))
 const [edits,display]=useState<BotEdit[]>([])
 const [bots]=useState(()=>botQueue(display))
 const roster=useRef<HTMLDivElement>(null)
 const rowKey=(p:View['players'][number])=>p.bot?'bot:'+bots.key(p.id):p.id
 // Only the host's own bot writes may overlap further bot taps. A human
 // kick, setup save, lost lease or interruption still locks the whole roster.
 const botLocked=!host||drafts.length>0||pendingAction&&!(savingBots&&edits.length)
 useLayoutEffect(()=>bots.cancel,[bots,room.code,room.host,room.me,room.leaseEpoch,room.round])
 useLayoutEffect(()=>{if(botLocked)bots.interrupt()},[bots,botLocked])
 const changeBot=(id?:string)=>bots.change(id,readRoom,send,room)
 const interrupted=edits.length>0||pendingAction&&!savingSetup
 useLayoutEffect(()=>queue.cancel,[queue,room.code,room.host,room.me,room.leaseEpoch,room.round,interrupted])
 const pending=host&&!interrupted?drafts:[]
 const r=botLocked?previewSetup(room,pending):previewBots(room,edits)
 const busy=pendingAction||edits.length>0||drafts.length>0
 const n=r.players.length,limit=capacity(),locked=!host||busy
 const applying=pending[0]?.action==='preset'
 const setup:Setup={pending,locked:applying||locked&&!pending.length,saving:savingSetup,change:c=>void queue.add(c,readRoom,send)}
 const deck=deckPreview(r)
 const total=useCounter(deck.size)
 return <><div className="lobbyScroll"><section className="lobby">
  <div className="paper roster">
   <Share r={r}/>
   <div className="divider"/>
   <div className="row"><h3>Players <span className="num">{n}/{limit}</span></h3>{host&&n<limit&&<button className="pill" data-bot-action="add" onClick={()=>changeBot()} disabled={botLocked}><Bot/> Add bot</button>}</div>
   <div className="playerlist" aria-busy={edits.length>0} ref={roster}>
   <MovingRows scope={roster} selector=".playerline" sequence={r.players.map(rowKey).join(',')} depart>
   {r.players.map(p=><div className="playerline" key={rowKey(p)}>
    <Avatar dog={p.dog}/><strong>{p.name}{p.id===r.me?' (you)':''}{p.connected===false?' · Away':''}</strong>{p.id===r.host?<Crown size={19} fill="#ffcb48"/>:p.bot&&<Bot size={17}/>}
    {p.wins>0&&<span className="wins"><Trophy size={14}/>{p.wins}</span>}
    {host&&p.id!==r.me&&<button className="remove" aria-label={'Remove '+p.name} data-bot-action={p.bot?'remove':undefined}
     onClick={()=>p.bot?changeBot(p.id):send({action:'kick',target:p.id})} disabled={p.bot?botLocked:busy}><X size={17}/></button>}
   </div>)}
   </MovingRows>
   </div>
   <Scoreboard r={r}/>
   {n<2&&<p className="waiting">Invite a friend or add a bot to start.</p>}
   {host?<ActionButton action="start" pendingLabel="Dealing…" className="big gold start" data-ripple="" data-ready={n>=2||undefined} data-saving-setup={n>=2&&(savingSetup||edits.length)?true:undefined} onClick={()=>send({action:'start'})} disabled={n<2||busy}><i aria-hidden="true"/><Play fill="currentColor"/>{r.round?'Start next round':'Start game'}</ActionButton>:<div className="waiting"><span className="shimmer">Waiting for the host to start…</span></div>}
   <button className="lobbyPrefs" onClick={()=>show('prefs')}><SlidersHorizontal size={17}/> Match preferences</button>
  </div>
  <div className="paper rules" aria-busy={savingSetup}>
   <div className="row"><h2>Game setup</h2><button className="pill" onClick={()=>openCards(true)}><Layers3/><span aria-live="polite">{total} cards</span></button></div>
   {host&&<Presets r={r} apply={preset=>queue.add({action:'preset',preset},readRoom,send)} locked={locked} applying={applying}/>}
   <div className="tag">Zombie Puppies · Base deck</div>
   <Switch name="Zombie rules" hint={r.revive?'Save yourself and revive a dead pup.':'Defuse only. No revivals or dead-player cards.'} on={r.revive} setup={setup} command={{action:'revive'}}><CardArt k="zombie" revive={r.revive}/></Switch>
   <div className="tag">Expansions</div>
   {(['implode','streak','good','bark'] as Pack[]).map(k=><Switch key={k} name={packs[k].name} hint={packs[k].description} on={r.packs.includes(k)} setup={setup} command={{action:'pack',pack:k}}><CardArt k={k==='good'?'arm':k}/></Switch>)}
   <Switch name="Curse of the Dog Butt" hint={(n>5?'2 cards':'1 card')+' · Make a rival play blind until a safe draw or save.'} on={!!r.curse} setup={setup} command={{action:'curse'}}><CardArt k="curse"/></Switch>
   <ExtraSetup r={r} deck={deck} setup={setup}/>
   <details className="more"><summary>More settings</summary>
    <div className="setupBody">
     <Switch name="Risk meter" hint="Estimate the chance of a dangerous draw." on={r.meter} setup={setup} command={{action:'meter'}}/>
     <Switch name="Special combos" hint="Dog pairs and triples always work. Turn on to match other eligible cards or complete a set with Clone." on={r.combos} setup={setup} command={{action:'combos'}}/>
     <Switch name="Quick game"  hint="Cut about a third of the pile before adding hazards." on={r.quick} setup={setup} command={{action:'quick'}}/>
     <Switch name="Untimed turns" hint="Take your time. Nope and Clairvoyance still use the response timer." on={!!r.untimed} setup={setup} command={{action:'untimed'}}/>
     {n<=3&&<Switch name="Full deck" hint="Use the five-player card pool at a small table." on={r.full} setup={setup} command={{action:'full'}}/>}
     <label htmlFor="reaction">Nope response time</label>
     <SetupSelect id="reaction" setup={setup} value={r.reaction}>{[6,10,15,120].map(x=><option key={x} value={x}>{x===120?'2 minutes':x+' seconds'}</option>)}</SetupSelect>
     <label htmlFor="first">First player</label>
     <SetupSelect id="first" setup={setup} value={r.first}>{r.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</SetupSelect>
    </div>
   </details>
  </div>
 </section></div>
 {cardsOpen&&<Modal title="Deck breakdown" close={()=>openCards(false)}><DeckList r={r}/></Modal>}</>
}
declare const __EP_ART__:string
const artVersion=typeof __EP_ART__==='string'?__EP_ART__:gameBuild
declare const __EP_PRINT_SHEET__:string
const sheet=typeof __EP_PRINT_SHEET__==='string'?basePath+__EP_PRINT_SHEET__:''
let previews:Map<string,CSS>|undefined
function printPreview(file:string){
 if(!previews){
  const {cells,size}=printGrid()
  previews=new Map(cells.map(({file,position})=>[file,{
   backgroundImage:'url("'+sheet+'")',backgroundPosition:position,
   backgroundSize:size,backgroundRepeat:'no-repeat',backgroundOrigin:'content-box',backgroundClip:'content-box'
  }]))
 }
 return previews.get(file)
}
type FutureArt=Record<string,unknown>
const ArtContext=createContext<{revive:boolean;edition:number;futureArt?:FutureArt;preview?:boolean;motion?:boolean;discard?:DiscardSlot}>({revive:true,edition:0})
export function CardSet({match='',viewer,revive=true,futureArt,active=false,motion=true,children}:{match?:string;viewer?:string;revive?:boolean;futureArt?:FutureArt;active?:boolean;motion?:boolean;children:ReactNode}){
 const discard=useMemo<DiscardSlot|undefined>(()=>match&&viewer?{}:undefined,[match,viewer])
 // Keep only the small shared sheet decoded for the life of the room.
 // The normal full-size images and their retry path work independently.
 const [ready,setReady]=useState(false)
 useEffect(()=>{
  if(active&&motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   void import('./card-motion').then(m=>m.warmStarts()).catch(()=>{/* Prints remain available offline. */})
 },[active,motion])
 useEffect(()=>{
  if(!active||!sheet)return
  const image=new Image()
  let live=true
  const loaded=()=>{if(live)setReady(image.naturalWidth>0)}
  image.fetchPriority='high'
  image.onload=()=>image.decode?void image.decode().then(loaded,loaded):loaded()
  image.onerror=()=>{if(live)setReady(false)}
  image.src=sheet
  return()=>{live=false;image.onload=image.onerror=null}
 },[active])
 const value=useMemo(()=>({revive,edition:explosionEdition(match),futureArt,preview:active&&ready,motion,discard}),[revive,match,futureArt,active,ready,motion,discard])
 return <ArtContext.Provider value={value}>{children}</ArtContext.Provider>
}
export function CardArt({k,revive,offset=0}:{k:Key;revive?:boolean;offset?:number}){
 const set=useContext(ArtContext)
 const file=faceArt(k,revive??set.revive,set.edition+offset)
 return <CardImage key={file} file={file}/>
}
function CardImage({file,back}:{file:string;back?:BackKind}){
 const {futureArt,preview,motion,discard}=useContext(ArtContext)
 const extra=file==='setup/extra-puppies.webp'
 const animate=useCallback((node:HTMLSpanElement|null)=>{
  if(!motion||!node||file===backArt.deck||extra)return
  const slot=discard&&node.closest('.discarded')?discard:undefined
  const retained=slot?.take?.(file,node)
  if(retained)return retained
  let mounted=true,stop:(()=>void)|undefined
  void import('./card-motion').then(({watchPrint})=>{
   if(mounted)stop=watchPrint(node,file,slot)
  }).catch(()=>{/* Static prints also work offline or after a new deployment. */})
  return ()=>{mounted=false;stop?.()}
 },[file,motion,extra,discard])
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  if(attempt<2)return
  const retry=()=>{if(!document.hidden&&navigator.onLine)setAttempt(0)}
  window.addEventListener('online',retry)
  document.addEventListener('visibilitychange',retry)
  return()=>{
   window.removeEventListener('online',retry)
   document.removeEventListener('visibilitychange',retry)
  }
 },[attempt])
 const frame=back?'backArt':'cardArt'
 const style=preview?printPreview(file):undefined
 if(attempt>=2&&style)return <span aria-hidden="true" className={frame} style={style}/>
 if(attempt>=2)return <span aria-hidden="true" className={frame+' artFallback'}>
  {back==='god'?<Star/>:back==='devil'?<X/>:<PawPrint/>}
 </span>
 const art=futureArt?.['../public/'+file]
 // Use the bundled print directly. WebKit may otherwise request the
 // fallback URL before a <picture> source has been attached.
 const src=!attempt&&typeof art==='string'?art:basePath+file+'?v='+artVersion+(attempt?'&retry=1':'')
 // Cached cards need no preview. Painting the entire sheet beneath each
 // already loaded print costs WebKit a rescale on fast hand changes.
 return <span className={frame} ref={animate} data-extra-shine={extra&&motion||undefined}><picture>
  <img ref={node=>{
    const frame=node?.parentElement?.parentElement
    if(style&&node&&frame&&(!node.complete||!node.naturalWidth))Object.assign(frame.style,style)
   }} onLoad={e=>settlePrint(e.currentTarget)}
   onError={()=>{setAttempt(attempt+1);diagnostic('art')}} loading="eager" decoding="sync" alt="" draggable={false} src={src}/>
 </picture></span>
}
export function Face({k,revive,marked=false,offset=0}:{k:Key;revive:boolean;marked?:boolean;offset?:number}){
 const {name,badge,caption}=cardPrint(k,revive)
 return <span className="face" data-card={k} role="img" aria-label={name+(marked?' · marked':'')} style={css({'--inkColor':inks[k]})}>
  <CardArt k={k} revive={revive} offset={offset}/>
  <span className="faceLabel" aria-hidden="true">{k==='up'?'↑ Face up':<>{caption}{badge&&<> <span className="valueBadge">{badge}</span></>}</>}</span>
  {marked&&<span className="marked"><Eye aria-label="Marked"/></span>}
 </span>
}
export function StatsPanel({s,fail}:{s:Stats|null;fail:boolean}){
 if(!s)return <p role="status">{fail?'Stats are unavailable. Try again in a moment.':'Getting your stats…'}</p>
 return <>{fail&&<p role="status">Couldn’t refresh stats. Showing saved totals.</p>}
 <div className="statgrid">{[[s.wins,'Wins'],[s.games,'Games'],[s.games?Math.round(100*s.wins/s.games)+'%':'–','Win rate'],[s.saves,'Saves'],[s.tricks,'Cards played'],[s.draws,'Draws']].map(([v,k])=>
  <div key={k}><b style={css({'--digits':String(v).length})}>{v}</b><small>{k}</small></div>)}</div>
 <Achievements stats={s}/>
 <p className="fine">Completed rounds, including bot games, count toward these stats. Use the same browser on this device to keep your guest profile. Clearing site data resets access.</p></>
}
function RoomGuide({r}:{r:View}){
 // Keep expanded card descriptions intact when the player folds the guide.
 const [loaded,setLoaded]=useState(false)
 return <details className="more" onToggle={e=>{if(e.currentTarget.open)setLoaded(true)}}>
  <summary>Cards in this room</summary>
  {loaded&&<DeckList r={r}/>}
 </details>
}
export function Help({r}:{r:View|null}){
 const rev=r?.revive??true
 const shared=r&&teamOf(r,r.me)
 return <>
 <div className="helpintro"><Avatar dog={0}/><h3>Be the last player alive.</h3></div>
 <ol className="help">
 <li><strong>Set up a room.</strong> Choose a pup and a nickname. Create a room and send your invite link to the other players. The host starts the round.</li>
 <li><strong>Take a turn.</strong> Tap a teal card to read it. Confirm to play or tap it again to cancel. A gold outline shows a possible match. Draw when you’re done.</li>
 <li><strong>Handle an explosion.</strong> Play {label('zombie',rev)} and pick a secret spot in the pile for the Exploding Puppy. {rev?'If anyone is dead, choose one of them to return. Dead players can still play Nope and eligible NOW cards. Dimmed cards are unavailable.':'If you are eliminated, discard your remaining hand. God Dog returns to the mat and any hidden Exploding Puppy returns to the draw pile.'}</li>
 <li><strong>Match cards.</strong> Two matching Dogs let you take a card by position. Three let you ask for a specific card. Pick your target before confirming. Feral Dog fills any Dog slot. Special combos allow other eligible cards with matching names. Neither Defuse counts, even with Clone. A combo replaces the cards’ usual effects.</li>
 <li><strong>Respond to a play.</strong> Check the target. You have up to {r?.reaction??10} seconds to pass or play Nope. A Nope can cancel another Nope. Set which plays prompt you in Match preferences.</li>
 <li><strong>Arrange your hand.</strong> Drag with a mouse, hold and drag on a phone, or focus a card and use Alt with the left or right arrow. {shared?'Any teammate can move or sort cards for the whole team.':'Moving a card stops automatic sorting. New cards appear at the end. Sort hand groups cards on your screen. My order returns to your arrangement.'} Reset order restores deal order.</li>
 <li><strong>Check a steal.</strong> {shared?'A pair uses your team’s shared order.':'A pair uses your manual order, even when your view is sorted.'} Positions freeze when the picker opens. Only the two players{r?.teams?.length?' and their teammates':''} see the result, including a missed request. Tap the notice or discard pile to review your private history this round.</li>
 <li><strong>Come back later.</strong> The host can pause play and timers with Save, then Save &amp; exit. On the same device and browser, choose Resume game. The host selects Resume play. Once everyone leaves, a lobby lasts {roomHours.lobby} hours and a paused match lasts up to {roomHours.play} hours. Clearing site data loses your seat.</li>
 </ol>
 <details className="more"><summary>Curse of the Dog Butt · {r?.curse?'On':'Optional'}</summary>
  <div className="helpintro"><CardArt k="curse"/><strong>Enable this in Game setup to add one copy for 2 to 5 players or two for 6 to 10.</strong></div>
  <p>Target a living opponent who has no curse. They can play Nope. Otherwise their cards shuffle and turn face down. Skip and Attack leave the curse in place.</p>
  <p><b>While cursed.</b> Draw or try a random card. A legal card takes effect. An illegal one goes to the discard pile. On another turn, try a blind NOW play. During reactions, pass to keep your cards or risk a blind Nope or Clairvoyance.</p>
  <p><b>Regain sight.</b> Draw safely or survive an explosion. For a save, turn over cards until one works or your hand runs out. Each hidden bomb you uncover needs its own save. Returning a face-down Imploding Puppy face up ends the curse. Drawing one already face up kills you.</p>
  <p><b>After death.</b> Keep playing blind. Grave Robber takes a random card and Feed the Dead adds hidden cards. A revival leaves you cursed until you complete a successful draw.</p>
  <p><b>Special cards.</b> A blind Clone needs a legal discard to copy. If you flip God Dog, choose a legal action, or use it automatically during a blind save. You cannot pick it out of your hand. Armageddon works as usual and winning God Dog leaves you cursed.</p>
  <p><b>Transfers.</b> Give or contribute a random card. You get a brief look at cards you receive by Favor or interception. Passing your draw to I’ll Take That lifts your curse. Others can still see marks, God Dog, the Tower and face-up Barking Puppies.</p>
 </details>
 <details className="more"><summary>Expansions and timing</summary>
 {rev&&<p><b>While dead.</b> You keep your cards and marks. Sit out Garbage Collection and Potluck, but contribute to Grave Robber. Death cancels any I’ll Take That claim involving you.</p>}
 <p><b>Imploding Puppy.</b> If you draw it face down, turn it over and hide it in the pile. If it’s already face up, no card can save you.{rev&&' Whoever revives you returns it face up.'}</p>
 <p><b>Streaking Puppy.</b> Keep one Exploding Puppy you draw in your hand. A second one goes off. Losing Streaking Puppy or discarding the hidden bomb also triggers an explosion. If someone takes the bomb, they need the save instead.{rev&&' You cannot pass a bomb through Feed the Dead. If you lose Streaking Puppy while dead and still have the bomb at revival, you die again immediately.'}</p>
 <p><b>Barking Puppies.</b> Play one to make the living holder of its partner defuse or explode. Without a match, leave yours face up outside your hand. It cannot act alone again. A player who plays its partner targets you.</p>
 <p><b>Holding both.</b> Tap either card in your hand and choose a living opponent. This works with one puppy already face up. Continue your turn. A save returns neither card to the pile. Discard both at the end of your turn. Nope, Clone and God Dog cannot counter or copy this play.</p>
 {rev&&<p><b>After a Bark.</b> A hidden puppy stays in your hand when you die. A face-up one waits outside it. Once both holders are alive and both cards are face up, either holder can activate the pair on their turn. If the pair killed you, the player reviving you hides both in the draw pile.</p>}
 <p><b>Tower of Power.</b> The six cards in the Tower cover steals, including Favors, pairs and triples. You get any remaining cards in the Tower back on revival. The Tower cannot be copied.</p>
 <p><b>Attacks.</b> Add new attacks to the turns already owed. Skip clears one turn. Super Skip clears the whole stack. Personal Attack gives you three turns including this one. Attack again to pass on your remaining turns.</p>
 <p><b>Share the Future.</b> Put the next three cards in order. The next seat sees that order privately, even if that player is dead in Zombie mode.</p>
 <p><b>Queued plays.</b> Queue Shuffle NOW, Alter the Future NOW or Feed the Dead NOW on any turn. You may cancel while waiting. Finish reordering before the table can Nope a waiting Shuffle NOW.</p>
 <p><b>Raising Heck.</b> Look underneath the pile. Take that card or move it to the top the same way up. Both choices end one turn.</p>
 <p><b>I’ll Take That.</b> Claim a living rival’s next draw. They see it first, then hand it to you, even through the Tower or if it explodes. Attacks, skips and moving a card to the top leave the claim active. It ends if either player dies.</p>
 <p><b>Potluck.</b> Put a card on top, then have each other living player do the same in turn order. The last contribution comes up first. Leave God Dog out.</p>
 <p><b>Clone.</b> On your turn, copy the top discard if you could legally play it. You cannot copy Clone or use it while dead or off turn, even for NOW cards. With Special combos, add Clone to one eligible card or two matching cards. The discard never counts. If it matches your Dog, select Clone first and your Dog last to leave the Dog on top. Selecting the Dog first leaves Clone on top.</p>
 <p><b>Armageddon.</b> Both special cards must be on the mat, even for a Clone play. The challenger secretly assigns the cards. The opponent keeps or swaps. God Dog can copy an action or save you, but cannot play Nope. In Zombie mode a save must bring back a dead player if one is available. Devil Dog demands a save and stays out of the draw pile.</p>
 <p>{r?.untimed?'Turns have no clock here. Nope and Clairvoyance still expire.':'After two minutes of inactivity the game draws for you or resolves your pending choice.'} The clock pauses when everyone disconnects. To keep the game going in your absence, choose Leave with a bot.</p></details>
 {r&&<RoomGuide r={r}/>}
 <p className="fine">Independent game. No publisher affiliation or endorsement.</p>
 </>
}
