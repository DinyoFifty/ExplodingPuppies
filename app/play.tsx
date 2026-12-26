'use client'
import {bindEditor} from './home-keyboard'
import {depthThumb,sliderEvents} from './input'
import {memo,useContext,useEffect,useEffectEvent,useLayoutEffect,useState,useRef} from 'react'
import {ArrowDown,ArrowUp,ArrowDownToLine,ChevronRight,Clock3,Eye,X,SlidersHorizontal,History,Layers3,Play,Trophy,Skull,RotateCcw,RotateCw,Crown,Bone,PawPrint,Dices,TriangleAlert,Check,ChevronsUpDown} from 'lucide-react'
import {teamOf,won,zombieFaces,plusEffects,revealMs,type Note,requestCards,botsRemaining,canChangeSpeed,botPaces,speedIndex,stepSpeed,type View,type Key,type Prompt,type Item,label,explain,tones,cards,turnMs,stackOrder,targetKind,validTarget,isDefuse} from '../game/model'
import {boostBase,boostedText,canMatch,canQueue,deselect,expanded,matches,modifier,nowBoost,partnerFlags,teamSizes,turnPlayers} from './stack'
import {createPortal} from 'react-dom'
import {useCounter,Header,Avatar,Back,DuelBacks,Face,CardArt,Modal,css,type Act} from './ui'
import {LockKeyhole} from 'lucide-react'
import type {Draft,Steal} from '../game/model'
import type {GameAudio} from './audio'
import {Scoreboard} from './scoreboard'
import {RoundAwards} from './awards'
import {Chain,Flights,landCard} from './effects'
import {GripHorizontal,Search} from 'lucide-react'
import {useHandOrder} from './use-hand-order'
import {ActionButton,Pending} from './pending'
import {speedQueue} from './speed'
import {MovingRows} from './row-motion'
import {bindPlayerScroll,revealHandPrompt} from './room-scroll'
import {cardSearch} from './hand-order'
import {remainingMs} from './transport'
import {ResumeDecision} from './modal'
import {faceArt,spokenCard} from './artwork'
// Both See the Future variants can appear on the discard pile before any card fetch completes.
export const futureArt=import.meta.env?.PROD?import.meta.glob(
 ['../public/cards/see.webp','../public/cards/see5.webp'],{eager:true,query:'?inline',import:'default'}
):{}

export type ReceivedView=View&{receivedAt:number;offset?:number}
type Props={r:ReceivedView;send:Act;busy:boolean}
// A preview can open halfway through a timer. Use the original response time
// for all copies of the same deadline, even on devices with a different clock.
const deadline=(r:ReceivedView,until:number)=>until-(r.offset??r.now-r.receivedAt)
// These timers only paint server deadlines. Recalculate from the clock on
// foregrounding instead of catching up missed ticks in a background tab.
function displayTime(end:number,period:number,paint:(left:number)=>void){
 let timer:number|undefined
 function sync(){
  window.clearTimeout(timer)
  if(document.hidden)return
  const left=remainingMs(end,0)
  paint(left)
  if(left>0)timer=window.setTimeout(sync,Math.ceil(left%period||period))
 }
 sync()
 document.addEventListener('visibilitychange',sync)
 window.addEventListener('pageshow',sync)
 return ()=>{
  window.clearTimeout(timer)
  document.removeEventListener('visibilitychange',sync)
  window.removeEventListener('pageshow',sync)
 }
}
function Clock({r,until}:{r:ReceivedView;until:number}){
 const end=deadline(r,until)
 const [left,set]=useState(()=>Math.ceil(remainingMs(end,0)/1000))
 useEffect(()=>displayTime(end,1000,ms=>set(Math.ceil(ms/1000))),[end])
 return <span className={'clock '+(left<=10?'urgent':'')}><Clock3 size={15}/>{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</span>
}
const Timebar=memo(function Timebar({end}:{end:number}){
 const [duration]=useState(()=>Math.max(1,remainingMs(end,0)))
 const bar=useRef<HTMLElement>(null)
 // The progress indicator can update independently of React and the hand.
 useLayoutEffect(()=>displayTime(end,100,left=>{
  if(bar.current)bar.current.style.transform='scaleX('+Math.min(1,left/duration)+')'
 }),[duration,end])
 return <div className="timebar"><i ref={bar}/></div>
})
export function outFor(r:View,id:string){
 const since=r.players.find(p=>p.id===id)?.outTurn
 if(since==null)return 'Out'
 const turns=Math.max(0,r.turn-since)
 return turns===0?'Just out':'Out for '+turns+' turn'+(turns===1?'':'s')
}
type Player=View['players'][number]
type Team=NonNullable<View['teams']>[number]
const playerName=(r:View,id:string)=>r.me===id?'You':r.players.find(q=>q.id===id)?.name
const teamNumber=(r:View,t:Team)=>r.teams!.findIndex(q=>q.id===t.id)
const teamName=(r:View,t:Team)=>'Team '+String.fromCharCode(65+teamNumber(r,t))
const teamMembers=(r:View,t:Team)=>t.members.map(id=>r.players.find(p=>p.id===id)!)
function nextMember(r:View,t:Team){
 const members=teamMembers(r,t),start=t.members.indexOf(t.activeMember)
 for(let i=1;i<=members.length;i++){
  const p=members[(start+i)%members.length]
  if(p.bot||p.away||p.connected!==false)return p.id
 }
 return t.members[(t.rotationIndex+1)%members.length]
}
const teamColor=(r:View,t:Team)=>css({'--team':['#66e1cf','#ff947d','#ceadff','#83cfff','#c0eb66'][teamNumber(r,t)]})
const countCards=(p:Player)=>p.count+(p.count===1?' card':' cards')
const drawCount=(n=1)=>n>1?'Next '+n+' draws':'Next draw'
function receiver(r:View,id:string){
 const team=teamOf(r,id)
 return team?team.members.includes(r.me)?'your team':teamName(r,team):id===r.me?'you':playerName(r,id)
}
function TeamAvatar({r,p,t,spot=false}:{r:View;p:Player;t:Team;spot?:boolean}){
 return <span className="teamAvatar" data-spot={spot?p.id:undefined}>
  <Avatar dog={p.dog}/>
  {p.id===r.host&&<Crown className="teamHost" aria-label="Host" fill="currentColor"/>}
  {p.id===t.activeMember&&r.phase==='play'&&<Play className="teamControl" aria-label="Controller" fill="currentColor"/>}
 </span>
}
// Move only the marker. Ownership, labels and hit targets change immediately.
// The two anchors share a scrollport, so horizontal scrolling cancels out.
function useHandoff<T extends HTMLElement>(owner:string,selector:string,instant:boolean){
 const scope=useRef<T>(null),last=useRef<HTMLElement|null>(null)
 useLayoutEffect(()=>{
  const root=scope.current
  const marker=root?.querySelector<HTMLElement|SVGSVGElement>(selector)
  const from=last.current,to=last.current=marker?.parentElement??null
  if(instant||!root||!marker?.animate||!from||!to||from===to||!root.contains(from)||
     document.hidden||root.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const a=from.getBoundingClientRect(),b=to.getBoundingClientRect()
  const distance=a.left-b.left+(a.width-b.width)/2
  if(!distance)return
  const move=marker.animate([{translate:distance+'px 0'},{translate:'0 0'}],
   {duration:190,easing:'cubic-bezier(.2,.76,.28,1)'})
  return ()=>move.cancel()
 },[owner,selector,instant])
 return scope
}
function TeamChip({r,t,p,open,instant}:{r:View;t:Team;p:Player;open:()=>void;instant:boolean}){
 const chip=useHandoff<HTMLButtonElement>(t.activeMember,'.teamControl',instant)
 return <button ref={chip} aria-current={p.id===r.active||undefined} className={'playerchip teamChip '+(p.id===r.active?'active ':'')+(p.dead?'dead':'')} style={teamColor(r,t)} onClick={open}>
  {p.id===r.active&&<i className="turnMarker" aria-hidden="true"/>}
  <span className="teamSummary"><b>{teamName(r,t)}</b>
   <small>{p.dead?<><Skull size={13}/> Out</>:<><Layers3 size={13}/>{countCards(p)}</>}</small>
   <small>{!!p.tower&&<><CardArt k="tower"/>{p.tower}</>}{p.cursed&&<CardArt k="curse"/>}{p.god&&<Back kind="god"/>}
    {!!p.hipBat&&<CardArt k="hipBat"/>}{p.claim&&<CardArt k="take"/>}{(p.barking||p.barkVictim)&&<CardArt k="bark"/>}
    {!!p.marks.length&&<Eye size={12}/>}</small>
  </span>
  {teamMembers(r,t).map(q=><span key={q.id} className="teammate" title={q.name}>
    <TeamAvatar r={r} p={q} t={t} spot/><strong>{playerName(r,q.id)}</strong>
  </span>)}
 </button>
}
function SharedPowers({r,p}:{r:View;p:Player}){
 return <>
  {p.god&&<small className="historyRow"><Back kind="god"/>God Dog</small>}
  {p.cursed&&<small className="historyRow"><CardArt k="curse"/>Cursed · Hand face down</small>}
  {!!p.tower&&<small className="historyRow"><CardArt k="tower"/>Tower of Power · {p.tower} left{p.dead?' · Inactive':''}</small>}
  {!!p.hipBat&&<small className="historyRow"><CardArt k="hipBat"/>Hip Bat · {p.hipBat} sequences left</small>}
  {p.claim&&<small className="historyRow"><CardArt k="take"/>{(p.claim.remaining??1)>2?drawCount(p.claim.remaining)+' go':p.claim.remaining===2?'Next two draws go':'Next draw goes'} to {receiver(r,p.claim.by)}</small>}
  {p.barking&&<small className="historyRow"><CardArt k="bark"/>Barking Puppy face up{p.dead?' · Inactive':''}</small>}
  {p.barkVictim&&<small className="historyRow"><CardArt k="bark"/>Both puppies return on revival</small>}
  {p.marks.map((k,i)=><small className="historyRow" key={i}><CardArt k={k}/>Marked · {label(k,zombieFaces(r))}</small>)}
 </>
}
export function TeamRoster({r}:{r:View}){
 return turnPlayers(r).map(p=>{
  const t=teamOf(r,p.id)
  if(!t&&!r.teams?.length)return <div className="playerline" key={p.id}><Avatar dog={p.dog}/><div><strong>{p.name}{p.id===r.me?' (you)':''}</strong><small>{p.dead?outFor(r,p.id)+' · ':''}{p.count} cards · {p.wins} wins</small>
   <SharedPowers p={p} r={r}/></div></div>
  return <section key={t?.id??p.id} className="teamRoster" style={t?teamColor(r,t):undefined}>
   <div><strong>{t?teamName(r,t)+' · Shared hand':'Solo'}</strong> · {countCards(p)}{p.dead?' · '+outFor(r,p.id):p.id===r.active?' · '+r.debt+' turn'+(r.debt===1?'':'s')+' left':''}</div>
   <SharedPowers p={p} r={r}/>
   {(t?teamMembers(r,t):[p]).map((q,i)=><div className="playerline" key={q.id}>
    {t?<><b>{i+1}</b><TeamAvatar r={r} p={q} t={t}/></>:<><Avatar dog={q.dog}/>{r.host===q.id&&<Crown aria-label="Host" size={16}/>}</>}
    <div><strong>{q.name}{q.id===r.me?' (you)':''}</strong>
     <small>{q.wins} wins{q.bot||q.away?' · Bot':q.connected===false?' · Away':''}</small>
    </div>
    {t&&r.phase==='play'&&<b>{q.id===t.activeMember?'Controls':q.id===nextMember(r,t)?'Next':''}</b>}
   </div>)}
  </section>
 })
}
function TurnStrip({r}:{r:View}){
 const players=turnPlayers(r)
 const start=players.findIndex(p=>p.id===r.active)
 const n=players.length
 if(start<0)return null
 const active=players[start]
 const next=Array.from({length:n-1},(_,i)=>players[(start+(i+1)*r.direction+n)%n]).find(p=>!p.dead)
 const name=(p:typeof active)=>{
  const t=teamOf(r,p.id)
  return t?teamName(r,t)+' · '+playerName(r,p.id):playerName(r,p.id)
 }
 const repeat=r.debt>1&&!active.dead
 return <div className="turnStrip">
  <span>Now <strong>{name(active)}</strong></span>
  {next&&<span>Next <strong>{name(next)}</strong></span>}
  {(r.attacked||repeat)&&<small>Attack chain · {r.debt} turn{r.debt===1?'':'s'} left, including this one</small>}
 </div>
}
function PlayerLabel({r,id,who,dog,tower}:{r:View;id:string;who:string;dog:number;tower?:boolean}){
 const team=teamOf(r,id)
 const p=r.players.find(q=>q.id===(team?.activeMember??id))
 const name=team?teamName(r,team)+' · '+who:who
 return <>{team&&p?<span style={teamColor(r,team)}><TeamAvatar r={r} t={team} p={p}/></span>:<Avatar dog={dog}/>}<span className="playerLabel"><strong title={name}>{name}</strong>
  {team&&<small className="targetMembers">With {teamMembers(r,team).filter(q=>q!==p).map(q=>q.name).join(' · ')}</small>}
  {p&&<small>{p.dead?outFor(r,p.id):tower&&p.tower?'Tower · '+p.tower+' cards':countCards(p)}</small>}
  {p?.god&&<small className="godHeld"><Back kind="god"/>God Dog</small>}
 </span></>
}
type Targets={r:View;title:string;players:View['players'];chosen?:string;tower?:boolean;pick:(id:string)=>void}
function TargetPicker({r,title,players,chosen,tower,pick}:Targets){
 const [open,setOpen]=useState(false)
 const sending=useContext(Pending)
 const selected=players.find(p=>p.id===chosen)
 const name=(p:typeof players[number])=>p.id===r.me?'You':p.name
 return <>
  <button className="chooseTarget" disabled={!!r.prompt||!!sending} aria-haspopup="dialog" title={title} onClick={()=>setOpen(true)}>
   {selected?<PlayerLabel r={r} id={selected.id} who={name(selected)} dog={selected.dog} tower={tower}/>:<span>{title}</span>}<ChevronRight size={18}/>
  </button>
  {open&&!r.prompt&&createPortal(<Modal title={title} wide close={()=>setOpen(false)}>
   <TurnStrip r={r}/>
   <div className="options targets">{players.map(p=><button className="option" key={p.id}
    aria-pressed={p===selected} onClick={()=>{pick(p.id);setOpen(false)}}>
    <PlayerLabel r={r} id={p.id} who={name(p)} dog={p.dog} tower={tower}/>
   </button>)}</div>
  </Modal>,document.querySelector('main')??document.body)}
 </>
}
// Only the server's public option can identify a slot. Never infer it from
// a hand index, display text, manual sort order or the dealer's choices.
function PickerSlot({option,kind,busy,choose}:{option:Prompt['options'][number];kind:string;busy:boolean;choose:(v:string)=>void}){
 const card=kind==='steal'?option.card:undefined
 const back=kind==='duel'?'duel':card==='god'||card==='devil'?card:'deck'
 const marked=!!card&&back==='deck'
 return <ActionButton action="choose" choice={option.v} className="option pickerSlot" data-back={back} disabled={busy} onClick={()=>choose(option.v)}>
  <Back kind={back}/>
  {marked&&<CardArt k={card}/>}
  <span className="slotLabel">{marked&&<small><Eye aria-hidden="true"/>Marked</small>}{option.label}</span>
  {back==='god'&&<Crown aria-hidden="true"/>}
 </ActionButton>
}
// Keep only the newest unsent gesture. A revision comes from the server,
// never from a slider event. Read-only viewers render the snapshot directly.
function useDecisionEdit(r:View,m:Prompt,send:Act,busy:boolean){
 const [edit,setEdit]=useState<Pick<Draft,'order'|'v'>>()
 const [sending,setSending]=useState(false)
 const last=useRef(0)
 const draft=m.draft
 const dirty=!!draft&&!!edit&&(edit.order?.join()!==draft.order?.join()||edit.v!==draft.v)
 useEffect(()=>{
  if(!draft||!dirty||sending||busy||m.readOnly)return
  const timer=setTimeout(()=>{
   last.current=performance.now()
   setSending(true)
   void send({action:'preview',step:r.step,match:r.match,revision:draft.revision,...edit}).then(ok=>{
    setEdit(latest=>ok&&latest!==edit?latest:undefined)
    setSending(false)
   })
  },Math.max(0,last.current+100-performance.now()))
  return ()=>clearTimeout(timer)
 },[busy,dirty,draft,edit,m.readOnly,r.match,r.step,send,sending])
 const local=m.readOnly?undefined:edit
 const value=local?.v??draft?.v??''
 return {order:local?.order??draft?.order??m.cards?.map((_,i)=>i)??[],depth:Number(value),
  picked:m.select&&value?value.split(','):[],setOrder:(order:number[])=>setEdit({order}),
  setPos:(pos:number)=>setEdit({v:String(pos)}),setPicked:(picks:string[])=>setEdit({v:picks.join(',')}),
  syncing:sending||dirty}
}
function Watching({r,m}:{r:View;m:Prompt}){
 // A claim keeps focus on the saver. The intercepting team decides separately.
 const id=m.kind==='claim'?teamOf(r,r.me)?.activeMember:r.focus
 return <strong role="status">Watching {id&&playerName(r,id)||'your teammate'} decide</strong>
}
function Decision({r,send,busy,m,hand,cardMotion}:Props&{m:Prompt;hand:number[];cardMotion:boolean}){
 const [minimized,minimize]=useState(false)
 const {order,depth,picked,setOrder,setPos,setPicked,syncing}=useDecisionEdit(r,m,send,busy)
 const pos=Number.isSafeInteger(depth)?Math.min(r.pile,Math.max(0,depth)):0
 const paused=m.kind==='watch'&&!!r.pausedWatch
 const nope=paused&&r.prompt?.kind==='block'?<ReactionTray r={r} send={send} busy={busy}/>:null
 const locked=busy||!!m.readOnly||paused
 // A suspended prompt can share a choice value with the active reaction.
 // Multi-select rows are local toggles. Only their footer submits a choice.
 const pending=useContext(Pending)
 const submitting=!paused&&!m.readOnly&&!m.select&&pending?.action==='choose'&&pending.window===m.until
  &&(pending.step===undefined||pending.step===r.step)
 const [query,search]=useState('')
 const asking=m.kind==='request',recover=m.kind==='recover'
 const term=cardSearch(query)
 const options=asking?requestCards(r,m.options).filter(o=>!term||cardSearch(o.label).includes(term)):
   recover?m.options.filter(o=>!term||cardSearch(o.label).includes(term)):
   (m.kind==='give'||m.kind==='batDiscard')&&hand.length?m.options.slice().sort((a,b)=>hand.indexOf(+a.v)-hand.indexOf(+b.v)):m.options
 const insert=m.kind==='insert',sort=m.kind==='order',reaction=m.kind==='block'||m.kind==='watch'||m.kind==='claim'
 // Position 1 is the slider default. Only a saved draft represents a real selection.
 const awaitingPlacement=insert&&!!m.previewUntil&&!m.draft?.revision
 const barUntil=reaction?m.until:m.previewUntil
 const choose=(v:string)=>!locked&&!syncing&&send({action:'choose',step:r.step,v,order,window:m.until,windowId:m.windowId,revision:m.draft?.revision})
 function pickOption(o:Prompt['options'][number]){
  if(!m.select)return choose(o.v)
  const count=picked.filter(x=>x===o.v).length
  if(count&&(count===(o.quantity??1)||picked.length===m.select))setPicked(picked.filter(x=>x!==o.v))
  else if(picked.length<m.select)setPicked([...picked,o.v])
 }
 function move(i:number,d:number){const x=order.slice();[x[i],x[i+d]]=[x[i+d],x[i]];setOrder(x)}
 // Use original indices as identities, including when two cards look alike.
 // Measure only on a changed order, never on timer ticks or scroll events.
 const list=useRef<HTMLDivElement>(null)
 const positions=useRef(new Map<Element,number>())
 const sequence=sort?order.join():''
 useLayoutEffect(()=>{
  const root=list.current
  const before=positions.current
  const after=positions.current=new Map<Element,number>()
  if(!cardMotion||!root||!sequence||minimized||document.hidden||!root.animate)return
  for(const row of root.children)after.set(row,(row as HTMLElement).offsetTop)
  const swaps:Animation[]=[]
  for(const [row,top] of after){
   const old=before.get(row)
   if(old!==undefined&&old!==top)swaps.push(row.animate([{transform:'translateY('+(old-top)+'px)'},{transform:'translateY(0)'}],
    {duration:145,easing:'cubic-bezier(.2,.7,.3,1)'}))
  }
  return ()=>swaps.forEach(a=>a.cancel())
 },[sequence,minimized,cardMotion])
 const targets=m.kind==='revive'||m.kind==='target'
 if(minimized){
  if(nope)return nope
  if(!reaction&&(r.prompt?.kind==='block'||r.prompt?.kind==='watch'))return null
  return <ResumeDecision title={m.title} resume={()=>minimize(false)}/>
 }
 return <Modal title={m.title} priority={reaction?3:2} tableSheet={reaction||m.kind==='dig'} dock={nope} close={()=>minimize(true)} wide={targets||m.options.length>4}>
  <div className="decision">
  <TurnStrip r={r}/>
  {m.readOnly?<Watching r={r} m={m}/>:
   teamOf(r,r.me)&&r.focus===r.me&&!reaction&&<strong role="status">You decide for your team</strong>}
  <div className="row intro"><p>{awaitingPlacement?'You’ll see the position once your teammate places the card.':m.desc}</p>{paused?<span className="clock" role="status">Paused</span>:!m.previewUntil&&(!r.untimed||reaction)&&<Clock r={r} until={m.until}/>}</div>
  {paused?<div className="timebar"/>:barUntil!=null&&<Timebar key={barUntil} end={deadline(r,barUntil)}/>}
  {m.kind==='deal'?<DuelBacks/>:m.cards&&!sort&&m.kind!=='peek'&&<div className="facepair">{m.cards.map((k,i)=><Face key={i} k={k} revive={zombieFaces(r)} offset={i}/>)}</div>}
  {(sort||m.kind==='peek')&&<div ref={list} className={m.previewUntil?'order botPreview':'order'}>{order.map((o,i)=>{
   const k=m.cards![o]
   return <div key={o} className="orderline" style={css({'--tone':tones[cards[k].tone]})}><b>{i+1}</b><CardArt k={k} offset={m.cards!.slice(0,o).filter(c=>c==='boom').length}/><strong>{label(k,zombieFaces(r))}{r.revealed?.some(x=>x.at===o)&&<small> · Face up</small>}</strong>
   {sort&&!m.readOnly&&<div className="move"><button data-repeat="" aria-label={'Move card '+(i+1)+' up'} disabled={!i||busy} onClick={()=>move(i,-1)}><ArrowUp/></button><button data-repeat="" aria-label={'Move card '+(i+1)+' down'} disabled={i===order.length-1||busy} onClick={()=>move(i,1)}><ArrowDown/></button></div>}</div>
  })}</div>}
  {insert&&!awaitingPlacement&&<div className="insertion">
    <label htmlFor="depth">Position {pos+1} of {r.pile+1}{pos===0?' · Next draw':pos===r.pile?' · Bottom':''}</label>
    <input id="depth" type="range" style={css({'--thumb':depthThumb+'px','--fill':(r.pile?pos/r.pile*100:0)+'%'})} min={0} max={r.pile} value={pos} disabled={locked}
     {...sliderEvents(setPos,depthThumb)}
     aria-label="Deck position" aria-valuetext={(pos+1)+' of '+(r.pile+1)+(pos===0?', next draw':pos===r.pile?', bottom':'')}/>
    {!m.readOnly&&<div className="row"><button className="pill" data-current={pos===0||undefined} disabled={busy} onClick={()=>setPos(0)}>Top</button>
    <button data-repeat="" className="pill" disabled={busy} onClick={()=>setPos(Math.floor(Math.random()*(r.pile+1)))}><Dices/> Random</button>
    <button className="pill" data-current={pos===r.pile||undefined} disabled={busy} onClick={()=>setPos(r.pile)}>Bottom</button></div>}
   </div>}
  {(sort||insert)&&!m.readOnly&&<div className="decisionFooter"><ActionButton action="choose" pendingLabel={sort?"Confirming…":"Placing…"} className="big gold" disabled={busy||syncing} onClick={()=>choose(insert?String(pos):'ok')}><Check/>{sort?'Confirm order':'Place card'}</ActionButton></div>}
  {(asking||recover)&&<div className="findCard"><Search size={19}/><input type="search" ref={bindEditor} aria-label="Search cards" placeholder="Search cards" value={query} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={e=>search(e.target.value)}/></div>}
  {(asking||recover)&&!options.length&&<p role="status">No matching cards.</p>}
  <div className={'options '+(targets?'targets':options.length>4?'many':'')+(recover?' recoveryOptions':'')}>
  <Pending.Provider value={submitting?pending:null}>
  {!(m.previewUntil&&m.kind==='peek')&&options.map((o,i)=>m.kind==='steal'||m.kind==='duel'?
   <PickerSlot key={o.v} option={o} kind={m.kind} busy={locked} choose={choose}/>:
   <ActionButton action="choose" choice={o.v} data-repeat={m.select?"":undefined} key={o.v} data-cue={o.v==='pass'?'pass':undefined} aria-label={o.dog===undefined?o.label+(o.quantity?' · '+o.quantity+' available':''):undefined}
    aria-pressed={m.select?picked.includes(o.v):undefined} disabled={locked||!!m.select&&picked.length>=m.select&&!picked.includes(o.v)} onClick={()=>pickOption(o)} className={'option '+(o.v==='die'?'die':!paused&&i===0&&m.options.length<=2?'gold':'')}>
   {o.dog!==undefined?<PlayerLabel r={r} id={o.v} who={o.label} dog={o.dog}/>:<>{o.card&&<CardArt k={o.card}/>}<span>{o.label}{o.quantity&&<small> ×{o.quantity}</small>}</span>{picked.includes(o.v)&&<b>✓{picked.filter(x=>x===o.v).length}</b>}</>}
  </ActionButton>)}
  </Pending.Provider>
  </div>
  {m.select&&!m.readOnly&&<div className="decisionFooter selectCards">
    <button data-repeat="" className="pill" disabled={busy||!picked.length} onClick={()=>setPicked(picked.slice(0,-1))}>Undo</button>
    <ActionButton action="choose" pendingLabel={recover?"Recovering…":"Giving…"} className="big gold" disabled={busy||syncing||picked.length!==m.select} onClick={()=>choose(picked.join(','))}>
     <Check/>{recover?'Recover':'Give'} {picked.length} / {m.select}
    </ActionButton>
  </div>}
  </div>
 </Modal>
}
function cloneHint(r:View){
 const top=r.top
 if(r.players.find(p=>p.id===r.me)?.dead)return 'You can’t play Clone while dead.'
 if(top==='takeOver')return 'Wait for another player’s Defuse. You can copy the takeover in that window.'
 if(r.active!==r.me)return 'Wait for your turn, even for a NOW card.'
 if(!top)return 'There’s no discard to copy yet.'
 if(top==='clone')return 'You can’t copy another Clone.'
 if(top==='take')return 'Every living rival’s next draw is already claimed.'
 if(top==='bark'||top==='tower'||top==='twins'||top==='plusPlus')return 'You can’t copy '+label(top,zombieFaces(r))+'.'
 if(top==='arm'&&!r.godFree)return 'Armageddon needs God Dog back on the mat.'
 if(['haunt','feed','grave'].includes(top)&&!r.players.some(p=>p.dead))return label(top,zombieFaces(r))+' needs a dead player.'
 if(!r.combos&&(top.startsWith('dog')||top==='feral'))return 'Clone needs Special combos to complete a match.'
 if(top.startsWith('dog')&&r.hand.some(c=>c.k===top))return 'Select a matching '+label(top,zombieFaces(r))+' to put it on top of Clone.'
 if(top.startsWith('dog')||top==='feral')return 'You need a matching card in your hand.'
 if(isDefuse(top))return 'If you explode on your turn, you can copy this save while it’s on top.'
 if(top==='nope')return 'You can copy a Nope only when prompted on your turn.'
 return 'You can’t play '+label(top,zombieFaces(r))+' right now.'
}
function cardDescription(r:View,k:Key){
 return explain(k,k==='now'?r.revive:zombieFaces(r),r.deckVersion??12)
}
function NowButton({r,send,busy,cardId,fixed,preset,done}:Props&{cardId:string;fixed?:string[];preset?:string;done:()=>void}){
 const [aim,setAim]=useState('')
 const [picked,setPicked]=useState<string[]>(preset?[preset]:[])
 const queued=r.queuedShuffle===cardId
 const slot=r.hand.findIndex(c=>c.id===cardId)
 const k=r.hand[slot].k
 const boosts=fixed??picked
 const fields=nowBoost(r,slot,boosts)
 const options=!queued&&!fixed&&plusEffects[k]?r.hand.filter(c=>c.id&&modifier(r,c.k)):[]
 const sources=expanded(r)?options:preset?[]:options.slice(0,1)
 const recipients=k==='feed'?turnPlayers(r).filter(p=>p.dead):[]
 const target=recipients.length===1?recipients[0].id:recipients.find(p=>p.id===aim)?.id
 const action=queued?'cancelNow':k==='feed'?'feedNow':k==='alterNow'?'alterNow':'shuffleNow'
 async function confirm(){
   if(!queued&&!fields)return
   const ok=await send({action,match:r.match,cardId,...(!queued&&{...fields,target})})
   if(ok)done()
 }
 return <>
  {sources.map((card,i)=>{
    const id=card.id!,on=picked.includes(id)
    const next=on?picked.filter(x=>x!==id):[...picked,id]
    const suffix=card.k==='plusPlus'&&sources.filter(s=>s.k===card.k).length>1?' '+sources.slice(0,i+1).filter(s=>s.k===card.k).length:''
    return <button data-repeat="" key={id} className="pill plusChoice" aria-pressed={on}
     disabled={busy||!!r.queuedShuffle||!on&&!nowBoost(r,slot,next)} onClick={()=>setPicked(next)}>
     <CardArt k={card.k}/>{on?'Remove':'Add'} {label(card.k,zombieFaces(r))}{suffix}
    </button>
  })}
  {!!boosts.length&&!queued&&(fields?!fixed&&<small>{boostedText(k,boosts.length)}</small>:<>
   <small>A boost is no longer available.</small>
   {!fixed&&<button className="pill" disabled={busy} onClick={()=>setPicked([])}>Clear boosts</button>}
  </>)}
  {k==='feed'&&!queued&&<TargetPicker r={r} title="Choose a dead player" players={recipients} chosen={target} pick={setAim}/>}
  <ActionButton action={action} cardId={cardId} pendingLabel={queued?"Cancelling…":"Submitting…"} className={'big '+(queued?'plain':'gold')} disabled={busy||!queued&&(!fields||!!r.queuedShuffle||k==='feed'&&!target)} onClick={confirm}>
   {queued?<X/>:<Play fill="currentColor"/>}{queued?(k==='now'?'Cancel queued shuffle':'Cancel queued play'):r.queuedShuffle?'A NOW card is queued':'Play '+(boosts.length>1?boosts.length+1+' cards · ':boosts.length?'both · ':'')+label(k,zombieFaces(r))}
  </ActionButton>
 </>
}
function LiveDiscard({r}:{r:View}){
 const remaining=useCounter(r.debt,r.botTier===3)
 return <div className="liveDiscard" aria-live="polite">
  {r.top&&<CardArt k={r.top}/>}<span>Top now · {r.top?label(r.top,zombieFaces(r)):'Empty'}</span>
  {r.attacked&&r.chain?.length?<strong>{remaining} left</strong>:null}
 </div>
}
function CardPreview({r,send,busy,card,close}:Props&{card:Item;close:()=>void}){
 const {k,id}=card
 const held=id&&r.hand.some(c=>c.id===id&&c.k===k)
 const quickPlay=canQueue(r,k)&&held
 const m=r.prompt&&['block','watch','claim'].includes(r.prompt.kind)?r.prompt:null,end=m?.passAt||m?.until
 const response=useRef<HTMLDivElement>(null)
 // A stacked NOW preview can push the timed choices below the fold.
 // Scroll only this sheet, once per window, leaving the board in place.
 useLayoutEffect(()=>{
  const sheet=response.current?.closest<HTMLElement>('.modal')
  if(sheet)sheet.scrollTop=sheet.scrollHeight
 },[m?.kind,m?.until])
 return <Modal title={label(k,zombieFaces(r))} close={close} tableSheet>
   <div className="readingCard">
     <div className="facepair"><Face k={k} revive={zombieFaces(r)}/></div>
     <p>{cardDescription(r,k)}</p>
     {quickPlay&&id&&<>
       <NowButton r={r} send={send} busy={busy} cardId={id} done={close}/>
       <small>If a move is in progress, your card plays right after it. Others can still Nope it.</small>
     </>}
     {held&&modifier(r,k)&&r.hand.filter(c=>c.id&&plusEffects[c.k]&&canQueue(r,c.k)).map(c=>
       <NowButton key={c.id} r={r} send={send} busy={busy} cardId={c.id!} preset={id} done={close}/>)}
     {held&&k==='clone'&&<LiveDiscard r={r}/>}
     {held&&k==='clone'&&(r.active!==r.me||r.players.find(p=>p.id===r.me)?.dead)&&<small>{cloneHint(r)}</small>}
     {held&&k==='feed'&&!quickPlay&&<small>Feed the Dead requires a dead player and Zombie rules.</small>}
     {!held&&<small>This card has left your hand.</small>}
     {m&&end?<div className="readingResponse" ref={expanded(r)?response:null}>
       <div className="row"><strong>{m.title}</strong><Clock r={r} until={end}/></div>
       <p>{m.desc}</p>
       {m.readOnly?<Watching r={r} m={m}/>:<div className="reactChoices">{m.options.map(o=><ActionButton action="choose" choice={o.v} key={o.v} data-cue={o.v==='pass'?'pass':undefined} className={'pill '+(o.card?'gold':'')} disabled={busy} onClick={()=>send({action:'choose',v:o.v,window:m.until,windowId:m.windowId})}>
         {o.card&&<CardArt k={o.card}/>}{o.label}
       </ActionButton>)}</div>}
     </div>:r.me===r.active&&!r.waiting&&<div className="readingResponse row"><strong>Your turn</strong>{!r.untimed&&<Clock r={r} until={r.time+turnMs}/>}</div>}
   </div>
 </Modal>
}
function twinsReason(r:View,size:number,boosted:boolean){
 const live=turnPlayers(r).filter(p=>!p.dead)
 const solos=live.filter(p=>!teamOf(r,p.id))
 if(solos.length<2)return 'No other living solo player.'
 if(boosted&&live.length<=3)return 'Boosts need four living players or teams.'
 if(solos.length<size)return 'Needs '+size+' living solo players.'
 if(live.length<=size)return 'One opponent must remain.'
 return 'The draw pile must keep enough hazards.'
}
function boostSources(boosts:number,god:boolean){
 const physical=boosts-Number(god)
 return [physical>0&&(physical===1?'Plus Plus':'2× Plus Plus'),god&&'God Dog returns to the mat'].filter(Boolean).join(' · ')
}
function PlaySelection({r,sel,send,busy,clear,peek,tips}:Props&{tips:boolean;sel:number[];clear:()=>void;peek:(card:Item)=>void}){
 const [as,setAs]=useState<Key|''>(''),[aim,setAim]=useState('')
 const [pair,setPair]=useState(false),[size,setSize]=useState<number>()
 const slot=sel[0],k=r.hand[slot].k, multi=sel.length>1&&k!=='bark'
 const base=multi?boostBase(r,sel):undefined
 const combo=multi&&canMatch(r,sel)
 const boosted=combo&&pair?undefined:base
 const boosts=boosted?sel.length-1:0
 const order=stackOrder(r.hand,sel,r.top,!!boosted&&!!r.godBoost)
 const stack=order.map(i=>r.hand[i].k)
 const godBoost=!!boosted&&stack.includes('god')
 const sizes=boosted==='twins'?teamSizes(r,boosts):[]
 const teamSize=size??Math.max(0,...sizes)
 const options=boosted==='twins'?Array.from({length:boosts+1},(_,i)=>i+2):[]
 const unavailable=options.find(n=>!sizes.includes(n))
 const incomplete=multi&&!boosted&&!combo
 const twinsPair=combo&&stack.includes('twins')
 const plusPair=combo&&stack.includes('plusPlus')
 const chaining=multi&&stack[0]==='clone'
 const copying=!twinsPair&&!plusPair&&stack.includes('clone')
 const copy=multi&&!chaining?stack[stack.length-2]:r.top
 const effect=boosted??(k==='clone'?r.top||undefined:k==='god'?as||undefined:k)
 const me=r.players.find(p=>p.id===r.me)!
 const nowCard=r.hand[boosted?order[order.length-1]:slot]
 const quickPlay=canQueue(r,nowCard.k)&&(!multi||!!boosted)&&!!nowCard.id
 const playable=multi?!incomplete:effect==='twins'?k==='twins'&&r.legal[slot]:r.legal[slot]||quickPlay
 const discardTwins=k==='twins'&&!multi&&r.twinsDiscard
 const pairBark=k==='bark'&&(me.barking||sel.length===2)
 const kind=playable&&!quickPlay?(pairBark?'bark':targetKind(effect,boosted?1:sel.length)):undefined
 const targets=kind?turnPlayers(r).filter(q=>validTarget(kind,r.me,q,q.count)):[]
 const chosen=targets.length===1?targets[0].id:targets.find(p=>p.id===aim)?.id
 const partners=matches(r,sel)
 const dangerous=multi&&(stack.includes('boom')||(stack.includes('streak')&&r.hand.some(c=>c.k==='boom')))
 const plusHint=k==='plusPlus'&&!multi&&partners.some(i=>canMatch(r,[slot,i]))
   ?partners.some(i=>boostBase(r,[slot,i]))?'Pick a match to steal or a card to boost.':'Pick a highlighted match to steal.'
   :partners.length?'Tap a highlighted card to enhance it.':'No compatible card available.'
 const hint=k==='twins'&&r.active===r.me?twinsReason(r,2,false):k==='archaeology'?'There are no eligible discards.':k==='plusPlus'?plusHint:k==='takeOver'?'You’ll get a prompt after another player defuses.':k==='clone'?cloneHint(r):isDefuse(k)?'Save only. You’ll be prompted if you explode. This card can’t be used in a match.':k==='watch'||k==='nope'?'You’ll get a prompt when you can react.':k==='streak'||k==='boom'?'Keep this card in your hand.':r.active!==r.me?'Wait for your turn.':k.startsWith('dog')||k==='feral'?partners.length?'Pick a highlighted match.':'No match in your hand right now.':k==='curse'?'No uncursed rival is available.':k==='arm'&&!r.godFree?'God Dog must return to the mat first.':k==='take'?'All living rivals already have a claim.':k==='grave'||k==='feed'||k==='haunt'?'At least one player must be dead.':'You can’t play this on its own right now.'
 const heading=incomplete?'Choose a card':boosted?(boosts===1&&!godBoost?'Plus Plus + '+label(boosted,zombieFaces(r)):label(boosted,zombieFaces(r))+' +'+boosts):pairBark?'Barking Puppies':sel.length===2?'Two of a Kind':sel.length===3?'Three of a Kind':label(k,zombieFaces(r))
 const action=discardTwins?'Discard Twins':boosted==='twins'?(teamSize<boosts+2?'Spend all '+sel.length+' cards':'Choose teammates'):boosts>1?'Play '+sel.length+' cards':boosted?'Play both':pairBark?'Play both puppies':sel.length===2?'Steal a card':sel.length===3?'Ask for a card':k==='clone'&&r.top?'Copy '+label(r.top,zombieFaces(r)):'Play card'
 const targetLabel=kind==='curse'?'Choose a rival to curse':kind==='feed'?'Choose a dead player':kind==='take'?'Whose next draw?':kind==='arm'?'Choose a rival':kind==='self'?'Who takes the attack?':'Choose a player'
 const description=incomplete?'Tap a highlighted card to boost it.':
   twinsPair?'Pick a slot from a rival’s hand. No team forms.':
   plusPair&&partners.length?'Steal a card or keep adding cards to boost a play.':
   boosted==='twins'?'Choose '+(teamSize-1)+(teamSize===2?' teammate. Remove 1 Exploding Puppy.':' teammates. Remove '+(teamSize-1)+' Exploding Puppy cards.')+' Keep up to one Defuse. Spend all '+sel.length+' cards, even if Noped.':
   discardTwins?'Discard Twins and keep your turn.':boosted?boostedText(boosted,boosts):pairBark?(me.barking?'This pairs with your face-up puppy. ':'')+'Choose a rival. They must defuse or explode. You keep your turn.':multi?(sel.length===3?'Ask for one card by name.':'Pick a slot from their hand.')+(stack.includes('arm')?' No duel.':''):playable?cardDescription(r,effect||k):cardDescription(r,k)+' '+(r.waiting?'Wait for this move to finish.':hint)
 const extra=boosted&&expanded(r)?boostSources(boosts,godBoost):k==='plusPlus'||boosted||incomplete?'':
   multi?(partners.some(i=>canMatch(r,[...sel,i]))?'Add a highlighted third card to ask by name.':''):
   k==='twins'&&r.twinsBoost===false&&!discardTwins?twinsReason(r,2,true):
   k==='god'&&!multi&&partners.some(i=>boostBase(r,[...sel,i]))?'Tap a highlighted card to boost it.':
   partners.some(i=>r.hand[i].k==='plusPlus'&&boostBase(r,[...sel,i]))?'Tap Plus Plus to enhance this play.':
   partners.some(i=>r.hand[i].k==='god'&&boostBase(r,[...sel,i]))?'Tap God Dog to boost this play.':
   partners.length?(k==='clone'?'Tap a highlighted card to match from your hand.':!playable&&k.startsWith('dog')?'':'Tap a gold card to make a pair.'):''
 return <div ref={revealHandPrompt} className={'actionDock'+(expanded(r)&&multi&&(!!boosted||incomplete||!!base)?' stackPreview':'')}>
  <div className="selectedInfo">
   <div className="ordered" aria-label="Play order">{order.map((i,idx)=><button key={r.hand[i].id??i} title="Inspect card" aria-label={'Inspect '+label(r.hand[i].k,zombieFaces(r))} onClick={()=>peek(r.hand[i])}>
     <CardArt k={r.hand[i].k}/>
     {multi&&<b>{r.hand[i].k==='god'?'Mat':incomplete?'+1':idx===order.length-1?'Top':idx+1}</b>}
   </button>)}</div>
   <div className="explain" aria-live="polite"><h3>{heading}</h3>
    <p>{copying&&copy&&playable&&<strong>{chaining?'Clone goes first as ':multi?'Clone goes on top as ':'Copy '}{label(copy,zombieFaces(r))}. </strong>}{tips||multi||pairBark?description:!playable?hint:null}</p>
    {extra&&<small>{extra}</small>}
    {unavailable&&<small>{unavailable}+ unavailable. {twinsReason(r,unavailable,true)}</small>}
    {dangerous&&<small className="dangerText">Your hidden Exploding Puppy will go off. You’ll need a save.</small>}
   </div>
   <button className="circle little" disabled={busy} onClick={clear} aria-label="Clear selection"><X/></button>
  </div>
  {playable&&<div className="actrow">
    {base&&combo&&<select aria-label="Use God Dog as" disabled={busy} value={pair?'pair':'boost'} onChange={e=>{setPair(e.target.value==='pair');setAim('')}}>
      <option value="boost">Boost by 1</option><option value="pair">Two of a Kind</option>
    </select>}
    {boosted==='twins'&&<select aria-label="Team size including you" disabled={busy} value={teamSize} onChange={e=>setSize(Number(e.target.value))}>
      {options.map(n=><option key={n} value={n} disabled={!sizes.includes(n)}>{n} total{!sizes.includes(n)&&' · '+twinsReason(r,n,true)}</option>)}
    </select>}
    {k==='god'&&!multi&&<select aria-label="Play God Dog as" disabled={busy} value={as} onChange={e=>{setAs(e.target.value as Key);setAim('')}}>
      <option value="" disabled>Play God Dog as…</option>{r.choices.filter(c=>c!=='twins').map(c=><option value={c} key={c}>{label(c,zombieFaces(r))}</option>)}
    </select>}
    {kind&&<TargetPicker r={r} title={targetLabel} players={targets} chosen={chosen} tower={['favor','two','three'].includes(kind)} pick={setAim}/>}
    {quickPlay?<NowButton r={r} send={send} busy={busy} cardId={nowCard.id!} fixed={boosted?order.slice(0,-1).map(i=>r.hand[i].id!):undefined} done={clear}/>:
    <ActionButton action="play" pendingLabel="Playing…" className="big gold" disabled={busy||(!multi&&k==='god'&&!as)||!!kind&&!chosen||boosted==='twins'&&!sizes.includes(teamSize)}
     onClick={async()=>{if(await send({action:'play',slots:order,v:multi?undefined:as,target:kind?chosen:undefined,
      ...(godBoost&&{boost:true}),...(boosted==='twins'&&{teamSize})}))clear()}}><Play fill="currentColor"/>{action}</ActionButton>}
  </div>}
 </div>
}
// The board and the open history dialog share the same response controls.
// Only the copy in the active surface is mounted.
export function ReactionTray({r,send,busy}:Props){
 const m=r.prompt!
 const choices=useRef<HTMLDivElement>(null)
 const responding=r.players.some(p=>p.id===r.me&&p.cursed)
 useLayoutEffect(()=>{
  const tray=choices.current,board=tray?.closest('main.play')?.querySelector<HTMLElement>('.board')
  if(!tray||!board)return
  const measure=()=>board.style.setProperty('--tray-height',tray.offsetHeight+'px')
  measure()
  const observer=new ResizeObserver(measure)
  observer.observe(tray)
  return()=>{observer.disconnect();board.style.removeProperty('--tray-height')}
 },[])
 useLayoutEffect(()=>{
  if(responding)choices.current?.focus({preventScroll:true})
 },[m.until,responding])
 return <div className="reactionTray" ref={choices} tabIndex={-1} role="group" aria-label={m.title}>
   {(r.attacked||r.pending?.cards.some(k=>['attack','self','personal','haunt','reverse','reverse2','skip','super','clone'].includes(k)))&&<TurnStrip r={r}/>}
   <div className="reactionText"><strong>{m.desc}{m.kind!=='claim'&&teamOf(r,r.me)&&' First team response counts.'}</strong><Clock key={m.passAt||m.until} r={r} until={m.passAt||m.until}/></div>
   {m.readOnly?<Watching r={r} m={m}/>:<div className="reactChoices">
    {m.kind==='block'&&m.options.length===1&&<small>You have no playable Nope. You can pass now or wait.</small>}
    {m.options.map(o=><ActionButton action="choose" choice={o.v} key={o.v} data-cue={o.v==='pass'?'pass':undefined} disabled={busy} className={'pill '+(o.card||o.v==='blind'?'gold':'')} onClick={()=>send({action:'choose',v:o.v,window:m.until,windowId:m.windowId})}>
     {o.card&&<CardArt k={o.card}/>}{o.label}
    </ActionButton>)}
   </div>}
 </div>
}
function declaredPlay(r:View){
 const pending=r.pending!
 const targets=pending.targets??[pending.target,pending.secondTarget].filter((id):id is string=>!!id)
 return playerName(r,pending.who)+(targets.length?' → '+targets.map(id=>playerName(r,id)).join(' + '):'')
}
const Reactions=memo(function Reactions({r,docked}:{r:ReceivedView;docked:boolean}){
 const pending=r.pending!
 const declaration=declaredPlay(r)
 const end=r.prompt?.passAt||pending.until
 const blocked=pending.n%2===1
 return <div className={'reactionBar '+(docked?'respond':'')}>
   <div className="row">
    <div className="playedCards">{pending.cards.map((k,i)=><CardArt key={i} k={k}/>)}
     {pending.n>0&&<span aria-hidden="true" className="nopeStamp" data-blocked={blocked}>Blocked</span>}
    </div>
    <div className="declared" aria-live="polite"><h3 title={declaration}>{declaration}</h3>
     <p>{pending.name}</p>
     <small className={pending.last?undefined:'shimmer'}>{pending.last?(blocked?'Blocked. ':'Back in play. ')+playerName(r,pending.last)+' played '+(r.top==='clone'?'Clone as ':'')+'Nope.':'Waiting for Nopes…'}</small>
    </div>
    <Clock r={r} until={end}/>
   </div>
   <Timebar key={end} end={deadline(r,end)}/>
 </div>
})
function NoticeFrame({ultra,dismiss,children}:{ultra:boolean;dismiss:()=>void;children:React.ReactNode}){
 const [instant]=useState(ultra)
 const expire=useEffectEvent(dismiss)
 // Keyed by steal sequence. Room updates keep the original deadline, while
 // the next private result gets its own four seconds.
 useEffect(()=>{
  const timer=window.setTimeout(()=>expire(),4000)
  return ()=>window.clearTimeout(timer)
 },[])
 return <div className={instant?'instant':undefined}>{children}</div>
}
function StealResult({r,s,history=false}:{r:View;s:Steal;history?:boolean}){
 const mine=s.mine??s.by===r.me,tower=s.result==='tower',miss=s.result==='miss'
 const who=playerName(r,s.by)??'A teammate'
 const shared=!!teamOf(r,r.me)
 const other=r.players.find(p=>p.id===(mine?s.from:s.by))?.name??'a former player'
 const card=<strong>{label(s.card,zombieFaces(r))}</strong>
 return <span className={'stealResult '+(miss?'miss':mine?'gain':'loss')}>
  <CardArt k={s.card}/>
  <span>
   <small>{history?'Turn '+s.turn:<><LockKeyhole size={13}/>Private</>} · {s.kind==='two'?'Two':'Three'} of a Kind</small>
   <span className="stealDetail">{miss?(mine?<>{other} didn’t have {card}. {who} took nothing.</>:<>{other} asked for {card}. {shared?'Your team':'You'} lost nothing.</>):
    mine?<>{who} took {card} from {other}{tower?'’s Tower':''}.</>:
    tower?<>{other} took {card} from your {shared?'team’s ':''}Tower.</>:<>{other} took your {shared?'team’s ':''}{card}.</>}</span>
  </span>
 </span>
}
// Sample only non-interactive text. A continuous stream must not keep
// postponing the next update, and the last event must always be delivered.
function useActivityView(r:View){
 const [sample,setSample]=useState(r)
 const newest=useRef(r)
 const fast=r.botTier===3&&r.phase==='play'
 useLayoutEffect(()=>{newest.current=r},[r])
 useLayoutEffect(()=>{
  if(fast)setSample(newest.current)
 },[fast,r.match])
 const pending=fast&&sample!==r
 useLayoutEffect(()=>{
  if(!pending)return
  const timer=window.setTimeout(()=>setSample(newest.current),300)
  return ()=>window.clearTimeout(timer)
 },[pending,sample])
 return fast?sample:r
}
const Activity=memo(function Activity({r,show,away}:{r:View;away?:string;show:(s:string)=>void}){
 // Remember dismissal only. The actual card details stay in the private room view.
 const key='ep.steal.'+r.match+'.'+r.me
 const [seen,setSeen]=useState(()=>{try{const n=Number(sessionStorage.getItem(key));return Number.isSafeInteger(n)&&n>0?n:0}catch{return 0}})
 const latest=r.steals[0],fresh=latest&&latest.seq>seen
 const more=fresh?r.steals.filter(s=>s.seq>seen).length-1:0
 function dismiss(){
   setSeen(latest.seq)
   try{sessionStorage.setItem(key,String(latest.seq))}catch{}
 }
 function history(){
   if(fresh)dismiss()
   show(fresh?'breakdown':'history')
 }
 const last=useActivityView(r).log[0]
 const chain=r.phase==='play'&&r.attacked&&!!r.chain?.length
 return <>
  {!fresh&&chain&&<Chain r={r} open={()=>show('breakdown')}/>}
  {r.phase==='play'&&!fresh&&!chain&&<button className="journal" onClick={history} title="Game history">
   {away?<><History/><span className="latestMove" role="status"><small>While you were away</small>{away}</span></>:<>
   {last?.key?<CardArt k={last.key}/>:<History/>}<span className="latestMove" aria-live={r.botTier===3?'off':'polite'}>{last?.text}</span></>}
   {!!r.steals.length&&<span className="privateCount" aria-label={r.steals.length+' private result'+(r.steals.length===1?'':'s')}><LockKeyhole/>{r.steals.length}</span>}<ChevronRight/>
  </button>}
  <div className="stealNotice" role="status" aria-atomic="true">
   {fresh&&<NoticeFrame key={latest.seq} ultra={r.botTier===3} dismiss={dismiss}>
    <button className="stealOpen" onClick={history} title="View private card history">
     <StealResult r={r} s={latest}/>{more>0&&<b>+{more}</b>}<ChevronRight size={18}/>
    </button>
    <button className="stealClose" onClick={dismiss} aria-label="Dismiss private card notice"><X size={19}/></button>
   </NoticeFrame>}
  </div>
 </>
})
const HistoryContents=memo(function HistoryContents({r,discard}:{r:View;discard:boolean}){
 return <><Chain r={r}/>
 {!!r.steals.length&&<section className="stealHistory">
  <h3><LockKeyhole size={18}/>Private card history</h3>
  <StealResult r={r} s={r.steals[0]} history/>
  {r.steals.length>1&&<details><summary>Earlier this round ({r.steals.length-1})</summary>
   {r.steals.slice(1).map(s=><StealResult key={s.seq} r={r} s={s} history/>)}
  </details>}
 </section>}
 <details className="more" open={discard||undefined}><summary>Discard pile · newest first</summary>{r.history.map((k,i)=><p className="historyRow" key={r.discard-i}><CardArt k={k}/>{label(k,zombieFaces(r))}</p>)}{!r.history.length&&<p>No cards yet.</p>}</details>
 <div className="tag" data-recent-moves>{r.phase==='end'?'Round history · newest first':'Recent moves'}</div>
 <div className="events">{r.log.map(({seq:eventId,key,text})=>
  <div key={eventId} data-event-id={eventId}>{key?<CardArt k={key}/>:<PawPrint size={20}/>}<span>{text}</span></div>
 )}</div></>
})
export function HistoryPanel({r,away,section='history'}:{r:View;away?:string;section?:string}){
 const viewport=useRef<HTMLDivElement>(null)
 const live=useActivityView(r)
 // Freeze the whole reading view. New moves can also evict old entries
 // or change the height of the private history and attack chain above it.
 const [reading,setReading]=useState<View|null>(null)
 const [following,setFollowing]=useState(section==='history')
 const displayed=r.phase==='end'?r:reading??(following?live:r)
 const lastTop=useRef(0)
 const near=16
 function latestTop(){
  const el=viewport.current!
  const heading=el.querySelector<HTMLElement>('[data-recent-moves]')!
  return Math.max(0,Math.min(el.scrollHeight-el.clientHeight,heading.offsetTop-3))
 }
 // Keep the heading in place if the chain above it changes while following.
 useLayoutEffect(()=>{
  const el=viewport.current!,top=latestTop()
  const pinned=el.scrollTop>near&&Math.abs(el.scrollTop-lastTop.current)<=near
  if(following&&pinned&&top!==lastTop.current)el.scrollTop=top
  lastTop.current=top
 },[displayed,following])
 function pause(){
  setReading(displayed)
  setFollowing(false)
 }
 function follow(){
  setReading(null)
  setFollowing(true)
 }
 function jump(start=false){
  const el=viewport.current!
  const top=start?el.scrollHeight-el.clientHeight:latestTop()
  if(Math.abs(el.scrollTop-top)<=1)follow()
  else el.scrollTo({top,behavior:el.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 }
 function onScroll(){
  const y=viewport.current!.scrollTop,top=latestTop()
  if(following){
   if(y>top+near)pause()
  }else if(Math.abs(y-top)<=near||(section==='history'&&y<=near))follow()
  else if(!reading)pause()
 }
 // A scrolled-back log is a reading snapshot. Keep the current top and
 // debt outside that scroll region so a counter never looks copyable later.
 const inspecting=section!=='history'
 return <div className="historyPanel">
  {inspecting&&<LiveDiscard r={r}/>}
  <div className="historyScroll" tabIndex={0} role="region" aria-label="Game history entries" ref={viewport}
    onScroll={onScroll}
    onClick={e=>{if((e.target as Element).closest('summary'))pause()}}>
   {away&&<p><b>While you were away</b><br/>{away}</p>}
   <HistoryContents r={displayed} discard={section==='discard'}/>
  </div>
  <div className="historyFooter">{following&&r.phase==='end'&&r.log.length>8&&
   <button className="pill" onClick={()=>jump(true)}><ArrowDown/>Jump to start</button>}
   {!following&&<button className="pill" onClick={()=>jump()}>
   <ArrowUp/>Jump to latest
  </button>}</div>
 </div>
}
// A single bounded CSS burst. Reopening a completed room skips it entirely.
function VictoryBurst(){
 return <span className="victoryBurst" aria-hidden="true">
  {[-105,-82,-59,-34,-10,21,47,75,101].map((x,i)=>{
   const Mark=i%2?Bone:PawPrint
   return <Mark key={x} size={i%3===0?19:15} style={css({'--x':x+'px','--y':(i*17%37+10)+'px','--spin':(x*2)+'deg'})}/>
  })}
 </span>
}
export function Winner({r,send,busy,show,away,celebrate}:Props&{celebrate?:boolean;away?:string;show:(s:string)=>void}){
 const win=r.players.find(x=>x.id===r.winner)
 const team=teamOf(r,r.winner)
 const burst=celebrate&&win&&<VictoryBurst/>
 const placed=r.teams?.length&&r.players.some(p=>p.placement!=null)
 return <section className="finish paper">{team?<div className="teamWin" style={teamColor(r,team)}>{burst}
  {teamMembers(r,team).map(p=><TeamAvatar key={p.id} p={p} r={r} t={team}/>)}
 </div>:win&&<div className="winavatar">{burst}<Crown fill="#ffbf2f"/><Avatar dog={win.dog}/></div>}
 <h2>{!win?'Round tied':team?won(r,r.me)?'Your team wins!':teamName(r,team)+' wins!':won(r,r.me)?'You win!':win.name+' wins!'}</h2>
 <p>{team?teamMembers(r,team).map(p=>p.name).join(' + '):win?'Last pup standing':'No cards left to draw'} · Round {r.round}</p>
 {away&&<p role="status"><b>While you were away</b><br/>{away}</p>}
 <Activity r={r} show={show}/>
 <div className={r.teams?.length?'results teamResults':'results'} role="table" aria-label="Round results">
  <div role="row">{['Player','Played','Saves','Wins'].map(title=><b key={title} role="columnheader">{title}</b>)}</div>
  {[...r.players].sort((a,b)=>placed?(a.placement??99)-(b.placement??99):Number(a.dead)-Number(b.dead)||b.wins-a.wins).map(p=>{
   const t=teamOf(r,p.id)
   return <div role="row" key={p.id}>
   <strong role="rowheader" style={t?teamColor(r,t):undefined}>{t?<TeamAvatar r={r} p={p} t={t}/>:<Avatar dog={p.dog}/>}
    {placed?<span>{p.name}<small>{p.placement!=null?'#'+p.placement:''}{t?' · '+teamName(r,t):''}</small></span>:p.name}</strong>
   <span role="cell">{p.played}</span><span role="cell">{p.saves}</span><span role="cell">{p.wins}</span>
  </div>})}
 </div>
 <RoundAwards r={r}/>
 <Scoreboard r={r}/>
 {r.me===r.host?<ActionButton action="lobby" pendingLabel="Opening lobby…" className="big gold" disabled={busy} onClick={()=>send({action:'lobby'})}><RotateCcw/>Back to lobby</ActionButton>:<div className="waiting shimmer">Waiting for the host to reopen the lobby.</div>}
 <button className="big plain" onClick={()=>show('review')}><Trophy/>Round stats &amp; feedback</button>
 <button className="big plain" onClick={()=>show('history')}><History/>Game history</button></section>
}
function BlindHand({r,send,busy}:Props){
 const p=r.players.find(q=>q.id===r.me)!
 const active=r.active===p.id
 const canTry=p.count>0&&(!p.dead||r.revive)
 const blocked=busy||!!r.prompt||!!r.waiting||!!r.pending
 return <section className="blindHand" aria-label="Cursed hand">
  <div className="blindIntro">
    <CardArt k="curse"/>
    <div><h3>{p.dead?'Still cursed':'You’re cursed'}</h3>
     <p>{p.dead?zombieFaces(r)?'Your cards stay hidden through revival. Draw safely once you’re back.':'You’re out for the round.':p.curseUntilDraw?'You came back cursed. Only a safe draw will reveal your hand.':active?'A safe draw or a successful save breaks the curse.':'Your cards stay face down until a safe draw or save.'}</p></div>
  </div>
  {canTry&&<div className="blindAction">
   <ActionButton action="blind" pendingLabel="Playing…" className="big plain" onClick={e=>{if(!blocked&&e.detail<2)void send({action:'blind',step:r.step})}} disabled={blocked}>
    <Dices/>{active?'Play blind card':'Try a blind NOW card'}
   </ActionButton>
   <small>{r.prompt||r.waiting?'Finish the current action first.':(active?'Optional. You can draw instead. ':'Optional. ')+'You lose the random card if it can’t be played.'}</small>
  </div>}
  {p.count>0?<div className="blindBacks" aria-hidden="true">{Array.from({length:Math.min(10,p.count)},(_,i)=>
    <div key={i}><Back/></div>)}</div>:<small>You have no cards left.</small>}
 </section>
}
// Start a fresh reading interval on arrival, even if the poll was slow.
// Key each notice by log sequence so taps and newer placements cannot reset it.
function Reveal({note,now,revive}:{note:Note;now:number;revive:boolean}){
 const [visible,setVisible]=useState(()=>(note.revealUntil??0)>now)
 useEffect(()=>{
   if(!visible)return
   const timer=setTimeout(()=>setVisible(false),revealMs)
   return ()=>clearTimeout(timer)
 },[visible])
 if(!visible)return null
 const spot=note.placement
 return <div className="revealNotice">
   {note.key&&<CardArt k={note.key}/>}
   {spot?<span><small><LockKeyhole size={14}/>{spot.watch?'Clairvoyance NOW':'Your placement'} · {label(note.key!,revive)}</small>
     <strong>#{spot.slot} of {spot.total} from the top</strong></span>:<span>{note.text}</span>}
 </div>
}
export const Reveals=memo(function Reveals({r}:{r:View}){
 // Coalesce public notices only. Private placement information always
 // receives its full reading interval, including multiple simultaneous saves.
 const seq=r.log[0]?.seq??0
 const [previous,remember]=useState({turn:r.turn,seq,cutoff:0})
 const cutoff=previous.turn===r.turn?previous.cutoff:previous.seq
 if(previous.turn!==r.turn||previous.seq!==seq)remember({turn:r.turn,seq,cutoff})
 // Retain private placements for their full reading interval. A public
 // toast from the previous turn is never replayed on a later snapshot.
 const notices=r.log.filter((note,i)=>{
   if(!note.revealUntil)return false
   if(note.placement)return true
   if(note.seq<=cutoff)return false
   const prior=r.log[i-1]
   return !(prior?.placement&&prior.key===note.key&&prior.revealUntil===note.revealUntil)
 })
 const placements=notices.filter(n=>n.placement).slice(0,2)
 // Expired private entries still exist in the log. Limit the rendered
 // notices in CSS so an expired entry cannot take a live notice's slot.
 const publicNotes=notices.filter(n=>!n.placement).slice(0,r.botTier===3?1:2)
 return <div className="reveals" role="status" aria-live="polite">
  {[...placements,...publicNotes].map(note=>
   <Reveal key={note.seq+':'+note.revealUntil} note={note} now={r.now} revive={zombieFaces(r)}/>)}
 </div>
})
type SpeedProps={speedPending:boolean;readRoom:()=>View|null}
function BotSpeed({r,send,busy,speedPending,readRoom}:Props&SpeedProps){
 const [draft,display]=useState<number>()
 const [queue]=useState(()=>speedQueue(display))
 const tier=draft??r.botTier??0,index=speedIndex(tier)
 const name=botPaces[tier].name,control=canChangeSpeed(r,r.me)
 const arranging=useContext(Pending)?.action==='arrange'
 const unavailable=!control||!!speedPending&&draft===undefined
 const locked=busy||unavailable
 useLayoutEffect(()=>queue.cancel,[queue,r.code,r.match,r.me,r.host,r.leaseEpoch,control])
 function button(change:'+'|'-',label:string){
  const atLimit=stepSpeed(tier,change)===tier
  return <button type="button" aria-label={label+' bot speed'} disabled={locked}
   data-order-lock={arranging&&!unavailable&&!atLimit||undefined}
   aria-disabled={atLimit||locked} onClick={atLimit?undefined:()=>{
    void queue.change(change,r,readRoom,send)
   }}><span aria-hidden="true">{change==='-'?'−':'+'}</span></button>
 }
 return <div className="botSpeed" role="group" aria-label={control?'Bot speed':'Bot speed, host only'} aria-busy={draft!==undefined}>
   {button('-','Decrease')}
   <strong aria-live="polite" aria-atomic="true">{name}<span className="speedCount"> {index+1} of 3</span></strong>
   {button('+','Increase')}
   <div className="speedBar" aria-hidden="true">
    {[0,1,2].map(i=><i key={i} data-level={i===index||undefined}><b style={{transform:'scaleX('+(i<=index?1:0)+')'}}/></i>)}
   </div>
 </div>
}
// The rack owns the listeners. These children only depend on visible card
// properties, so a new transport snapshot never replaces a live gesture.
type HandTile={cardId:string;k:Key;mark?:boolean;paired:boolean;highlighted:boolean;playable:boolean;available?:boolean}
type TilesProps={tiles:HandTile[];picking:boolean;enabled:boolean;tips:boolean;revive:boolean;version:number;dragging:boolean}
const HandCard=memo(function HandCard({cardId,k,mark,paired,highlighted,playable,available,picking,tips,enabled,revive,version}:HandTile&Omit<TilesProps,'tiles'|'dragging'>){
 return <button data-card-id={cardId} data-available={available} aria-pressed={highlighted}
   className={'inhand '+(highlighted?'chosen':playable&&!picking?'can':paired?'comboOnly':'')}
   aria-label={spokenCard(k,revive)+(highlighted?' · selected':paired&&picking?' · add to match':playable?' · playable':paired?' · match only':'')+(mark?' · marked':'')}
   title={tips?explain(k,revive,version):undefined} aria-describedby={enabled?'handHint':undefined}
   aria-keyshortcuts={enabled?'Alt+ArrowLeft Alt+ArrowRight':undefined}>
   <Face k={k} marked={mark} revive={revive}/>
   {(paired||highlighted)&&<span className="pairflag" title={highlighted?'Selected':'Matching cards available'}>{highlighted?<Check size={14}/>:<Layers3 size={14}/>}</span>}
 </button>
})
const HandCards=memo(function HandCards({tiles,picking,tips,enabled,revive,version}:TilesProps){
 return <>{tiles.map(tile=><HandCard key={tile.cardId} {...tile} picking={picking} tips={tips} enabled={enabled} revive={revive} version={version}/>)}</>
},(a,b)=>a.tiles.length===b.tiles.length&&a.tiles.every((t,i)=>t.cardId===b.tiles[i].cardId)&&
 (b.dragging||a.picking===b.picking&&a.enabled===b.enabled&&a.tips===b.tips&&a.revive===b.revive&&a.version===b.version&&
 a.tiles.every((t,i)=>{
  const u=b.tiles[i]
  return t.k===u.k&&t.mark===u.mark&&t.paired===u.paired&&t.highlighted===u.highlighted&&t.playable===u.playable&&t.available===u.available
 })))

// Latch the entrance style only when the top print changes.
// Changing speed must never restart an existing card's animation.
const DiscardFace=memo(function DiscardFace({card,revive,animate}:{card:Key;revive:boolean;animate:boolean}){
 const [enter]=useState(animate)
 return <div className={enter?'arrive':undefined}><Face k={card} revive={revive}/></div>
})
type PileFace=Pick<View,'top'|'revive'|'revivalsOver'|'botTier'>
const pilePrint=(r:PileFace)=>r.top?faceArt(r.top,zombieFaces(r)):null
export function discardContent(r:PileFace,cardMotion:boolean){
 if(!r.top)return <div className="empty"><PawPrint/><span>Empty</span></div>
 // The board is scoped to a match. Keep the same player through consecutive
 // copies of a print, including aliases. Flights still track each play.
 return <DiscardFace key={pilePrint(r)} card={r.top} revive={zombieFaces(r)} animate={cardMotion&&r.botTier!==3}/>
}

type Landing={under:PileFace;seq:number;from:string;fast:boolean}
// Retain only the public face underneath a new play. Keying both layers
// by print lets React keep the moving video mounted when it lands.
function DiscardStack({r,moving}:{r:View;moving:boolean}){
 const {top,revive,revivalsOver,botTier}=r
 const face={top,revive,revivalsOver,botTier}
 const seq=r.cues?.at(-1)?.seq??0
 const [pile,setPile]=useState<{face:PileFace;seq:number;landing?:Landing}>({face,seq})
 const current=discardContent(face,moving&&!pile.landing)
 const changed=current.key!==pilePrint(pile.face)
 if(changed||pile.seq!==seq||!moving&&pile.landing){
  const cue=r.cues?.findLast(c=>c.seq>pile.seq&&c.to==='discard'&&c.k===top)
  const landing=!changed?pile.landing:top&&cue?
   {under:pile.face,seq:cue.seq,from:cue.from===r.me?'hand':cue.from,fast:botTier===3}:undefined
  setPile({face,seq,landing:moving?landing:undefined})
 }
 const {landing}=pile
 const ref=useRef<HTMLDivElement>(null)
 useLayoutEffect(()=>{
  if(!landing||!ref.current)return
  return landCard(ref.current,landing.from,landing.fast,()=>{
   setPile(p=>p.landing===landing?{face:p.face,seq:p.seq}:p)
  })
 },[landing])
 const under=landing&&discardContent(landing.under,moving)
 return <>
  {under&&<div key={under.key??'empty'} className="underDiscard" aria-hidden="true">{under}</div>}
  <div key={current.key??'empty'} ref={ref} data-landing={landing?.seq}>{current}</div>
 </>
}

// Hand selection and local drag feedback do not change the seats.
const PlayerStrip=memo(function PlayerStrip({r,show,instant}:{r:View;show:(v:string)=>void;instant:boolean}){
 const scroll=useHandoff<HTMLDivElement>(teamOf(r,r.active)?.id??r.active,'.turnMarker',instant)
 const tracking=useRef<ReturnType<typeof bindPlayerScroll>|null>(null)
 const centerPlayer=useEffectEvent(()=>{
   // Center only the player strip. Scrolling the page pulls readers away from their hand.
   const strip=scroll.current,chip=strip?.querySelector('.active')
   if(!strip||!chip||strip.scrollWidth<=strip.clientWidth)return
   const a=strip.getBoundingClientRect(),b=chip.getBoundingClientRect()
   strip.scrollBy({left:b.left-a.left+(b.width-a.width)/2,behavior:r.botTier===3||strip.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 })
 useEffect(()=>{
   const tracker=bindPlayerScroll(scroll.current!,()=>centerPlayer())
   tracking.current=tracker
   return ()=>{tracker.dispose();tracking.current=null}
 },[scroll])
 useEffect(()=>{tracking.current?.follow(r.active===r.me)},[r.active,r.me])
 const first=r.players.findIndex(q=>q.id===r.first)
 const seats=turnPlayers(r)
 const order=seats.map(p=>teamOf(r,p.id)?.id??p.id).join(',')
 return <div className="tableplayers" ref={scroll} data-instant={instant||undefined}>
  <MovingRows scope={scroll} selector=".playerchip" sequence={order} disabled={instant} gather>
  {seats.map((p,i)=>{
   const t=teamOf(r,p.id)
   if(t)return <TeamChip instant={instant} key={t.id} p={p} t={t} r={r} open={()=>show('players')}/>
   return <button key={p.id} aria-current={p.id===r.active||undefined} data-spot={p.id} className={'playerchip '+(p.id===r.active?'active ':'')+(p.dead?'dead':'')} onClick={()=>show('players')}>
    {p.id===r.active&&<i className="turnMarker" aria-hidden="true"/>}
    <span className="position"><Avatar dog={p.dog}/><b>{r.teams?.length?i+1:(i-first+r.players.length)%r.players.length+1}</b></span><span><strong title={p.name}>{!!r.teams?.length&&p.id===r.host&&<Crown aria-label="Host" size={14}/>}{p.id===r.me?'You':p.name}</strong>
    <small>{p.dead?<><Skull size={14}/> Out</>:<><Layers3 size={13}/>{p.count}{p.bot||p.away?' · Bot':p.connected===false?' · Away':''}</>}{!!p.marks.length&&<Eye size={14}/>}</small>
    <span className="chipEffects">{p.god&&<small className="powers godHeld"><Back kind="god"/><Crown size={13}/>God Dog</small>}{p.cursed&&<small className="powers curseFlag"><CardArt k="curse"/>Cursed</small>}
    {(p.barking||p.barkVictim||!!p.tower)&&<small className="powers">{(p.barking||p.barkVictim)&&<><CardArt k="bark"/>{p.barkVictim?'×2':'Bark'}</>}{!!p.tower&&<><CardArt k="tower"/>{p.tower}</>}</small>}
    {!!p.hipBat&&<small className="powers" aria-label={'Hip Bat · '+p.hipBat}><CardArt k="hipBat"/>{p.hipBat}</small>}
    {p.claim&&<small className="powers interception"><CardArt k="take"/><span>{(p.claim.remaining??1)>1?p.claim.remaining+'× ':''}→ {receiver(r,p.claim.by)}</span></small>}</span></span>
   </button>})}
  </MovingRows>
  </div>
})

type TableProps=Props&{away?:string;teamSession?:number;effect:GameAudio['effect'];cardMotion?:boolean;uiMotion?:boolean;covered?:boolean;historyReaction?:boolean;show:(v:string)=>void;sorted:boolean;tips:boolean;sort:()=>void}
type BoardProps=TableProps&SpeedProps&{sound:boolean;toggle:()=>void}
export function Board({sound,toggle,speedPending,readRoom,...table}:BoardProps){
 const {r,show,send,busy}=table
 return <>
 <Header room={r} show={show} sound={sound} toggle={toggle}>
  {(canChangeSpeed(r,r.me)||botsRemaining(r))&&<BotSpeed r={r} send={send} busy={busy} speedPending={speedPending} readRoom={readRoom}/>}
 </Header>
 <Table {...table}/>
 </>
}

// Change only the painted edges. Card size and draw/discard hit areas stay fixed.
const pileDepth=(n:number)=>n>20?3:n>5?2:n>1?1:0
function visibleTop(r:View){
 return r.up?'up':r.revealed?.find(x=>x.at===0)?.k
}
function DrawFace({r}:{r:View}){
 const k=visibleTop(r)
 return k?<Face k={k} revive={zombieFaces(r)}/>:<Back/>
}
type PileMarker={at:number;k:Key;id:number}
type PileRow={pile:number;faces:PileMarker[];watched:PileMarker[]}
export function pileRow(r:Pick<View,'pile'|'revealed'|'watchedBooms'|'spectator'>,previous?:PileRow):PileRow{
 const shift=(previous?.pile??r.pile)-r.pile
 // Positions are labels, not video identities. Match a top draw by its
 // shift, a bottom draw by unchanged positions. Keep the two audiences separate.
 function match(cards:{at:number;k:Key}[],old:PileMarker[]=[]){
  const samePrefix=cards.length<=old.length&&cards.every(({at,k},i)=>old[i].at===at&&old[i].k===k)
  if(samePrefix&&cards.length===old.length)return old
  if(samePrefix&&old[cards.length].at>=r.pile)return old.slice(0,cards.length)
  const available=new Map(old.map(m=>[m.at,m]))
  let next=old.reduce((n,m)=>Math.max(n,m.id+1),0)
  return cards.map(({at,k})=>{
   const moved=available.get(at+shift)
   const prior=moved?.k===k?moved:available.get(at)
   if(prior?.k!==k)return {at,k,id:next++}
   available.delete(prior.at)
   return {at,k,id:prior.id}
  })
 }
 const faces=match(r.revealed??[],previous?.faces)
 const watched=match(r.spectator?[]:r.watchedBooms?.map(at=>({at,k:'boom'}))??[],previous?.watched)
 if(previous&&faces===previous.faces&&watched===previous.watched&&!shift)return previous
 return {pile:r.pile,faces,watched}
}
function RevealedCards({r}:{r:View}){
 if(!r.revealed?.length&&(r.spectator||!r.watchedBooms?.length))return null
 return <PositionRow r={r}/>
}
function PositionRow({r}:{r:View}){
 const [previous,remember]=useState(()=>pileRow(r))
 const row=pileRow(r,previous)
 if(row!==previous)remember(row)
 const {faces,watched}=row
 const marker=({at,k,id}:PileMarker)=><span key={id} title={label(k,zombieFaces(r))}>
  <CardArt k={k} revive={zombieFaces(r)}/><b>#{at+1}</b><span className="handAssist">{label(k,zombieFaces(r))}</span>
 </span>
 return <div className="faceUpStrip" role="region" aria-label="Known positions in the draw pile" tabIndex={0}>
  {!!faces.length&&<strong>Face up</strong>}
  {faces.map(marker)}
  {!!watched.length&&<strong className="watchLabel"><LockKeyhole size={14} aria-hidden="true"/>Clairvoyance</strong>}
  {watched.map(marker)}
 </div>
}
// Speed acknowledgements update the HUD without rendering the table again.
const Table=memo(function Table({r,send,show,busy,away,teamSession=0,sorted,tips,sort,covered=false,historyReaction=false,cardMotion=true,uiMotion=true,effect}:TableProps){
 const instant=!uiMotion||covered||r.botTier===3
 const pileCount=useCounter(r.pile,instant),discardCount=useCounter(r.discard,instant)
 const turns=useCounter(r.debt,instant||!!r.pending)
 // The turn chip unmounts during a Nope window. Compare with the last
 // visible direction so a cancelled Reverse never spins the arrow.
 const arrow=useRef<SVGSVGElement>(null)
 const facing=useRef(r.direction)
 const pending=!!r.pending
 useLayoutEffect(()=>{
  const icon=arrow.current
  if(!icon||pending||facing.current===r.direction)return
  facing.current=r.direction
  if(instant||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const spin=icon.animate?.([{transform:'rotate('+(-180*r.direction)+'deg) scale(.86)'},
   {transform:'rotate(0deg) scale(1)'}],
   {duration:210,easing:'cubic-bezier(.2,.8,.3,1.12)'})
  return ()=>spin?.cancel()
 },[r.direction,pending,instant])
 const Direction=r.direction===1?RotateCw:RotateCcw
 const [selected,setSelected]=useState<{slots:number[];step:number;single?:string}>({slots:[],step:-1})
 const [inspect,setInspect]=useState<Item|null>(null)
 // Keep a single card pinned to its identity. Only a multi-card play depends
 // on that exact table step and the original slot numbers.
 const pinned=selected.single?r.hand.findIndex(c=>c.id===selected.single):-1
 const picked=selected.single?(pinned>=0?[pinned]:[]):selected.step===r.step&&!r.prompt&&selected.slots.every(i=>r.hand[i])?selected.slots:[]
 // The twin always participates. Derive it from the current hand so a
 // steal while this card is selected never leaves a stale second slot.
 const sel=picked.length===1&&r.hand[picked[0]]?.k==='bark'
   ?r.hand.flatMap((c,i)=>c.k==='bark'?[i]:[]):picked
 const partners=sel.length?matches(r,sel):[]
 const sending=useContext(Pending)
 const submitting=!!sending&&['play','shuffleNow','feedNow','alterNow','cancelNow'].includes(sending.action)
 function select(slots:number[]){
   setSelected({slots,step:r.step,single:slots.length===1?r.hand[slots[0]].id:undefined})
 }
 const pick=(i:number)=>{
   if(submitting)return
   const slots=sel.includes(i)?deselect(r,sel,i):partners.includes(i)?[...sel,i]:[i]
   select(slots)
 }
 const [tip,setTip]=useState(false)
 const me=r.players.find(p=>p.id===r.me)!,active=r.players.find(p=>p.id===r.active)!
 const team=teamOf(r,me.id),current=teamOf(r,r.active)
 const mine=r.active===r.me
 // A hand-order save still serializes actions, but doesn't change whose turn it is.
 const canDraw=mine&&!me.dead&&!r.waiting&&!r.prompt&&!r.pending&&!sel.length&&!covered
 const drawReady=canDraw&&!busy
 const orderLock=canDraw&&sending?.action==='arrange'
 const draw=()=>{if(drawReady)void send({action:'draw'})}
 const own=mine&&!r.waiting&&!r.prompt
 const queuedCard=r.hand.find(c=>c.id&&c.id===r.queuedShuffle)
 const {rack,indices,enabled,dragging,custom,onKey,announcement,reset,displaySorted,sortHand}=useHandOrder(r,sorted,sort,send,busy,covered||!!inspect||tip,cardMotion,effect,teamSession)
 const response=r.pausedWatch??r.prompt
 const reaction=response?.kind==='block'||response?.kind==='watch'||response?.kind==='claim'
 const flags=!sel.length||me.dead?partnerFlags(r):[]
 const tiles=indices.map(i=>{
  const {id,k,mark}=r.hand[i]
  const paired=sel.length?partners.includes(i):flags[i]
  const playable=r.legal[i]||(!r.queuedShuffle&&!!id&&(!me.dead||!!r.waiting)&&canQueue(r,k))
  const available=me.dead&&r.revive
    ?playable||modifier(r,k)&&flags[i]||k==='nope'||reaction&&!!r.prompt?.options.some(o=>o.card===k)
    :undefined
  return {cardId:id??k+i,k,mark,paired,playable,available,highlighted:sel.includes(i)}
 })
 function tileAt(target:EventTarget){
  const card=target instanceof Element?target.closest<HTMLElement>('.inhand'):null
  return tiles.findIndex(t=>t.cardId===card?.dataset.cardId)
 }
 // The server serializes Alter/Potluck and queued NOW actions. Keep an
 // interrupted private choice mounted until its window resumes or expires.
 const choice=reaction?null:r.prompt
 const [suspended,hold]=useState(choice)
 if(!reaction&&(suspended?.kind!==choice?.kind||suspended?.until!==choice?.until))hold(choice)
 const decision=choice??(reaction?suspended:null)
 const showReaction=reaction&&(!!decision||!inspect&&!historyReaction&&(covered||tip||response.kind==='watch'||response.kind==='claim'))
 const docked=!!r.pending&&r.prompt?.kind==='block'&&!inspect&&!showReaction&&!historyReaction
 const claim=active.claim
 const transfer=claim&&!r.waiting?(claim.remaining&&(claim.remaining>2||current)&&claim.remaining>1?claim.remaining+' draws → '+receiver(r,claim.by):
   (mine?'Your next draw goes to ':active.name+'’s next draw goes to ')+receiver(r,claim.by)+', even if it explodes.'):''
 const pauseFlights=dragging||covered||r.botTier===3&&!!r.prompt
 const winnerTurn=r.waiting|| (mine?'Your turn':active.name+'’s turn')
 const deadCards=Array.from(new Set(tiles.filter(t=>t.available).map(t=>t.k)))
 const afterlife=deadCards.length?'Still playable while out · '+deadCards.map(k=>label(k,zombieFaces(r))).join(', '):r.revivalsOver?'You’re out for this round.':'You’re out. A Zombie Defuse can bring you back.'
 const sub=me.cursed?(me.dead?(zombieFaces(r)?'Your hand stays hidden through revival.':'You’re out for this round.'):own?(r.up?'Face-up Imploding Puppy! A draw will kill you.':'Draw safely to break the curse.'):'Your hand is hidden. Blind plays are random.'):me.dead?(r.revive?afterlife:'You’re out. Follow the rest of the round.'):own?(r.up?'Face-up Imploding Puppy! Avoid drawing.':'Play teal or match gold.'):r.waiting?'Finishing this move.':tips?'Tap a card to read its effect.':'Tap a card to select it.'
 return <><section className="board" data-history-reaction={historyReaction||undefined} data-dragging={dragging||undefined}>
  {cardMotion&&<Flights r={r} paused={pauseFlights}/>}
  <PlayerStrip r={r} show={show} instant={instant}/>
  <div className="turnSlot">
   {r.pending?<Reactions r={r} docked={docked}/>:<div className={'turnline '+(own?'my':'')}><div className="turncopy" aria-live="polite"><h2>{winnerTurn}{current&&!r.waiting&&<span className="turnTeam"> · {teamName(r,current)}</span>}</h2><p>{sel.length===2&&r.hand[sel[0]].k==='bark'?'Both puppies play together. Tap either to clear the pair.':sel.length?'Tap a selected card to remove it. Clear your selection to draw.':transfer||sub}</p></div>
    <div className="chips"><span><Direction ref={arrow} size={16} aria-label={r.direction===1?'Clockwise':'Counterclockwise'}/> {turns} turn{r.debt===1?'':'s'} left</span>{!r.waiting&&!r.untimed&&<Clock r={r} until={r.time+turnMs}/>}</div>
   </div>}
  </div>
  <div className="felt">
    <div className="piles">
    <div className="stack">
    <ActionButton action="draw" data-depth={pileDepth(r.pile)} data-spot="pile" disabled={!drawReady} onClick={draw} className={'pile topdeck '+(drawReady||orderLock?'ready':'')} aria-label={visibleTop(r)?spokenCard(visibleTop(r)!,zombieFaces(r))+'. Draw from pile':'Draw from pile'}><DrawFace r={r}/></ActionButton>
    <div className="pilecount"><span>Draw pile</span><b>{pileCount}</b></div>
    </div>
    <div className="stack">
    <button data-depth={pileDepth(r.discard)} data-spot="discard" className="pile discarded" onClick={()=>show('discard')} aria-label={(r.top?spokenCard(r.top,zombieFaces(r)):'Empty')+'. View discard pile'}><DiscardStack r={r} moving={cardMotion&&!pauseFlights}/></button>
    <div className="pilecount"><span>Discard</span><b>{discardCount}</b></div>
    </div>
    </div>
    <aside className="tableactions">
    {r.meter&&!me.cursed&&<button className="risk" onClick={()=>setTip(true)}><span><TriangleAlert size={18}/> Draw risk</span><b>{r.risk}</b><i><em style={{transform:'scaleX('+(parseFloat(r.risk.split('–').at(-1)!)||0)/100+')'}}/></i></button>}
    {sel.length?<button className="big draw plain" disabled={submitting} onClick={()=>select([])}><X/>Clear selection</button>:!me.dead&&<ActionButton action="draw" pendingLabel="Drawing…" data-order-lock={orderLock||undefined} className={'big draw '+(own?'gold':'plain')} disabled={!drawReady} onClick={draw}><ArrowDownToLine/>{own?claim?'Draw & give':'Draw & end turn':'Draw card'}</ActionButton>}
    {r.packs.includes('good')&&<div className="god"><Crown size={17}/> {r.godFree?'God Dog on mat':'God Dog in play'}</div>}
    </aside>
  </div>
  <RevealedCards r={r}/>
  <div className="activitySlot"><Activity away={away} r={r} show={show}/></div>
  <div className="hand" inert={covered||!!r.prompt&&r.prompt.kind!=='block'||!!inspect||tip&&!r.prompt}>
   <div className="row handtitle"><h3 data-spot="hand">{team?'Shared hand':'Your hand'} <span>{me.count}</span></h3><div className="navgroup">
    <button className="glass" aria-label="Match preferences" title="Match preferences" onClick={()=>show('prefs')}><SlidersHorizontal/><span className="hideSm">Preferences</span></button>
    {!me.cursed&&<button data-repeat="" data-cue="sort" className={'glass '+(displaySorted?'sorted':'')} onClick={()=>{effect('sort');sortHand()}}><ChevronsUpDown size={16}/>{displaySorted?custom?'My order':'Dealt order':'Sort hand'}</button>}
   </div></div>
   {team&&<button className="teamStatus" onClick={()=>show('players')} style={teamColor(r,team)}>
    <b>{teamName(r,team)}</b><span><strong>{team.activeMember===r.me?'You control':'Watching '+playerName(r,team.activeMember)}</strong>
     {' · Next '+playerName(r,nextMember(r,team))}<small>{me.cursed?'Your whole team shares the curse.':me.dead&&!r.revive?'Your team is out.':'Everyone can reorder, respond to Nopes and play NOW cards.'}</small>
    </span><ChevronRight size={16}/>
   </button>}
   {enabled&&<div className="arrangeHint">
    <span id="handHint"><GripHorizontal size={16}/><span className="touchHint">Hold and drag to reorder</span><span className="mouseHint">Drag to reorder</span><span className="handAssist">Or press Alt and Left or Right Arrow to move a card.</span></span>
    {custom&&!displaySorted&&<button onClick={reset} aria-label="Reset hand to dealt order"><RotateCcw size={14}/>Reset order</button>}
    <span role="status" className="handAssist">{announcement}</span>
   </div>}
   {(me.hipBat||me.claim||me.tower||me.barking||me.barkVictim||me.god||me.marks.length>0)&&<button className="ownEffects" onClick={()=>show('players')}>
    {!!me.hipBat&&<span><CardArt k="hipBat"/>Hip Bat · {me.hipBat}</span>}
    {me.claim&&<span><CardArt k="take"/>{drawCount(me.claim.remaining)} → {receiver(r,me.claim.by)}</span>}
    {!!me.tower&&<span><CardArt k="tower"/>{me.dead?'Tower inactive':me.tower+' Tower cards'}</span>}
    {(me.barking||me.barkVictim)&&<span><CardArt k="bark"/>{me.barkVictim?'Pair returns on revival':me.dead?'Bark inactive':'Bark target'}</span>}
    {me.god&&<span><Back kind="god"/>God Dog visible</span>}
    {!!me.marks.length&&<span><Eye size={16}/>{me.marks.length} marked</span>}
   </button>}
   {r.canBark&&<ActionButton action="bark" pendingLabel="Playing…" className="big gold barkReady" disabled={busy} onClick={()=>send({action:'bark'})}><CardArt k="bark"/>Trigger both face-up puppies</ActionButton>}
   {queuedCard&&<div className="queuedShuffle row">
    <span role="status">{label(queuedCard.k,zombieFaces(r))} queued for the next opening.</span>
    <ActionButton action="cancelNow" pendingLabel="Cancelling…" className="pill" aria-label={queuedCard.k==='now'?'Cancel queued shuffle':'Cancel queued play'} disabled={busy} onClick={()=>send({action:'cancelNow',match:r.match,cardId:r.queuedShuffle})}>Cancel</ActionButton>
   </div>}
   {!!sel.length&&<PlaySelection key={selected.single||sel.join('-')} r={r} send={send} busy={busy} tips={tips} sel={sel} clear={()=>select([])} peek={setInspect}/>}
   {me.cursed?<BlindHand r={r} send={send} busy={busy||covered}/>:<div ref={rack} className={'rack '+(sel.length?'picking':'')} data-reorder={enabled||undefined}
     onClick={e=>{
      const i=indices[tileAt(e.target)]
      if(i===undefined||dragging||covered)return
      if(!own&&(team||me.dead||tips||canQueue(r,r.hand[i].k)||expanded(r)&&modifier(r,r.hand[i].k)))setInspect(r.hand[i])
      else pick(i)
     }}
     onKeyDown={e=>{
      const pos=tileAt(e.target)
      if(pos!==-1&&!dragging)onKey(e,pos)
     }}>
    <HandCards tiles={tiles} enabled={enabled} picking={!!sel.length} tips={tips} revive={zombieFaces(r)} version={r.deckVersion??12} dragging={dragging}/>
   {!r.hand.length&&<div className="nohand">No cards in hand.{!me.dead&&' Draw on your turn.'}</div>}
   </div>}
  </div>
  {inspect&&<CardPreview r={r} send={send} busy={busy} card={inspect} close={()=>setInspect(null)}/>}
  {decision&&<Decision r={r} cardMotion={cardMotion} send={send} busy={busy||reaction} m={decision} hand={indices} key={decision.kind+':'+decision.until+(decision.draft?':'+r.step+':'+r.focus+':'+teamSession:'')}/>}
  {showReaction&&<Decision r={r} cardMotion={cardMotion} send={send} busy={busy} m={response} hand={indices} key={'reaction:'+(response.kind==='watch'?'watch':response.until)}/>}
  {tip&&<Modal title="Draw risk" close={()=>setTip(false)}><p>The estimate divides dangerous cards by cards left in the pile. A range protects the identity of anyone hiding an Exploding Puppy. When the top card is visible, risk reflects that card. A face-up Exploding or Imploding Puppy counts as a hazard.</p><p>Peeks and secret placements can give you better information than this estimate.</p></Modal>}
 </section>
 {docked&&<ReactionTray r={r} send={send} busy={busy}/>}
 </>
})

export function Spectator({r,home}:{r:ReceivedView;home:()=>void}){
 const active=r.players.find(p=>p.id===r.active)
 const winner=r.players.find(p=>p.id===r.winner)
 const team=teamOf(r,r.winner)
 return <section className="paper roster spectating">
  <div className="tag">Watching · {r.code}</div>
  <h2>{winner?(team?teamName(r,team):winner.name)+' won':r.phase==='end'?'Round tied':r.sleeping||r.pausedAt!=null?'Game paused':r.waiting||active?.name+'’s turn'}</h2>
  {r.pending&&<p>{r.pending.targets&&declaredPlay(r)+' · '}{r.pending.name} · {r.pending.n} Nopes</p>}
  {r.phase==='play'&&!r.sleeping&&r.pausedAt==null&&!winner&&(r.reactionUntil!=null||!r.untimed)&&<Clock r={r} until={r.reactionUntil??r.time+turnMs}/>}
  <div className="row watchPiles">
   <span><DrawFace r={r}/>Draw pile · {r.pile}</span>
   <span>{r.top&&<Face k={r.top} revive={zombieFaces(r)}/>}Discard · {r.top?label(r.top,zombieFaces(r)):'Empty'}</span>
  </div>
  <RevealedCards r={r}/>
  <Chain r={r}/>
  {r.teams?.length?<TeamRoster r={r}/>:r.players.map(p=><div key={p.id} className="playerline"><Avatar dog={p.dog}/><strong>{p.name}{!!p.hipBat&&<span className="powers"><CardArt k="hipBat"/>Hip Bat · {p.hipBat}</span>}{p.god&&<span className="godHeld"><Back kind="god"/>God Dog</span>}</strong>
   {p.id===r.host&&<Crown size={18}/>}<small>{p.dead?'Out':p.count+' cards'}{p.bot?' · Bot':p.connected===false?' · Away':''}</small></div>)}
  <button className="big plain" onClick={home}>Stop watching</button>
 </section>
}
