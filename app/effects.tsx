'use client'
import {useEffect,useLayoutEffect,useRef} from 'react'
import {ChevronRight,Flame} from 'lucide-react'
import {type Cue,type View,type Key,label,won} from '../game/model'
import {Back,CardArt,Face} from './ui'
import type {GameAudio} from './audio'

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

// Use only new public events. Coalesced snapshots produce a single cue,
// with reactions and hazards taking precedence over ordinary card sounds.
export function soundChange(audio:GameAudio,prev:View|null,v:View){
 if(v.pausedAt!=null||document.hidden)return
 const continued=prev?.phase==='play'&&prev.match===v.match&&prev.pausedAt==null
 const fresh=continued?v.cues?.filter(c=>c.seq>(prev.cues?.at(-1)?.seq??0)).reverse():undefined
 const prompt=v.prompt&&(!continued||prev.prompt?.kind!==v.prompt.kind||prev.prompt.until!==v.prompt.until)?v.prompt:null
 const event=fresh?.find(c=>['save','out','revive','nope','shuffle'].includes(c.kind))??fresh?.[0]
 if(v.phase==='end'&&continued){
  const result=!v.winner||v.spectator?[392,523,392]:won(v,v.me)?[392,523,659,784]:[349,262,196]
  audio.chime(event?.kind==='out'?[147,98,...result]:result)
 }else if(prompt?.kind==='danger')audio.chime([240,170,110])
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
 else if(!prev||prev.players.length<v.players.length)audio.effect('join')
 else if(prev.players.length>v.players.length||v.players.some(p=>p.away&&!prev.players.find(q=>q.id===p.id)?.away))audio.effect('leave')
 else if(v.phase==='play'&&prev.turn!==v.turn)audio.chime([392],v.botTier===3)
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
   if(paused||document.hidden||root.closest('[data-dragging]')||root.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches||!root.animate)return
   const spot=(id:string)=>{
     const el=root.parentElement?.querySelector<HTMLElement>('[data-spot="'+(id===r.me?'hand':CSS.escape(id))+'"]')
     if(!el)return
     const rect=el.getBoundingClientRect()
     return [Math.max(20,Math.min(innerWidth-20,rect.left+rect.width/2)),
       Math.max(28,Math.min(innerHeight-28,rect.top+rect.height/2))]
   }
   const moves=fresh.slice(r.botTier===3?-1:-4).map(c=>{
     const a=spot(c.from),b=spot(c.to)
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
  <div className="flyingCard" data-event={c.seq} key={c.seq}>{c.k?<Face k={c.k} revive={r.revive}/>:<Back/>}</div>)}</div>
}
export function Chain({r,open}:{r:View;open?:()=>void}){
 const strip=useRef<HTMLSpanElement>(null)
 useEffect(()=>{if(strip.current)strip.current.scrollLeft=strip.current.scrollWidth},[r.chain?.length,r.debt,r.top])
 if(!r.chain?.length||!r.attacked||r.phase!=='play')return null
 const name=(id?:string)=>id===r.me?'You':r.players.find(p=>p.id===id)?.name||'Earlier turns'
 const paid=r.chain.reduce((n,l)=>n+l.added-l.remaining,0)
 if(open)return <button className="chainStrip" onClick={open} aria-label={'Attack chain, '+r.debt+' turns left. Show breakdown'}>
  <Flame size={18}/><span className="links" ref={strip}>{r.chain.map((l,i)=>
   <span className={l.remaining?'':'spent'} key={i}>{l.k&&<CardArt k={l.k}/>}<span>{name(l.by)}</span> +{l.added}</span>
  )}{!!paid&&<b>{paid} completed</b>}</span><strong>{r.debt} left</strong><ChevronRight size={16}/>
 </button>
 return <div className="chainDetail"><h3>Attack chain</h3>
  {r.chain.map((l,i)=><div key={i}>{l.k&&<CardArt k={l.k}/>}<span>{name(l.by)} → {name(l.to)}<small>{l.k?label(l.k,r.revive):'Already owed'}</small></span><b>+{l.added}</b></div>)}
  {!!paid&&<div>Turns completed <b>{paid}</b></div>}
  <div><strong>{name(r.active)} · Turns left</strong><b>{r.debt}</b></div></div>
}
