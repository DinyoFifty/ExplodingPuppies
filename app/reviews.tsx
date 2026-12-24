'use client'
import {useEffect,useRef,useState} from 'react'
import {ChartNoAxesColumn,Check,ChevronRight,MessageSquarePlus} from 'lucide-react'
import {tags,label,type Rating,type RoundSummary,type Recent,type Key} from '../game/model'
import {CardArt} from './ui'

type Rate=(match:string,rating:Rating|null)=>Promise<void>
function duration(ms:number){
 const s=Math.round(ms/1000)
 if(s<60)return s+'s'
 return Math.floor(s/60)+'m '+s%60+'s'
}
function RoundNumbers({list}:{list:Recent[]}){
 const total=(v:(g:Recent)=>number)=>list.reduce((a,g)=>a+v(g),0)
 const n=total(g=>g.waits.count),revived=total(g=>g.waits.revived)
 const peak=Math.max(...list.map(g=>g.peak))
 const plays=total(g=>g.waits.plays)
 const many=list.length>1
 const cells=[
  [duration(total(g=>g.ms)/list.length),many?'Avg. length':'Duration'],
  [Math.round(total(g=>g.turns)/list.length),many?'Avg. turns':'Turns'],
  [peak||'0','Most owed']
 ]
 return <>
  <div className="statgrid roundGrid">{cells.map(([v,key])=><div key={key}><b>{v}</b><small>{key}</small></div>)}</div>
  {list.some(g=>g.revive)&&<div className="waitReport">
   <strong>Time out in Zombie mode</strong>
   {n?<><div className="waitTimes"><span>Average <b>{duration(total(g=>g.waits.ms)/n)}</b></span>
    <span>Longest <b>{duration(Math.max(...list.map(g=>g.waits.longest)))}</b></span></div>
    <small>{n} {n===1?'wait':'waits'} · {revived} {revived===1?'revival':'revivals'} · {n-revived} until round end</small>
    <small>{plays?plays+' '+(plays===1?'play':'plays')+' while out. Players acted during '+total(g=>g.waits.active)+' of '+n+' waits.':'No one played a card while out.'}</small>
    <small>Human seats only. Pauses and the final elimination don’t count.</small></>:<small>No one sat out before the final elimination.</small>}
  </div>}
 </>
}
function Trends({list,history}:{list:Recent[];history:RoundSummary[]}){
 const [size,setSize]=useState(''),[zombie,setZombie]=useState(''),[mode,setMode]=useState(history.some(g=>g.people>1)?'friends':'solo')
 const table=(g:RoundSummary)=>mode==='friends'?g.people>1:g.people===1
 const matches=(g:RoundSummary)=>(!size||g.size===Number(size))&&(!zombie||g.revive===(zombie==='on'))
 const base=history.filter(table)
 const n=base.filter(matches).length
 const games=list.filter(table).filter(matches)
 const ratings=games.flatMap(g=>g.ratings)
 const flags=ratings.filter((v,i)=>ratings.findIndex(q=>q.card===v.card&&q.tag===v.tag)===i)
   .map(v=>({...v,total:ratings.filter(q=>q.card===v.card&&q.tag===v.tag).length})).sort((a,b)=>b.total-a.total)
 const held=Array.from(new Set(games.flatMap(g=>g.held))).map(k=>{
  const drawn=games.filter(g=>g.held.includes(k))
  return {k,n:drawn.length,unused:drawn.filter(g=>!g.played.includes(k)).length}
 }).filter(v=>v.n>=3&&v.unused>0&&v.k!=='boom'&&v.k!=='streak').sort((a,b)=>b.unused/b.n-a.unused/a.n||b.n-a.n)
 return <>
  <div className="reviewFilters">
   <select aria-label="Table type" value={mode} onChange={e=>{setMode(e.target.value);setSize('')}}>
    <option value="friends">With friends</option><option value="solo">Solo with bots</option>
   </select>
   <select aria-label="Player count" value={size} onChange={e=>setSize(e.target.value)}>
    <option value="">All sizes</option>{Array.from(new Set(base.map(g=>g.size))).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} players</option>)}
   </select>
   <select aria-label="Zombie rules" value={zombie} onChange={e=>setZombie(e.target.value)}>
    <option value="">Both modes</option><option value="on">Zombie on</option><option value="off">Zombie off</option>
   </select>
  </div>
  <small>All recorded {mode==='friends'?'rounds with at least two human seats':'solo rounds'}. Player count includes bots.</small>
  {mode==='friends'?<div className="reviewProgress">
   <div className="row"><b>{n>=20?'Ready to review':'Playtest progress'}</b><span>{n>=20?n+' games':n+' / 20 games'}</span></div>
   <div><i style={{width:Math.min(100,5*n)+'%'}}/></div>
   <small>{n>=20?'Compare the feedback and unused cards for this group.':'Aim for 20 to 30 games before changing the mix.'}</small>
  </div>:<p className="fine">{n} practice {n===1?'game':'games'}. These don’t count toward multiplayer progress.</p>}
  {n>0&&<small>Details below cover {games.length} matching games from the last 30 detailed {mode==='friends'?'multiplayer':'solo'} reports.</small>}
  {games.length>0&&<>
   <RoundNumbers list={games}/>
   <h3>Table feedback</h3>
   {flags.length?flags.map(f=><div className="reviewLine" key={f.card+f.tag}><CardArt k={f.card}/><span>{label(f.card,zombie!=='off')}<small>{tags[f.tag]}</small></span><b>×{f.total}</b></div>):<small>No one has flagged a card in these games.</small>}
   <h3>Cards you didn’t play</h3>
   <small>Games where you held a card but never played it. Shown after you’ve held it in at least three rounds. Steals and transfers can affect these counts.</small>
   {held.length?held.slice(0,5).map(v=><div className="reviewLine" key={v.k}><CardArt k={v.k}/><span>{label(v.k,zombie!=='off')}</span><b>{v.unused} / {v.n}</b></div>):<small>No repeated unused cards yet.</small>}
  </>}
 </>
}
function Feedback({g,rate}:{g:Recent;rate:Rate}){
 const [card,pick]=useState<Key|''>(g.mine?.card||''),[tag,choose]=useState<Rating['tag']|''>(g.mine?.tag||'')
 const [status,set]=useState('')
 const sorted=g.pool.slice().sort((a,b)=>label(a,g.revive).localeCompare(label(b,g.revive)))
 async function submit(value:Rating|null){
  set('Saving…')
  try{
   await rate(g.match,value)
   set(value?'Feedback saved.':'Feedback removed.')
   if(!value){pick('');choose('')}
  }catch{set('Couldn’t save. Try again.')}
 }
 const busy=status==='Saving…'
 return <div className="rate">
  <h3>Flag a card</h3>
  <small>Optional. Other players in this round can see the tally without names. Pick one card per round.</small>
  <div className="row">{card&&<CardArt k={card}/>}<select aria-label="Card to flag" disabled={busy} value={card} onChange={e=>{pick(e.target.value as Key);set('')}}>
   <option value="" disabled>Choose a card</option>
   {sorted.map(k=><option value={k} key={k}>{label(k,g.revive)}</option>)}
  </select></div>
  <div className="ratingTags">{(Object.keys(tags) as Array<Rating['tag']>).map(k=>
   <button key={k} disabled={busy} className="pill" aria-pressed={tag===k} onClick={()=>{choose(k);set('')}}>{tags[k]}</button>)}</div>
  <div className="row"><button className="big gold" disabled={!card||!tag||busy||g.mine?.card===card&&g.mine?.tag===tag} onClick={()=>card&&tag&&submit({card,tag})}><Check/>{g.mine?'Update':'Save feedback'}</button>
  {g.mine&&<button className="pill" disabled={busy} onClick={()=>submit(null)}>Remove</button>}</div>
  <small role="status">{status}</small>
 </div>
}
type Report=(match:string,ctl:AbortController)=>Promise<Recent>
function RoundDetails({summary,list,report,rate}:{summary:RoundSummary;list:Recent[];report:Report;rate:Rate}){
 const recent=list.find(v=>v.match===summary.match)
 const [older,setOlder]=useState<Recent>()
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  if(recent||summary.summaryOnly)return
  const ctl=new AbortController()
  report(summary.match,ctl).then(g=>{if(!ctl.signal.aborted)setOlder(g)}).catch(()=>{if(!ctl.signal.aborted)setFailed(true)})
  return()=>ctl.abort()
 },[recent,summary.match,summary.summaryOnly,report])
 const g=recent||older
 if(summary.summaryOnly)return <p>This game counts toward your totals. Detailed playtest data wasn’t recorded.</p>
 if(!g)return <p>{failed?'Couldn’t load round details.':'Loading round…'}</p>
 return <>
  <small>{g.people} human {g.people===1?'seat':'seats'} · {g.size-g.people} {g.size-g.people===1?'bot':'bots'} · {g.revive?'Zombie on':'Zombie off'}{g.quick?' · Quick':''}{g.curse?' · Curse on':''}</small>
  <RoundNumbers list={[g]}/>
  <Feedback g={g} rate={rate}/>
 </>
}
// A vertical read, pinch or Safari edge gesture must never switch views.
export function reviewSwipe(dx:number,dy:number){
 return Math.abs(dx)>=44&&Math.abs(dx)>1.6*Math.abs(dy)?(dx<0?'trends':'round'):null
}
export function Reviews({list,history,match,rate,report}:{list:Recent[];history:RoundSummary[];match?:string;rate:Rate;report:Report}){
 const [id,select]=useState(match||history[0]?.match)
 const [{trends,switched},setView]=useState({trends:!match,switched:false})
 const root=useRef<HTMLDivElement>(null)
 const swipe=useRef<{x:number;y:number;id:number}|null>(null)
 function show(next:boolean){
  if(next===trends)return
  const box=root.current?.closest('.modal')
  if(box)box.scrollTop=0
  setView({trends:next,switched:true})
 }
 const g=history.find(v=>v.match===id)||history[0]
 if(!g)return <p className="fine">No timestamped rounds for this browser profile. Earlier scores are still in My stats.</p>
 return <div className="roundReview" ref={root}
  onTouchStart={e=>{
   const point=e.touches[0]
   swipe.current=e.touches.length===1&&point.clientX>28&&point.clientX<window.innerWidth-28&&
    !(e.target as Element).closest('input,select,textarea,a,.rate,button:not(.reviewTabs button)')
    ?{x:point.clientX,y:point.clientY,id:point.identifier}:null
  }}
  onTouchMove={e=>{
   const start=swipe.current,point=e.touches[0]
   if(!start)return
   if(e.touches.length!==1){swipe.current=null;return}
   const dy=Math.abs(point.clientY-start.y)
   if(dy>10&&dy>=Math.abs(point.clientX-start.x))swipe.current=null
  }}
  onTouchCancel={()=>{swipe.current=null}}
  onTouchEnd={e=>{
   const start=swipe.current,point=e.changedTouches[0]
   swipe.current=null
   if(!start||e.touches.length||point.identifier!==start.id)return
   const next=reviewSwipe(point.clientX-start.x,point.clientY-start.y)
   if(next)show(next==='trends')
  }}>
  <div className="reviewTabs" role="group" aria-label="Round stats view" data-trends={trends}>
   <button aria-pressed={!trends} onClick={()=>show(false)}><MessageSquarePlus size={18}/>By round</button>
   <button aria-pressed={trends} onClick={()=>show(true)}><ChartNoAxesColumn size={18}/>Trends</button>
  </div>
  {/* Keep filters and unfinished feedback when revisiting either view. */}
  {(trends||switched)&&<div className="reviewPane" hidden={!trends}>
   <Trends list={list} history={history}/>
  </div>}
  {(!trends||switched)&&<div className="reviewPane byRound" hidden={trends}>
   <select aria-label="Completed round" value={g.match} onChange={e=>select(e.target.value)}>
    {history.map((v,i)=><option key={v.match} value={v.match}>{i===0?'Latest · ':''}{new Date(v.finished).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})} · {v.size}P</option>)}
   </select>
   <small>Finish times in {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
   {g.won!=null&&<p><b>{g.won?'Win':'Loss'}</b>{g.placement!=null&&' · Place '+g.placement}</p>}
   <RoundDetails key={g.match} summary={g} list={list} report={report} rate={rate}/>
   <button className="pill" onClick={()=>show(true)}>Compare rounds <ChevronRight/></button>
  </div>}
 </div>
}
