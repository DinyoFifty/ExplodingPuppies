'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {botPace,type View,type Command,type Stats,type Recent,type SavedRoom,label} from '../game/model'
import {Header,Scene,Logo,Landing,Lobby,Modal,Help,StatsPanel,DeckList,Avatar,CardArt,Share,Paused,ExitOptions} from './ui'
import {Reviews} from './reviews'
import {cueSound} from './effects'
import {Board,Reveals,HistoryPanel,Winner,outFor,type ReceivedView} from './play'
import {Preferences,options,type Options} from './preferences'

import {read,save,openProfile,rememberProfile} from './identity'
let audio:AudioContext|undefined
function chime(notes:number[]){
 try{
  audio??=new AudioContext()
  if(audio.state==='suspended')void audio.resume()
  const ctx=audio
  notes.forEach((hz,i)=>{
   const t=ctx.currentTime+i*.08,osc=ctx.createOscillator(),g=ctx.createGain()
   osc.type='sine';osc.frequency.value=hz;osc.connect(g);g.connect(ctx.destination)
   g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.055,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+.17)
   osc.start(t);osc.stop(t+.18)
  })
 }catch{}
}
class RequestError extends Error{
 constructor(message:string,readonly status:number){super(message)}
}
const titles:Record<string,string>={help:'How to play',stats:'My stats',review:'Round stats',share:'Invite friends',exit:'Save or leave?',cards:'Deck breakdown',players:'Players',history:'Game history',prefs:'Nope preferences'}
export default function Home(){
 const [prefs,setPrefs]=useState<Options>(()=>options())
 function remember(o:Options){setPrefs(o);save('preferences',JSON.stringify(o))}
 const [r,setRoom]=useState<ReceivedView|null>(null),[error,setError]=useState(''),[modal,show]=useState(''),[busy,setBusy]=useState(false)
 const [stats,setStats]=useState<Stats|null>(null),[fail,setFail]=useState(false),[sound,setSound]=useState(true),[offline,setOffline]=useState(false)
 const [home,setHome]=useState<{name:string;dog:number;initial:string}|null>(null)
 const token=useRef(''),current=useRef<View|null>(null),lock=useRef(false),audioOn=useRef(true)
 const [resume,setResume]=useState(false)
 const [saved,setSaved]=useState<SavedRoom[]>([]),[loadFailed,setLoadFailed]=useState(false),[refresh,setRefresh]=useState(0)
 function shownext(next:View){
   const v={...next,receivedAt:Date.now()}
   const prev=current.current
   if(prev&&v.code===prev.code&&prev.step>=v.step){
    if(prev.step===v.step&&(prev.botTier!==v.botTier||prev.queuedShuffle!==v.queuedShuffle||prev.layout?.join(',')!==v.layout?.join(','))){
     current.current=v;setRoom(v)
    }
    return
   }
   if(!prev||prev.phase!==v.phase||prev.pausedAt!==v.pausedAt||v.prompt)show('')
   if(audioOn.current&&v.pausedAt==null){
    const cue=prev?.match===v.match&&prev?.pausedAt==null&&prev?.phase==='play'
       ?v.cues?.filter(c=>c.seq>(prev.cues?.at(-1)?.seq||0)).reverse().map(cueSound).find(Boolean):undefined
    if(v.phase==='end'&&v.phase!==prev?.phase)chime(v.me===v.winner?[392,523,659,784]:[349,262,196])
    else if(v.prompt?.kind==='danger')chime([240,170,110])
    else if(cue)chime(cue)
    else if(v.prompt||v.phase==='play'&&v.active===v.me&&(v.turn!==prev?.turn||v.phase!==prev.phase))chime([523,784])
    else if(v.players.length!==prev?.players.length)chime([392,523])
   }
   current.current=v;setRoom(v)
   const who=v.players.find(p=>p.id===v.me)!
   const last=prev?.players.find(p=>p.id===prev.me)
   if(last?.name!==who.name||last.dog!==who.dog)rememberProfile({token:token.current,name:who.name,dog:who.dog})
   if(location.search!=='?room='+v.code)history.replaceState(null,'','/?room='+v.code)
 }
 function reset(){
   const me=current.current?.players.find(p=>p.id===current.current?.me)
   current.current=null;setRoom(null);show('');setOffline(false);setError('')
   setSaved([]);history.replaceState(null,'','/')
   setHome({name:me?.name||read('name'),dog:me?.dog??(Number(read('dog'))||0),initial:''})
 }
 async function request<T=View&{left?:boolean}>(cmd:Command):Promise<T>{
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000)
   try{
    const res=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...cmd,token:token.current}),keepalive:!['view','saved','stats','pups','report'].includes(cmd.action),signal:ctl.signal,cache:'no-store'})
    const data=await res.json() as T&{error?:string}
    if(!res.ok)throw new RequestError(data.error||'Could not connect.',res.status)
    return data
   }finally{clearTimeout(timer)}
 }
 async function send(c:Command){
  if(lock.current)return
  lock.current=true;setBusy(true);setError('')
  const prev=current.current
  if(audioOn.current)chime([380])
  try{
   const data=await request({code:prev?.code,step:prev?.step,...(['create','join','rejoin'].includes(c.action)?{prefs:prefs.reactions}:{}),...c})
   if(c.action==='forget'){setSaved(a=>a.filter(s=>s.code!==c.code));setRefresh(n=>n+1)}
   else if(data.left||c.action==='pause'&&data.pausedAt!=null)reset()
   else if(data.code)shownext(data)
   setOffline(false)
   return true
  }catch(e){
   if(!(e instanceof RequestError)){setError('Connection interrupted. Try again.');return}
   if(c.action==='leave'&&(e.status===403||e.status===404))reset()
   else {
    if(['rejoin','forget','join'].includes(c.action)&&(e.status===403||e.status===404))setSaved(a=>a.filter(s=>s.code!==c.code))
    setError(e.message)
   }
  }finally{lock.current=false;setBusy(false)}
 }
 useEffect(()=>{
   let live=true
   void openProfile().then(({known,token:key,name,dog,persistent})=>{
    if(!live)return
    setPrefs(options(read('preferences')))
    token.current=key
    if(!persistent)setError('Browser storage is off. Enable site data to keep your nickname, rooms and stats.')
    setSound(audioOn.current=read('mute')!=='1')
    const code=new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0,7)||''
    setHome({initial:code,name,dog})
    if(code&&known){
     setResume(true)
     request({action:'rejoin',code}).then(v=>{if(live&&v.code)shownext(v)}).catch(e=>{
      if(live&&e.status!==403)setError(e.status?e.message:'Could not reconnect. Try joining again.')
     }).finally(()=>{if(live)setResume(false)})
    }
   })
   return()=>{live=false}
 },[])
 const roomCode=r?.code
 useEffect(()=>{
   if(!home||roomCode||resume)return
   let live=true
   let timer:ReturnType<typeof setTimeout>
   const load=()=>request<{rooms:SavedRoom[];invites:SavedRoom[]}>({action:'saved'}).then(v=>{
    if(!live)return
    setSaved([...v.rooms,...v.invites])
    setLoadFailed(false)
    clearTimeout(timer)
    if(v.rooms.length||v.invites.length)timer=setTimeout(load,60000)
   }).catch(()=>{if(live)setLoadFailed(true)})
   const visible=()=>{if(!document.hidden)void load()}
   void load()
   document.addEventListener('visibilitychange',visible)
   return()=>{live=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible)}
 },[home,roomCode,resume,refresh])
 useEffect(()=>{
  if(!roomCode)return
  let stop=false, timer:ReturnType<typeof setTimeout>,inFlight=false
  const poll=async()=>{
   if(stop||inFlight)return
   clearTimeout(timer)
   const old=current.current
   if(!old)return
   try{
    if(!lock.current&&!document.hidden){
     inFlight=true
     const data=await request({code:old.code,step:old.step,action:'view',botTier:old.botTier,queuedShuffle:old.queuedShuffle})
     if(!stop&&!lock.current&&current.current===old){setOffline(false);if(data.code)shownext(data)}
    }
   }catch(e){
    if(!stop&&!lock.current){
     if(e instanceof RequestError&&(e.status===404||e.status===403)){reset();setError(e.message)}
     else setOffline(true)
    }
   }finally{
    inFlight=false
    const room=current.current
    if(!stop&&room)timer=setTimeout(poll,document.hidden?5000:room.phase==='play'&&room.pausedAt==null?botPace(room).poll:1250)
   }
  }
  timer=setTimeout(poll,400)
  document.addEventListener('visibilitychange',poll)
  return()=>{stop=true;clearTimeout(timer);document.removeEventListener('visibilitychange',poll)}
 },[roomCode])
 useEffect(()=>{
  if(modal!=='stats'&&modal!=='review')return
  let current=true
  request<Stats>({action:'stats'}).then(s=>{if(current){setStats(s);setFail(false)}}).catch(()=>{if(current){setStats(null);setFail(true)}})
  return ()=>{current=false;setStats(null);setFail(false)}
 },[modal,r?.phase])
 useEffect(()=>{if(error&&roomCode){const t=setTimeout(()=>setError(''),4000);return()=>clearTimeout(t)}},[error,roomCode])
 const report=useCallback((match:string)=>request<Recent>({action:'report',match}),[])
 const close=()=>show('')
 return <main className={(r?.phase||'home')+(prefs.motion?'':' calm')}>
  <Scene home={!r}/>
  <Header room={r} show={show} sound={sound} toggle={()=>{if(!sound)chime([523,784]);save('mute',sound?'1':'0');audioOn.current=!sound;setSound(!sound)}}/>
  {!r?home&&!resume?<Landing taken={async code=>(await request<{taken:number[]}>({action:'pups',code})).taken} send={send} name0={home.name} dog0={home.dog} initial={home.initial} saved={saved} retry={loadFailed?()=>setRefresh(n=>n+1):undefined} error={error} busy={busy} back={()=>{setError('');history.replaceState(null,'','/')}}/>:<div className="connecting"><Logo/><p>{resume?'Rejoining room…':'Shuffling…'}</p></div>:
    r.pausedAt!=null?<Paused r={r} send={send} busy={busy} home={reset} show={show}/>:
    r.phase==='lobby'?<Lobby r={r} send={send} busy={busy} show={show}/>:r.phase==='end'?<Winner r={r} send={send} busy={busy} show={show}/>:<Board key={r.match+r.me+(r.players.find(q=>q.id===r.me)?.cursed?'blind':'normal')} r={r} send={send} busy={busy} show={show} sorted={prefs.sorted} tips={prefs.tips} sort={()=>remember({...prefs,sorted:!prefs.sorted})}/>}
  {r&&r.phase!=='lobby'&&r.pausedAt==null&&<Reveals key={r.match+r.me} r={r}/>}
  {modal&&<Modal title={titles[modal]} close={close} wide={modal==='help'}>
   {modal==='help'&&<Help r={r}/>}
   {modal==='stats'&&<><StatsPanel s={stats} fail={fail}/>{stats&&<button className="big plain reviewButton" onClick={()=>show('review')}>Round stats &amp; feedback</button>}</>}
   {modal==='review'&&(stats?<Reviews history={stats.history||stats.recent||[]} report={report} list={stats.recent||[]} match={r?.phase==='end'?r.match:undefined} rate={async (match,rating)=>{
     const data=await request<Stats>({action:'rate',match,rating})
     setStats(data)
   }}/>:<p>{fail?'Round stats are unavailable. Please try again.':'Loading rounds…'}</p>)}
   {modal==='prefs'&&<Preferences initial={prefs} busy={busy} onSave={async o=>{
     if(await send({action:'preferences',prefs:o.reactions})){remember(o);close()}
   }}/>}
   {r&&modal==='exit'&&<ExitOptions r={r} busy={busy} send={send} home={reset} close={close}/>}
   {r&&modal==='cards'&&<DeckList r={r}/>}
   {r&&modal==='share'&&<><Share r={r}/><p>{r.phase==='lobby'?'Anyone with the link or code can join while the lobby is open.':'New players can join once the host returns to the lobby.'}</p></>}
   {r&&modal==='history'&&<HistoryPanel r={r}/>}
   {r&&modal==='players'&&r.players.map(p=><div className="playerline" key={p.id}><Avatar dog={p.dog}/><div><strong>{p.name}{p.id===r.me?' (you)':''}</strong><small>{p.dead?outFor(r,p.id)+' · ':''}{p.count} cards · {p.wins} wins{p.god?' · God Dog':''}</small>
    {p.cursed&&<small className="historyRow"><CardArt k="curse"/>Cursed · Hand face down</small>}
    {!!p.tower&&<small className="historyRow"><CardArt k="tower"/>Tower of Power · {p.tower} left{p.dead?' · Inactive':''}</small>}
    {p.claim&&<small className="historyRow"><CardArt k="take"/>Next draw goes to {p.claim.by===r.me?'you':r.players.find(q=>q.id===p.claim?.by)?.name}</small>}
    {p.barking&&<small className="historyRow"><CardArt k="bark"/>Barking Puppy face up{p.dead?' · Inactive':''}</small>}
    {p.barkVictim&&<small className="historyRow"><CardArt k="bark"/>Both puppies return on revival</small>}
    {p.marks.map((k,i)=><small className="historyRow" key={i}><CardArt k={k}/>Marked · {label(k,r.revive)}</small>)}</div></div>)}
  </Modal>}
  {r&&(error||offline)&&<div className="toast" role="alert">{error||'Reconnecting…'}</div>}
 </main>
}
