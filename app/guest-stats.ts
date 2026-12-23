import {won,type Stats,type View} from '../game/model.ts'
import {read,save} from './identity.ts'
import {decodeLocal,encodeLocal} from './storage.ts'

const fields=['games','wins','saves','draws','tricks','deaths'] as const
type Snapshot=Stats&{matches:string[]}
const key=(id:string)=>'stats.'+id
function valid(s:Stats){
 return s&&fields.every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)&&s.wins<=s.games
}
export function readStats(id:string):Snapshot|null{
 try{
  const s=decodeLocal(read(key(id)))
  if(!valid(s)||!Array.isArray(s.matches))return null
  const {games,wins,saves,draws,tricks,deaths}=s
  // Only restore totals and deduplication IDs, never unvalidated reports.
  const matches=s.matches.filter((m:unknown)=>typeof m==='string'&&m.length>0&&m.length<=100).slice(0,64)
  return {games,wins,saves,draws,tricks,deaths,matches}
 }catch{}
 return null
}

// Lifetime counters only increase. Never add a server total to a local total,
// or cache private reports, feedback or other players' hands.
export function mergeStats(id:string,local:Stats|null,incoming:Stats):Stats{
 if(!valid(incoming))throw Error('Invalid stats')
 const stored=readStats(id)
 const {games,wins,saves,draws,tricks,deaths}=incoming
 const totals={games,wins,saves,draws,tricks,deaths}
 for(const k of fields)totals[k]=Math.max(totals[k],local?.[k]??0,stored?.[k]??0)
 const recent=(incoming.history??incoming.recent??[]).map(row=>row.match)
 const matches=[...new Set([...recent,...(stored?.matches??[])])].slice(0,64)
 save(key(id),encodeLocal({...totals,matches}))
 return {...incoming,...totals}
}

// Record the accepted play-to-end transition before Safari can suspend the tab.
export function finishRound(id:string,local:Stats|null,v:View){
 const me=v.players.find(p=>p.id===v.me)
 if(v.spectator||!me||me.bot||!v.match)return local
 const stored=readStats(id)
 if(stored?.matches.includes(v.match))return stored
 const base=stored&&stored.games>=(local?.games??0)?stored:local
 const result={games:(base?.games??0)+1,wins:(base?.wins??0)+Number(won(v,v.me)),
  saves:(base?.saves??0)+me.saves,draws:(base?.draws??0)+me.draws,
  tricks:(base?.tricks??0)+me.played,deaths:(base?.deaths??0)+(me.deaths??0)}
 if(!valid(result))return local
 save(key(id),encodeLocal({...result,matches:[v.match,...(stored?.matches??[])].slice(0,64)}))
 return result
}
