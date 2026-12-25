'use client'
import {useEffect,useLayoutEffect,useRef} from 'react'
import {ChevronRight,Flame} from 'lucide-react'
import {zombieFaces,type Cue,type View,type Key,label,won,enhancedCard} from '../game/model'
import {Back,CardArt,Face,useCounter} from './ui'
import type {GameAudio} from './audio'
import type {Sound} from './sounds'

const sounds:Partial<Record<Key,number[]>>={
 curse:[698,466,311,208],attack:[294,147],self:[330,392,165],personal:[220,262,330],haunt:[196,185,147],
 see:[523,659],see5:[523,659,784],alter:[659,523,784],alter5:[659,523,784,988],
 alterNow:[880,659,988],share:[587,740,880],now:[880,440,660],
 bark:[196,247,196],arm:[247,196,123],god:[784,988,1175],tower:[330,494,659],
 take:[740,494],watch:[659,880],super:[392,784],reverse:[494,392,494],heck:[294,220,330],
 potluck:[392,494,587],feed:[262,330,392],grave:[294,220,147],clone:[587,587],
 favor:[494,740,587],skip:[392,659],dig:[294,392],bottom:[392,294],swap:[523,330,523],
 garbage:[294,247,196],mark:[784,659]
}
export function cueSound(c:Cue){
 if(c.kind==='nope')return [196,131]
 if(c.kind==='save')return [440,659,880]
 if(c.kind==='out')return [220,147,98]
 if(c.kind==='revive')return [392,523,659,1047]
 if(c.kind==='shuffle')return [740,554,830]
 if(c.kind==='move')return c.from==='pile'?[330,440]:c.to==='pile'?[440,330]:[880,587,740]
 return (c.k&&sounds[c.k])||[440,554]
}

const actions:Partial<Record<Key,Sound>>={
 attack:'attack',self:'attack',personal:'attack',haunt:'attack',reverse:'reverse',reverse2:'reverse',
 skip:'skip',super:'skip',see:'see',see5:'see',alter:'alter',alter5:'alter',alterNow:'alter',
 share:'alter',flip4:'flip',hipBat:'bat',archaeology:'dig'
}

// The public play is the card hitting the table. Wait for a successful
// resolution before sounding the action. A Nope can still cancel it.
function playSounds(prev:View,v:View,event?:Cue):Sound[]{
 const pending=prev.pending
 if(!event&&(!pending||v.pending))return []
 const play=event??prev.cues?.findLast(c=>c.kind==='play')
 const k=play?.k
 if(!play||!k)return []
 // A forced Hip Bat discard uses the same public flight as a played card.
 const debt=(r:View)=>r.players.find(p=>p.id===play.from)?.hipBat??0
 if(event&&debt(prev)>debt(v))return ['play']
 if(k==='bark')return [play.to==='discard'?'bark':'pair']
 if(k==='god'&&play.from==='discard')return ['god']
 const stack=event?v.pending?.cards:pending?.cards
 // With no eligible responders a whole stack may arrive in one snapshot.
 const keys=stack??(v.discard>prev.discard?v.history.slice(0,v.discard-prev.discard):[])
 // God Dog returns to the mat instead of appearing in the discard pile.
 if(!stack&&!prev.godFree&&v.godFree)keys.push('god')
 const boost=enhancedCard(keys,true)
 const list:Sound[]=event?['play']:[]
 if(event&&boost)list.push('boost')
 if(event&&keys.length===1&&keys[0]==='god')list.push('god')
 if(v.pending||keys.length>1&&!boost)return list
 const effect=k==='twins'&&(v.teams?.length??0)>(prev.teams?.length??0)?'twins':actions[k]
 if(effect)list.push(effect)
 return list
}

function eventSounds(prev:View,v:View,event:Cue|undefined,fresh:Cue[],prompt:View['prompt']):Sound[]{
 if(event?.kind==='out'){
  if(event.k==='up')return ['implode']
  if(event.k==='bark'&&fresh.some(c=>c.k==='bark'&&c.kind==='play'))return ['pair','blast']
  if(event.k==='devil'&&fresh.some(c=>c.k==='god'))return ['devil','blast']
  return ['blast']
 }
 if(prompt?.kind==='danger'){
  if(prompt.cards?.[0]==='devil')return ['devil']
  if(prompt.cards?.[0]==='bark')return ['pair']
  return ['fuse']
 }
 if(event?.kind==='save'){
  const save=event.k==='clone'?prev.top:event.k
  return [zombieFaces(v)&&(save==='zombie'||save==='god')?'zombie':'defuse']
 }
 if(event?.kind==='revive')return ['revive']
 if(event?.kind==='nope'){
  const count=v.pending?.n??(prev.pending?.n??0)+fresh.filter(c=>c.kind==='nope').length
  return count%2?['nope']:['counter',...playSounds(prev,v)]
 }
 if(event?.kind==='shuffle')return ['shuffle']
 if(event?.kind==='move'){
  // A protected Exploding Puppy has exactly the same sound as any hidden draw.
  if(event.from==='pile'&&v.log.some(n=>n.seq>(prev.log[0]?.seq??0)&&n.key==='implode'))return ['implode']
  return [event.from==='pile'||event.to==='pile'?'draw':'snatch']
 }
 if(!event&&prev.pending?.n&&prev.pending.n%2)return []
 const list=playSounds(prev,v,event)
 if(!list.length&&prompt?.kind==='peek')return ['see']
 if(!list.length&&prompt?.kind==='order')return ['alter']
 return list
}

export function soundChange(audio:GameAudio,prev:View|null,v:View){
 if(v.pausedAt!=null||document.hidden)return
 const continued=prev?.phase==='play'&&prev.match===v.match&&prev.pausedAt==null
 const fresh=continued?v.cues?.filter(c=>c.seq>(prev.cues?.at(-1)?.seq??0)).reverse()??[]:[]
 const classic=audio.customSounds===false
 const prompt=v.prompt&&(continued||classic)&&(!continued||prev.prompt?.kind!==v.prompt.kind||prev.prompt.until!==v.prompt.until)?v.prompt:null
 const priority=fresh.find(c=>c.kind!=='play'&&c.kind!=='move')
 const event=(!classic&&fresh.find(c=>c.kind==='out'))||priority||fresh[0]
 const clips=!classic&&continued?eventSounds(prev,v,event,fresh,prompt):[]
 if(v.phase==='end'&&continued){
  const win=!v.spectator&&won(v,v.me)
  const result=!v.winner||v.spectator?[392,523,392]:win?[392,523,659,784]:[349,262,196]
  if(!classic&&win)clips.push('victory')
  audio.chime(event?.kind==='out'?[147,98,...result]:result,false,classic?undefined:{sounds:clips})
  return
 }
 if(classic){
  if(prompt?.kind==='danger')audio.chime([240,170,110])
  else if(prompt?.kind==='block'||prompt?.kind==='watch'){
   if(event?.kind==='nope')audio.chime([...cueSound(event),740])
   else audio.effect('react')
  }else if(!event&&prompt?.kind==='peek')audio.chime(sounds.see!)
  else if(!event&&prompt?.kind==='order')audio.chime(sounds.alter!)
  else if(event){
   const bot=v.players.some(p=>p.bot&&(p.id===event.from||event.from==='pile'&&p.id===event.to))
   const mine=v.active===v.me&&v.turn!==prev?.turn
   const notes=cueSound(event)
   audio.chime(mine?[...notes,784]:notes,bot&&v.botTier===3&&!mine&&!prompt&&event.kind!=='out'&&event.kind!=='revive')
  }else if(prompt||v.phase==='play'&&v.active===v.me&&(!continued||v.turn!==prev.turn))audio.chime([523,784])
  else return ambientChange(audio,prev,v,continued)
  return
 }
 const mine=!v.spectator&&v.phase==='play'&&v.active===v.me&&
  (prev?.phase==='lobby'||continued&&(prev.active!==v.active||v.turn!==prev.turn))
 if(mine)clips.push('turn')
 // Keep the turn jingle when a boosted action resolves in the same update.
 if(clips.length>3&&clips[0]==='play')clips.shift()
 const reaction=prompt?.kind==='block'||prompt?.kind==='watch'
 if(reaction&&event?.kind!=='nope'&&event?.kind!=='save'&&!v.pending){
  audio.effect('react')
  return
 }
 if(clips.length){
  const actor=event?.from==='pile'?event.to:event?.from??prev?.pending?.who
  const fast=v.botTier===3&&!mine&&!prompt&&v.players.some(p=>p.bot&&p.id===actor)&&
   !clips.some(c=>['blast','implode','revive','zombie','defuse','twins','pair'].includes(c))
  const notes=prompt?.kind==='danger'?[240,170,110]:event?cueSound(event):[523,784]
  audio.chime(mine&&event?[...notes,784]:notes,fast,{sounds:clips})
 }
 if(reaction)audio.effect('react')
 if(clips.length||reaction)return
 if(prompt)return audio.chime([523,784])
 ambientChange(audio,prev,v,continued)
}

function ambientChange(audio:GameAudio,prev:View|null,v:View,continued:boolean){
 if(!prev||prev.players.length<v.players.length)audio.effect('join')
 else if(prev.players.length>v.players.length||v.players.some(p=>p.away&&!prev.players.find(q=>q.id===p.id)?.away))audio.effect('leave')
 else if((continued||audio.customSounds===false)&&v.phase==='play'&&prev.turn!==v.turn)audio.chime([392],v.botTier===3)
}

function spot(board:Element,id:string){
 const el=board.querySelector<HTMLElement>('[data-spot="'+CSS.escape(id)+'"]')
 if(!el)return
 const rect=el.getBoundingClientRect()
 return [Math.max(20,Math.min(innerWidth-20,rect.left+rect.width/2)),
   Math.max(28,Math.min(innerHeight-28,rect.top+rect.height/2))]
}

// Move the actual top face. The old video stays underneath while WebKit
// decodes the new one. Only the visual transition waits for a frame.
export function landCard(node:HTMLElement,from:string,fast:boolean,finish:()=>void){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 if(document.hidden||reduced.matches||!node.animate){finish();return}
 const board=node.closest('.board')
 const origin=board&&spot(board,from)
 const box=node.parentElement!.getBoundingClientRect()
 const x=origin?origin[0]-box.left-box.width/2:18
 const y=origin?origin[1]-box.top-box.height/2:-12
 // Undo the pile's tilt before translating in screen coordinates.
 const pose=(dx:number,dy:number,angle:number,scale:number)=>
  'rotate(-4deg) translate3d('+dx+'px,'+dy+'px,0) rotate('+angle+'deg) scale('+scale+')'
 let flight:Animation|undefined
 const start=()=>{
  window.clearTimeout(timer)
  node.removeEventListener('cardpainted',start)
  flight=node.animate([
   {opacity:0,transform:pose(x,y,x<0?-12:12,.48)},
   {opacity:1,offset:.12},
   {transform:pose(x*.46,y*.46-22,x<0?7:-7,.79),offset:.52},
   {opacity:1,transform:pose(0,0,4,1)}
  ],{duration:fast?120:300,fill:'both',easing:'cubic-bezier(.25,.6,.35,1)'})
  flight.onfinish=finish
 }
 // Offline, blocked or very slow media must never hide a public play.
 const timer=window.setTimeout(start,450)
 node.addEventListener('cardpainted',start)
 if(node.querySelector('.cardMotion.playing'))start()
 reduced.addEventListener('change',finish)
 document.addEventListener('visibilitychange',finish)
 return ()=>{
  window.clearTimeout(timer)
  node.removeEventListener('cardpainted',start)
  reduced.removeEventListener('change',finish)
  document.removeEventListener('visibilitychange',finish)
  if(flight){
   flight.onfinish=null
   flight.cancel()
  }
 }
}

// The animation layer never takes focus, changes layout or gates an action.
// Incoming transfers stay face down, including on the recipient's screen.
export function Flights({r,paused}:{r:View;paused:boolean}){
 const layer=useRef<HTMLDivElement>(null)
 const seen=useRef(r.cues?.at(-1)?.seq||0)
 useLayoutEffect(()=>{
   const root=layer.current!
   const cancel=()=>{
    for(const animation of root.getAnimations?.({subtree:true})??[])animation.cancel()
   }
   const reduced=matchMedia('(prefers-reduced-motion: reduce)')
   reduced.addEventListener?.('change',cancel)
   document.addEventListener('visibilitychange',cancel)
   return ()=>{
    cancel()
    reduced.removeEventListener?.('change',cancel)
    document.removeEventListener('visibilitychange',cancel)
   }
 },[r.turn,r.match,paused,r.botTier])
 useEffect(()=>{
   const root=layer.current
   if(!root)return
   const fresh=r.cues?.filter(c=>c.seq>seen.current)||[]
   if(!fresh.length)return
   seen.current=fresh.at(-1)!.seq
   if(r.botTier===3){
    for(const animation of root.getAnimations?.({subtree:true})??[])animation.cancel()
    if(r.prompt)return
   }
   if(paused||document.hidden||root.closest('[data-dragging]')||matchMedia('(prefers-reduced-motion: reduce)').matches||!root.animate)return
   const board=root.parentElement!
   const point=(id:string)=>spot(board,id===r.me?'hand':id)
   const landing=board.querySelector<HTMLElement>('[data-landing]')?.dataset.landing
   const moves=fresh.slice(r.botTier===3?-1:-4).filter(c=>String(c.seq)!==landing).map(c=>{
     const a=point(c.from),b=point(c.to)
     const card=root.querySelector<HTMLElement>('[data-event="'+c.seq+'"]')
     return {card,a,b}
   })
   moves.forEach(({card,a,b},i)=>{
     if(!card||!a||!b)return
     const pose=(x:number,y:number,angle:number,size:number)=>'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate('+angle+'deg) scale('+size+')'
     const tilt=b[0]>a[0]?1:-1
     card.animate([
       {opacity:0,transform:pose(a[0],a[1],-12*tilt,.62)},
       {opacity:1,offset:.18},
       {opacity:1,transform:pose((a[0]+b[0])/2,(a[1]+b[1])/2-27,7*tilt,1.08),offset:.52},
       {opacity:0,transform:pose(b[0],b[1],16*tilt,.58)}
     ],{duration:r.botTier===3?120:300,delay:i*75,easing:'cubic-bezier(.2,.7,.3,1)'})
   })
 },[r,paused])
 return <div className="flights" ref={layer} aria-hidden="true">{r.cues?.map(c=>
  <div className="flyingCard" data-event={c.seq} key={c.seq}>{c.k?<Face k={c.k} revive={zombieFaces(r)}/>:<Back/>}</div>)}</div>
}
export function Chain({r,open}:{r:View;open?:()=>void}){
 const strip=useRef<HTMLSpanElement>(null)
 useEffect(()=>{if(strip.current)strip.current.scrollLeft=strip.current.scrollWidth},[r.chain?.length,r.debt,r.top])
 const remaining=useCounter(r.debt,r.botTier===3)
 if(!r.chain?.length||!r.attacked||r.phase!=='play')return null
 const name=(id?:string)=>id===r.me?'You':r.players.find(p=>p.id===id)?.name||'Earlier turns'
 const paid=r.chain.reduce((n,l)=>n+l.added-l.remaining,0)
 if(open)return <button className="chainStrip" onClick={open} aria-label={'Attack chain, '+r.debt+' turns left. Show breakdown'}>
  <Flame size={18}/><span className="links" ref={strip}>{r.chain.map((l,i)=>
   <span className={l.remaining?'':'spent'} key={i}>{l.k&&<CardArt k={l.k}/>}<span>{name(l.by)}</span> +{l.added}</span>
  )}{!!paid&&<b>{paid} completed</b>}</span><strong>{remaining} left</strong><ChevronRight size={16}/>
 </button>
 return <div className="chainDetail"><h3>Attack chain</h3>
  {r.chain.map((l,i)=><div key={i}>{l.k&&<CardArt k={l.k}/>}<span>{name(l.by)} → {name(l.to)}<small>{l.k?label(l.k,zombieFaces(r)):'Already owed'}</small></span><b>+{l.added}</b></div>)}
  {!!paid&&<div>Turns completed <b>{paid}</b></div>}
  <div><strong>{name(r.active)} · Turns left</strong><b>{r.debt}</b></div></div>
}
