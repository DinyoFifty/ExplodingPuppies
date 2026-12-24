'use client'
import {sliderEvents} from './input'
import {ActionButton} from './pending'
import {useId,useState} from 'react'
import {Check,Layers3} from 'lucide-react'
import {label,reactionTypes,type ReactionType} from '../game/model'
import type {Options} from '../game/preferences'
import type {AnimationChoices} from './preference-store'
import {CardArt} from './ui'

function Setting({name,hint,on,change,disabled=false}:{name:string;hint:string;on:boolean;disabled?:boolean;change:(on:boolean)=>void}){
 const description=useId()
 return <button type="button" data-repeat="" className="switch" role="switch" aria-label={name} aria-describedby={description}
  disabled={disabled} aria-checked={on&&!disabled} onClick={()=>change(!on)}>
  <span><strong>{name}</strong><small id={description}>{hint}</small></span><i aria-hidden="true"/>
 </button>
}

export function SettingsPanel({awake,setAwake,motion,animations,setAnimation,custom,setMotion,setCustom,volume,muted,setVolume}:{
 awake:boolean;setAwake:(on:boolean)=>void
 animations:AnimationChoices;setAnimation:(kind:keyof AnimationChoices,on:boolean)=>void
 motion:boolean;custom:boolean;setMotion:(on:boolean)=>void;setCustom:(on:boolean)=>void
 volume:number;muted:boolean;setVolume:(level:number)=>void
}){
 const percent=Math.round(volume*100)
 return <div className="effectSettings">
  <Setting name="Visual Effects" hint="Turn all animations on or off." on={motion} change={setMotion}/>
  <div className="animationChoices">
   <Setting name="Card Animation" hint="Play card scenes and animate card movement."
    disabled={!motion} on={animations.cards} change={on=>setAnimation('cards',on)}/>
   <Setting name="UI Animation" hint="Show the Start Game shine, switch bounce and other interface effects."
    disabled={!motion} on={animations.ui} change={on=>setAnimation('ui',on)}/>
  </div>
  {typeof navigator!=='undefined'&&navigator.wakeLock&&<Setting name="Keep screen awake" hint="During active rounds, when your device allows it." on={awake} change={setAwake}/>}
  <Setting name="Custom sounds" hint="Turn off to use the original game sounds." on={custom} change={setCustom}/>
  <label htmlFor="volume">Sound volume · {percent}%{muted?' (muted)':''}</label>
  <input id="volume" type="range" min="0" max="100" step="5" value={percent}
   aria-label="Sound volume" aria-valuetext={percent+' percent'+(muted?', muted':'')}
   {...sliderEvents(value=>setVolume(value/100),24)}/>
 </div>
}

const name=(k:ReactionType)=>k==='two'?'Two of a Kind':k==='three'?'Three of a Kind':k==='nope'?'Counter a Nope':label(k,true)
export function Preferences({initial,busy,onSave}:{initial:Options;busy:boolean;onSave:(p:Options)=>void}){
 const [draft,setDraft]=useState(initial)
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
  {(['sorted','tips','motion'] as const).map(k=><label className="checkline" key={k}>
   <input type="checkbox" checked={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.checked})}/>
   {{sorted:'Sort my hand automatically',tips:'Show card tips on tap/hover',motion:'Visual effects and card movement'}[k]}
  </label>)}
  <div className="prefsave"><ActionButton action="preferences" pendingLabel="Saving…" className="big gold" disabled={busy} onClick={()=>onSave(draft)}><Check/>Save preferences</ActionButton></div>
 </div>
}
