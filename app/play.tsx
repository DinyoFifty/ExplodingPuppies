'use client'
import {useEffect,useState,useRef} from 'react'
import {ArrowDown,ArrowUp,ArrowDownToLine,ArrowUpFromLine,ChevronLeft,ChevronRight,Clock3,Eye,X,SlidersHorizontal,History,Layers3,Hand,Play,Trophy,Skull,RotateCcw,RotateCw,Crown,PawPrint,Dices,BookOpen,Shield,TriangleAlert,Check,ChevronsUpDown} from 'lucide-react'
import {type View,type Key,type Command,type Prompt,type Item,match,label,explain,tones,cards,turnMs,stackOrder,targetKind,validTarget,isDefuse,isQueuedAction} from '../game/model'
import {Avatar,Back,Face,CardArt,Modal,css,type Act} from './ui'
import {Save} from 'lucide-react'
import {Chain,Flights} from './effects'
export type ReceivedView=View&{receivedAt:number}
type Props={r:ReceivedView;send:Act;busy:boolean}
// A preview can open halfway through a timer. Use the original response time
// for all copies of the same deadline, even on devices with a different clock.
const deadline=(r:ReceivedView,until:number)=>r.receivedAt+(until-r.now)
function Clock({r,until}:{r:ReceivedView;until:number}){
 const end=deadline(r,until)
 const [left,set]=useState(()=>Math.max(0,Math.ceil((end-Date.now())/1000)))
 useEffect(()=>{
   const update=()=>set(Math.max(0,Math.ceil((end-Date.now())/1000)))
   update();const timer=setInterval(update,250);return()=>clearInterval(timer)
 },[end])
 return <span className={'clock '+(left<=10?'urgent':'')}><Clock3 size={15}/>{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</span>
}
function Timebar({end}:{end:number}){
 const [ms]=useState(()=>Math.max(0,end-Date.now()))
 return <div className="timebar"><i style={{animationDuration:ms+'ms'}}/></div>
}
export function outFor(r:View,id:string){
 const since=r.players.find(p=>p.id===id)?.outTurn
 if(since==null)return 'Out'
 const turns=Math.max(0,r.turn-since)
 return turns===0?'Just out':'Out for '+turns+' turn'+(turns===1?'':'s')
}
function Decision({r,send,busy,m}:Props&{m:Prompt}){
 const [order,setOrder]=useState(m.cards?.map((_,i)=>i)||[])
 const [pos,setPos]=useState(0)
 const insert=m.kind==='insert',sort=m.kind==='order',reaction=m.kind==='block'||m.kind==='watch'
 const choose=(v:string)=>send({action:'choose',v,order,window:m.until})
 function move(i:number,d:number){const x=order.slice();[x[i],x[i+d]]=[x[i+d],x[i]];setOrder(x)}
 return <Modal title={m.title}>
  <div className="decision"><div className="row intro"><p>{m.desc}</p>{(!r.untimed||reaction)&&<Clock r={r} until={m.until}/>}</div>
  {reaction&&<Timebar key={m.until} end={deadline(r,m.until)}/>}
  {m.cards&&!sort&&m.kind!=='peek'&&<div className="facepair">{m.cards.map((k,i)=><Face key={i} k={k} revive={r.revive}/>)}</div>}
  {(sort||m.kind==='peek')&&<div className="order">{order.map((o,i)=>{
   const k=m.cards![o]
   return <div key={o} className="orderline" style={css({'--tone':tones[cards[k].tone]})}><b>{i+1}</b><CardArt k={k}/><strong>{label(k,r.revive)}</strong>
   {sort&&<div className="move"><button aria-label={'Move card '+(i+1)+' up'} disabled={!i||busy} onClick={()=>move(i,-1)}><ArrowUp/></button><button aria-label={'Move card '+(i+1)+' down'} disabled={i===order.length-1||busy} onClick={()=>move(i,1)}><ArrowDown/></button></div>}</div>
  })}</div>}
  {insert&&<div className="insertion">
    <label htmlFor="depth">Position {pos+1} of {r.pile+1}{pos===0?' · Next draw':pos===r.pile?' · Bottom':''}</label>
    <input id="depth" type="range" min={0} max={r.pile} value={pos} onChange={e=>setPos(+e.target.value)}/>
    <div className="row"><button className="pill" onClick={()=>setPos(0)}>Top</button>
    <button className="pill" onClick={()=>setPos(Math.floor(Math.random()*(r.pile+1)))}><Dices/> Random</button>
    <button className="pill" onClick={()=>setPos(r.pile)}>Bottom</button></div>
   </div>}
  {(sort||insert)&&<button className="big gold" disabled={busy} onClick={()=>choose(insert?String(pos):'ok')}><Check/>{sort?'Confirm order':'Place card'}</button>}
  <div className={'options '+(m.options.length>4?'many':'')}>
  {m.options.map((o,i)=><button key={o.v} aria-label={o.label} disabled={busy} onClick={()=>choose(o.v)} className={'option '+(o.v==='die'?'die':i===0&&m.options.length<=2?'gold':'')}>
   {o.dog!==undefined?<Avatar dog={o.dog}/>:o.card?<CardArt k={o.card}/>:null}{o.label}{m.kind==='revive'&&<small>{outFor(r,o.v)}</small>}
  </button>)}
  </div>
  {r.me===r.host&&<button className="pauseDecision" disabled={busy} onClick={()=>send({action:'pause'})}><Save size={17}/>Save &amp; exit for everyone</button>}
  </div>
 </Modal>
}
function matches(r:View,sel:number[]){
 if(r.active!==r.me||r.waiting||!r.players.some(p=>p.id!==r.me&&!p.dead&&(p.count||p.tower)))return []
 return r.hand.map((it,i)=>i).filter(i=>{
   if(sel.includes(i))return false
   const ks=[...sel,i].map(j=>r.hand[j].k)
   return match(ks,r.combos)
 })
}
function cloneHint(r:View){
 const top=r.top
 if(r.players.find(p=>p.id===r.me)?.dead)return 'You can’t play Clone while dead.'
 if(r.active!==r.me)return 'Wait for your turn, even for a NOW card.'
 if(!top)return 'There’s no discard to copy yet.'
 if(top==='clone')return 'You can’t copy another Clone.'
 if(top==='take')return 'Every living rival’s next draw is already claimed.'
 if(top==='bark'||top==='tower')return 'You can’t copy '+label(top,r.revive)+'.'
 if(top==='arm'&&!r.godFree)return 'Armageddon needs God Dog back on the mat.'
 if(['haunt','feed','grave'].includes(top)&&!r.players.some(p=>p.dead))return label(top,r.revive)+' needs a dead player.'
 if(top.startsWith('dog')||top==='feral')return 'You can only make a match with cards from your own hand.'
 if(isDefuse(top))return 'If you explode on your turn, you can copy this save while it’s on top.'
 if(top==='nope')return 'You can copy a Nope only when prompted on your turn.'
 return 'You can’t play '+label(top,r.revive)+' right now.'
}
function NowButton({r,send,busy,cardId,done}:Props&{cardId:string;done:()=>void}){
 const queued=r.queuedShuffle===cardId
 const alter=r.hand.find(c=>c.id===cardId)?.k==='alterNow'
 async function confirm(){
   const ok=await send({action:queued?'cancelNow':alter?'alterNow':'shuffleNow',match:r.match,cardId})
   if(ok)done()
 }
 return <button className={'big '+(queued?'plain':'gold')} disabled={busy||!!r.queuedShuffle&&!queued} onClick={confirm}>
   {queued?<X/>:<Play fill="currentColor"/>}{queued?(alter?'Cancel queued play':'Cancel queued shuffle'):r.queuedShuffle?'A NOW card is queued':alter?'Play Alter the Future NOW':'Play Shuffle NOW'}
 </button>
}
function CardPreview({r,send,busy,card,close}:Props&{card:Item;close:()=>void}){
 const {k,id}=card
 const me=r.players.find(p=>p.id===r.me)!
 const held=id&&r.hand.some(c=>c.id===id&&c.k===k)
 const quickPlay=isQueuedAction(k)&&held&&(!me.dead||r.revive)
 const m=r.prompt,end=m?.passAt||m?.until
 return <Modal title={label(k,r.revive)} close={close}>
   <div className="readingCard">
     <div className="facepair"><Face k={k} revive={r.revive}/></div>
     <p>{explain(k,r.revive)}</p>
     {quickPlay&&id&&<>
       <NowButton r={r} send={send} busy={busy} cardId={id} done={close}/>
       <small>If a move is in progress, your card plays right after it. Others can still Nope it.</small>
     </>}
     {!held&&<small>This card has left your hand.</small>}
     {m&&end?<div className="readingResponse">
       <div className="row"><strong>{m.title}</strong><Clock r={r} until={end}/></div>
       <p>{m.desc}</p>
       <div className="reactChoices">{m.options.map(o=><button key={o.v} className={'pill '+(o.card?'gold':'')} disabled={busy} onClick={()=>send({action:'choose',v:o.v,window:m.until})}>
         {o.card&&<CardArt k={o.card}/>}{o.label}
       </button>)}</div>
     </div>:r.me===r.active&&!r.waiting&&<div className="readingResponse row"><strong>Your turn</strong>{!r.untimed&&<Clock r={r} until={r.time+turnMs}/>}</div>}
   </div>
 </Modal>
}
function PlaySelection({r,sel,send,busy,clear,peek}:Props&{sel:number[];clear:()=>void;peek:(card:Item)=>void}){
 const [as,setAs]=useState<Key|''>(''),[aim,setAim]=useState('')
 const dock=useRef<HTMLDivElement>(null)
 useEffect(()=>{dock.current?.scrollIntoView({block:'nearest',inline:'nearest'})},[as])
 const slot=sel[0],k=r.hand[slot].k, multi=sel.length>1
 const order=stackOrder(r.hand,sel)
 const stack=order.map(i=>r.hand[i].k)
 const copying=stack.at(-1)==='clone'
 const copy=multi?stack[stack.length-2]:r.top
 const effect=k==='clone'?r.top||undefined:k==='god'?as||undefined:k
 const me=r.players.find(p=>p.id===r.me)!
 const quickPlay=isQueuedAction(k)&&!multi&&!!r.hand[slot].id&&(r.revive||!me.dead)
 const playable=multi||r.legal[slot]||quickPlay
 const pairBark=k==='bark'&&(me.barking||r.hand.filter(c=>c.k==='bark').length===2)
 const kind=playable?(pairBark?'bark':targetKind(effect,sel.length)):undefined
 const targets=kind?r.players.filter(q=>validTarget(kind,r.me,q,q.count)):[]
 const chosen=targets.length===1?targets[0].id:aim
 const partners=matches(r,sel)
 const dangerous=multi&&(stack.includes('boom')||(stack.includes('streak')&&r.hand.some(c=>c.k==='boom')))
 const hint=k==='clone'?cloneHint(r):isDefuse(k)?'Save only. You’ll be prompted if you explode. This card can’t be used in a match.':k==='watch'||k==='nope'?'You’ll get a prompt when you can react.':k==='streak'||k==='boom'?'Keep this card in your hand.':r.active!==r.me?'Wait for your turn.':k.startsWith('dog')||k==='feral'?partners.length?'Pick a highlighted match.':'No match in your hand right now.':k==='curse'?'No uncursed rival is available.':k==='arm'&&!r.godFree?'God Dog must return to the mat first.':k==='take'?'All living rivals already have a claim.':k==='grave'||k==='feed'||k==='haunt'?'At least one player must be dead.':'You can’t play this on its own right now.'
 const heading=sel.length===2?'Two of a Kind':sel.length===3?'Three of a Kind':label(k,r.revive)
 const action=pairBark?'Play both puppies':sel.length===2?'Steal a card':sel.length===3?'Ask for a card':k==='clone'&&r.top?'Copy '+label(r.top,r.revive):'Play card'
 const targetLabel=kind==='curse'?'Choose a rival to curse':kind==='feed'?'Choose a dead player':kind==='take'?'Whose next draw?':kind==='arm'?'Choose a rival':kind==='self'?'Who takes the attack?':'Choose a player'
 const description=pairBark?'You have both puppies. Choose a rival to save or explode. You keep your turn.':multi?(sel.length===3?'Ask for one card by name.':'Take a random card.')+(stack.includes('arm')?' No duel.':''):playable?explain(effect||k,r.revive):explain(k,r.revive)+' '+(r.waiting?'Wait for this move to finish.':hint)
 const extra=multi?(partners.length?'Add a highlighted third card to ask by name.':''):partners.length?(k==='clone'?'Tap a highlighted card to match from your hand.':!playable&&k.startsWith('dog')?'':'Tap a gold card to make a pair.'):''
 return <div className="actionDock" ref={dock}>
  <div className="selectedInfo">
   <div className="ordered" aria-label="Play order">{order.map((i,idx)=><button key={i} title="Inspect card" aria-label={'Inspect '+label(r.hand[i].k,r.revive)} onClick={()=>peek(r.hand[i])}>
     <CardArt k={r.hand[i].k}/>
     {multi&&<b>{r.hand[i].k==='god'?'Mat':idx===order.length-1?'Top':idx+1}</b>}
   </button>)}</div>
   <div className="explain" aria-live="polite"><h3>{heading}</h3>
    <p>{copying&&copy&&playable&&<strong>{multi?'Clone goes on top as ':'Copy '}{label(copy,r.revive)}. </strong>}{description}</p>
    {extra&&<small>{extra}</small>}
    {dangerous&&<small className="dangerText">Your hidden Exploding Puppy will go off. You’ll need a save.</small>}
   </div>
   <button className="circle little" onClick={clear} aria-label="Clear selection"><X/></button>
  </div>
  {playable&&<div className="actrow">
    {k==='god'&&!multi&&<select aria-label="Play God Dog as" value={as} onChange={e=>{setAs(e.target.value as Key);setAim('')}}>
      <option value="" disabled>Play God Dog as…</option>{r.choices.map(c=><option value={c} key={c}>{label(c,r.revive)}</option>)}
    </select>}
    {kind&&<select className={kind==='take'?'claimTarget':undefined} aria-label={targetLabel} value={chosen} onChange={e=>setAim(e.target.value)}>
     <option value="" disabled>{targetLabel}</option>
     {targets.map(q=><option key={q.id} value={q.id}>{q.id===r.me?'You':q.name}{kind==='take'?'':q.dead?' · Out':q.tower&&['favor','two','three'].includes(kind)?' · Tower ('+q.tower+')':' · '+q.count+' cards'}</option>)}
    </select>}
    {quickPlay?<NowButton r={r} send={send} busy={busy} cardId={r.hand[slot].id!} done={clear}/>:
    <button className="big gold" disabled={busy||(!multi&&k==='god'&&!as)||!!kind&&!chosen} onClick={()=>{send({action:'play',slots:order,v:multi?undefined:as,target:kind?chosen:undefined});clear()}}><Play fill="currentColor"/>{action}</button>}
  </div>}
 </div>
}
function Reactions({r,send,busy,reading}:Props&{reading:boolean}){
 const pending=r.pending!
 const name=(id:string)=>r.me===id?'You':r.players.find(q=>q.id===id)?.name
 const m=!reading&&r.prompt?.kind==='block'?r.prompt:null
 const end=r.prompt?.passAt||pending.until
 const banner=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(m)banner.current?.scrollIntoView({block:'nearest'})},[pending.until,!!m])
 const blocked=pending.n%2===1
 return <div className={'reactionBar '+(m?'respond':'')} ref={banner}>
   <div className="row">
    <div className="playedCards">{pending.cards.map((k,i)=><CardArt key={i} k={k}/>)}</div>
    <div className="declared" aria-live="polite"><h3>{name(pending.who)}{pending.target?' → '+name(pending.target):''}</h3>
     <p>{pending.name}</p>
     <small>{pending.last?name(pending.last)+' played '+(r.top==='clone'?'Clone as ':'')+'Nope. '+(blocked?'Blocked.':'Back in play.'):'Waiting for Nopes…'}</small>
    </div>
    <Clock r={r} until={end}/>
   </div>
   {m?.options.some(o=>o.v==='blind')&&<small>A random miss costs one card. Passing is safe.</small>}
   {m&&<div className="reactChoices">
    {m.options.length===1&&<small>You have no playable Nope. You can pass now or wait.</small>}
    {m.options.map(o=><button key={o.v} disabled={busy} className={'pill '+(o.card||o.v==='blind'?'gold':'')} onClick={()=>send({action:'choose',v:o.v,window:m.until})}>
     {o.card&&<CardArt k={o.card}/>}{o.label}
    </button>)}
   </div>}
   <Timebar key={end} end={deadline(r,end)}/>
 </div>
}
export function HistoryPanel({r}:{r:View}){
 return <><Chain r={r}/><div className="tag">Recent moves</div><div className="events">{r.log.map(l=><div key={l.seq}>{l.key?<CardArt k={l.key}/>:<PawPrint size={20}/>}{l.text}</div>)}</div>
 <details className="more"><summary>Discard pile · newest first</summary>{r.history.map((k,i)=><p className="historyRow" key={i}><CardArt k={k}/>{label(k,r.revive)}</p>)}{!r.history.length&&<p>No cards yet.</p>}</details></>
}
export function Winner({r,send,busy,show}:Props&{show:(s:string)=>void}){
 const win=r.players.find(x=>x.id===r.winner)!
 return <section className="finish paper"><div className="winavatar"><Crown fill="#ffbf2f"/><Avatar dog={win.dog}/></div>
 <h2>{r.me===r.winner?'You win!':win.name+' wins!'}</h2>
 <p>Last pup standing · Round {r.round}</p>
 <div className="results"><div><b>Player</b><b>Played</b><b>Saves</b><b>Wins</b></div>
 {[...r.players].sort((a,b)=>Number(a.dead)-Number(b.dead)||b.wins-a.wins).map(p=><div key={p.id}><strong><Avatar dog={p.dog}/>{p.name}</strong><span>{p.played}</span><span>{p.saves}</span><span>{p.wins}</span></div>)}</div>
 {r.me===r.host?<button className="big gold" disabled={busy} onClick={()=>send({action:'lobby'})}><RotateCcw/>Back to lobby</button>:<div className="waiting">Waiting for the host to reopen the lobby.</div>}
 <button className="big plain" onClick={()=>show('review')}><Trophy/>Round stats &amp; feedback</button>
 <button className="big plain" onClick={()=>show('history')}><History/>Game history</button></section>
}
function BlindHand({r,send,busy}:Props){
 const p=r.players.find(q=>q.id===r.me)!
 const active=r.active===p.id
 const canTry=p.count>0&&(!p.dead||r.revive)
 return <section className="blindHand" aria-label="Cursed hand">
  <div className="blindIntro">
    <CardArt k="curse"/>
    <div><h3>{p.dead?'Still cursed':'You’re cursed'}</h3>
     <p>{p.dead?r.revive?'Your cards stay hidden through revival. Draw safely once you’re back.':'You’re out for the round.':active?'A safe draw or a successful save breaks the curse.':'Your cards stay face down until a safe draw or save.'}</p></div>
  </div>
  {canTry&&<div className="blindAction">
   <button className="big gold" onClick={()=>send({action:'blind'})} disabled={busy||!!r.waiting}>
    <Dices/>{active?'Play a random card':'Try a blind NOW card'}
   </button>
   <small>{r.waiting?'Finish the current action first.':active?'You lose the card if you can’t play it.':'You lose the card if it can’t be played now.'}</small>
  </div>}
  {p.count>0?<div className="blindBacks" aria-hidden="true">{Array.from({length:Math.min(10,p.count)},(_,i)=>
    <div key={i}><Back/></div>)}</div>:<small>You have no cards left.</small>}
 </section>
}
export function Board({r,send,show,busy,sorted,tips,sort}:Props&{show:(v:string)=>void;sorted:boolean;tips:boolean;sort:()=>void}){
 const [selected,setSelected]=useState<{slots:number[];step:number;single?:string}>({slots:[],step:-1})
 const [inspect,setInspect]=useState<Item|null>(null)
 // Keep a single card pinned to its identity. Only a multi-card play depends
 // on that exact table step and the original slot numbers.
 const pinned=selected.single?r.hand.findIndex(c=>c.id===selected.single):-1
 const sel=pinned>=0?[pinned]:selected.step===r.step&&!r.prompt?selected.slots:[]
 const partners=sel.length?matches(r,sel):[]
 const pick=(i:number)=>{
   let slots:number[]
   if(sel.includes(i)){
    slots=sel.filter(j=>i!==j)
    if(slots.length>1&&!match(slots.map(t=>r.hand[t].k),r.combos))slots=[]
   }else slots=partners.includes(i)?[...sel,i]:[i]
   setSelected({slots,step:r.step,single:slots.length===1?r.hand[slots[0]].id:undefined})
 }
 const [tip,setTip]=useState(false)
 const me=r.players.find(p=>p.id===r.me)!,active=r.players.find(p=>p.id===r.active)!
 const mine=r.active===r.me,canDraw=mine&&!r.waiting&&!busy&&!sel.length
 const own=mine&&!r.waiting
 const queuedCard=r.hand.find(c=>c.id&&c.id===r.queuedShuffle)
 const indices=r.hand.map((_,i)=>i)
 if(sorted)indices.sort((a,b)=>label(r.hand[a].k,r.revive).localeCompare(label(r.hand[b].k,r.revive)))
 const scroll=useRef<HTMLDivElement>(null)
 useEffect(()=>{
   // Center only the player strip. Scrolling the page pulls readers away from their hand.
   const strip=scroll.current,chip=strip?.querySelector('.active')
   if(!strip||!chip||strip.scrollWidth<=strip.clientWidth)return
   const a=strip.getBoundingClientRect(),b=chip.getBoundingClientRect()
   strip.scrollBy({left:b.left-a.left+(b.width-a.width)/2,behavior:strip.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 },[r.active])
 const receiver=(id:string)=>id===r.me?'you':r.players.find(q=>q.id===id)?.name
 const claim=active.claim
 const transfer=claim&&!r.waiting?(mine?'Your next draw goes to ':active.name+'’s next draw goes to ')+receiver(claim.by)+', even if it explodes.':''
 const winnerTurn=r.waiting|| (mine?'Your turn':active.name+'’s turn')
 const deadCards=Array.from(new Set(r.hand.map(c=>c.k).filter(k=>isQueuedAction(k)||['nope','watch','feed'].includes(k))))
 const afterlife=deadCards.length?'Still playable while out · '+deadCards.map(k=>label(k,r.revive)).join(', '):'You’re out. A Zombie Defuse can bring you back.'
 const sub=me.cursed?(me.dead?(r.revive?'Your hand stays hidden through revival.':'You’re out for this round.'):own?(r.up?'Face-up Imploding Puppy! A draw will kill you.':'Draw safely to break the curse.'):'Your hand is hidden. Blind plays are random.'):me.dead?(r.revive?afterlife:'You’re out. Follow the rest of the round.'):own?(r.up?'Face-up Imploding Puppy! Avoid drawing.':'Play a teal card or match a gold one. Draw to end your turn.'):r.waiting?'Waiting for the current move to finish.':'Tap a card to read its effect.'
 return <section className="board">
  <Flights r={r}/>
  <div className="tableplayers" ref={scroll}>
  {r.players.map((p,i)=><button key={p.id} data-spot={p.id} className={'playerchip '+(p.id===r.active?'active ':'')+(p.dead?'dead':'')} onClick={()=>show('players')}>
    <span className="position"><Avatar dog={p.dog}/><b>{(i-r.players.findIndex(q=>q.id===r.first)+r.players.length)%r.players.length+1}</b></span><span><strong>{p.id===r.me?'You':p.name}</strong>
    <small>{p.dead?<><Skull size={14}/> Out</>:<><Layers3 size={13}/>{p.count}{p.bot||p.away?' · Bot':''}</>}{p.god&&<Crown size={14}/>} {!!p.marks.length&&<Eye size={14}/>}</small>
    {p.cursed&&<small className="powers curseFlag"><CardArt k="curse"/>Cursed</small>}
    {(p.barking||p.barkVictim||!!p.tower)&&<small className="powers">{(p.barking||p.barkVictim)&&<><CardArt k="bark"/>{p.barkVictim?'×2':'Bark'}</>}{!!p.tower&&<><CardArt k="tower"/>{p.tower}</>}</small>}
    {p.claim&&<small className="powers interception"><CardArt k="take"/><span>→ {receiver(p.claim.by)}</span></small>}</span>
   </button>)}
  </div>
  {r.pending?<Reactions r={r} send={send} busy={busy} reading={!!inspect}/>:<div className={'turnline '+(own?'my':'')}><div className="turncopy" aria-live="polite"><h2>{winnerTurn}</h2><p>{sel.length?'Tap a selected card to remove it. Clear your selection to draw.':transfer||sub}</p></div>
   <div className="chips"><span>{r.direction===1?<RotateCw size={16}/>:<RotateCcw size={16}/>} {r.debt} turn{r.debt===1?'':'s'} left</span>{!r.waiting&&!r.untimed&&<Clock r={r} until={r.time+turnMs}/>}</div>
  </div>}
  <Chain r={r} open={()=>show('history')}/>
  <div className="felt">
    <div className="piles">
    <div className="stack">
    <button data-spot="pile" disabled={!canDraw} onClick={()=>send({action:'draw'})} className={'pile topdeck '+(canDraw?'ready':'')} aria-label="Draw from pile">{r.up?<Face k="up" revive={r.revive}/>:<Back/>}</button>
    <div className="pilecount">Draw pile · {r.pile}</div>
    </div>
    <div className="stack">
    <button data-spot="discard" className="pile discarded" onClick={()=>show('history')} aria-label="View discard pile">{r.top?<div key={r.discard} className="arrive"><Face k={r.top} revive={r.revive}/></div>:<div className="empty"><PawPrint/><span>Empty</span></div>}</button>
    <div className="pilecount">Discard · {r.discard}</div>
    </div>
    </div>
    <aside className="tableactions">
    {r.meter&&!me.cursed&&<button className="risk" onClick={()=>setTip(true)}><span><TriangleAlert size={18}/> Draw risk</span><b>{r.risk}</b><i><em style={{width:r.risk.split('–').at(-1)}}/></i></button>}
    {sel.length?<button className="big draw plain" onClick={()=>setSelected({slots:[],step:r.step})}><X/>Clear selection</button>:<button className={'big draw '+(own?'gold':'plain')} disabled={!canDraw} onClick={()=>send({action:'draw'})}><ArrowDownToLine/>{own?claim?'Draw & give':'Draw & end turn':'Draw card'}</button>}
    {r.packs.includes('good')&&<div className="god"><Crown size={17}/> {r.godFree?'God Dog on mat':'God Dog in play'}</div>}
    </aside>
  </div>
  <button className="journal" onClick={()=>show('history')}>{r.log[0]?.key?<CardArt k={r.log[0].key}/>:<History/>}<span key={r.log[0]?.seq} aria-live="polite">{r.log[0]?.text}</span><ChevronRight/></button>
  <div className="hand">
   <div className="row handtitle"><h3 data-spot="hand">Your hand <span>{me.count}</span></h3><div className="navgroup">
    <button className="glass" aria-label="Nope preferences" title="Nope preferences" onClick={()=>show('prefs')}><SlidersHorizontal/><span className="hideSm">Preferences</span></button>
    {!me.cursed&&<button className={'glass '+(sorted?'sorted':'')} onClick={sort}><ChevronsUpDown size={16}/>{sorted?'Dealt order':'Sort hand'}</button>}
   </div></div>
   {(me.claim||me.tower||me.barking||me.barkVictim||me.god||me.marks.length>0)&&<button className="ownEffects" onClick={()=>show('players')}>
    {me.claim&&<span><CardArt k="take"/>Next draw → {receiver(me.claim.by)}</span>}
    {!!me.tower&&<span><CardArt k="tower"/>{me.tower} Tower cards</span>}
    {(me.barking||me.barkVictim)&&<span><CardArt k="bark"/>{me.barking?'Bark target':'Pair returns on revival'}</span>}
    {me.god&&<span><CardArt k="god"/>God Dog visible</span>}
    {!!me.marks.length&&<span><Eye size={16}/>{me.marks.length} marked</span>}
   </button>}
   {r.canBark&&<button className="big gold barkReady" disabled={busy} onClick={()=>send({action:'bark'})}><CardArt k="bark"/>Trigger both face-up puppies</button>}
   {queuedCard&&<div className="queuedShuffle row">
    <span role="status">{label(queuedCard.k,r.revive)} queued for the next opening.</span>
    <button className="pill" aria-label={queuedCard.k==='now'?'Cancel queued shuffle':'Cancel queued play'} disabled={busy} onClick={()=>send({action:'cancelNow',match:r.match,cardId:r.queuedShuffle})}>Cancel</button>
   </div>}
   {!!sel.length&&<PlaySelection key={selected.single||sel.join('-')} r={r} send={send} busy={busy} sel={sel} clear={()=>setSelected({step:r.step,slots:[]})} peek={setInspect}/>}
   {me.cursed?<BlindHand r={r} send={send} busy={busy}/>:<div className={'rack '+(sel.length?'picking':'')}>
   {indices.map(i=>{
    const {k,mark}=r.hand[i], paired=sel.length?partners.includes(i):matches(r,[i]).length>0
    const highlighted=sel.includes(i),allowed=r.legal[i]&&!sel.length
    const readOnly=!own&&!(k==='feed'&&r.legal[i])
    return <button key={r.hand[i].id??k+i} aria-pressed={highlighted} className={'inhand '+(highlighted?'chosen':allowed?'can':paired?'comboOnly':'')} aria-label={label(k,r.revive)+(highlighted?' · selected':paired&&sel.length?' · add to match':r.legal[i]?' · playable':paired?' · match only':'')+(mark?' · marked':'')} title={tips?explain(k,r.revive):undefined} onClick={()=>readOnly?setInspect(r.hand[i]):pick(i)}>
      <Face k={k} marked={mark} revive={r.revive}/>{(paired||highlighted)&&<span className="pairflag" title={highlighted?'Selected':'Matching cards available'}>{highlighted?<Check size={14}/>:<Layers3 size={14}/>}</span>}
    </button>
   })}
   {!r.hand.length&&<div className="nohand">No cards in hand. Draw on your turn.</div>}
   </div>}
  </div>
  {r.prompt&&r.prompt.kind!=='block'&&!(inspect&&r.prompt.kind==='watch')?<Decision r={r} send={send} busy={busy} m={r.prompt} key={r.step}/>:
   inspect?<CardPreview r={r} send={send} busy={busy} card={inspect} close={()=>setInspect(null)}/>:
   tip&&!r.prompt&&<Modal title="Draw risk" close={()=>setTip(false)}><p>The estimate divides dangerous cards by cards left in the pile. A range protects the identity of anyone hiding an Exploding Puppy. A face-up Imploding Puppy on top is a certain hit.</p><p>Peeks and secret placements can give you better information than this estimate.</p></Modal>}
 </section>
}
