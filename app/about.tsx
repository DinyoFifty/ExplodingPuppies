import {useLayoutEffect,useRef,useState} from 'react'
import {Accessibility,ChevronLeft,ChevronRight,Copyright,FileText,ShieldCheck,Trash2} from 'lucide-react'
import {basePath} from '../game/build'
import {Modal} from './modal'
import {bindDeleteKeyboard} from './home-keyboard'

const topics=[
 {name:'Privacy Policy',hint:'What the game saves and why',Icon:ShieldCheck},
 {name:'Terms of Use',hint:'Playing and sharing rooms',Icon:FileText},
 {name:'Copyright & Credits',hint:'Game, artwork and licenses',Icon:Copyright},
 {name:'Delete My Data',hint:'Permanently erase this guest profile',Icon:Trash2},
 {name:'Accessibility',hint:'Motion, sound and keyboard controls',Icon:Accessibility},
] as const
type Topic=typeof topics[number]['name']

function Details({topic}:{topic:Topic}){
 switch(topic){
  case 'Privacy Policy':return <>
   <h3>Your guest profile</h3>
   <p>The game saves your nickname and pup as you edit them, even before you join. Use a nickname. Players and spectators can see it in your room.</p>
   <p>Your browser keeps a guest key, settings, setups, stats and room access in local and tab storage. Older profiles may use a recovery cookie. The game removes it after migration to local storage.</p>
   <h3>Online play</h3>
   <p>Cloudflare hosts room state, guest profiles, preferences, results and optional card feedback. These let you reconnect, review rounds and keep your stats. Anyone with a room link or code can join an open lobby or watch a match.</p>
   <p>Idle rooms expire after 2 hours in a lobby, 24 hours in play or 48 hours after a game. Profiles and results can outlast rooms. Use Delete My Data here to erase yours.</p>
   <h3>Hosting and safety</h3>
   <p>GitHub Pages hosts the site and logs IP addresses for security. The game uses hashed IP addresses to limit requests. Error reporting, when enabled, uses fixed event categories and build information. The game has no ads and does not sell player data.</p>
  </>
  case 'Terms of Use':return <>
   <h3>Play fairly</h3>
   <p>Exploding Puppies is a free, independent fan game. Use a respectful nickname. Keep personal information out of names and saved setup titles.</p>
   <p>Share room links only with people you trust. Respect other players’ privacy. Don’t access someone else’s seat, disrupt games or interfere with the service.</p>
   <h3>Saved games</h3>
   <p>Your browser is your guest login. Clearing site data or closing a private window can cost you access. Delete your profile here before clearing storage if you also want to remove server records.</p>
   <p>Rooms expire and the service may change or go offline. Playing does not grant permission to redistribute the game or its artwork.</p>
  </>
  case 'Copyright & Credits':return <>
   <h3>Exploding Puppies</h3>
   <p>© 2026 DinyoFifty and contributors. All rights reserved in the original code and documentation.</p>
   <p>This independent fan game has no sponsorship or endorsement from the original publisher. The original game’s trademarks, text and artwork belong to their respective rights holders.</p>
   <p>The creators supplied the dog artwork and used AI tools for additional illustrations. Sound effects were made with OpenAI Sound and edited for the game.</p>
   <h3>Licenses</h3>
   <div className="creditLinks">{[
    ['Lilita One','fonts/Lilita-OFL.txt'],['Nunito','fonts/Nunito-OFL.txt'],
    ['Lucide icons','licenses/lucide.txt'],['qrcode.react','licenses/qrcode.react.txt'],
   ].map(([name,path])=><a key={path} href={basePath+path} target="_blank" rel="noopener noreferrer">{name}</a>)}</div>
  </>
  case 'Accessibility':return <>
   <h3>Motion and sound</h3>
   <p>Open Settings on Home to turn off card or interface animation separately. Visual Effects controls both. The game also follows your device’s reduced motion setting.</p>
   <p>Adjust the volume or turn off custom sounds in Settings. The speaker button mutes or restores sound.</p>
   <h3>Controls</h3>
   <p>Use Tab or Shift + Tab to move between controls, Enter or Space to activate buttons and Escape to close optional dialogs.</p>
   <p>With automatic sorting off, focus a card and press Alt + Left or Right Arrow to move it. On touch screens, hold and drag. Find card tips and automatic sorting in Match preferences.</p>
  </>
  default:return null
 }
}

export function About({close,erase}:{close:()=>void;erase:()=>Promise<boolean>}){
 const [topic,select]=useState<Topic>()
 const [answer,type]=useState('')
 const [status,report]=useState<'ready'|'working'|'failed'|'pending'>('ready')
 const busy=status==='working'
 const lock=useRef(false)
 const body=useRef<HTMLDivElement>(null)
 const previous=useRef<Topic>(undefined)
 useLayoutEffect(()=>{
  const el=body.current
  if(!el)return
  const last=previous.current
  previous.current=topic
  if(topic){
   const box=el.closest<HTMLElement>('.modal')!
   box.scrollTop=0
   box.focus({preventScroll:true})
   const field=el.querySelector<HTMLInputElement>('#eraseConfirm')
   if(field)return bindDeleteKeyboard(box,field)
  }else if(last)el.querySelectorAll('button')[topics.findIndex(t=>t.name===last)]?.focus()
 },[topic])
 function back(){
  if(lock.current)return
  select(undefined);type('');report('ready')
 }
 async function confirm(){
  if(lock.current||answer.trim().toUpperCase()!=='DELETE')return
  lock.current=true
  report('working')
  try{
   if(!await erase())report('pending')
  }catch{report('failed')}
  finally{lock.current=false}
 }
 return <Modal title={topic??'About & Legal'} collapseTitle={topic!=='Delete My Data'} close={busy?undefined:close}>
  <div ref={body} className="aboutPanel">
   {!topic?<div className="aboutList">{topics.map(({name,hint,Icon})=>
    <button key={name} aria-label={name} className={Icon===Trash2?'eraseRow':''} onClick={()=>select(name)}>
     <Icon aria-hidden="true"/><span>{name}<small>{hint}</small></span><ChevronRight aria-hidden="true"/>
    </button>)}</div>:<>
    <button className="aboutBack" onClick={back} disabled={busy}><ChevronLeft size={18}/>About &amp; Legal</button>
    {topic==='Delete My Data'?<div className="erasePanel">
     <div id="eraseNotice">
      <h3>This cannot be undone.</h3>
      <p>Delete this browser’s guest profile, preferences, setups, stats, round history, feedback and saved seats. You’ll lose access in other tabs too.</p>
      <p>Solo rooms close. In shared games a bot takes over your seat. Other players keep their own results and may have already seen your nickname.</p>
      <p>Hosting logs, prior shared history and a one-way record that blocks your old guest key may remain.</p>
     </div>
     <label htmlFor="eraseConfirm">Type DELETE to confirm</label>
     <input id="eraseConfirm" aria-describedby="eraseNotice" enterKeyHint="done" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={12}
      value={answer} onChange={e=>type(e.target.value)} disabled={busy}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.blur()}}}/>
     {status==='failed'&&<p role="alert">Couldn’t confirm deletion. Check your connection and try again. This browser still has your data.</p>}
     {status==='pending'&&<p role="status">Room cleanup is still in progress. Try again to confirm completion.</p>}
     <div className="eraseActions">
      <button className="big plain" onClick={back} disabled={busy}>Cancel</button>
      <button className="big eraseConfirm" disabled={busy||answer.trim().toUpperCase()!=='DELETE'} onClick={confirm}>
       {busy?'Deleting…':status==='ready'?'Delete permanently':'Try again'}
      </button>
     </div>
    </div>:<Details topic={topic}/>}
   </>}
  </div>
 </Modal>
}
