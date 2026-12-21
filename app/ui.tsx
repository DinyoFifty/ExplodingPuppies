/// <reference types="vite/client" />
'use client'
import {useState,useEffect,useLayoutEffect,useRef,useSyncExternalStore,type CSSProperties as CSS,type ReactNode} from 'react'
import {X,ChevronRight,ChevronLeft,Dices,UsersRound,Plus,ArrowLeft,KeyRound,Trophy,Volume2,VolumeX,BookOpen,Copy,Check,Share2,Link2,Bot,Crown,Eye,PawPrint,Layers3,Play,LogOut,Star,Bone} from 'lucide-react'
import {basePath} from '../game/build'
import {diagnostic} from './transport'
import {inks,cardPrint} from './artwork'
import {SlidersHorizontal,Pause,Save,House} from 'lucide-react'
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
export function Back(){return <div className="back"><div><PawPrint fill="currentColor"/><b>✦</b><b>✦</b></div></div>}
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
 return <section ref={landing} className="landing">
  <div className="hero"><h1><Logo/></h1>
   <div className="playerRange"><span/><UsersRound size={22}/>2–10 players<span/></div>
  </div>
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
 <div className="decklist">{keys.map(k=><details key={k}><summary><CardArt k={k}/>{label(k,r.revive)}<b>×{pool[k]}</b></summary><p>{explain(k,r.revive)}</p></details>)}</div>
 {r.packs.includes('good')&&<p>God Dog and Devil Dog start on the duel mat, outside the draw pile.</p>}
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
export function CardArt({k}:{k:Key}){
 return <CardImage key={k} k={k}/>
}
function CardImage({k}:{k:Key}){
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
 if(attempt>=2)return <PawPrint aria-hidden="true" className="cardArt artFallback"/>
 const art=futureArt['../public/cards/'+k+'.webp']
 const src=basePath+'cards/'+k+'.webp'+(attempt?'?retry=1':'')
 return <picture className="cardArt">
  {!attempt&&typeof art==='string'&&<source type="image/webp" srcSet={art}/>}
  <img onError={()=>{setAttempt(attempt+1);diagnostic('art')}} loading="eager" decoding="sync" alt="" draggable={false} width={308} height={308} src={src}/>
 </picture>
}
export function Face({k,revive,marked=false}:{k:Key;revive:boolean;marked?:boolean}){
 const {name,heading,badge}=cardPrint(k,revive)
 const hazard=k==='up'||k==='boom'||k==='devil'
 const family=k.startsWith('dog')?'matchPup':hazard?'hazard':'action'
 return <span className={'face '+family} data-card={k} role="img" aria-label={name+(marked?' · marked':'')} style={css({'--inkColor':inks[k]})}>
  <span aria-hidden="true" className={'cardName '+(heading.includes('\n')?'twoLines':'oneLine')}>{heading}</span>
  <span className="picture"><CardArt k={k}/></span>{' '}
  {badge&&<span aria-hidden="true" className={'valueBadge '+(badge.length>2?'wordBadge':'')}>{badge}</span>}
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
 <div className="helpintro"><Avatar dog={0}/><h3>Last pup standing wins.</h3></div>
 <ol className="help">
 <li><strong>Get everyone in.</strong> Pick a pup and enter a nickname. Create a room, copy the invite link, then share it with your friends. The host starts once everyone joins.</li>
 <li><strong>Save a game.</strong> The host can tap Save, then Save &amp; exit to pause all turns and timers. Reopen the game in the same browser on this device and tap Resume game. The host taps Resume play when everyone is back. After everyone disconnects, lobbies last {roomHours.lobby} hours and matches pause for up to {roomHours.play} hours. Clearing site data removes access to your seat.</li>
 <li><strong>Play or pass.</strong> Tap a teal card to see its effect, then confirm the play. Gold outlines show matches. Tap again to deselect. Draw to end your turn.</li>
 <li><strong>Arrange your hand.</strong> Drag a card with your mouse or hold and drag on a phone. You can also focus a card and press Alt with the left or right arrow. Moving a card turns off automatic sorting. New cards go at the end. A pair lets a rival pick a slot in your manual order. Slots lock when the picker opens. Sorting only changes your view. Tap Sort hand to group cards, My order to switch back or Reset order to restore the deal.</li>
 <li><strong>Dodge the blast.</strong> Use a {label('zombie',rev)} and secretly choose where to put the Exploding Puppy back. {rev?'If anyone is dead, you must also revive one of them. While dead you can still use Nope and NOW cards.':'Zombie art stays on Defuses. Anyone who explodes is out for the round.'}</li>
 <li><strong>Make a match.</strong> Play two matching Dogs to pick a slot in a rival’s hand, or three to ask for a card by name. Feral Dog can stand in for any Dog. Turn on Special combos to match other eligible cards with the same title. You can’t spend a Defuse or Zombie Defuse in a pair or triple, even with Clone. Choose a target before you commit. A combo skips the printed actions.</li>
 <li><strong>Check a steal.</strong> You and the other player see which card changed hands or which request missed. Tap the notice or the discard pile to review your private card history for this round.</li>
 <li><strong>React fast.</strong> When someone plays a card, check who they targeted. You have up to {r?.reaction??10} seconds to play Nope or pass. A second Nope cancels the first. Use Match preferences to pick which plays ask you.</li>
 </ol>
 <details className="more"><summary>Curse of the Dog Butt · {r?.curse?'On':'Optional'}</summary>
  <div className="helpintro"><CardArt k="curse"/><strong>The host can turn this on in Game setup. One copy for 2 to 5 players, two for 6 to 10.</strong></div>
  <p>Choose a living rival who isn’t cursed. They can Nope it first. If it lands, their hand gets shuffled and hidden. Attacking or skipping won’t lift it.</p>
  <p><b>Play blind.</b> Draw normally or risk a random card. A legal play works as usual. You lose an invalid card. Outside your turn you can try a random NOW card. To react, try a blind Nope or Clairvoyance, or pass to keep your hand.</p>
  <p><b>Break the curse.</b> Draw safely or save yourself. If you explode, flip one card at a time until you find a save or run out. Flipping a hidden bomb means you need another save. A face-down Imploding Puppy clears the curse when you put it back. A face-up one still kills you.</p>
  <p><b>Zombie rules.</b> Death and revival leave you cursed. Play blind while out. Grave Robber takes a random card. Cards from Feed the Dead stay hidden. After revival you still need a successful draw.</p>
  <p><b>Special cards.</b> A random Clone copies a legal top discard. God Dog lets you choose a legal action or saves you automatically on a blind save. You can’t select it yourself. Armageddon plays normally. Winning God Dog won’t cure you.</p>
  <p><b>Passing cards.</b> Give and contribute at random. You can see a Favor or intercepted card briefly. Passing your own draw to I’ll Take That breaks the curse. Marks, God Dog, face-up Barking Puppies and the Tower stay visible to rivals.</p>
 </details>
 <details className="more"><summary>Expansions and timing</summary>
 {rev&&<p><b>While you’re dead.</b> Keep your hand and any marks. Skip Garbage Collection and Potluck. Grave Robber still takes a card. I’ll Take That expires when either player dies.</p>}
 <p><b>Imploding Puppies.</b> Hide the first one face up. Drawing it face up kills you even with a save.{rev&&' The player who revives you puts it back face up.'}</p>
 <p><b>Streaking Puppy.</b> Hide one Exploding Puppy you draw. A second one still explodes. If you lose Streaking Puppy or discard the hidden bomb, you must defuse or explode. Anyone who steals or receives the bomb from your hand must defuse it instead.{rev&&' You can’t give a bomb through Feed the Dead. If you lose Streaking Puppy while dead and still hold the bomb when revived, you die again immediately.'}</p>
 <p><b>Barking Puppies.</b> A living rival with the other puppy must defuse or explode. If no one has it, yours waits face up outside your hand. You can’t play it again by itself. Whoever plays the other one targets you.</p>
 <p><b>Playing both.</b> If you have both puppies, even with one face up, tap one in your hand and choose a living rival. Your turn continues. A save puts neither puppy in the draw pile. Both go to the discard pile at the end of your turn. A Bark can’t be Noped, Cloned or copied by God Dog.</p>
 {rev&&<p><b>Barking after revival.</b> A hidden puppy stays in your hand. A face-up one stays out but can’t target anyone while you’re dead. If both are face up and both players are alive, either can trigger the pair on their own turn. If the pair killed you, your rescuer hides both cards in the draw pile.</p>}
 <p><b>Tower of Power.</b> A hidden stash absorbs six steals, including Favors, pairs and triples. A revival restores whatever is left. You can’t copy the Tower.</p>
 <p><b>Personal Attack.</b> Take three turns yourself, including this one. Attack again to pass the turns you still owe.</p>
 <p><b>Share the Future.</b> Reorder the next three cards, then the next seat gets a private look. In Zombie mode that includes a dead seat.</p>
 <p><b>Alter the Future NOW.</b> Finish reordering before a queued Shuffle NOW gets its own Nope window. Shuffle, Alter and Feed the Dead can queue on anyone’s turn. You can cancel a queued play.</p>
 <p><b>Raising Heck.</b> Inspect the bottom card. Draw it or put it on top for the next draw. Either way, one turn ends. A card moved to the top keeps its orientation.</p>
 <p><b>I’ll Take That.</b> Pick another living player. They see their next draw and pass it to you, even if it’s a hazard. This bypasses the Tower. Skips, attacks and moving a card to the top with Raising Heck leave the claim in place. It expires if either player dies.</p>
 <p><b>Potluck.</b> Starting with you, each living player places one card on top in play order. No shuffle. God Dog stays out of the pile.</p>
 <p><b>Clone.</b> Copy the top discard on your turn if you can play it. With Special combos on, add Clone to one eligible card for a pair or two matching cards for a triple. If the top discard matches your dog, tap Clone first, then one or two matching dogs. Your dog stays on top. Tap the dog first to put Clone on top instead. The discard never counts toward the set. You can’t copy another Clone or play Clone while dead or off turn, even for NOW cards.</p>
 <p><b>Attacks.</b> Attacks stack. A Skip clears one owed turn. Super Skip clears them all.</p>
 <p><b>Armageddon.</b> God Dog and Devil Dog must both be on the mat, even when using Clone. The challenger deals two cards in secret. The opponent keeps or swaps. God Dog can copy an action or save, never a Nope. In Zombie mode a God Dog save must revive one dead player if possible. Devil Dog requires a save, but does not go in the pile.</p>
 <p>{r?.untimed?'There’s no turn timer in this room. Nope and Clairvoyance still have a time limit.':'After two minutes without a move the table draws or completes the pending choice.'} When everyone is away, the clock stops. Choose Leave with a bot to let others keep playing while you’re gone.</p></details>
 {r&&<details className="more"><summary>Cards in this room</summary><DeckList r={r}/></details>}
 </>
}
