import {Check,Trophy} from 'lucide-react'
import type {Stats} from '../game/model'

// Rebuild badges from verified totals. Existing players get credit immediately,
// and a replayed end snapshot can never unlock a badge twice.
const goals=[
 ['games','Part of the pack','Rounds completed',[1,10,50,100]],
 ['wins','Top dog','Rounds won',[1,5,25,50]],
 ['saves','Close call','Successful saves',[1,10,50,100]],
 ['tricks','Trick master','Cards played',[10,100,500,1000]],
 ['draws','Fetch champion','Cards drawn',[10,100,500,1000]],
 ['deaths','Gone with a bang','Eliminations suffered',[1,10,50,100]]
] as const
export function Achievements({stats}:{stats:Stats}){
 const milestones=goals.map(([key,name,label,tiers])=>{
  const total=stats[key]
  const earned=tiers.filter(goal=>total>=goal).length
  const goal=tiers[Math.min(earned,tiers.length-1)]
  return {name,label,total,earned,goal,done:earned===tiers.length}
 })
 const unlocked=milestones.reduce((sum,a)=>sum+a.earned,0)
 return <details className="more achievements">
  <summary>Lifetime achievements · {unlocked}/{goals.reduce((sum,goal)=>sum+goal[3].length,0)}</summary>
  {milestones.map(({name,label,total,earned,goal,done})=><div key={name}>
   <div className="row"><strong>{done?<Check size={18}/>:<Trophy size={17} fill={earned?'var(--gold)':'none'}/>} {name}</strong>
    <small>{done?'Complete':earned+'/4 earned'}</small></div>
   <small>{label} · {done?total:total+' / '+goal}</small>
   <progress aria-label={name} max={goal} value={Math.min(total,goal)}/>
  </div>)}
 </details>
}
