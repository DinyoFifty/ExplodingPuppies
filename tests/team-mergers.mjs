import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,checkRecovery} from './team-fixture.mjs'

const {entities}=await import('../game/entities.ts')
const {hazardBalance,twinsSizes}=await import('../game/twins.ts')
const {snapshot}=await import('../game/lifecycle.ts')
const plus='plusPlus',god='god',max=[plus,plus,god]

function deal({give,r},mods,i=0){
 give(i,'twins',...mods.filter(k=>k===plus))
 if(mods.includes(god))r.players[i].hand.push({k:god,id:crypto.randomUUID()})
 return {slots:mods.map((_,j)=>j+1).reverse().concat(0),boost:mods[0]===god||undefined}
}

test('Every physical Twins stack spends all sources, even when selecting fewer teammates',()=>{
 for(const mods of [[],[plus],[god],[plus,plus],[plus,god],max]){
  const sizes=Array.from({length:mods.length+1},(_,i)=>i+2)
  for(const teamSize of sizes){
   const g=game(6),{r,give,id,act,choose,show,reload,reject}=g
   const play=deal(g,mods)
   give(5,'nope')
   const before=r.deck.slice(),members=r.players.slice(0,teamSize).map(p=>p.id)
   assert.deepEqual(twinsSizes(r,id(0),mods.length),sizes)
   for(const n of [1,mods.length+3,2.5])reject(()=>act(0,'play',{...play,teamSize:n}))
   act(0,'play',{...play,teamSize})
   for(const member of members.slice(1)){
    assert.equal(r.players[0].hand.length,mods.length+1)
    assert.deepEqual(r.discard,[])
    assert.deepEqual(r.deck,before)
    assert.equal(show(5).godFree,!mods.includes(god))
    reload()
    choose(0,member)
   }
   assert.deepEqual(r.queue.map(j=>j.type),['block'])
   assert.deepEqual(r.queue[0].seq,[...mods,'twins'])
   assert.deepEqual(r.discard,[...mods.filter(k=>k===plus),'twins'])
   assert.equal(r.players[0].played,mods.length+1)
   assert(show(5).godFree)
   reload()
   choose(5,'pass')
   assert.deepEqual(r.teams[0].members,members)
   assert.equal(r.teams[0].hand.length,0)
   assert.equal(r.retiredBoom,teamSize-1)
   assert.equal(r.deck.length,before.length-r.retiredBoom)
   assert.deepEqual(r.deck.filter(k=>k!=='boom'),before.filter(k=>k!=='boom'))
   assert(hazardBalance(r)&&show(0).godFree)
   reload()
  }
 }
})

test('Triple boost cannot bypass hazard, solo count or opponent requirements by shrinking at resolution',()=>{
 const g=game(6),{r,id,act,take,reject,show}=g,play=deal(g,max)
 const options=()=>twinsSizes(r,id(0),3)
 // A dead player with a Bark cause can revive without returning a bomb.
 Object.assign(r.players[5],{dead:true,cause:'bark'})
 assert.deepEqual(options(),[2,3,4])
 reject(()=>act(0,'play',{...play,teamSize:5}))
 r.discard.push(take('boom'))
 assert.deepEqual(options(),[])
 for(const size of [2,3,4])reject(()=>act(0,'play',{...play,teamSize:size}))
 r.revive=false
 assert.deepEqual(options(),[2,3,4])
 for(const i of [3,4])Object.assign(r.players[i],{dead:true,cause:take('boom')})
 assert.deepEqual(options(),[])
 reject(()=>act(0,'play',{...play,teamSize:2}))
 assert.equal(show(1).godFree,false)
})

test('Nope or a lost teammate cancels the whole declaration. No refund, fallback team or hazard removal',t=>{
 for(const cancel of ['nope','death']){
  const g=game(6),{r,id,act,choose,reload,give,show}=g,play=deal(g,max)
  give(5,'nope')
  if(cancel==='death'){
   give(4,'boom','streak')
   r.players[4].cursed=true
  }
  const before=r.deck.slice()
  act(0,'play',{...play,target:id(1)})
  for(const i of [2,3,4])choose(0,id(i))
  if(cancel==='death'){
   const roll=t.mock.method(crypto,'getRandomValues',a=>a.fill(0))
   choose(4,'blind')
   roll.mock.restore()
   choose(4,'die')
   assert(r.players[4].dead)
  }
  reload()
  choose(5,cancel==='nope'?'nope':'pass')
  assert.deepEqual(r.discard.slice(0,3),[plus,plus,'twins'])
  assert.equal(r.players[0].hand.length,0)
  assert.equal(r.teams,undefined)
  assert.equal(r.retiredBoom,undefined)
  assert.deepEqual(r.deck,before)
  assert(show(5).godFree)
  reload()
 }
})

test('Two five-seat teams retire eight bombs using the same two physical modifiers in separate plays',()=>{
 const g=game(10),{r,id,take,act,choose,reload}=g
 for(const i of [0,5]){
  if(i){
   r.deck.unshift(take('dog4'))
   act(0,'draw')
   // Model the two Plus Plus cards returning through Archaeology, leaving
   // the first Twins spent. The second God Dog comes from the mat.
   r.deck.push(...r.discard.splice(0,2))
  }
  assert.equal(r.active,id(i))
  act(i,'play',{...deal(g,max,i),teamSize:5})
  for(let j=1;j<=4;j++)choose(i,id(i+j))
  assert.deepEqual(r.teams.at(-1).members,[i,i+1,i+2,i+3,i+4].map(id))
  reload()
 }
 assert.equal(entities(r).length,2)
 assert.equal(r.retiredBoom,8)
 assert.equal(r.teams[0].hand.length,1)
 assert.equal(r.teams[1].hand.length,0)
 assert(hazardBalance(r))
})

test('A staged stack and committed reaction bind distinct physical sources to the declared size on recovery',()=>{
 const g=game(6),{r,id,give,act,choose,reload}=g
 give(5,'nope')
 act(0,'play',{...deal(g,max),teamSize:3,target:id(1)})
 checkRecovery(r,
  bad=>{bad.queue[0].ids[0]=bad.queue[0].ids[1]},
  bad=>{bad.queue[0].ids[0]='00'},
  bad=>{bad.queue[0].teamSize=6},
  bad=>{bad.queue[0].boosts=1},
  bad=>{bad.players[5].hand.push({k:god})},
  bad=>{bad.choices=bad.choices.filter(k=>k!==plus)})
 reload()
 choose(0,id(2))
 checkRecovery(r,
  bad=>{bad.queue[0].seq=[plus,god,plus,'twins']},
  bad=>{bad.queue[0].teamSize=5},
  bad=>{bad.queue[0].boosts=4},
  bad=>{bad.queue[0].enhanced=false},
  bad=>{bad.discard[1]='skip'},
  bad=>{bad.deck.push(god)},
  bad=>{bad.discard.push(god)})
 reload()
})

test('Saved one-boost declarations and unsequenced claims migrate without replaying costs',()=>{
 const g=game(6),{r,id,give,act,choose,reload,take}=g
 give(5,'nope')
 act(0,'play',{...deal(g,[plus]),target:id(2)})
 for(const step of ['target','block']){
  const j=r.queue[0]
  assert.equal(j.type,step)
  delete j.boosts
  delete j.teamSize
  reload()
  if(step==='target')choose(0,id(1))
  else choose(5,'pass')
 }
 reload()
 const team=r.teams[0]
 team.inheritedClaims=[
  {by:id(4),target:id(2),card:take('clone')},
  {by:team.id,target:id(0),card:take('clone')},
  {by:id(3),target:id(1),card:take('clone')}
 ]
 const {room}=snapshot({code:r.code,data:JSON.stringify(r)})
 assert.equal(room.teams[0].claim.by,id(3))
 assert.deepEqual(room.teams[0].inheritedClaims,[team.inheritedClaims[0]])
 assert.deepEqual(room.discard,[plus,'twins','clone'])
 Object.assign(r,room)
 checkRecovery(r,
  bad=>{bad.teams[0].claim.remaining=5},
  bad=>{bad.teams[0].claim.playedAt=-1},
  bad=>{bad.teams[0].inheritedClaims[0].by=team.id})
 reload()
})

test('Queued modifiers, oversized previews and reserved recovery costs reject forged saves',()=>{
 const {r,id,give,reload,act,take}=game(6,true,true)
 r.deck.push(...r.stash.splice(0))
 give(1,'alterNow',plus,plus)
 r.players[1].hand.push({k:god,id:crypto.randomUUID()})
 const [cardId,...plusIds]=r.players[1].hand.map(c=>c.id)
 give(0,'alter5')
 act(0,'play',{slots:[0]})
 act(1,'alterNow',{match:r.match,cardId,plusIds})
 reload()
 checkRecovery(r,
  bad=>{bad.shuffles[0].plusId=plusIds[0]},
  bad=>{bad.shuffles[0].plusIds[1]=plusIds[0]},
  bad=>{bad.shuffles[0].plusIds[1]='missing'},
  bad=>{bad.shuffles[0].kind='now'},
  bad=>{bad.queue[0].seq=r.deck.slice(0,9)})
 act(1,'cancelNow',{match:r.match,cardId})
 act(0,'choose',{order:[0,1,2,3,4]})
 give(1,'archaeology')
 r.active=id(1)
 r.discard.push(take('dog4'))
 act(1,'play',{slots:[1,2,3,4]})
 assert.equal(r.queue[0].type,'recover')
 reload()
 checkRecovery(r,bad=>{bad.queue[0].plusUsed=1},bad=>{bad.queue[0].plusUsed=3},bad=>{delete bad.queue[0].plusUsed})
})

test('Dropping the God Dog boost flag cannot turn a pending attack into a special combo',()=>{
 const {r,give,act}=game(4)
 give(0,'attack')
 r.players[0].hand.push({k:god,id:crypto.randomUUID()})
 give(1,'nope')
 act(0,'play',{slots:[0,1],boost:true})
 checkRecovery(r,bad=>{delete bad.queue[0].boosts;delete bad.queue[0].enhanced})
})

test('Only deck bombs can be retired. Pending and armed hazards still count toward future eliminations',()=>{
 const {r,give,id,take}=game(6)
 give(0,'streak','boom')
 assert(hazardBalance(r,4))
 const imploding=take('implode')
 assert(!hazardBalance(r))
 assert(hazardBalance(r,0,'up'))
 r.queue=[{type:'insert',who:id(1),k:'up'}]
 assert(hazardBalance(r))
 r.queue=[]
 r.deck.push(imploding)
 const boom=take('boom')
 assert(!hazardBalance(r))
 assert(hazardBalance(r,0,boom))
 for(const type of ['insert','danger']){
  r.queue=[{type,who:id(1),k:boom}]
  assert(hazardBalance(r,3))
  assert(!hazardBalance(r,4))
 }
})
