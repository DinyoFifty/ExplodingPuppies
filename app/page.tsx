'use client'
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {Pending} from './pending'
import {About} from './about'
import {Recovery} from './recovery'
import {telemetry} from './telemetry'
import {gameBuild,gameUrl,basePath,configured,debug} from '../game/build'
import {botPace,normalizeCode,twinsEnabled,type View,type Command,type Stats,type Recent,type SavedRoom} from '../game/model'
import {Header,Scene,Logo,Landing,Lobby,Modal,Help,StatsPanel,CardSet,Share,Paused,ExitOptions} from './ui'
import {soundChange} from './effects'
import type {ReceivedView} from './play'
import {Preferences,SettingsPanel} from './preferences'
import {options,type Options,type PreferenceCommand,type PreferenceRecord} from '../game/preferences'
import {PreferenceStore} from './preference-store'
import {GameAudio} from './audio'
import {guardClicks,showPress,stopRepeat} from './input'
import {MovingRows} from './row-motion'
import {rememberTrigger} from './modal'
import {PullPuppy} from './pull-puppy'
import {allowsBoardPull,bindBoardPull,preserveRoomScroll,reloadBoard,takeBoardReload,type BoardRefresh} from './room-scroll'

import {clearGuestData,stopSaving,read,save,openProfile,ProfileSession,nicknameDraft} from './identity'
import {readStats,mergeStats,finishRound} from './guest-stats'
import {leavingTable,recap} from './recap'
import {keepAwake} from './wake'
import {SavedRooms} from './saved-rooms'
import {supportedSchema} from './storage'
import {acceptSnapshot,expiredOnReturn,validView,boundedView,teamUpdate,diagnostic,handshake,onRoomWake,RoomSocket,roomLink,retryDelay,retryLimit,clockOffset} from './transport'
import type {PlayerProfile,ProfileCommand,ProfileFields} from '../game/profile'
const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')
function watchReducedMotion(update:()=>void){
 if(!reduced)return()=>{}
 reduced.addEventListener('change',update)
 return()=>reduced.removeEventListener('change',update)
}
const fastReadMs=1200
const puppyReload=takeBoardReload()
function savedVolume(){
 const raw=read('volume')
 const value=raw.trim()===''?1:Number(raw)
 return Number.isFinite(value)&&value>=0&&value<=1?value:1
}
// Compare bounded, same-step snapshots without transport metadata.
// Layout, presence and queued actions can change even when the step hasn't.
function boardContent(v:ReceivedView){
 return JSON.stringify({...v,version:undefined,now:undefined,receivedAt:undefined,offset:undefined})
}
function replaceUrl(url:string){
 try{history.replaceState(null,'',url)}catch{} // Some embedded frames deny history access.
}
class RequestError extends Error{
 constructor(message:string,readonly status:number,readonly superseded=false){super(message)}
}
class InvalidSnapshot extends Error{
 constructor(){super();void telemetry.report('fallback.snapshot')}
}
class ProtocolMismatch extends RequestError{}
const Reviews=lazy(()=>import('./reviews').then(({Reviews})=>({default:Reviews}),
 ()=>({default:()=><p>Round stats couldn’t load. Reload to try again.</p>})))
const titles:Record<string,string>={settings:'Settings',help:'How to play',stats:'My stats',review:'Round stats',share:'Invite friends',exit:'Save or leave?',players:'Players',history:'Game history',breakdown:'Game history',discard:'Game history',prefs:'Match preferences'}
export default function Home(){
 const [cleared,finish]=useState<boolean>()
 if(cleared!==undefined)return <main className="home"><Scene home/><section className="paper finish" role="status">
  <h2>{cleared?'Data deleted':'Server data deleted'}</h2>
  <p>{cleared?'Your guest profile and saved seats have been removed.':'Your browser blocked storage cleanup. Clear site data for this game before playing again.'}</p>
  <button className="big gold" onClick={()=>location.replace(basePath)}>Back to Home</button>
 </section></main>
 if(!configured)return <main className="home"><Scene home/><section className="paper finish">
  <h2>Puppy Panic</h2>
  <p role="alert">Multiplayer is offline. The game server hasn’t been configured.</p>
  <small className="buildStamp" title={gameBuild}>Build {gameBuild.slice(0,8)}</small>
 </section></main>
 return <Recovery><Game finish={finish}/></Recovery>
}
function Game({finish}:{finish:(clean:boolean)=>void}){
 const [outdated,updateRequired]=useState<'client'|'protocol'|null>(null)
 const workerBuild=useRef('')
 const [summary,setSummary]=useState<ReturnType<typeof recap>>()
 const [serverNotice,setServerNotice]=useState('')
 useEffect(()=>{
  if(!serverNotice)return
  const timer=setTimeout(()=>setServerNotice(''),5000)
  return ()=>clearTimeout(timer)
 },[serverNotice])
 const [prefs,setPrefs]=useState<Options>(()=>options())
 const [animations,setAnimations]=useState({cards:true,ui:true})
 const reduce=useSyncExternalStore(watchReducedMotion,()=>!!reduced&&reduced.matches,()=>false)
 const cardMotion=prefs.motion&&animations.cards&&!reduce
 const uiMotion=prefs.motion&&animations.ui&&!reduce
 const preferences=useRef<PreferenceStore|null>(null)
 const [audio]=useState(()=>new GameAudio())
 const [custom,setCustom]=useState(()=>read('customSounds')!=='0')
 useLayoutEffect(()=>audio.setCustomSounds(custom),[audio,custom])
 const [guard]=useState(guardClicks)
 const remember=useCallback((o:Options)=>{setPrefs(o);void preferences.current?.update(o)},[])
 const sortHand=useCallback(()=>remember({...prefs,sorted:!prefs.sorted}),[prefs,remember])
 const [volume,setVolume]=useState(savedVolume)
 const [speedPending,setSpeedPending]=useState(false)
 const speedLock=useRef<symbol|null>(null)
 const [r,setRoom]=useState<ReceivedView|null>(null),[error,setError]=useState(''),[modal,show]=useState(''),[sending,setSending]=useState<Command|null>(null)
 const pendingAction=sending?.action??''
 const [celebrate,setCelebrate]=useState(false)
 const [awake,setAwake]=useState(()=>read('awake')!=='0')
 const busy=!!pendingAction
 const [teamSession,setTeamSession]=useState(0)
 const [stats,setStats]=useState<Stats|null>(null),[fail,setFail]=useState(false),[sound,setSound]=useState(()=>read('mute')!=='1'),[offline,setOffline]=useState(false)
 const [disconnected,setDisconnected]=useState(()=>typeof window!=='undefined'&&!navigator.onLine)
 const [home,setHome]=useState<(ProfileFields&{initial:string})|null>(null)
 const identity=useRef<ProfileSession|null>(null),rooms=useRef<SavedRooms|null>(null)
 const playerId=useRef(''),current=useRef<ReceivedView|null>(null),lock=useRef<symbol|null>(null),actions=useRef(0)
 const readRoom=useCallback(()=>current.current,[])
 const totals=useRef<Stats|null>(null)
 const syncStats=useCallback((incoming:Stats)=>{
  totals.current=mergeStats(playerId.current,totals.current,incoming)
  setStats(totals.current)
  setFail(false)
 },[])
 const [resume,setResume]=useState(false),[waking,setWaking]=useState(false),[mirror,setMirror]=useState('')
 // Give Home the first paint. Load the table immediately for an invite or saved seat.
 const [table,setTable]=useState<typeof import('./play')>()
 const [tableFailed,setTableFailed]=useState(false)
 const [loaded,setLoaded]=useState(()=>typeof document!=='undefined'&&document.readyState==='complete')
 const onHome=!!home&&!resume&&!r
 const warmTable=onHome&&loaded
 const needsTable=!!r||resume||puppyReload&&!home
 const needsArt=needsTable||['create','join','rejoin','spectate'].includes(pendingAction)
 useEffect(()=>{
  if(table||(!needsTable&&!warmTable))return
  let active=true
  const load=()=>import('./play').then(module=>{
   if(active)setTable(module)
  }).catch(()=>{
   // A failed warm-up is retried on entry. Never block Home or the lobby.
   if(active&&needsTable)setTableFailed(true)
  })
  let frame=0,timer=0
  if(needsTable)void load()
  else frame=requestAnimationFrame(()=>{timer=window.setTimeout(load,0)})
  return()=>{active=false;cancelAnimationFrame(frame);clearTimeout(timer)}
 },[warmTable,needsTable,table])
 const menuVisible=!!home&&!resume&&(!r||r.phase==='lobby')
 useEffect(()=>{
  if(menuVisible&&sound&&volume&&custom)void audio.prepareMenu()
 },[audio,menuVisible,sound,volume,custom])
 const [exhausted,setExhausted]=useState(false)
 const blocked=offline||disconnected||waking||exhausted
 const broadcasts=useRef<BroadcastChannel|null>(null)
 const checkUpdates=useRef<(()=>void)|null>(null)
 const tab=useRef(''),sequence=useRef(0),socket=useRef<RoomSocket|null>(null),revoked=useRef(false)
 const reads=useRef(new Set<AbortController>())
 const stopReads=useCallback(()=>{
  for(const ctl of reads.current)ctl.abort()
  reads.current.clear()
 },[])
 const erased=useRef(false)
 const finishDeletion=useCallback(()=>{
  if(erased.current||!playerId.current)return
  erased.current=true
  stopSaving()
  stopReads()
  current.current=null
  socket.current?.stop()
  try{broadcasts.current?.postMessage({deleted:true})}catch{}
  replaceUrl(basePath)
  finish(clearGuestData(playerId.current))
 },[finish,stopReads])
 const leaseKey=useCallback((code:string)=>'lease.'+playerId.current+'.'+normalizeCode(code),[])
 const lost=useCallback((v:View)=>{
  const epoch=Number(read(leaseKey(v.code)))
  return !v.spectator&&(revoked.current||Number.isSafeInteger(epoch)&&epoch>(v.leaseEpoch??0))
 },[leaseKey])
 const [saved,setSaved]=useState<SavedRoom[]>([]),[loadFailed,setLoadFailed]=useState(false),[refresh,setRefresh]=useState(0)
 // Authoritative state advances immediately. Only bot-only paints may wait
 // for the next frame. A response, room switch or reset supersedes that frame.
 const frame=useRef<number|undefined>(undefined)
 const paintTimer=useRef<number|undefined>(undefined)
 const cancelPaint=useCallback(()=>{
  if(frame.current!==undefined)cancelAnimationFrame(frame.current)
  window.clearTimeout(paintTimer.current)
  frame.current=undefined
 },[])
 useEffect(()=>cancelPaint,[cancelPaint])
 const supersede=useCallback(()=>{
  audio.exit();cancelPaint();stopReads();lock.current=speedLock.current=null;setSpeedPending(false);setSending(null)
  revoked.current=true;setMirror(current.current?.code??'');setWaking(false);show('');socket.current?.stop()
 },[audio,cancelPaint,stopReads])
 // Speed and board share a snapshot so stepping down drops Ultra sampling immediately.
 const present=useCallback((v:ReceivedView)=>{
  setRoom(previous=>{
   if(!previous||v.phase!=='play'||previous.phase!==v.phase||previous.code!==v.code||
      previous.match!==v.match||previous.step!==v.step||previous.leaseEpoch!==v.leaseEpoch||
      previous.me!==v.me)return v
   if(Math.abs((previous.offset??0)-(v.offset??0))<=150&&boardContent(previous)===boardContent(v))return previous
   return v
  })
 },[])
 const paint=useCallback((v:ReceivedView,coalesce=false)=>{
  current.current=v
  if(!coalesce){
   cancelPaint()
   present(v)
  }else if(frame.current===undefined){
   const flush=()=>{
    cancelPaint()
    if(current.current)present(current.current)
   }
   frame.current=requestAnimationFrame(flush)
   // A resumed webview may defer its first animation frame.
   paintTimer.current=window.setTimeout(flush,50)
  }
 },[cancelPaint,present])
 const shownext=useCallback((next:View&{offset?:number},claim=false,priorLease?:string)=>{
   if(!next.spectator&&rooms.current?.dismissed(next.code))return
   const prev=current.current
   if(!acceptSnapshot(prev,next,claim))return false
   if(prev?.phase!==next.phase){
    telemetry.crumb(next.phase==='play'?'playing':next.phase==='end'?'finished':'lobby')
    debug('phase',prev?.phase??'home',next.phase)
   }
   if(prev?.active!==next.active||prev?.turn!==next.turn)debug('turn',next.turn)
   const v={...boundedView(next),receivedAt:Date.now()}
   delete v.resumeToken
   delete v.conflict;delete v.actionSeq;delete v.outcome;delete v.ignored;delete v.duplicate
   if(claim){setSummary(recap(v));setWaking(expiredOnReturn(v))}
   if(claim){revoked.current=false;setMirror('');setExhausted(false)}
   // A successful claim supersedes a stale local marker, never a newer
   // claim from another tab that arrived while this request was pending.
   if(lost(v)&&(!claim||priorLease!==read(leaseKey(v.code)))){paint(v);supersede();return}
   if(claim&&prev){
    // The server has fenced the old visibility sequence. An abandoned
    // request must neither hold the controls nor unlock a later action.
    lock.current=speedLock.current=null
    setSending(null);setSpeedPending(false)
    // Same-tab recovery can reuse both the lease and the room step. Only
    // the server's shared layout and draft survive this boundary.
    if(v.layoutVersion!==undefined||v.prompt?.draft)setTeamSession(n=>n+1)
    audio.restore()
   }
   if(!v.spectator&&(claim||next.resumeToken||prev?.phase!==v.phase||prev?.pausedAt!==v.pausedAt))
    rooms.current?.bind(next)
   if(v.phase!==prev?.phase||v.match!==prev?.match){
    setCelebrate(!claim&&!document.hidden&&v.phase==='end'&&prev?.phase==='play'&&prev.match===v.match)
   }
   if(v.phase==='end'&&prev?.phase==='play'&&prev.match===v.match){
    totals.current=finishRound(playerId.current,totals.current,v)
    setStats(totals.current)
   }
   if(!v.spectator&&v.leaseEpoch&&claim){
    save(leaseKey(v.code),String(v.leaseEpoch))
    try{broadcasts.current?.postMessage({code:v.code,epoch:v.leaseEpoch})}catch{}
   }
   if(prev?.code===v.code&&prev.step===v.step&&prev.match===v.match&&!claim){
    paint(v)
    return
   }
   const fastBot=v.botTier===3&&v.phase==='play'&&v.pausedAt==null&&!v.prompt&&
    v.active!==v.me&&v.players.some(p=>p.id===(v.focus||v.active)&&p.bot)
   if(!prev||prev.phase!==v.phase||prev.pausedAt!==v.pausedAt){
    show(key=>v.phase==='end'&&prev?.match===v.match&&['history','breakdown','discard'].includes(key)?key:'')
   }
   const rollover=prev?.match!==v.match||prev.turn!==v.turn||prev.phase!==v.phase||prev.pausedAt!==v.pausedAt
   if(rollover){
    // Let a short effect finish across ordinary turn changes, even at Ultrafast.
    audio.cancel(true,prev?.phase==='play'&&v.phase==='play'&&prev.match===v.match&&v.pausedAt==null)
    setError('')
   }
   soundChange(audio,prev,v)
   paint(v,fastBot&&!claim&&prev?.match===v.match&&prev.phase===v.phase&&prev.pausedAt==null&&!prev.prompt)
   if(!v.spectator&&(claim||prev?.code!==v.code||prev.phase!==v.phase||prev.pausedAt!==v.pausedAt))rooms.current?.remember(v)
   const query='?room='+v.code+(v.spectator?'&watch=1':'')
   if(location.search!==query||location.hash)replaceUrl(basePath+query)
 },[audio,leaseKey,lost,paint,supersede])
 const reset=useCallback(()=>{
   if(current.current&&!current.current.spectator&&!revoked.current)rooms.current?.home(current.current.code)
   socket.current?.stop()
   lock.current=speedLock.current=null;setSpeedPending(false);setSending(null)
   stopReads()
   sequence.current++
   audio.cancel()
   if(current.current)audio.effect('leave')
   revoked.current=false;setMirror('');setWaking(false);setExhausted(false)
   if(current.current){telemetry.crumb('home');debug('phase',current.current.phase,'home')}
   cancelPaint();current.current=null;setRoom(null);show('');setOffline(false);setError('')
   replaceUrl(basePath)
   setSaved(rooms.current!.list())
   setHome({...identity.current!.latest(),initial:''})
 },[audio,cancelPaint,stopReads])
 const request=useCallback(async function request<T=View&{left?:boolean;offset?:number;same?:boolean}>(cmd:Command|ProfileCommand|PreferenceCommand,ctl=new AbortController(),pollTimeout?:number):Promise<T>{
   if(erased.current)throw Error('Guest retired')
   let start=Date.now()
   const action=cmd.action,room=current.current
   const claim=['create','join','rejoin'].includes(action)
   const bound='code' in cmd&&!!cmd.code&&action!=='pups'&&action!=='forget'&&action!=='spectate'
   if(room&&bound&&!claim&&lost(room))throw new RequestError('Another tab controls this seat.',409,true)
   if(room?.spectator&&bound)throw new RequestError('Watching is read-only.',403)
   const lease=claim||bound?{tabId:tab.current,visibilitySeq:sequence.current,
    leaseEpoch:claim?('leaseEpoch' in cmd?cmd.leaseEpoch:undefined):room?.leaseEpoch}:{}
   const code='code' in cmd?cmd.code:undefined
   const session=claim&&code?rooms.current?.credentials(code):undefined
   const body=JSON.stringify({...session,...cmd,...lease,ordered:claim||undefined,reclaim:claim||action==='view'||undefined,playerId:playerId.current})
   const polling=action==='view'||action==='spectate'&&room?.spectator
   const seq=sequence.current
   const channel=socket.current
   const reply=polling?await channel?.read(body,pollTimeout?fastReadMs:undefined,ctl.signal):undefined
   if(polling&&(ctl.signal.aborted||channel!==socket.current||seq!==sequence.current||document.hidden||room!==current.current||revoked.current))throw Error('Stale poll')
   const timer=setTimeout(()=>{
    if(!ctl.signal.aborted)void telemetry.report('fetch.timeout')
    ctl.abort()
   },polling?pollTimeout??6500:12000)
   const background=['rejoin','getPreferences','profile','view','spectate','saved','stats','pups','report'].includes(action)
   if(background)reads.current.add(ctl)
   try{
    let status:number,data:{reload?:boolean;deleted?:boolean;error?:string;now?:number;offset?:number;superseded?:boolean}
    let protocol=reply?.protocol,build=reply?.build
    if(reply){telemetry.crumb('socket');status=reply.status;data=reply.data as typeof data}
    else{
     start=Date.now()
     const res=await telemetry.request(()=>fetch(gameUrl,{method:'POST',headers:{'Content-Type':'application/json'},body,
      keepalive:!background,signal:ctl.signal,cache:'no-store',credentials:'omit',redirect:'error'}))
     status=res.status
     protocol=res.headers.get('x-game-protocol')??undefined
     build=res.headers.get('x-game-build')??undefined
     try{data=await res.json()}catch(e){
      if(e instanceof SyntaxError&&res.ok)throw new InvalidSnapshot()
      throw e
     }
    }
    if(status===410&&data?.deleted===true)finishDeletion()
    if(erased.current)throw Error('Guest retired')
    const compatibility=handshake(workerBuild.current,protocol,build)
    if(status===409&&data?.reload===true||compatibility==='incompatible'){
     void telemetry.report('fallback.protocol')
     socket.current?.stop();updateRequired('protocol')
     throw new ProtocolMismatch('Game protocol changed. Reload to reconnect.',409)
    }
    if(status>=400)throw new RequestError(typeof data?.error==='string'?data.error:'Could not connect.',status,!!data?.superseded)
    if(compatibility==='legacy'){
     if(claim&&basePath!=='/')setServerNotice('Server update pending. Keep this browser open.')
    }else if(build){
     workerBuild.current=build
     if(compatibility==='changed'){
      setServerNotice('Server updated. Refreshing the table…')
      channel?.stop()
      if(room)window.dispatchEvent(new Event('ep-retry'))
      if(polling)throw Error('Worker changed')
     }
    }
    if(action==='saved'&&!supportedSchema(data))throw new InvalidSnapshot()
    if((bound||claim||action==='spectate')&&action!=='disconnect'&&action!=='leave'&&action!=='save'){
     const v=data as View&{same?:boolean;ignored?:boolean}
     const expected='code' in cmd?cmd.code:undefined
     const ack=v?.code==null&&supportedSchema(v)&&(
      polling&&'step' in cmd&&cmd.step!==undefined&&v.same===true&&v.version===room?.version&&v.leaseEpoch===room?.leaseEpoch&&Number.isSafeInteger(v.now)||
      !claim&&v.ignored===true)
     if(!ack&&(!validView(v)||expected&&v.code!==expected||!!v.spectator!==(action==='spectate')))throw new InvalidSnapshot()
    }
    if(data?.now!=null&&Number.isSafeInteger(data.now))data.offset=clockOffset(data.now,start,Date.now())
    return data as T
   }finally{clearTimeout(timer);reads.current.delete(ctl)}
 },[lost,finishDeletion])
 const step=r?.step
 const send=useCallback(async (c:Command)=>{
  if(lock.current||document.hidden||!navigator.onLine||disconnected||current.current&&blocked&&!revoked.current)return
  const claim=['join','create','rejoin','spectate'].includes(c.action)
  if(!claim&&current.current&&(waking||lost(current.current))){
   if(lost(current.current))supersede()
   return
  }
  // A speed request must never swallow a time-limited response. Both
  // requests still carry the current lease, round and action sequence.
  const speed=c.action==='botSpeed'
  const owner=speed?speedLock:lock
  if(owner.current)return
  const ticket=Symbol(),sentAt=sequence.current
  owner.current=ticket
  if(speed)setSpeedPending(true)
  else if(c.action!=='preview'){setSending(c);setError('')}
  const prev=current.current
  const expired=()=>owner.current!==ticket||prev&&(sentAt!==sequence.current||
   current.current?.code!==prev.code||current.current.leaseEpoch!==prev.leaseEpoch)
  if(c.action==='choose'&&c.v==='pass')audio.effect('pass')
  try{
   if(!prev){
    const profile=identity.current!
    // Bookmark and browser autofill drafts can reach submit without a keystroke.
    if((c.action==='create'||c.action==='join')&&!profile.latest().nickname)profile.edit({nickname:c.name})
    void profile.flush()
   }
   // Bind the tap to the decision the user saw, even if a bot-only
   // render is waiting for the next animation frame.
   const numbered=prev?.leaseEpoch&&!claim&&!prev.spectator
   const priorLease=claim&&c.code?read(leaseKey(c.code)):undefined
   if(mirror&&c.action==='rejoin'&&c.code===mirror){
    const fresh=await request<{rooms:SavedRoom[]}>({action:'saved'})
    if(expired()||read(leaseKey(mirror))!==priorLease)return
    c={...c,...rooms.current?.reclaim(mirror,fresh.rooms)}
   }
   const actionSeq=numbered?++actions.current:undefined
   const match=['play','draw','choose','blind','bark'].includes(c.action)?prev?.match:undefined
   const data=await request({code:prev?.code,step,match,...(['create','join','rejoin'].includes(c.action)?{prefs:preferences.current?.reactions}:{}),...c,actionSeq})
   if(expired())return
   if(data.actionSeq!==undefined&&data.actionSeq!==actionSeq)throw new InvalidSnapshot()
   if(data.ignored||data.duplicate||data.conflict||data.outcome&&data.outcome!=='applied'){
    if(data.code&&shownext(data)===false&&(current.current?.version??0)<=(data.version??0))throw new InvalidSnapshot()
    if(data.conflict&&prev?.phase==='lobby')setError('The table changed. Try again.')
    window.dispatchEvent(new Event('ep-pace'))
    return false
   }
   if(c.action==='forget'||c.action==='leave'){
    setSaved(rooms.current!.drop(c.code||prev!.code,true))
    if(prev)reset()
    else setRefresh(n=>n+1)
   }else if(data.left||c.action==='pause'&&data.pausedAt!=null){
    if(data.code)rooms.current!.remember(data)
    reset()
   }else if(data.code){
    if(c.action==='join'||c.action==='create')rooms.current!.joined(data.code)
    // A delayed speed acknowledgement is a poor clock sample.
    if(shownext(speed&&prev?.step===data.step?{...data,offset:prev?.offset}:data,claim,priorLease)===false){
     // A newer concurrent speed/action reply may already have won.
     if((current.current?.version??0)>(data.version??0))return
     throw new InvalidSnapshot()
    }
    if(speed&&(data.botTier??0)===c.botTier)setError('Bot speed didn’t change. Try again.')
    if(speed||data.botTier&&['draw','play','choose','shuffleNow','alterNow','feedNow','cancelNow'].includes(c.action))window.dispatchEvent(new Event('ep-pace'))
   }
   setOffline(false)
   return true
  }catch(e){
   if(expired())return
   if(!(e instanceof RequestError)||e.status>=500){
    if(prev&&!revoked.current){setOffline(true);window.dispatchEvent(new Event('ep-resync'))}
    else setError('Connection interrupted. Try again.')
    return
   }
   if(e.superseded){
    if(mirror)setError('This room changed again. Tap Play here to retry.')
    else if(prev)supersede()
    else if(claim&&c.code)setMirror(c.code)
    else{setRefresh(n=>n+1);setError('This room changed in another tab. Please try again.')}
    return
   }
   const code=c.code||prev?.code
   if(code&&[403,404,410,422].includes(e.status)&&!prev?.spectator&&c.action!=='spectate'){
    const leaving=c.action==='forget'||c.action==='leave'
    setSaved(rooms.current!.drop(code,leaving||e.status===410))
    if(prev)reset()
    if(leaving)return true
   }
   setError(e.message)
  }finally{
   if(owner.current===ticket){
    owner.current=null
    if(speed)setSpeedPending(false)
    else{setSending(null);checkUpdates.current?.()}
   }
  }
 },[blocked,disconnected,waking,mirror,lost,supersede,audio,request,step,reset,shownext,leaseKey])
 useLayoutEffect(()=>{
   let live=true
   let session:ProfileSession|undefined,store:PreferenceStore|undefined
   let retryTimer:ReturnType<typeof setTimeout>|undefined
   let stopWake:(()=>void)|undefined
   const updated=(event:MessageEvent)=>{
    if(event.data?.type==='ep-build'&&event.data.build!==gameBuild){
     socket.current?.stop()
     updateRequired('client')
    }
   }
   // Listen immediately, but keep the update check, preview sheet and
   // movie decoders out of the document load path. Rejoin starts below.
   const ready=()=>{
    setLoaded(true)
    if(gameBuild==='local')return
    try{
     void navigator.serviceWorker.register(basePath+'sw.js?build='+gameBuild,{scope:basePath,updateViaCache:'none'}).catch(()=>{})
    }catch{}
   }
   if(gameBuild!=='local')try{navigator.serviceWorker?.addEventListener('message',updated)}catch{}
   if(document.readyState==='complete')ready()
   else window.addEventListener('load',ready,{once:true})
   const muted=read('mute')==='1'
   const disposeAudio=audio.mount(!muted,savedVolume())
   const visibility=()=>{
    debug('visibilitychange',document.visibilityState)
    telemetry.crumb(document.hidden?'hide':'show')
    if(document.hidden){void session?.flush();void store?.flush()}
    else session?.restoreLocal()
   }
   const restored=(event:PageTransitionEvent)=>{if(event.persisted)visibility()}
   window.addEventListener('pageshow',restored)
   document.addEventListener('visibilitychange',visibility)
   function network(){setDisconnected(!navigator.onLine)}
   window.addEventListener('offline',network)
   window.addEventListener('online',network)
   const start=async({profile,persistent,recovered,known}:Awaited<ReturnType<typeof openProfile>>)=>{
    if(!live)return
    tab.current||=crypto.randomUUID()
    playerId.current=profile.playerId
    identity.current=session=new ProfileSession(profile,cmd=>request<PlayerProfile|null>(cmd))
    totals.current=readStats(profile.playerId)
    setStats(totals.current)
    const cache=rooms.current=new SavedRooms(profile.playerId)
    const code=roomLink(location.search,location.hash)||(!location.search&&!location.hash?cache.active():'')
    const watching=new URLSearchParams(location.search).get('watch')==='1'
    const initial=code&&(!cache.dismissed(code)||watching)?code:''
    if(code&&!initial)replaceUrl(basePath)
    const homeFields=({nickname,avatarId}:PlayerProfile)=>({
     nickname:code?nickname:nicknameDraft(nickname,location.hash),avatarId,initial
    })
    const localHome=homeFields(profile)
    setHome(localHome)
    if(initial)setResume(true)
    window.addEventListener('pagehide',session.flush)
    window.addEventListener('online',session.flush)
    if(known&&!totals.current)void request<Stats>({action:'stats'}).then(s=>{
     if(live)syncStats(s)
    }).catch(()=>{})
    preferences.current=store=new PreferenceStore(profile.playerId,cmd=>request<PreferenceRecord|null>(cmd))
    setPrefs(store.value)
    setAnimations(store.animations)
    window.addEventListener('online',store.flush)
    window.addEventListener('pagehide',store.flush)
    if(!persistent)setError('Browser storage is off. Enable site data to keep your nickname, rooms and stats.')
    try{
     const channel=broadcasts.current=new BroadcastChannel('ep.lease.'+profile.playerId)
     channel.onmessage=({data})=>{
      if(data?.deleted===true){void request({action:'profile'}).catch(()=>{});return}
      const v=current.current
      if(v&&!v.spectator&&data?.code===v.code&&Number.isSafeInteger(data.epoch)&&data.epoch>(v.leaseEpoch??0))supersede()
     }
    }catch{} // Private webviews can disable both storage events and channels.
    // Fill untouched fields in the open form as each background read finishes.
    const settings=store
    const loadSettings=settings.sync().then(()=>{
     if(live)setPrefs(settings.value)
    }).catch(()=>{if(live)diagnostic('preferences')})
    const user=session
    void user.sync(recovered).then(()=>{
     if(!live||current.current||profile.nickname||profile.avatarId)return
     const restored=homeFields(user.profile)
     if(restored.nickname!==localHome.nickname||restored.avatarId!==localHome.avatarId)
      setHome(previous=>previous===localHome?restored:previous)
    }).catch(()=>{
     if(live&&!current.current)setError('Couldn’t sync your profile. Using this browser’s saved details.')
    })
    if(!initial)return
    // With no local reaction rules, admission already reads them server-side.
    // Reconcile existing local rules before sending them with a seat claim.
    if(!watching&&settings.reactions)await loadSettings
    if(!live)return
    const baseline=read(leaseKey(initial))
    let attempt=0,reader:AbortController|undefined
    const finish=()=>{
     clearTimeout(retryTimer);stopWake?.();reader?.abort();reader=undefined
     setResume(false);setExhausted(false)
    }
    const cancel=()=>{finish();cache.home(initial);reset()}
    const reconnect=async()=>{
     clearTimeout(retryTimer)
     if(!live||current.current||document.hidden||!navigator.onLine)return
     if(!watching&&(cache.dismissed(initial)||read(leaseKey(initial))!==baseline)){finish();reset();return}
     reader?.abort()
     const ctl=reader=new AbortController()
     setExhausted(false)
     try{
      const v=await request({action:watching?'spectate':'rejoin',code:initial,prefs:watching?undefined:store?.reactions},ctl)
      if(!live||ctl!==reader)return
      finish();shownext(v,true,baseline)
     }catch(e){
      if(!live||ctl!==reader)return
      if(!(e instanceof RequestError)||e.status>=500||e.status===429){
       // Keep the room link and membership through a blackout, including
       // when Safari discards the page before it gets its first snapshot.
       if(++attempt>=retryLimit)setExhausted(true)
       else retryTimer=setTimeout(reconnect,retryDelay(attempt-1))
       return
      }
      finish()
      if(e.superseded&&!watching){setMirror(initial);return}
      if(e instanceof ProtocolMismatch)return // Keep the invite URL for the reload.
      if(e.status===403&&!watching)return // Invite without a seat. Offer Watch game.
      if(!watching&&[404,410,422].includes(e.status))cache.drop(initial,e.status===410)
      reset()
      if(e.status!==410)setError(e.message)
     }
    }
    const unbind=onRoomWake(()=>{attempt=0;void reconnect()})
    window.addEventListener('ep-cancel-resume',cancel)
    stopWake=()=>{unbind();window.removeEventListener('ep-cancel-resume',cancel)}
    void reconnect()
   }
   const local=openProfile(SavedRooms.activePlayer)
   if(local instanceof Promise)void local.then(start)
   else void start(local)
   return()=>{
    live=false
    window.removeEventListener('load',ready)
    try{navigator.serviceWorker?.removeEventListener('message',updated)}catch{}
    clearTimeout(retryTimer)
    stopWake?.()
    stopReads()
    lock.current=speedLock.current=null
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pageshow',restored)
    disposeAudio()
    window.removeEventListener('online',network)
    window.removeEventListener('offline',network)
    if(store){
     window.removeEventListener('online',store.flush)
     window.removeEventListener('pagehide',store.flush)
    }
    broadcasts.current?.close();broadcasts.current=null
    if(session){
     void session.flush()
     window.removeEventListener('pagehide',session.flush)
     window.removeEventListener('online',session.flush)
    }
   }
 },[audio,request,reset,shownext,supersede,leaseKey,stopReads,syncStats])
 const hasHome=!!home
 const roomCode=r?.code
 const screen=useRef<HTMLElement>(null)
 const puppy=useRef<HTMLDivElement>(null)
 const pullRefresh=useRef<()=>BoardRefresh|undefined>(undefined)
 const canPull=!!table&&!!r&&allowsBoardPull(r)&&
  !modal&&!blocked&&!busy&&!speedPending&&!mirror&&!outdated
 useLayoutEffect(()=>{
  if(canPull&&screen.current&&puppy.current)
   return bindBoardPull(screen.current,puppy.current,()=>pullRefresh.current?.(),()=>audio.effect('tap'))
 },[canPull,roomCode,r?.match,audio])
 const inLobby=useRef(false)
 useLayoutEffect(()=>{
  const main=screen.current
  if(!main||!roomCode||mirror||outdated)return
  // A scrolled document can otherwise hide the turn banner on the first deal.
  // Leave Safari's separately scrolling lobby and toolbar canvas alone.
  if(inLobby.current&&r?.phase==='play'&&window.scrollY>0&&!CSS.supports('-webkit-touch-callout','none')){
   window.scrollTo({top:0,behavior:'instant'})
  }
  inLobby.current=r?.phase==='lobby'
  const scroller=main.querySelector('.hand')?main:main.querySelector<HTMLElement>('.lobbyScroll')??main.closest<HTMLElement>('#game')
  if(!scroller)return
  const release=preserveRoomScroll(scroller)
  if(!scroller.classList.contains('lobbyScroll'))return release
  // Freeze the ready glow at its current frame during a swipe. No
  // scroll geometry or React state is needed to resume it on idle.
  let idle:number|undefined
  const resume=()=>{
   idle=undefined
   delete scroller.dataset.scrolling
  }
  const scroll=()=>{
   if(idle===undefined)scroller.dataset.scrolling=''
   else window.clearTimeout(idle)
   idle=window.setTimeout(resume,150)
  }
  // Replay the lobby accents together after a real idle interval. A long
  // CSS loop with stationary keyframes still wakes the compositor.
  let rest:number|undefined
  const accent=(name:string)=>name==='readyGlow'||name==='extraSpark'||name==='sweep'
  const replay=()=>{
   window.clearTimeout(rest)
   rest=undefined
   if(document.hidden)return
   for(const a of scroller.getAnimations({subtree:true})){
    if(a instanceof CSSAnimation&&accent(a.animationName)&&a.playState==='finished'&&a.effect?.getTiming().duration)a.play()
   }
  }
  const ended=(event:AnimationEvent)=>{
   if(rest===undefined&&event.elapsedTime>0&&accent(event.animationName))rest=window.setTimeout(replay,4000)
  }
  scroller.addEventListener('animationend',ended)
  document.addEventListener('visibilitychange',replay)
  scroller.addEventListener('scroll',scroll,{passive:true})
  return ()=>{
   window.clearTimeout(rest)
   scroller.removeEventListener('animationend',ended)
   document.removeEventListener('visibilitychange',replay)
   scroller.removeEventListener('scroll',scroll)
   window.clearTimeout(idle)
   resume()
   release?.()
  }
 },[roomCode,r?.phase,r?.match,r?.pausedAt,r?.spectator,mirror,outdated,table])
 useEffect(()=>{
   if(!hasHome)return
   const cache=rooms.current!
   const changed=(e:StorageEvent)=>{
    if(e.key==='ep.guest'&&e.oldValue===playerId.current&&e.newValue===null){
     // Only an authenticated server response may confirm erasure.
     void request({action:'profile'}).catch(()=>{})
     return
    }
    if(e.key==='ep.mute'){
     const enabled=read('mute')!=='1'
     audio.toggle(enabled,false);setSound(enabled)
    }
    if(e.key==='ep.customSounds')setCustom(read('customSounds')!=='0')
    if(e.key==='ep.volume'){const level=savedVolume();audio.setVolume(level);setVolume(level)}
    const store=preferences.current
    if(store&&(e.key==='ep.'+store.animationKeys.cards||e.key==='ep.'+store.animationKeys.ui))setAnimations(store.animations)
    if(store&&e.key==='ep.'+store.key&&e.newValue)setPrefs(store.reload())
    const room=current.current
    if(room&&e.key==='ep.'+leaseKey(room.code)&&lost(room)){supersede();return}
    const code=cache.changed(e.key)
    if(!code)return
    if(cache.dismissed(code)){
     setSaved(cache.drop(code))
     if(current.current?.code===code)reset()
    }
    setRefresh(n=>n+1)
   }
   window.addEventListener('storage',changed)
   return()=>window.removeEventListener('storage',changed)
 },[hasHome,leaseKey,lost,reset,supersede,audio,request])
 useEffect(()=>{
   if(!onHome)return
   const cache=rooms.current!
   let live=true,hidden=document.hidden,version=0,loading:AbortController|undefined
   let timer:ReturnType<typeof setTimeout>
   const load=async()=>{
    const seq=++version
    clearTimeout(timer)
    try{
     loading?.abort()
     const v=await request<{rooms:SavedRoom[];now?:number}>({action:'saved'},loading=new AbortController())
     if(!live||seq!==version||current.current)return
     setSaved(cache.sync(v.rooms,v.now))
     setLoadFailed(false)
    }catch{
     if(!live||seq!==version||current.current)return
     setSaved(cache.list())
     setLoadFailed(true)
    }
    if(!document.hidden)timer=setTimeout(load,60000)
   }
   const hide=()=>{hidden=true;clearTimeout(timer);version++;loading?.abort()}
   const visible=()=>{
    if(document.hidden){if(!hidden)hide();return}
    if(hidden){hidden=false;void load()}
   }
   const restored=(event:PageTransitionEvent)=>{if(event.persisted)visible()}
   if(!hidden)void load()
   document.addEventListener('visibilitychange',visible)
   window.addEventListener('pagehide',hide)
   window.addEventListener('pageshow',restored)
   return()=>{
    live=false;hide()
    document.removeEventListener('visibilitychange',visible)
    window.removeEventListener('pagehide',hide)
    window.removeEventListener('pageshow',restored)
   }
 },[onHome,refresh,request])
 useLayoutEffect(()=>{
  if(!roomCode||mirror||outdated)return
  const channel=socket.current=new RoomSocket(roomCode)
  let stop=false,timer:ReturnType<typeof setTimeout>,inFlight:AbortController|undefined,failures=0,hidden=false,full=true,recover=false
  let requestedVersion=0
  // Storage-restricted tabs may not be able to reclaim their seat on reload.
  // In that case keep the socket and queue a full view behind any current read.
  let pendingPull:(()=>void)|undefined
  function finishPull(){
   pendingPull?.()
   pendingPull=undefined
  }
  function readInPlace(){
   return new Promise<void>(resolve=>{
    pendingPull=resolve
    if(!inFlight)void poll()
   })
  }
  function refreshable(){
   const room=current.current
   if(!room||room.code!==roomCode||!allowsBoardPull(room)||lost(room)||!navigator.onLine||
      stop||hidden||recover||failures||pendingPull||lock.current||speedLock.current)return
   return room
  }
  function savedSeat(room:View){
   return location.search==='?room='+room.code&&read('guest')===playerId.current&&
    !!room.leaseEpoch&&rooms.current?.credentials(room.code)?.resumeEpoch===room.leaseEpoch
  }
  pullRefresh.current=()=>{
   const room=refreshable()
   if(!room)return
   if(!savedSeat(room))return readInPlace()
   return {reload:()=>{
    const latest=refreshable()
    if(!latest||latest.match!==room.match)return
    if(!savedSeat(latest)||!reloadBoard())void readInPlace()
   }}
  }
  // A hint can land while a local write owns the room. If the reply
  // already includes that version, no additional read is necessary.
  checkUpdates.current=()=>{
   const room=current.current
   if(!room||stop||hidden||recover||inFlight||failures||lock.current||requestedVersion<=(room.version??0))return
   clearTimeout(timer)
   timer=setTimeout(poll,0)
  }
  channel.onSync=(update,build)=>{
   const room=current.current
   if(!room||stop||hidden||revoked.current||recover||room.code!==roomCode||room.spectator||
      lost(room)||update.version<=(room.version??0))return
   const next=!full&&!lock.current&&build===workerBuild.current&&teamUpdate(room,update)
   if(next){paint(next,true);return}
   // Coalesce public changes and version gaps behind a single read. Never
   // abort an outstanding socket read to process a notification.
   full=true
   requestedVersion=Math.max(requestedVersion,update.version)
   checkUpdates.current?.()
  }
  const poll=async()=>{
   if(stop||hidden||inFlight||revoked.current)return
   clearTimeout(timer)
   const old=current.current
   if(!old)return
   const seq=sequence.current
   const started=performance.now()
   const pulled=!!pendingPull
   if(pulled)full=true
   const read=inFlight=new AbortController()
   try{
    if((recover||!lock.current)&&!document.hidden){
     requestedVersion=0
     // All fast-forward tiers use the same recovery budget for a stalled read.
     const fastPoll=!old.spectator&&old.phase==='play'&&old.pausedAt==null&&old.botTier
     const pollTimeout=fastPoll?(failures?4500:fastReadMs):undefined
     const rejoin=recover&&!old.spectator
     const data=await request(rejoin?{action:'rejoin',code:old.code,leaseEpoch:old.leaseEpoch,prefs:preferences.current?.reactions}:
      {code:old.code,version:old.version,step:full||channel.needsSnapshot()?undefined:old.step,
       action:old.spectator?'spectate':'view',sync:twinsEnabled&&!old.spectator||undefined,
       botTier:old.botTier,queuedShuffle:old.queuedShuffle},read,pollTimeout)
     if(inFlight===read&&!stop&&(rejoin||!lock.current)&&seq===sequence.current&&current.current===old&&!revoked.current){
      if(data.code){
       if(rejoin&&data.me!==old.me)throw new InvalidSnapshot()
       if(shownext(data,rejoin)===false)throw new InvalidSnapshot()
       recover=false
       full=requestedVersion>(data.version??0)
       if(rejoin&&expiredOnReturn(data)){
        full=true;requestedVersion=Math.max(requestedVersion,(data.version??0)+1)
        return
       }
      }else if(data.same&&data.version===old.version&&data.leaseEpoch===old.leaseEpoch&&data.offset!=null){
       const previous=old
       if(Math.abs((previous.offset??0)-data.offset)>150){
        const synced={...previous,offset:data.offset,now:data.now,receivedAt:Date.now()}
        paint(synced)
       }
      }
      if(failures)void preferences.current?.flush()
      failures=0;setOffline(false);setWaking(false)
     }
    }
   }catch(e){
    if(inFlight!==read||stop||seq!==sequence.current||current.current!==old||(!recover&&lock.current)||revoked.current)return
    if(e instanceof RequestError&&e.superseded){supersede();return}
    if(e instanceof RequestError&&([403,404,410,422].includes(e.status)||old.spectator&&e.status===400)){
     if(!old.spectator)rooms.current!.drop(roomCode,e.status===410)
     reset();setError(e.message)
    }else{
     // Keep the last good table and retry a full snapshot. Repeated bad
     // data gets Retry/Home immediately instead of a long reconnect loop.
     if(e instanceof InvalidSnapshot)channel.stop()
     failures=e instanceof InvalidSnapshot&&failures?retryLimit:failures+1
     full=true;setOffline(true);diagnostic('transport')
     if(failures>=retryLimit){setExhausted(true);channel.stop();void telemetry.report('fallback.exhausted')}
     else telemetry.crumb('retry')
    }
   }finally{
    // A superseded read must never unlock or reschedule the new poll.
    if(inFlight===read&&!stop&&seq===sequence.current){
     inFlight=undefined
     if(pulled||failures||lock.current)finishPull()
     const room=current.current
     if(!hidden&&!revoked.current&&room&&failures<retryLimit){
      const playing=!room.spectator&&room.phase==='play'&&room.pausedAt==null
      const pace=room.spectator?1500:playing?botPace(room).poll:1250
      const elapsed=playing&&room.botTier?performance.now()-started:0
      const urgent=pendingPull||requestedVersion>(room.version??0)&&!lock.current
      const interval=failures?retryDelay(failures-1):urgent?0:pace
      timer=setTimeout(poll,Math.max(0,interval-elapsed))
     }
    }
   }
  }
  function cancelPoll(){
   finishPull()
   clearTimeout(timer)
   inFlight?.abort();inFlight=undefined
  }
  function hide(){
   if(hidden||stop)return
   leavingTable(current.current)
   hidden=true;sequence.current++;cancelPoll();channel.stop();cancelPaint()
   const room=current.current
   if(room&&!room.spectator&&!lost(room))void request({action:'disconnect',code:roomCode}).catch(()=>{})
  }
  function resync(){
   full=true
   paceChanged()
  }
  function paceChanged(){
   if(stop||hidden||failures)return
   // The acknowledged action already superseded the previous view.
   cancelPoll()
   timer=setTimeout(poll,0)
  }
  function drop(){
   if(stop||hidden)return
   leavingTable(current.current)
   sequence.current++;cancelPoll();channel.stop();stopReads();cancelPaint();audio.cancel()
   hidden=true;full=true;setOffline(true)
  }
  function wake(){
   if(document.hidden||stop||revoked.current||!navigator.onLine)return
   if(current.current&&lost(current.current)){supersede();return}
   sequence.current++;cancelPoll();cancelPaint()
   hidden=false;full=true;recover=true;failures=0;channel.rebind()
   setDisconnected(false);setExhausted(false);setWaking(true);void poll()
  }
  const unbind=onRoomWake(wake)
  const visible=()=>{if(document.hidden)hide()}
  if(!navigator.onLine)drop()
  else if(document.hidden)hide()
  else timer=setTimeout(poll,current.current?.phase==='play'&&!current.current.spectator&&
   (current.current.botTier||expiredOnReturn(current.current))?0:400)
  document.addEventListener('visibilitychange',visible)
  document.addEventListener('freeze',hide)
  window.addEventListener('pagehide',hide)
  window.addEventListener('offline',drop)
  window.addEventListener('ep-pace',paceChanged)
  window.addEventListener('ep-resync',resync)
  return()=>{
   stop=true;checkUpdates.current=null;pullRefresh.current=undefined;cancelPoll();channel.stop()
   if(socket.current===channel)socket.current=null
   document.removeEventListener('visibilitychange',visible)
   document.removeEventListener('freeze',hide)
   unbind()
   window.removeEventListener('pagehide',hide)
   window.removeEventListener('offline',drop)
   window.removeEventListener('ep-pace',paceChanged)
   window.removeEventListener('ep-resync',resync)
  }
 },[roomCode,mirror,outdated,audio,cancelPaint,stopReads,lost,paint,request,reset,shownext,supersede])
 const statsView=modal==='stats'||modal==='review'?modal:r?.phase==='end'&&!r.spectator?'end':''
 useEffect(()=>{
  if(!statsView)return
  let current=true
  const ctl=new AbortController()
  request<Stats>({action:'stats'},ctl).then(s=>{if(current)syncStats(s)}).catch(()=>{if(current)setFail(true)})
  return ()=>{current=false;ctl.abort();setFail(false)}
 },[statsView,r?.match,request,syncStats])
 useEffect(()=>{if(error&&roomCode){const t=setTimeout(()=>setError(''),4000);return()=>clearTimeout(t)}},[error,roomCode])
 useEffect(()=>{if(modal==='prefs')audio.effect('prefs')},[modal,audio])
 const report=useCallback((match:string,ctl:AbortController)=>request<Recent>({action:'report',match},ctl),[request])
 function backHome(){
  if(roomCode&&!revoked.current)void request({action:'disconnect',code:roomCode}).catch(()=>{})
  reset()
 }
 const close=()=>show('')
 async function erase(){
  if(current.current||lock.current||!home||resume||disconnected)throw Error('Return to Home first')
  for(let i=0;i<4;i++){
   const receipt=await request<{deleted?:boolean;pending?:boolean}>({action:'deleteData',v:'DELETE'})
   if(receipt?.deleted===true){finishDeletion();return true}
   if(receipt?.pending!==true)throw Error('No confirmation')
   await new Promise(resolve=>setTimeout(resolve,800))
  }
  return false
 }
 const input={onPointerDownCapture:showPress,onKeyDownCapture:stopRepeat,onChangeCapture:(e:React.FormEvent)=>{
  if(e.target instanceof HTMLSelectElement&&!e.target.matches(':disabled,[aria-disabled="true"]'))audio.effect('toggle')
 },onClickCapture:(e:React.MouseEvent)=>{
  guard(e)
  if(e.defaultPrevented)return
  const target=(e.target as Element).closest<HTMLElement>('button,summary,input[type=checkbox]')
  if(target?.matches('button:not(:disabled)'))rememberTrigger(target)
  if(!target||target.matches(':disabled,[aria-disabled="true"],.sound,.lobbyPrefs,[aria-label="Match preferences"],[data-cue]'))return
  const fallback=target.matches('[role=switch],input')?'toggle':'tap'
  audio.menuEffect(target.getAttribute('data-menu-sound'),fallback,target.getAttribute('aria-checked')==='true')
 }}
 const away=summary&&summary.match===r?.match?summary.text:undefined
 const visibleRecap=away&&!blocked&&!modal&&r?.pausedAt==null&&!r?.prompt&&!r?.attacked
 useEffect(()=>{
  if(!visibleRecap)return
  const timer=setTimeout(()=>setSummary(undefined),7000)
  return ()=>clearTimeout(timer)
 },[visibleRecap,summary])
 const playing=awake&&r?.phase==='play'&&r.pausedAt==null&&!r.spectator&&!blocked&&!mirror&&!outdated
 useEffect(()=>{
  if(playing&&navigator.wakeLock)return keepAwake(navigator.wakeLock)
 },[playing,r?.match])
 const unavailable=busy||blocked
 const notice=disconnected?'Offline. Waiting for a connection…':r&&!exhausted?(offline||waking?'Reconnecting…':error||serverNotice):''
 const historyOpen=['history','breakdown','discard'].includes(modal)
 const historyReaction=historyOpen&&r?.phase==='play'&&r.pausedAt==null&&!r.spectator&&r.prompt?.kind==='block'
 if(outdated)return <main><section className="paper finish">
  <h2>{outdated==='protocol'?'Game versions differ':'Game updated'}</h2>
  <p>{outdated==='protocol'?'The server needs a different game protocol. Reload to reconnect to this room.':'Reload to use the new version and reconnect.'}</p>
  <button className="big gold" onClick={()=>location.reload()}>Reload room</button>
 </section></main>
 if(mirror)return <main {...input}><section className="paper finish paused">
  <h2>Playing in another tab</h2>
  <p>This tab has stopped sending moves.</p>
  <button className="big gold" disabled={busy||disconnected} onClick={()=>send({action:'rejoin',code:mirror})}>Play here</button>
  <button className="big plain" onClick={reset}>Back to home</button>
  {error&&<p role="alert">{error}</p>}
 </section></main>
 // Keep the felt and recovery controls mounted while a pull restores the seat.
 const refreshing=puppyReload&&(!home||resume||r?.phase==='play'&&!table&&!tableFailed)
 const saveVolume=(level:number)=>{audio.setVolume(level);save('volume',String(level));setVolume(level)}
 // Show the saved speaker choice even before Safari unlocks audio on the first tap.
 const audible=sound&&volume>0
 const soundControls={sound:audible,toggle:()=>{
  if(volume===0)saveVolume(1)
  audio.toggle(!audible);save('mute',audible?'1':'0');setSound(!audible)
  if(!audible)audio.effect('toggle')
 }}
 return <CardSet active={loaded&&needsArt} motion={loaded&&cardMotion} match={r?.match} viewer={r?.me} revive={r?.revive} futureArt={table?.futureArt}>
  {!r&&!resume&&!refreshing&&<Scene home/>}
 <main key={r?'room':'home'} ref={screen} {...input}
  data-sending={r?.phase==='play'&&!blocked&&(busy&&pendingAction!=='arrange'||speedPending)||undefined} data-palette={r?.palette} className={(r?.phase||'home')+(uiMotion?'':' calm')+(cardMotion?'':' stillCards')}>
  <Pending.Provider value={blocked?null:sending}><Recovery room={r}>
  {(refreshing||r&&home&&!resume)&&<Scene home={false}/>}
  {home&&!resume&&(r?.phase!=='play'||r.spectator||r.pausedAt!=null)&&<Header room={r} show={key=>r?.spectator&&key==='exit'?reset():show(key)} {...soundControls}/>}
  {refreshing?<span className="handAssist" role="status">Refreshing game…</span>:
   !r?home&&!resume?<Landing preview={breed=>audio.menuEffect(breed,'tap',false)} taken={(code,ctl)=>request<{taken:number[];playing:boolean}>({action:'pups',code},ctl)} send={send} name0={home.nickname} dog0={home.avatarId} edit={change=>identity.current!.edit(change)} initial={home.initial} saved={saved} retry={loadFailed?()=>setRefresh(n=>n+1):undefined} error={error} busy={unavailable} back={()=>{setError('');replaceUrl(basePath)}}/>:<div className="connecting"><Logo/><p>{resume?'Rejoining room…':'Shuffling…'}</p></div>:
    !r.spectator&&r.pausedAt!=null?<Paused r={r} send={send} busy={unavailable} home={backHome} show={show}/>:
    !r.spectator&&r.phase==='lobby'?<Lobby r={r} readRoom={readRoom} send={send} busy={unavailable}
      savingBots={!blocked&&(pendingAction==='bot'||pendingAction==='kick')} savingSetup={!blocked&&['preset','pack','revive','curse','extraPuppies','meter','combos','quick','full','untimed','reaction','first'].includes(pendingAction)} show={show}/>:
    !table?<div className="connecting" role="status">{tableFailed?
     <><p>Couldn’t load the table.</p><button className="big gold" onClick={()=>location.reload()}>Reload room</button></>:
     <p>Loading table…</p>}</div>:
    r.spectator?<table.Spectator r={r} home={reset}/>:
    r.phase==='end'?<table.Winner celebrate={celebrate} r={r} away={away} send={send} busy={unavailable} show={show}/>:<table.Board readRoom={readRoom} away={away} {...soundControls} teamSession={teamSession} effect={audio.effect} speedPending={speedPending} covered={!!modal||blocked} historyReaction={historyReaction} key={r.match+r.me+(r.players.find(q=>q.id===r.me)?.cursed?'blind':'normal')} r={r} send={send} busy={unavailable} show={show} cardMotion={cardMotion} uiMotion={uiMotion} sorted={prefs.sorted} tips={prefs.tips} sort={sortHand}/>}
  {table&&r&&r.phase!=='lobby'&&r.pausedAt==null&&<table.Reveals key={r.match+r.me} r={r}/>}
  {!r&&modal==='about'&&<About close={close} erase={erase}/>}
  {modal&&modal!=='about'&&<Modal title={titles[modal]} close={close} wide={modal==='help'} collapseTitle={modal==='help'}
   dock={table&&historyReaction&&<table.ReactionTray r={r} send={send} busy={unavailable}/>}>
   {!r&&modal==='settings'&&<SettingsPanel awake={awake} setAwake={on=>{save('awake',on?'1':'0');setAwake(on)}} motion={prefs.motion} custom={custom} volume={volume} muted={!sound} setVolume={saveVolume}
    setMotion={motion=>remember({...prefs,motion})}
    animations={animations} setAnimation={(kind,on)=>{
     const store=preferences.current
     if(store)save(store.animationKeys[kind],on?'1':'0')
     setAnimations(previous=>({...previous,[kind]:on}))
    }}
    setCustom={enabled=>{save('customSounds',enabled?'1':'0');setCustom(enabled)}}/>}
   {modal==='help'&&<Help r={r}/>}
   {modal==='stats'&&<><StatsPanel s={stats} fail={fail}/>{stats&&<button className="big plain reviewButton" onClick={()=>show('review')}>Round stats &amp; feedback</button>}</>}
   {modal==='review'&&(stats?<Suspense fallback={<p>Loading rounds…</p>}><Reviews history={stats.history||stats.recent||[]} report={report} list={stats.recent||[]} match={r?.phase==='end'?r.match:undefined} rate={async (match,rating)=>{
     const data=await request<Stats>({action:'rate',match,rating})
     syncStats(data)
   }}/></Suspense>:<p>{fail?'Round stats are unavailable. Please try again.':'Loading rounds…'}</p>)}
   {modal==='prefs'&&<Preferences initial={prefs} busy={unavailable} onSave={async o=>{
     if(await send({action:'preferences',prefs:o.reactions})){remember(o);close()}
   }}/>}
   {r&&modal==='exit'&&<ExitOptions r={r} busy={unavailable} send={send} home={backHome} close={close}/>}
   {r&&modal==='share'&&<><Share r={r} expanded/><p>{r.phase==='lobby'?'Anyone with the link or code can join while the lobby is open.':'New players can join once the host returns to the lobby.'}</p></>}
   {table&&r&&historyOpen&&<table.HistoryPanel away={away} r={r} section={modal} key={r.match}/>}
   {table&&r&&modal==='players'&&<table.TeamRoster r={r}/>}
  </Modal>}
  {(r||resume)&&exhausted&&!disconnected&&<Modal title="Connection lost" priority={4}><p>The room is unavailable.</p> <button className="pill" onClick={()=>window.dispatchEvent(new Event('ep-retry'))}>Retry</button> <button className="pill" onClick={()=>resume?window.dispatchEvent(new Event('ep-cancel-resume')):reset()}>Home</button></Modal>}
  {canPull&&<div className="pullPuppy" ref={puppy} role="status">
   <PullPuppy/>
   <span className="handAssist">Refreshing game…</span>
  </div>}
  <MovingRows scope={screen} selector=".toast" sequence={notice?'shown':'hidden'} disabled={!uiMotion} depart>
   {notice&&<div className="toast" role="status">{notice}</div>}
  </MovingRows>
  </Recovery></Pending.Provider>
 </main></CardSet>
}
