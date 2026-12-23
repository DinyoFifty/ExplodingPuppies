// node tests/team-simulate.mjs [firstSeed=0] [rounds=32]
// Every 32 consecutive seeds cover all 16 ordered pairs of team sizes
// with Zombie mode off and on. Replay a failure with that seed and 1 round.
import assert from 'node:assert/strict'
import {mock} from 'node:test'
import {checkViews,lobby} from './team-fixture.mjs'
const {tick,view}=await import('../game/engine.ts')
const {entities,entityFor}=await import('../game/entities.ts')
const {inventory,assertInventory,checkHandIds}=await import('../game/integrity.ts')
const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
const {hazardBalance}=await import('../game/twins.ts')
const {botPace,isDefuse,revealMs,turnMs}=await import('../game/model.ts')

const first=Number(process.argv[2]??0),count=Number(process.argv[3]??32)
assert(Number.isSafeInteger(first)&&first>=0&&Number.isSafeInteger(count)&&count>0&&first+count<=0xffffffff,
 'Use a nonnegative first seed and a positive count, with final seed below 4294967295.')
const stats={first,rounds:0,ties:0,steps:0,peak:0,restores:0,eliminations:0,revivals:0,
 quick:0,curse:0,combos:0,revive:0,teamWins:0,extraTeams:0,speeds:{}}
let state
// Deterministic deal, target and card choices in this process only. UUIDs
// remain unique and never influence card selection.
const rng=mock.method(crypto,'getRandomValues',a=>{
 for(let i=0;i<a.length;i++){
  state^=state<<13;state^=state>>>17;state^=state<<5
  a[i]=state
 }
 return a
})
const owner=(r,i)=>entityFor(r,r.players[i])
const source=k=>k==='twins'||k==='plusPlus'
function table(seed){
 const {r,act}=lobby(10)
 if(seed%2)act(0,'revive')
 for(const action of ['quick','curse','combos'])if(crypto.getRandomValues(new Uint32Array(1))[0]%2)act(0,action)
 for(const key of ['quick','curse','combos','revive'])if(r[key])stats[key]++
 act(0,'start')
 const baseline=inventory(r),seat=i=>r.players[i].id
 // Keep the actual saves in play during formation. Set other cards aside
 // until both teams form so a dealt Nope cannot cancel setup.
 const hands=r.players.map(p=>{
  const other=p.hand.filter(c=>!isDefuse(c.k))
  p.hand=p.hand.filter(c=>isDefuse(c.k))
  return other
 })
 for(const hand of hands)for(const c of hand)if(source(c.k))r.deck.push(c.k)
 const take=k=>{
  const i=r.deck.indexOf(k)
  assert(i>=0,k)
  return r.deck.splice(i,1)[0]
 }
 const sizes=[2+(seed>>>1)%4,2+(seed>>>3)%4]
 for(const i of [1,0]){
  // Seed the returned physical modifiers before the second declaration.
  // No recovery, God Dog acquisition or Nope strategy is simulated here.
  if(!i)for(let j=r.discard.length-1;j>=0;j--)if(r.discard[j]==='plusPlus')r.deck.push(...r.discard.splice(j,1))
  const teamSize=sizes[i],keys=['twins','plusPlus','plusPlus','god'].slice(0,teamSize-1)
  r.active=seat(i);delete r.teamTurnAt
  r.players[i].hand.unshift(...keys.map(k=>({k:k==='god'?k:take(k),id:crypto.randomUUID()})))
  act(i,'play',{slots:keys.map((_,n)=>n),teamSize})
  for(let n=1;n<teamSize;n++)act(i,'choose',{v:seat(i+2*n)})
  assert.equal(owner(r,i).members.length,teamSize)
  assert.equal(owner(r,i).hand.filter(c=>isDefuse(c.k)).length,1)
 }
 // Leave the host human. Its clock expires naturally. Other teammates
 // and solos use bot choices, including any further Twins declarations.
 hands.forEach((hand,i)=>{
  owner(r,i).hand.push(...hand.filter(c=>!source(c.k)))
  if(i)r.players[i].bot=true
 })
 checkHandIds(r,true)
 for(let i=0;i<seed%3;i++)act(0,'botSpeed',{match:r.match,botTier:r.botTier??0,v:'+'})
 const speed=botPace(r).name
 stats.speeds[speed]=(stats.speeds[speed]??0)+1
 assertInventory(r,baseline)
 return {r,baseline,sizes}
}
function recover(r){
 const data=serializeRoom(r),{room,recovered}=snapshot({code:r.code,data})
 assert(room&&!recovered&&serializeRoom(room)===data,'Unstable snapshot')
 stats.restores++
 const publicView=view(room,null,r.time)
 assert.equal(publicView.prompt,null)
 assert(!publicView.hand.length&&!publicView.layout)
 const mine=view(room,r.players[0].guest,r.time)
 const team=owner(room,0)
 assert.deepEqual(mine.hand,team.cursed?[]:team.hand)
 return room
}
function run(seed){
 state=Math.imul(seed+1,2654435761)
 let {r,baseline,sizes}=table(seed)
 let steps=0
 try{
  r=recover(r)
  while(r.phase==='play'){
   assert(++steps<=3000,'Move limit')
   const before=new Set(entities(r).filter(s=>s.dead).map(s=>s.id)),step=r.step
   // Give bots their ordinary opportunity before expiring a human clock.
   if(!tick(r,r.time+botPace(r).move+1)&&!tick(r,r.time+revealMs+1))
    assert(tick(r,r.time+turnMs+1),'Clock stalled')
   assert(r.step>step)
   assertInventory(r,baseline)
   const current=entities(r),living=current.filter(s=>!s.dead)
   assert(living.length&&current.length+r.retiredBoom===10,'Roster')
   assert.equal(r.teams.reduce((n,t)=>n+t.members.length-1,0),r.retiredBoom)
   if(r.phase==='play')assert(living.some(q=>q.id===r.active),'Missing active player')
   if(r.attacked)assert.equal(r.chain.reduce((sum,x)=>sum+x.remaining,0),r.debt)
   assert(hazardBalance(r),'Hazard shortage')
   for(const s of current){
    if(s.dead&&!before.has(s.id))stats.eliminations++
    if(!s.dead&&before.has(s.id))stats.revivals++
    if(s.members){
     assert(s.members.includes(s.activeMember))
     assert(s.hand.filter(c=>c.k==='twins').every(c=>c.id&&(!s.layout.length||s.layout.includes(c.id))))
    }
    if(!s.dead)assert(s.hand.filter(c=>c.k==='boom').length<=Number(s.hand.some(c=>c.k==='streak')),'Unprotected bomb')
   }
   r=recover(r)
   if(steps%32===0||r.phase==='end')checkViews(r)
  }
  assert.equal(r.phase,'end')
  if(!r.winner)stats.ties++
  else if(r.teams.some(t=>t.id===r.winner))stats.teamWins++
  if(r.teams.length>2)stats.extraTeams++
  stats.rounds++
  stats.steps+=steps
  stats.peak=Math.max(stats.peak,steps)
 }catch(error){
  console.error({seed,sizes,steps,turn:r.turn,queue:r.queue.map(j=>[j.type,j.k]),deck:r.deck.length,dead:entities(r).filter(p=>p.dead).length})
  throw error
 }
}
try{
 for(let n=first;n<first+count;n++)run(n)
 console.log(stats)
}finally{rng.mock.restore()}
