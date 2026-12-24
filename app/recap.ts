import type {View} from '../game/model.ts'

// One tab, one public checkpoint. Don't cache a View, private log, hand,
// guest identity or room credentials when Safari backgrounds the page.
const key='ep.away'
function counts(r:View){
 let saves=0,played=0,draws=0
 for(const p of r.players){saves+=p.saves;played+=p.played;draws+=p.draws}
 return {match:r.match,turn:r.turn,saves,played,draws,out:r.players.filter(p=>p.dead).map(p=>p.dog)}
}
export function leavingTable(r:View|null){
 if(!r||r.spectator||r.phase!=='play'||r.pausedAt!=null)return
 try{sessionStorage.setItem(key,JSON.stringify(counts(r)))}catch{/* Storage is optional. */}
}
export function recap(r:View){
 if(r.spectator||!r.match)return
 try{
  const raw=sessionStorage.getItem(key)
  if(!raw)return
  sessionStorage.removeItem(key)
  const before=JSON.parse(raw),after=counts(r)
  if(before?.match!==after.match||!Array.isArray(before.out))return
  const lines:string[]=[]
  const named=(dead:boolean)=>r.players.filter(p=>p.dead===dead&&before.out.includes(p.dog)!==dead)
  for(const p of named(true))lines.push(p.name+' is out')
  for(const p of named(false))lines.push(p.name+' is back')
  for(const [field,noun] of [['turn','turn'],['saves','save'],['played','card played'],['draws','draw']] as const){
   if(!Number.isSafeInteger(before[field])||before[field]<0||before[field]>after[field])return
   const n=after[field]-before[field]
   if(n)lines.push(n+' '+(n===1?noun:field==='played'?'cards played':noun+'s'))
  }
  if(lines.length)return {match:r.match,text:lines.join(' · ')}
 }catch{/* No valid checkpoint in this tab. */}
}
