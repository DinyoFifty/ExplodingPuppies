// Disposable browser fixtures. Render the real components without a network session.
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Header,Landing,Lobby,Modal,Scene,StatsPanel} from '../app/ui'
import {SettingsPanel} from '../app/preferences'
import {Board} from '../app/play'
import {packList} from '../game/model'
import {PullPuppy} from '../app/pull-puppy'
import {bindBoardPull,preserveRoomScroll} from '../app/room-scroll'
import '../app/globals.css'

const root=createRoot(document.getElementById('game'))
const players=Array.from({length:10},(_,i)=>({
 id:'p'+i,name:i===1?'WWWWWWWWWWWWWWWW':'Puppy '+i,dog:i,bot:i>0,dead:false,marks:[],count:8
}))
const hand=['favor','skip','nope','see','attack','dog4','dog5','defuse'].map((k,i)=>({k,id:'c'+i}))
const table={code:'ABCDEFG',host:'p0',me:'p0',match:'fixture',active:'p0',first:'p0',players,
 packs:packList,revive:true,balanced:true,hand,legal:hand.map(()=>true),steals:[],log:[],direction:1,
 debt:1,untimed:true,turn:6,pile:20,discard:3,top:'skip',godFree:true,extraPuppies:{enabled:true,excluded:[]}}
const noop=()=>{}
const stats={wins:32,games:80,saves:120,tricks:3500,draws:800,deaths:48}
let release
window.renderFixture=screen=>{
 release?.()
 const phase=screen==='lobby'?'lobby':['board','target','single','preview'].includes(screen)?'play':'home'
 const r={...table,phase}
 if(screen==='preview')r.active='p1'
 if(screen==='target'||screen==='single')r.prompt={kind:'target',title:'Choose a player',desc:'Choose a rival.',
  options:players.slice(1,screen==='single'?2:10).map(p=>({v:p.id,label:p.name,dog:p.dog}))}
 const props={r,show:noop,readRoom:()=>r,busy:false,send:async action=>{window.lastChoice=action;return true}}
 window.lastChoice=null
 flushSync(()=>root.render(<>
  {phase==='home'&&<Scene home/>}
  <main key={screen} className={phase}>
   {phase!=='home'&&<Scene home={false}/>}
   {phase!=='play'&&<Header room={phase==='home'?null:r} show={noop}/>}
   {phase==='home'&&<Landing initial={screen==='join'?'AB':''} name0="Luna" dog0={0} saved={[]} edit={noop} back={noop}/>}
   {phase==='lobby'&&<Lobby {...props}/>}
   {phase==='play'&&<Board {...props} effect={noop} tips/>}
   {screen==='board'&&<div className="pullPuppy"><PullPuppy/></div>}
   {screen==='settings'&&<Modal title="Settings" close={noop}><SettingsPanel motion animations={{cards:true,ui:true}} volume={.5}/></Modal>}
   {screen==='stats'&&<Modal title="My stats" close={noop}><StatsPanel s={stats}/></Modal>}
  </main>
 </>))
 const main=document.querySelector('main')
 const scroll=phase==='home'?null:preserveRoomScroll(phase==='lobby'?main.querySelector('.lobbyScroll'):main)
 const pull=screen==='board'?bindBoardPull(main,main.querySelector('.pullPuppy'),()=>{window.lastChoice={action:'refresh'}}):null
 release=()=>{pull?.();scroll?.()}
}
