/// <reference types="vite/client" />
'use client'
import {useState,useEffect,useLayoutEffect,useRef,useSyncExternalStore,type CSSProperties as CSS,type ReactNode} from 'react'
import {X,ChevronRight,ChevronLeft,Dices,UsersRound,Plus,ArrowLeft,KeyRound,Trophy,Volume2,VolumeX,BookOpen,Copy,Check,Share2,Link2,Bot,Crown,Eye,PawPrint,Layers3,Play,LogOut,Star,Bone} from 'lucide-react'
import {basePath,gameBuild} from '../game/build'
import {diagnostic} from './transport'
import {inks,cardPrint,backArt,faceArt,type BackKind} from './artwork'
import {SlidersHorizontal,Pause,Save,House,Bomb,Ban,Heart,SkipForward,FastForward,Shovel,Ghost,Trash2,
 Stamp,ArrowDown,Flame,Castle,Zap,Skull,RotateCcw,Hand,Utensils,ArrowUpDown,Moon,Sparkles,Sun} from 'lucide-react'
import {normalizeCode,validRoomCode,roomHours,towerSize,type SavedRoom} from '../game/model'
import {limitName,type ProfileFields} from '../game/profile'
import {pups,colors,packs,capacity,tableCounts,type View,type Pack,type Key,type Stats,type Command,label,explain} from '../game/model'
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
export function Avatar({dog}:{dog:number}){
 const ready=useSyncExternalStore(subscribeSprite,spriteReady,()=>false)
 return <span className="pup" style={{backgroundPosition:(dog%4)*100/3+'% '+Math.floor(dog/4)*50+'%',backgroundImage:ready?'url('+sprite+')':undefined}} role="img" aria-label={pups[dog]}>
  {!ready&&<PawPrint aria-hidden="true"/>}
 </span>
}
export function Logo(){
 const [failed,setFailed]=useState(false)
 if(failed)return <span className="logoFallback">Exploding Puppies</span>
 return <picture className="logoArt">
  <img src={basePath+'puppies.webp'} alt="Exploding Puppies" width={1040} height={1040} loading="eager" fetchPriority="high" decoding="sync" onError={()=>setFailed(true)}/>
 </picture>
}
// Only use the special illustrations on the mat or for an already visible card.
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
export function Header({room,sound,toggle,show,children}:{children?:ReactNode;room:View|null;sound:boolean;toggle:()=>void;show:(s:string)=>void}){
 const canSave=room&&!room.spectator&&room.pausedAt==null&&(room.phase!=='play'||room.me===room.host)
 return <header className="nav"><div className="navgroup">{room?<><button className="glass exitButton" onClick={()=>show('exit')} aria-label={canSave?'Save or leave room':'Leave room'}>{canSave?<Save size={19}/>:<LogOut size={19}/>}<span>{canSave?'Save':'Leave'}</span></button>
 <button className="glass roomid" onClick={()=>show('share')} aria-label={room.code+' · Invite friends'} title="Room details"><Link2 size={17}/>{room.code}</button></>:
 <button className="glass" onClick={()=>show('help')}><BookOpen/> How to play</button>}</div>
 <div className="navgroup">
 {room&&<button className="glass" onClick={()=>show('help')} aria-label="How to play"><BookOpen/></button>}
 <button className="glass" onClick={()=>show('stats')} aria-label="My stats"><Trophy/><span className={room?'hideSm':''}> My stats</span></button>
 <button className="glass sound" onClick={toggle} title={sound?'Mute sounds':'Enable sounds'} aria-label={sound?'Mute sounds':'Enable sounds'}>{sound?<Volume2/>:<VolumeX/>}</button>
 </div>
 {children}</header>
}
export {Modal} from './modal'
function SavedGames({saved,send,busy}:{saved:SavedRoom[];send:Act;busy:boolean}){
 const row=(s:SavedRoom)=><div className="savedEntry" key={s.code}><button className="savedRow" disabled={busy} type="button" onClick={()=>send({action:'rejoin',code:s.code})}>
  <Avatar dog={s.dog}/><span>
    <strong>{s.phase==='lobby'?'Return to lobby':s.phase==='end'?'View results':'Resume game'}</strong>
    <small>{s.code} · {s.phase==='play'?(s.pausedAt!=null||s.sleeping?'Paused':'Turn '+s.turn):s.total+(s.total===1?' player':' players')}</small>
  </span><ChevronRight/>
 </button>
 <button type="button" className="circle little" aria-label={'Remove room '+s.code} disabled={busy} onClick={()=>{
   if(window.confirm('Leave '+s.code+' and remove it from your list? Solo rooms will be deleted. Your stats will stay.'))void send({action:'forget',code:s.code,leaseEpoch:s.leaseEpoch})
 }}><X/></button></div>
 return <div className="savedGames">
  {row(saved[0])}
  {saved.length>1&&<details><summary>Other rooms ({saved.length-1})</summary>
   <div>{saved.slice(1).map(row)}</div></details>}
 </div>
}
export function Landing({taken,send,error,busy,initial,name0,dog0,back,saved,retry,edit}:{edit:(change:Partial<ProfileFields>)=>void;taken:(code:string,ctl:AbortController)=>Promise<{taken:number[];playing:boolean;seated?:boolean}>;send:Act;error:string;busy:boolean;initial:string;name0:string;dog0:number;back:()=>void;saved:SavedRoom[];retry?:()=>void}){
 const [name,setName]=useState(name0),[chosen,setChosen]=useState(dog0),[join,setJoin]=useState(!!initial),[code,setCode]=useState(initial),[warn,setWarn]=useState('')
 const [availability,setAvailability]=useState<{code:string;ids:number[];playing:boolean;seated?:boolean}>()
 const playing=join&&availability?.code===code&&availability.playing
 const watchOnly=playing&&availability?.seated===false
 const used=join&&availability?.code===code?availability.ids:[]
 // A temporarily occupied pup changes only the proposed seat, never the profile.
 const dog=used.includes(chosen)?Math.max(0,pups.findIndex((_,i)=>!used.includes(i))):chosen
 const full=used.length>=capacity()
 function rename(nickname:string){setName(nickname);edit({nickname});setWarn('')}
 const nameBox=useRef<HTMLInputElement>(null)
 const landing=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{
  const main=landing.current?.closest('main'),form=landing.current?.querySelector('form')
  const viewport=window.visualViewport
  if(!main||!form||!viewport)return
  let frame=0,restingScroll:number|undefined
  const lifecycle=new AbortController()
  const options={signal:lifecycle.signal,passive:true}
  // Keep Safari's pan separate from form scrolling. Only reveal the part of
  // the field still outside the form, never scroll the document on focus.
  const reset=()=>{
   main.style.removeProperty('--visible-height')
   main.style.removeProperty('--visible-top')
   main.removeAttribute('data-keyboard')
  }
  const update=()=>{
   if(document.hidden||viewport.scale!==1||!viewport.height){reset();return}
   main.toggleAttribute('data-keyboard',viewport.height<window.innerHeight-80)
   main.style.setProperty('--visible-height',Math.floor(viewport.height)+'px')
   main.style.setProperty('--visible-top',Math.max(0,viewport.offsetTop)+'px')
   const input=document.activeElement
   if(input instanceof HTMLInputElement&&form.contains(input)){
    restingScroll??=form.scrollTop
    const field=input.getBoundingClientRect(),box=form.getBoundingClientRect()
    const top=box.top+12,bottom=box.bottom-16
    if(field.bottom>bottom)form.scrollTop+=Math.ceil(field.bottom-bottom)
    else if(field.top<top)form.scrollTop-=Math.ceil(top-field.top)
   }else if(restingScroll!=null){
    form.scrollTop=restingScroll
    restingScroll=undefined
   }
  }
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}
  const wake=()=>{cancelAnimationFrame(frame);update();schedule()}
  for(const event of ['resize','orientationchange','focus','blur'])
   window.addEventListener(event,schedule,options)
  window.addEventListener('pageshow',wake,options)
  window.addEventListener('pagehide',()=>{cancelAnimationFrame(frame);reset()},options)
  document.addEventListener('visibilitychange',wake,options)
  viewport.addEventListener('resize',schedule,options)
  viewport.addEventListener('scroll',schedule,options)
  form.addEventListener('focusin',schedule,options)
  form.addEventListener('focusout',schedule,options)
  update()
  return()=>{lifecycle.abort();cancelAnimationFrame(frame);reset()}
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
 function cycle(by:number){
  for(let n=1;n<pups.length;n++){
   const i=(dog+n*by+pups.length)%pups.length
   if(!used.includes(i)){setChosen(i);edit({avatarId:i});break}
  }
 }
 function go(){
  if(watchOnly||busy)return
  if(playing){send({action:'rejoin',code});return}
  if(full)return
  const nickname=limitName((nameBox.current?.value??name).trim())
  if(!nickname){setWarn('Enter a name or roll the dice.');nameBox.current?.focus({preventScroll:true});return}
  if(join&&!validRoomCode(code)){setWarn('Enter the 7-character room code. Codes skip I, O, 0 and 1.');return}
  if(nickname!==name.trim())rename(nickname)
  setWarn('');send({action:join?'join':'create',name:nickname,dog,code:join?code:undefined})
 }
 const capacityHint=<div className="playerRange"><span/><UsersRound size={22}/>2–10 players<span/></div>
 return <section ref={landing} className="landing" data-join={join||undefined}>
  {join?capacityHint:<div className="hero"><h1><Logo/></h1>{capacityHint}</div>}
  <form className="paper entry" onSubmit={e=>{e.preventDefault();go()}}>
   {!join&&saved.length>0&&<SavedGames saved={saved} send={send} busy={busy}/>}
   {!join&&retry&&<button type="button" className="savedRetry" onClick={retry}>Couldn’t load saved rooms. Retry</button>}
   {join&&<button type="button" aria-label="Back" onClick={()=>{setJoin(false);setCode('');setWarn('');back()}} className="circle little goBack"><ArrowLeft/></button>}
   <h2 className="pickTitle">{playing?'Game in progress':join?'Join room':'Pick your pup'}</h2>
   {!playing&&<><div className="picker">
    <button className="circle" type="button" disabled={full||used.length>=pups.length-1} onClick={()=>cycle(-1)} aria-label="Previous pup"><ChevronLeft/></button>
    <div className="portrait" key={dog} style={css({'--tone':colors[dog]})}><Avatar dog={dog}/></div>
    <button className="circle" type="button" disabled={full||used.length>=pups.length-1} onClick={()=>cycle(1)} aria-label="Next pup"><ChevronRight/></button>
   </div>
   <div className="breedName" aria-live="polite">{full?'Room full':pups[dog]}</div>
   {join&&used.length>0&&!full&&<small className="fine">Taken pups are skipped.</small>}
   <label htmlFor="name">Nickname</label>
   <div className="inbox">
   <input id="name" name="nickname" type="text" autoComplete="nickname" maxLength={100} placeholder="Enter your name" ref={nameBox} value={name} onChange={e=>rename(limitName(e.target.value))}/>
   <button className="roll" aria-label="Random nickname" type="button" onClick={()=>rename(devices[Math.floor(Math.random()*devices.length)]+(Math.floor(Math.random()*90)+10))}><Dices/></button></div>
   </>}
   {join&&<><label htmlFor="code">Room code</label><div className="inbox"><input id="code" className="codeInput" autoComplete="off" maxLength={24} placeholder="7 characters" value={code} onChange={e=>{setWarn('');setCode(normalizeCode(e.target.value).replace(/[^A-Z0-9]/g,'').slice(0,7))}}/></div></>}
   {(warn||error)&&<div role="alert" className="warning">{warn||error}</div>}
   {watchOnly?<p>This browser has no seat here. Reopen the original tab or watch until the next round.</p>:
    <button className="big gold" disabled={busy||full&&!playing} type="submit">{join?<KeyRound/>:<Plus/>}{busy?'Connecting…':playing?'Resume game':join?'Join room':'Create room'}</button>}
   {playing&&<button type="button" disabled={busy} className="big mint" onClick={()=>send({action:'spectate',code})}><Eye/>Watch game</button>}
   {!join&&<button type="button" className="big mint" disabled={busy} onClick={()=>{setJoin(true);setWarn('');back()}}><KeyRound/> Join room</button>}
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
  {r.me===r.host&&<button className="big gold" onClick={()=>send({action:'resume'})} disabled={busy}><Play fill="currentColor"/>Resume play</button>}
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
  {(canPause||!playing||paused)&&<button className="big gold" disabled={busy} onClick={canPause?()=>send({action:'pause'}):paused?home:()=>send({action:'save'})}><Save/>{paused?'Back to home':'Save & exit'}</button>}
  {canPause&&canLeave&&<p className="fine">If you leave, a bot takes your seat for the rest of the round. Another player becomes host.</p>}
  {canLeave&&<button className="big plain" disabled={busy} onClick={()=>send({action:'leave'})}>{playing?<><Bot/>Leave with a bot</>:'Leave room'}</button>}
  <button className="big plain" disabled={busy} onClick={close}>Stay</button>
 </>
}
export function Share({r}:{r:View}){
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
  <button className="roomCode" onClick={()=>copy(r.code,'code')} title="Copy room code">{r.code}{copied==='code'?<Check/>:<Copy/>}</button>
  <div className="sharebtns"><button className="big mint" onClick={()=>copy(url,'link')}>{copied==='link'?<Check/>:<Link2/>}{copied==='link'?'Link copied':'Copy invite link'}</button>
  {typeof navigator!=='undefined'&&!!navigator.share&&<button className="big plain icon" aria-label="Share invite" onClick={async()=>{try{await navigator.share({title:'Exploding Puppies',text:'Join my room '+r.code,url})}catch{}}}><Share2/></button>}</div>
  {manual&&<input readOnly aria-label={manual===r.code?'Room code':'Invite link'} className="manual" value={manual} onFocus={e=>e.target.select()}/>}
 </div>
}
function Switch({name,hint,on,disabled,click,children,saving}:{saving:boolean;name:string;hint:string;on:boolean;disabled:boolean;click:()=>void;children?:ReactNode}){
 return <button className="switch" role="switch" aria-label={name} aria-checked={on} aria-disabled={disabled} onClick={disabled?undefined:click} disabled={disabled&&!saving}>
 {children}<span><strong>{name}</strong><small>{hint}</small></span><i className={on?'on':''}></i></button>
}
export function DeckList({r}:{r:View}){
 const n=Math.max(2,r.players.length)
 const pool=tableCounts(r,n)
 const keys=(Object.keys(pool) as Key[]).filter(k=>pool[k]!>0)
 const total=Object.values(pool).reduce((s,q)=>s+q,0)
 const reserve=pool.tower?towerSize:0
 return <><div className="subtitle">{n} players · {total} cards · {total-8*n-reserve} in the draw pile{r.quick?' before the quick cut':''}</div>
 <p>Each pup gets a {label('zombie',r.revive)} plus seven random cards. {r.quick?'Quick mode cuts about a third of the remaining safe cards. ':''}Tap a card to see its effect.</p>
 {!!reserve&&<p>The Tower holds {reserve} separate cards. Its stash stays hidden until someone steals from it.</p>}
 {r.packs.includes('bark')&&!reserve&&<p>Tower of Power enters at four players or with Full deck. Potluck enters at three.</p>}
 <div className="decklist">{keys.map(k=><details key={k}><summary><CardArt k={k} guide/>{label(k,r.revive)}<b>×{pool[k]}</b></summary><p>{explain(k,r.revive)}</p></details>)}</div>
 {r.packs.includes('good')&&<><p>God Dog and Devil Dog start on the duel mat, outside the draw pile.</p><DuelBacks/></>}
 <p className="fine">{r.phase!=='lobby'&&(r.deckVersion??9)<11?'This round keeps the deck it started with.':r.full&&n<4?'Full deck uses the five-player card pool with hazards adjusted for this table.':'Two and three players use smaller starter sets. Four players get the same card types as five, with fewer duplicates. Larger groups add copies in steps. Matching dogs come in sets of four.'}</p></>
}
function SetupSelect({id,value,disabled,saving,send,children}:{id:'reaction'|'first';value:number|string;disabled:boolean;saving:boolean;send:Act;children:ReactNode}){
 const [draft,setDraft]=useState<string>()
 async function change(next:string){
  if(disabled)return
  setDraft(next)
  try{await send(id==='first'?{action:id,target:next}:{action:id,v:next})}
  finally{setDraft(undefined)}
 }
 // Native disabled drops keyboard focus. Keep focus during the short save
 // and block changes until the authoritative value arrives.
 return <span className="setupSelect"><select id={id} value={draft??value} aria-disabled={disabled} disabled={disabled&&!saving}
  onPointerDown={e=>{if(disabled)e.preventDefault()}}
  onKeyDown={e=>{if(disabled&&e.key!=='Tab')e.preventDefault()}}
  onChange={e=>void change(e.target.value)}>{children}</select></span>
}
export function Lobby({r,send,show,busy,savingSetup}:{r:View;send:Act;show:(s:string)=>void;busy:boolean;savingSetup:boolean}){
 const host=r.host===r.me, n=r.players.length, limit=capacity(), locked=!host||busy
 const size=Object.values(tableCounts(r,Math.max(n,2))).reduce((a,b)=>a+b,0)
 return <div className="lobbyScroll"><section className="lobby">
  <div className="paper roster">
   <Share r={r}/>
   <div className="divider"/>
   <div className="row"><h3>Players <span className="num">{n}/{limit}</span></h3>{host&&n<limit&&<button className="pill" onClick={()=>send({action:'bot'})} disabled={busy}><Bot/> Add bot</button>}</div>
   <div className="playerlist">
   {r.players.map(p=><div className="playerline" key={p.id}>
    <Avatar dog={p.dog}/><strong>{p.name}{p.id===r.me?' (you)':''}{p.connected===false?' · Away':''}</strong>{p.id===r.host?<Crown size={19} fill="#ffcb48"/>:p.bot&&<Bot size={17}/>}
    {p.wins>0&&<span className="wins"><Trophy size={14}/>{p.wins}</span>}
    {host&&p.id!==r.me&&<button className="remove" aria-label={'Remove '+p.name} onClick={()=>send({action:'kick',target:p.id})} disabled={busy}><X size={17}/></button>}
   </div>)}
   </div>
   {n<2&&<p className="waiting">Invite a friend or add a bot to start.</p>}
   {host?<button className="big gold start" data-saving-setup={n>=2&&savingSetup?true:undefined} onClick={()=>send({action:'start'})} disabled={n<2||busy}><Play fill="currentColor"/>{r.round?'Start next round':'Start game'}</button>:<div className="waiting">Waiting for the host to start…</div>}
   <button className="lobbyPrefs" onClick={()=>show('prefs')}><SlidersHorizontal size={17}/> Match preferences</button>
  </div>
  <div className="paper rules" aria-busy={savingSetup}>
   <div className="row"><h2>Game setup</h2><button className="pill" onClick={()=>show('cards')}><Layers3/><span aria-live="polite">{size} cards</span></button></div>
   <div className="tag">Zombie Puppies · Base deck</div>
   <Switch name="Zombie rules" hint={r.revive?'Save yourself and revive a dead pup.':'Defuse only. No revivals or dead-player cards.'} on={r.revive} disabled={locked} saving={savingSetup} click={()=>send({action:'revive'})}><CardArt k="zombie"/></Switch>
   <div className="tag">Expansions</div>
   {(['implode','streak','good','bark'] as Pack[]).map(k=><Switch key={k} name={packs[k].name} hint={packs[k].description} on={r.packs.includes(k)} disabled={locked} saving={savingSetup} click={()=>send({action:'pack',pack:k})}><CardArt k={k==='good'?'arm':k}/></Switch>)}
   <Switch name="Curse of the Dog Butt" hint={(n>5?'2 cards':'1 card')+' · Make a rival play blind until a safe draw or save.'} on={!!r.curse} disabled={locked} saving={savingSetup} click={()=>send({action:'curse'})}><CardArt k="curse"/></Switch>
   <details className="more"><summary>More settings</summary>
     <Switch name="Risk meter" hint="Estimate the chance of a dangerous draw." on={r.meter} click={()=>send({action:'meter'})} disabled={locked} saving={savingSetup}/>
     <Switch name="Special combos" hint="Dog pairs and triples always work. Turn on to match other eligible cards or complete a set with Clone." on={r.combos} click={()=>send({action:'combos'})} disabled={locked} saving={savingSetup}/>
     <Switch name="Quick game"  hint="Cut about a third of the pile before adding hazards." on={r.quick} click={()=>send({action:'quick'})} disabled={locked} saving={savingSetup}/>
     <Switch name="Untimed turns" hint="Take your time. Nope and Clairvoyance still use the response timer." on={!!r.untimed} click={()=>send({action:'untimed'})} disabled={locked} saving={savingSetup}/>
     {n<=3&&<Switch name="Full deck" hint="Use the five-player card pool at a small table." on={r.full} click={()=>send({action:'full'})} disabled={locked} saving={savingSetup}/>}
     <label htmlFor="reaction">Nope response time</label>
     <SetupSelect id="reaction" disabled={locked} saving={savingSetup} value={r.reaction} send={send}>{[6,10,15,120].map(x=><option key={x} value={x}>{x===120?'2 minutes':x+' seconds'}</option>)}</SetupSelect>
     <label htmlFor="first">First player</label>
     <SetupSelect id="first" disabled={locked} saving={savingSetup} value={r.first} send={send}>{r.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</SetupSelect>
   </details>
  </div>
 </section></div>
}
// Both See the Future variants can appear on the discard pile before any card fetch completes.
const futureArt=import.meta.env?.PROD?import.meta.glob(
 ['../public/cards/see.webp','../public/cards/see5.webp'],{eager:true,query:'?inline',import:'default'}
):{}
export function CardArt({k,guide=false}:{k:Key;guide?:boolean}){
 const file=faceArt(k,guide)
 return <CardImage key={file} file={file}/>
}
function CardImage({file,back}:{file:string;back?:BackKind}){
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
 if(attempt>=2)return <span aria-hidden="true" className={frame+' artFallback'}>
  {back==='god'?<Star/>:back==='devil'?<X/>:<PawPrint/>}
 </span>
 const art=futureArt['../public/'+file]
 const src=basePath+file+'?v='+gameBuild+(attempt?'&retry=1':'')
 return <picture className={frame}>
  {!attempt&&typeof art==='string'&&<source type="image/webp" srcSet={art}/>}
  <img onError={()=>{setAttempt(attempt+1);diagnostic('art')}} loading="eager" decoding="sync" alt="" draggable={false} src={src}/>
 </picture>
}
const suitIcons:Partial<Record<Key,typeof PawPrint>>={
 boom:Bomb,defuse:Bone,zombie:Bone,haunt:Skull,skip:SkipForward,super:FastForward,nope:Ban,
 favor:Heart,clone:Copy,dig:Shovel,grave:Ghost,implode:RotateCcw,reverse:RotateCcw,bottom:ArrowDown,
 swap:ArrowUpDown,garbage:Trash2,mark:Stamp,bark:Volume2,tower:Castle,potluck:Utensils,take:Hand,
 arm:Sparkles,god:Sun,devil:Flame,heck:Flame,dog5:Skull,dog6:Zap,dog7:Moon
}
export function Face({k,revive,marked=false}:{k:Key;revive:boolean;marked?:boolean}){
 const {name,heading,badge}=cardPrint(k,revive)
 const hazard=k==='up'||k==='boom'||k==='devil'
 const family=k.startsWith('dog')?'matchPup':hazard?'hazard':'action'
 const BadgeIcon=suitIcons[k]??PawPrint
 return <span className={'face '+family} data-card={k} role="img" aria-label={name+(marked?' · marked':'')} style={css({'--inkColor':inks[k]})}>
  <span className="faceHeader" aria-hidden="true">
   {badge?<span className={'valueBadge '+(badge.length>2?'wordBadge':'')}>{badge}</span>:
    <span className="suitBadge"><BadgeIcon/></span>}
   <span className={'cardName '+(heading.includes('\n')?'twoLines':'oneLine')}>{heading}</span>
  </span>
  <span className="picture"><CardArt k={k}/></span>
  {marked&&<span className="marked"><Eye aria-label="Marked"/></span>}
 </span>
}
export function StatsPanel({s,fail}:{s:Stats|null;fail:boolean}){
 if(!s)return <p>{fail?'Stats are unavailable. Try again in a moment.':'Getting your stats…'}</p>
 return <><div className="statgrid">{[[s.wins,'Wins'],[s.games,'Games'],[s.games?Math.round(100*s.wins/s.games)+'%':'–','Win rate'],[s.saves,'Saves'],[s.tricks,'Cards played'],[s.draws,'Draws']].map(([v,k])=><div key={k}><b>{v}</b><small>{k}</small></div>)}</div>
 <p className="fine">Completed rounds, including bot games, count toward these stats. Use the same browser on this device to keep your guest profile. Clearing site data resets access.</p></>
}
export function Help({r}:{r:View|null}){
 const rev=r?.revive??true
 return <>
 <div className="helpintro"><Avatar dog={0}/><h3>Be the last player alive.</h3></div>
 <ol className="help">
 <li><strong>Set up a room.</strong> Choose a pup and a nickname. Create a room and send your invite link to the other players. The host starts the round.</li>
 <li><strong>Take a turn.</strong> Tap a teal card to read it. Confirm to play or tap it again to cancel. A gold outline shows a possible match. Draw when you’re done.</li>
 <li><strong>Handle an explosion.</strong> Play {label('zombie',rev)} and pick a secret spot in the pile for the Exploding Puppy. {rev?'If anyone is dead, choose one of them to return. Dead players can still play Nope and NOW cards.':'Defuse keeps its zombie picture. An explosion without a save ends your round.'}</li>
 <li><strong>Match cards.</strong> Two matching Dogs let you take a card by position. Three let you ask for a specific card. Pick your target before confirming. Feral Dog fills any Dog slot. Special combos allow other eligible cards with matching names. Neither Defuse counts, even with Clone. A combo replaces the cards’ usual effects.</li>
 <li><strong>Respond to a play.</strong> Check the target. You have up to {r?.reaction??10} seconds to pass or play Nope. A Nope can cancel another Nope. Set which plays prompt you in Match preferences.</li>
 <li><strong>Arrange your hand.</strong> Drag with a mouse, hold and drag on a phone, or focus a card and use Alt with the left or right arrow. Moving a card stops automatic sorting. New cards appear at the end. Sort hand groups cards on your screen. My order returns to your arrangement. Reset order restores deal order.</li>
 <li><strong>Check a steal.</strong> A pair uses your manual order, even when your view is sorted. Positions freeze when the picker opens. Only the two players see the result, including a missed request. Tap the notice or discard pile to review your private history this round.</li>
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
 {r&&<details className="more"><summary>Cards in this room</summary><DeckList r={r}/></details>}
 <p className="fine">Independent game. No publisher affiliation or endorsement.</p>
 </>
}
