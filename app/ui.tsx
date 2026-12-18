'use client'
import {useState,useEffect,useRef,type CSSProperties as CSS,type ReactNode} from 'react'
import {X,ChevronRight,ChevronLeft,Dices,UsersRound,Plus,ArrowLeft,KeyRound,Trophy,Volume2,VolumeX,BookOpen,Copy,Check,Share2,Link2,Bot,Crown,Eye,PawPrint,Layers3,Play,LogOut,Star,Bone} from 'lucide-react'
import {inks,cardPrint} from './artwork'
import {SlidersHorizontal,Pause,Save,House} from 'lucide-react'
import {saveDays,towerSize,type SavedRoom} from '../game/model'
import {pups,colors,packList,packs,capacity,counts,type View,type Pack,type Key,type Stats,type Command,label,explain} from '../game/model'
export type Act=(c:Command)=>Promise<boolean|undefined>
export const css=(o:Record<string,unknown>)=>o as CSS
export const devices=['Pongo','Biscuit','Rex','Nugget','Boba','Waffles','Bean','Rascal','Blue','Tater','Bolt','Juno','Cookie','Winston','Nacho','Peanut','Coco','Ziggy','Rufus','Wally','Scout','Mochi']
export function Avatar({dog}:{dog:number}){
 return <span className="pup" style={{backgroundPosition:(dog%3)*50+'% '+Math.floor(dog/3)*50+'%'}} role="img" aria-label={pups[dog]}/>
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
export function Header({room,sound,toggle,show}:{room:View|null;sound:boolean;toggle:()=>void;show:(s:string)=>void}){
 const canSave=room&&room.pausedAt==null&&(room.phase!=='play'||room.me===room.host)
 return <header className="nav"><div className="navgroup">{room?<><button className="glass exitButton" onClick={()=>show('exit')} aria-label={canSave?'Save or leave room':'Leave room'}>{canSave?<Save size={19}/>:<LogOut size={19}/>}<span>{canSave?'Save':'Leave'}</span></button>
 <button className="glass roomid" onClick={()=>show('share')} title="Room details"><Link2 size={17}/>{room.code}</button></>:
 <button className="glass" onClick={()=>show('help')}><BookOpen/> How to play</button>}</div>
 <div className="navgroup">
 {room&&<button className="glass" onClick={()=>show('help')} aria-label="How to play"><BookOpen/></button>}
 <button className="glass" onClick={()=>show('stats')} aria-label="My stats"><Trophy/><span className={room?'hideSm':''}> My stats</span></button>
 <button className="glass sound" onClick={toggle} title={sound?'Mute sounds':'Enable sounds'} aria-label={sound?'Mute sounds':'Enable sounds'}>{sound?<Volume2/>:<VolumeX/>}</button>
 </div></header>
}
export function Modal({title,close,children,wide=false}:{title:string;close?:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDivElement>(null)
 useEffect(()=>{const el=ref.current;el?.focus({preventScroll:true});const orig=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=orig}},[])
 return <div className="shade" onMouseDown={e=>{if(e.target===e.currentTarget)close?.()}} onKeyDown={e=>{if(e.key==='Escape')close?.()}}>
  <div role="dialog" aria-modal="true" aria-label={title} className={'paper modal '+(wide?'wide':'')} tabIndex={-1} ref={ref}>
   <div className="modalHead"><h2>{title}</h2>{close&&<button className="circle little" aria-label="Close" onClick={close}><X/></button>}</div>
   {children}
  </div>
 </div>
}
function SavedGames({saved,send,busy}:{saved:SavedRoom[];send:Act;busy:boolean}){
 const row=(s:SavedRoom)=><button className="savedRow" key={s.code} disabled={busy} type="button" onClick={()=>send({action:'rejoin',code:s.code})}>
  <Avatar dog={s.dog}/><span>
    <strong>{s.phase==='lobby'?'Return to lobby':s.phase==='end'?'View results':'Resume game'}</strong>
    <small>{s.code} · {s.phase==='play'?(s.pausedAt!=null?'Paused':'Turn '+s.turn):s.total+(s.total===1?' player':' players')}</small>
  </span><ChevronRight/>
 </button>
 return <div className="savedGames">
  {row(saved[0])}
  {saved.length>1&&<details><summary>Other rooms ({saved.length-1})</summary>
   <div>{saved.slice(1).map(row)}</div></details>}
 </div>
}
export function Landing({send,error,busy,initial,name0,dog0,back,saved,retry}:{send:Act;error:string;busy:boolean;initial:string;name0:string;dog0:number;back:()=>void;saved:SavedRoom[];retry?:()=>void}){
 const [name,setName]=useState(name0),[dog,setDog]=useState(dog0),[join,setJoin]=useState(!!initial),[code,setCode]=useState(initial),[warn,setWarn]=useState('')
 const nameBox=useRef<HTMLInputElement>(null)
 function go(){
  if(!name.trim()){setWarn('Enter a name or roll the dice.');nameBox.current?.focus();return}
  if(join&&code.length!==7){setWarn('Enter the 7-character room code.');return}
  setWarn('');send({action:join?'join':'create',name:name.trim(),dog,code:join?code:undefined})
 }
 return <section className="landing">
  <div className="hero"><h1><img src="/puppies.webp" alt="Exploding Puppies" fetchPriority="high"/></h1>
   <div className="playerRange"><span/><UsersRound size={22}/>2–10 players<span/></div>
  </div>
  <form className="paper entry" onSubmit={e=>{e.preventDefault();go()}}>
   {!join&&saved.length>0&&<SavedGames saved={saved} send={send} busy={busy}/>}
   {!join&&retry&&<button type="button" className="savedRetry" onClick={retry}>Couldn’t load saved rooms. Retry</button>}
   {join&&<button type="button" aria-label="Back" onClick={()=>{setJoin(false);setCode('');setWarn('');back()}} className="circle little goBack"><ArrowLeft/></button>}
   <h2 className="pickTitle">{join?'Join room':'Pick your pup'}</h2>
   <div className="picker">
    <button className="circle" type="button" onClick={()=>setDog((dog+8)%9)} aria-label="Previous pup"><ChevronLeft/></button>
    <div className="portrait" key={dog} style={css({'--tone':colors[dog]})}><Avatar dog={dog}/></div>
    <button className="circle" type="button" onClick={()=>setDog((dog+1)%9)} aria-label="Next pup"><ChevronRight/></button>
   </div>
   <label htmlFor="name">Nickname</label>
   <div className="inbox">
   <input id="name" type="text" autoComplete="off" maxLength={16} placeholder="Enter your name" ref={nameBox} value={name} onChange={e=>{setName(e.target.value);setWarn('')}}/>
   <button className="roll" aria-label="Random nickname" type="button" onClick={()=>{setName(devices[Math.floor(Math.random()*devices.length)]+(Math.floor(Math.random()*90)+10));setWarn('')}}><Dices/></button></div>
   {join&&<><label htmlFor="code">Room code</label><div className="inbox"><input id="code" className="codeInput" autoComplete="off" maxLength={7} placeholder="7 characters" value={code} onChange={e=>{setWarn('');setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}}/></div></>}
   {(warn||error)&&<div role="alert" className="warning">{warn||error}</div>}
   <button className="big gold" disabled={busy} type="submit">{join?<KeyRound/>:<Plus/>}{busy?'Connecting…':join?'Join room':'Create room'}</button>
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
  <small>Return from this browser within {saveDays} days.</small>
 </section>
}
export function ExitOptions({r,busy,send,home,close}:SaveProps&{close:()=>void}){
 const playing=r.phase==='play',paused=r.pausedAt!=null
 const canPause=playing&&!paused&&r.me===r.host
 const canLeave=!paused&&(!playing||r.players.some(q=>q.id!==r.me&&!q.bot&&!q.away))
 return <>
  <p>{paused?'The game will stay paused.':canPause?'Save & exit pauses the game for everyone. Your hand, turn and timers stay where they are.':playing?'The host can pause the game for everyone. If you leave now, a bot plays your hand until you return.':r.phase==='lobby'?'Save & exit keeps your seat and room settings. Leave room gives up your seat.':'Return home to keep the results and your seat for the next round.'}</p>
  <p>Return from this browser on this device. Rooms expire after {saveDays} days of inactivity.</p>
  {(canPause||!playing||paused)&&<button className="big gold" disabled={busy} onClick={canPause?()=>send({action:'pause'}):home}><Save/>{paused?'Back to home':'Save & exit'}</button>}
  {canPause&&canLeave&&<p className="fine">To keep playing without you, let a bot take over. Another player becomes host.</p>}
  {canLeave&&<button className="big plain" disabled={busy} onClick={()=>send({action:'leave'})}>{playing?<><Bot/>Leave with a bot</>:'Leave room'}</button>}
  <button className="big plain" disabled={busy} onClick={close}>Stay</button>
 </>
}
export function Share({r}:{r:View}){
 const [copied,setCopied]=useState(''),[manual,setManual]=useState('')
 const url=typeof location==='undefined'?'':location.origin+'/?room='+r.code
 async function copy(value:string,what:string){
  try{await navigator.clipboard.writeText(value);setCopied(what);setTimeout(()=>setCopied(''),1800)}catch{setManual(value)}
 }
 return <div className="share">
  <div className="tag">Private room code</div>
  <button className="roomCode" onClick={()=>copy(r.code,'code')} title="Copy room code">{r.code}{copied==='code'?<Check/>:<Copy/>}</button>
  <div className="sharebtns"><button className="big mint" onClick={()=>copy(url,'link')}>{copied==='link'?<Check/>:<Link2/>}{copied==='link'?'Link copied':'Copy invite link'}</button>
  {typeof navigator!=='undefined'&&!!navigator.share&&<button className="big plain icon" aria-label="Share invite" onClick={async()=>{try{await navigator.share({title:'Exploding Puppies',text:'Join my room '+r.code,url})}catch{}}}><Share2/></button>}</div>
  {manual&&<input readOnly className="manual" value={manual} onFocus={e=>e.target.select()}/>}
 </div>
}
function Switch({name,hint,on,disabled,click,children}:{name:string;hint:string;on:boolean;disabled:boolean;click:()=>void;children?:ReactNode}){
 return <button className="switch" role="switch" aria-label={name} aria-checked={on} onClick={click} disabled={disabled}>
 {children}<span><strong>{name}</strong><small>{hint}</small></span><i className={on?'on':''}></i></button>
}
export function DeckList({r}:{r:View}){
 const n=Math.max(2,r.players.length)
 const pool=counts(r.packs,n,r.full,r.revive,r.phase!=='lobby'&&!r.balanced,r.curse)
 const keys=Object.keys(pool) as Key[]
 const total=Object.values(pool).reduce((s,q)=>s+q,0)
 const reserve=pool.tower?towerSize:0
 return <><div className="subtitle">{n} players · {total} cards · {total-8*n-reserve} in the draw pile{r.quick?' before the quick cut':''}</div>
 <p>Each pup gets a {label('zombie',r.revive)} plus seven random cards. {r.quick?'Quick mode cuts about a third of the remaining safe cards. ':''}Tap a card to see its effect.</p>
 {!!reserve&&<p>The Tower holds {reserve} separate cards. Its stash stays hidden until someone steals from it.</p>}
 {r.packs.includes('bark')&&!reserve&&<p>Tower of Power enters at four players or with Full deck. Potluck enters at three.</p>}
 <div className="decklist">{keys.map(k=><details key={k}><summary><CardArt k={k}/>{label(k,r.revive)}<b>×{pool[k]}</b></summary><p>{explain(k,r.revive)}</p></details>)}</div>
 {r.packs.includes('good')&&<p>God Dog and Devil Dog start on the duel mat, outside the draw pile.</p>}
 <p className="fine">The base uses the two- or three-player subset, then the full deck at four or five. Larger groups scale from five players, keeping dog matches in sets of four. Expansions scale with the table, with one Imploding Puppy and one Streaking Puppy when enabled.</p></>
}
export function Lobby({r,send,show,busy}:{r:View;send:Act;show:(s:string)=>void;busy:boolean}){
 const host=r.host===r.me, n=r.players.length, limit=capacity(r.packs), locked=!host||busy
 const size=Object.values(counts(r.packs,Math.max(n,2),r.full,r.revive,false,r.curse)).reduce((a,b)=>a+b,0)
 return <section className="lobby">
  <div className="paper roster">
   <Share r={r}/>
   <div className="divider"/>
   <div className="row"><h3>Players <span className="num">{n}/{limit}</span></h3>{host&&n<limit&&<button className="pill" onClick={()=>send({action:'bot'})} disabled={busy}><Bot/> Add bot</button>}</div>
   <div className="playerlist">
   {r.players.map(p=><div className="playerline" key={p.id}>
    <Avatar dog={p.dog}/><strong>{p.name}{p.id===r.me?' (you)':''}</strong>{p.id===r.host?<Crown size={19} fill="#ffcb48"/>:p.bot&&<Bot size={17}/>}
    {p.wins>0&&<span className="wins"><Trophy size={14}/>{p.wins}</span>}
    {host&&p.id!==r.me&&<button className="remove" aria-label={'Remove '+p.name} onClick={()=>send({action:'kick',target:p.id})} disabled={busy}><X size={17}/></button>}
   </div>)}
   </div>
   {n<2&&<p className="waiting">Invite a friend or add a bot to start.</p>}
   {host?<button className="big gold start" onClick={()=>send({action:'start'})} disabled={n<2||busy}><Play fill="currentColor"/>{r.round?'Start next round':'Start game'}</button>:<div className="waiting">Waiting for the host to start…</div>}
   <button className="lobbyPrefs" onClick={()=>show('prefs')}><SlidersHorizontal size={17}/> Nope preferences</button>
  </div>
  <div className="paper rules">
   <div className="row"><h2>Game setup</h2><button className="pill" onClick={()=>show('cards')}><Layers3/>{size} cards</button></div>
   <div className="tag">Zombie Puppies · Base deck</div>
   <Switch name="Zombie rules" hint={r.revive?'Save yourself and revive a dead pup.':'Defuse only. No revivals or dead-player cards.'} on={r.revive} disabled={locked} click={()=>send({action:'revive'})}><CardArt k="zombie"/></Switch>
   <div className="tag">Expansions</div>
   {(['implode','streak','good','bark'] as Pack[]).map(k=><Switch key={k} name={packs[k].name} hint={packs[k].description} on={r.packs.includes(k)} disabled={locked} click={()=>send({action:'pack',pack:k})}><CardArt k={k==='good'?'arm':k}/></Switch>)}
   <Switch name="Curse of the Dog Butt" hint={(n>5?'2 cards':'1 card')+' · Make a rival play blind until a safe draw or save.'} on={!!r.curse} disabled={locked} click={()=>send({action:'curse'})}><CardArt k="curse"/></Switch>
   <details className="more"><summary>More settings</summary>
     <Switch name="Risk meter" hint="Estimate the chance of a dangerous draw." on={r.meter} click={()=>send({action:'meter'})} disabled={locked}/>
     <Switch name="Special combos" hint="Play matching pairs and triples. Defuses are save-only." on={r.combos} click={()=>send({action:'combos'})} disabled={locked}/>
     <Switch name="Quick game"  hint="Cut about a third of the pile before adding hazards." on={r.quick} click={()=>send({action:'quick'})} disabled={locked}/>
     <Switch name="Untimed turns" hint="Take your time. Nope and Clairvoyance still use the response timer." on={!!r.untimed} click={()=>send({action:'untimed'})} disabled={locked}/>
     {n<=3&&<Switch name="Full deck" hint="Use the five-player card pool at a small table." on={r.full} click={()=>send({action:'full'})} disabled={locked}/>}
     <label htmlFor="reaction">Nope response time</label><select id="reaction" disabled={locked} value={r.reaction} onChange={e=>send({action:'reaction',v:e.target.value})}>{[6,10,15,120].map(x=><option key={x} value={x}>{x===120?'2 minutes':x+' seconds'}</option>)}</select>
     <label htmlFor="first">First player</label><select id="first" disabled={locked} value={r.first} onChange={e=>send({action:'first',target:e.target.value})}>{r.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
   </details>
  </div>
 </section>
}
export function CardArt({k}:{k:Key}){
 return <img className="cardArt" alt="" aria-hidden="true" draggable={false} width={308} height={308} src={'/cards/'+k+'.webp'}/>
}
export function Face({k,revive,marked=false}:{k:Key;revive:boolean;marked?:boolean}){
 const {name,heading,badge}=cardPrint(k,revive)
 const hazard=k==='up'||k==='boom'||k==='devil'
 const family=k.startsWith('dog')?'matchPup':hazard?'hazard':'action'
 return <span className={'face '+family} data-card={k} role="img" aria-label={name+(marked?' · marked':'')} style={css({'--inkColor':inks[k]})}>
  <span className={'cardName '+(heading.includes('\n')?'twoLines':'oneLine')}>{heading}</span>
  <span className="picture"><CardArt k={k}/></span>
  {badge&&<span className={'valueBadge '+(badge.length>2?'wordBadge':'')}>{badge}</span>}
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
 <li><strong>Save a game.</strong> The host can tap Save, then Save &amp; exit to pause all turns and timers. Reopen the game in the same browser on this device and tap Resume game. The host taps Resume play when everyone is back. Rooms expire after {saveDays} days of inactivity. Clearing site data removes access to your seat.</li>
 <li><strong>Play or pass.</strong> Tap a teal card to see its effect, then confirm the play. Gold outlines show matches. Tap again to deselect. Draw to end your turn.</li>
 <li><strong>Dodge the blast.</strong> Use a {label('zombie',rev)} and secretly choose where to put the Exploding Puppy back. {rev?'If anyone is dead, you must also revive one of them. While dead you can still use Nope and NOW cards.':'Zombie art stays on Defuses. Anyone who explodes is out for the round.'}</li>
 <li><strong>Make a match.</strong> Pick a dog and a matching card to steal. A Feral Dog can stand in for any matching dog. Special combos allow other matching pairs and let you name a card with three of a kind. You can’t spend a Defuse or Zombie Defuse in a pair or triple, even with Clone. Choose a target before you commit. A combo skips the printed actions.</li>
 <li><strong>React fast.</strong> When someone plays a card, check who they targeted. You have up to {r?.reaction??10} seconds to play Nope or pass. A second Nope cancels the first. Use Nope preferences to pick which plays ask you.</li>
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
 <p><b>Imploding Puppies.</b> Hide the first one face up. The next person to draw it dies immediately.</p>
 <p><b>Streaking Puppies.</b> Hide one Exploding Puppy in your hand. If your Streaking Puppy leaves, you must save yourself. The second bomb still goes off.</p>
 <p><b>Barking Puppies.</b> Play one to catch whoever holds the other. If no living rival has it, it stays in front of you and the other puppy can hit you later. Holding both lets you choose a rival. A bark can’t be Noped, Cloned or copied by God Dog.</p>
 <p><b>Tower of Power.</b> A hidden stash absorbs six steals, including Favors, pairs and triples. A revival restores whatever is left. You can’t copy the Tower.</p>
 <p><b>Personal Attack.</b> Take three turns yourself, including this one. Attack again to pass the turns you still owe.</p>
 <p><b>Share the Future.</b> Reorder the next three cards, then the next seat gets a private look. In Zombie mode that includes a dead seat.</p>
 <p><b>Alter the Future NOW.</b> Play between moves. If another action is underway, your card queues until it finishes. You can cancel while queued.</p>
 <p><b>Raising Heck.</b> Inspect the bottom card. Draw it or put it on top for the next draw. Either way, one turn ends. A card moved to the top keeps its orientation.</p>
 <p><b>I’ll Take That.</b> Pick another living player. They see their next draw and pass it to you, even if it’s a hazard. This bypasses the Tower. Skips, attacks and moving a card to the top with Raising Heck leave the claim in place. It expires if either player dies.</p>
 <p><b>Potluck.</b> Starting with you, each living player places one card on top in play order. No shuffle. God Dog stays out of the pile.</p>
 <p><b>Clone.</b> Copy the top discard on your turn if you can play it. Or select one dog and Clone for a pair. Two matching dogs and Clone make three of a kind with Special combos on. Tap in any order. Clone goes on top. You can’t reuse someone else’s dog, copy another Clone or play Clone while dead or out of turn.</p>
 <p><b>Attacks.</b> Attacks stack. A Skip clears one owed turn. Super Skip clears them all.</p>
 <p><b>Armageddon.</b> God Dog and Devil Dog must both be on the mat, even when using Clone. The challenger deals two cards in secret. The opponent keeps or swaps. God Dog can copy an action or save, never a Nope. Devil Dog requires a save, but does not go in the pile.</p>
 <p>{r?.untimed?'There’s no turn timer in this room. Nope and Clairvoyance still have a time limit.':'After two minutes without a move the table draws or completes the pending choice.'} When everyone is away, the clock stops. Choose Leave with a bot to let others keep playing while you’re gone.</p></details>
 {r&&<details className="more"><summary>Cards in this room</summary><DeckList r={r}/></details>}
 </>
}
