import {Trophy} from 'lucide-react'
import type {AwardKind,View} from '../game/model'

const labels:Record<AwardKind,[string,string]>={
 attacks:['Menace to Society','Attacks played'],nopes:['Professional Hater','Nopes played'],
 steals:['Kleptomaniac','Successful pair or triple steals'],saves:['Nine Lives','Saves'],
 future:['Fortune Teller','Future cards viewed'],skips:['Unemployed','Turns skipped'],
 targeted:['Public Enemy','Targeted Attacks received'],revivals:['Back From the Dead','Revivals'],
 hand:['Hoarder','Largest hand'],firstOut:['Shortest Career','First out on turn'],
 lucky:['Lucky Dog','Survived draws at 25%+ risk'],twins:['Dynamic Duo','Winning team size']
}
export function RoundAwards({r}:{r:View}){
 if(!r.awards?.length)return null
 return <details className="more roundAwards">
  <summary>Round awards ({r.awards.length})</summary>
  {r.awards.map(({kind,ids,score})=>{
   const [title,metric]=labels[kind]
   return <div key={kind}>
    <Trophy size={21} fill="var(--gold)"/>
    <div><b>{kind==='twins'&&score>2?'Pack Champions':title}</b>
     <small>{metric} · {score}</small></div>
    <strong>{ids.map(id=>r.players.find(p=>p.id===id)?.name).join(' + ')}</strong>
   </div>
  })}
 </details>
}
