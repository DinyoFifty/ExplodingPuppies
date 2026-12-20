'use client'
import {useState} from 'react'
import {Check,Layers3} from 'lucide-react'
import {label,reactionTypes,type ReactionType} from '../game/model'
import type {Options} from '../game/preferences'
import {CardArt} from './ui'

const name=(k:ReactionType)=>k==='two'?'Two of a Kind':k==='three'?'Three of a Kind':k==='nope'?'Counter a Nope':label(k,true)
export function Preferences({initial,busy,onSave,volume=1,muted=false,previewVolume}:{initial:Options;busy:boolean;volume?:number;muted?:boolean;previewVolume:(level:number)=>void;onSave:(p:Options,volume:number)=>void}){
 const [draft,setDraft]=useState(initial)
 const [draftLevel,setLevel]=useState<number>()
 const level=draftLevel??volume
 const {rules,delay}=draft.reactions
 function change(keys:readonly ReactionType[],mode:string){
  const next={...rules}
  for(const key of keys)if(mode==='never'||mode==='always')next[key]=mode
  else delete next[key]
  setDraft({...draft,reactions:{rules:next,delay}})
 }
 const mixed=reactionTypes.some(k=>rules[k]!==rules.attack)
 const choices=<><option value="hold">When playable</option><option value="always">Always ask</option><option value="never">Auto-pass</option></>
 return <div className="prefs">
  <p>Choose when to see a Nope prompt and how your hand looks. Only you can see these settings.</p>
  <label htmlFor="allNope">All plays</label>
  <select id="allNope" value={mixed?'mixed':rules.attack||'hold'} onChange={e=>change(reactionTypes,e.target.value)}>
   {mixed&&<option value="mixed" disabled>Custom by card</option>}{choices}
  </select>
  <small>When playable asks if you have a Nope. Clone can counter only on your turn with a Nope on top of the discard pile. Auto-pass skips the prompt without playing anything.</small>
  <details className="more"><summary>Customize by card</summary>
  {reactionTypes.map(k=><div className="prefline" key={k}>
    {k==='two'||k==='three'?<Layers3/>:<CardArt k={k}/>}
    <span>{name(k)}</span>
    <select aria-label={'Nope for '+name(k)} value={rules[k]||'hold'} onChange={e=>change([k],e.target.value)}>{choices}</select>
  </div>)}
  </details>
  {Object.values(rules).includes('always')&&<>
    <label htmlFor="bluff">If I have no Nope</label>
    <select id="bluff" value={delay} onChange={e=>setDraft({...draft,reactions:{rules,delay:Number(e.target.value)}})}>
     <option value={-1}>Pass after 4 to 8 seconds</option>
     {[5,10,15].map(x=><option key={x} value={x}>Pass after {x} seconds</option>)}
     <option value={0}>Wait for me or the room timer</option>
    </select>
    <small>Always ask lets you pause even without a Nope. The room timer still applies.</small>
  </>}
  <div className="tag">My table</div>
  <label htmlFor="volume">Sound volume · {Math.round(level*100)}%{muted?' (muted)':''}</label>
  <input id="volume" type="range" min="0" max="100" step="5" value={Math.round(level*100)}
   aria-valuetext={Math.round(level*100)+' percent'} disabled={busy} onChange={e=>{
    const next=e.target.valueAsNumber/100
    setLevel(next);previewVolume(next)
   }}/>
  {(['sorted','tips','motion'] as const).map(k=><label className="checkline" key={k}>
   <input type="checkbox" checked={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.checked})}/>
   {{sorted:'Sort my hand automatically',tips:'Show card tips on tap/hover',motion:'Animate card movements'}[k]}
  </label>)}
  <div className="prefsave"><button className="big gold" disabled={busy} onClick={()=>onSave(draft,level)}><Check/>Save preferences</button></div>
 </div>
}
