import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,checkRecovery} from './team-fixture.mjs'

const stack=await import('../app/stack.ts')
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
   const expected=teamSize===5?before.filter(k=>!['twins','feed','grave','haunt'].includes(k)):before
   assert.equal(r.deck.length,expected.length-r.retiredBoom)
   assert.deepEqual(r.deck.filter(k=>k!=='boom'),expected.filter(k=>k!=='boom'))
   assert.equal(r.discard.filter(k=>k==='twins').length,teamSize===5?2:1)
   assert(hazardBalance(r)&&show(0).godFree)
   reload()
  }
 }
})

test('Twins keeps one inherited save across team sizes and both Defuse modes',()=>{
 for(const revive of [false,true])for(const size of [2,3,4,5]){
  const g=game(8,revive),{r,act,id,choose,give,reload}=g
  const play=deal(g,max.slice(0,size-2))
  const members=r.players.slice(0,size)
  give(0,'clone')
  for(const [i,p] of members.entries()){
   give(i,'zombie',i%2?'dog4':'dog5')
   p.layout=p.hand.map(c=>c.id).reverse()
  }
  give(7,'zombie')
  const before=structuredClone(members.flatMap(p=>p.hand))
  const order=members.flatMap(p=>p.layout)
  const pile=r.deck.filter(k=>k==='zombie').length
  act(0,'play',{...play,teamSize:size})
  for(let i=1;i<size;i++)choose(0,id(i))
  const team=r.teams[0],kept=new Set(team.hand.map(c=>c.id))
  assert.equal(team.hand.filter(c=>c.k==='zombie').length,1)
  assert.equal(r.deck.filter(k=>k==='zombie').length,pile+size-1)
  assert.equal(team.hand.length,size+2)
  assert.deepEqual(team.hand,before.filter(c=>kept.has(c.id)))
  assert.deepEqual(team.layout,order.filter(cardId=>kept.has(cardId)))
  assert.equal(r.players[7].hand[0].k,'zombie')
  assert(members.every(p=>!p.hand.length))
  assert.equal(r.retiredBoom,size-1)
  reload()
 }
})

test('A team keeps extra Defuses from steals, gifts and draws when a second team forms and the room reloads',()=>{
 const {r,id,give,play,act,take,choose,reload,show}=game(10)
 give(0,'twins','dog4','dog4','favor')
 give(1,'zombie')
 give(2,'twins','zombie')
 give(3,'zombie','zombie')
 give(4,'zombie')
 give(5,'zombie')
 play(0,[0],id(1))
 assert.deepEqual(show(0).hand.map(c=>c.k),['dog4','dog4','favor','zombie'])
 play(0,[0,1],id(4))
 choose(0,'0')
 assert.deepEqual(show(1).hand.map(c=>c.k),['favor','zombie','zombie'])
 play(0,[0],id(5))
 choose(5,'0')
 assert.deepEqual(show(0).hand.map(c=>c.k),Array(3).fill('zombie'))
 r.deck.unshift(take('zombie'))
 act(0,'draw')
 assert.equal(r.active,id(2))
 const first=structuredClone(show(0).hand)
 assert.deepEqual(first.map(c=>c.k),Array(4).fill('zombie'))
 reload()
 play(2,[0],id(3))
 reload()
 for(const i of [0,1])assert.deepEqual(show(i).hand,first)
 for(const i of [2,3])assert.deepEqual(show(i).hand.map(c=>c.k),['zombie'])
})

test('Even with ten solo players the maximum stack cannot form a six-member team',()=>{
 const g=game(10),{r,give,act,show,reject}=g,play=deal(g,max)
 give(0,'clone')
 assert.deepEqual(stack.teamSizes(show(0),3),[2,3,4,5])
 reject(()=>act(0,'play',{...play,teamSize:6}))
 for(const slot of [3,4]){
  const slots=[...play.slots,slot]
  assert.equal(stack.boostBase(show(0),slots),undefined)
  reject(()=>act(0,'play',{slots,teamSize:6}))
 }
 assert.equal(r.players[0].hand.length,5)
 assert.deepEqual(r.discard,[])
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
  const g=game(6),{r,id,act,choose,reload,give,show,reject}=g,play=deal(g,max)
  for(const i of [1,2,3])give(i,'zombie')
  const held=structuredClone(r.players.slice(1,4).map(p=>p.hand))
  give(5,'nope')
  if(cancel==='death'){
   give(4,'boom','streak')
   r.curse=true;r.players[4].cursed=true
  }
  const before=r.deck.slice()
  reject(()=>act(0,'play',{...play,target:id(0)}))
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
  assert.deepEqual(r.players.slice(1,4).map(p=>p.hand),held)
  assert(show(5).godFree)
  reload()
 }
})

for(const boost of [true,false])test('Ten players form 5 + 3 + 2, last merger '+(boost?'spends God Dog again':'uses Twins alone'),()=>{
 const {r,give,show,id,play,act,choose,reload,reject,take}=game(10)
 const sizes=()=>entities(r).map(o=>o.members?.length??1).sort((a,b)=>b-a)
 function duel(i,target){
  play(i,[0],id(target))
  choose(i,'them')
  choose(target,'keep')
  choose(i,'0-zombie')
  assert.equal(r.active,id(target))
  assert.equal(show(target).hand.at(-1).k,god)
  assert.equal(show(target).godFree,false)
 }
 give(0,'arm','zombie')
 give(1,'twins',plus,plus)
 give(2,'arm','zombie')
 give(6,'twins')
 if(boost)give(7,'arm','zombie')
 give(9,'twins')
 duel(0,1)
 act(1,'play',{slots:[0,1,2,3],teamSize:5})
 for(const n of [2,3,4,5])choose(1,id(n))
 assert.deepEqual(sizes(),[5,1,1,1,1,1])
 assert(show(1).godFree)
 reload()
 duel(1,6)
 act(6,'play',{slots:[0,1],boost:true,teamSize:3})
 choose(6,id(7))
 choose(6,id(8))
 assert.deepEqual(sizes(),[5,3,1,1])
 assert(show(6).godFree)
 reload()
 if(boost)duel(6,9)
 else{
  r.deck.unshift(take('dog4'))
  act(6,'draw')
 }
 assert.equal(r.active,id(9))
 assert.deepEqual(show(9).twinsSizes,[2])
 reject(()=>play(9,[0],id(6)))
 if(boost){
  const {boostBase,teamSizes}=stack
  assert.equal(boostBase(show(9),[0,1]),'twins')
  assert.deepEqual(teamSizes(show(9),1),[2])
  const playBoth=teamSize=>act(9,'play',{slots:[1,0],boost,teamSize})
  reject(()=>playBoth(3))
  playBoth(2)
  assert.deepEqual(show(9).prompt.options.map(o=>o.v),[id(0)])
  choose(9,id(0))
  assert(show(9).godFree)
  assert(!r.discard.includes(god))
 }else play(9,[0],id(0))
 assert.deepEqual(sizes(),[5,3,2])
 assert.equal(r.retiredBoom,7)
 assert.equal(r.discard.filter(k=>k==='twins').length,3)
 assert(hazardBalance(r))
 reload()
})

// Make the previous teams with actual plays. Return used Plus Plus copies
// to circulation as Archaeology can, leaving spent Twins out of the pile.
function previousTeams(n,groups){
 const g=game(n),{r,act,id,choose}=g
 // Hold the test player's Twins before a prior merger can retire pile copies.
 if(n>2)g.give(groups.reduce((sum,size)=>sum+size,0),'twins')
 let first=0
 for(const size of groups){
  r.active=id(first)
  act(first,'play',{...deal(g,max.slice(5-size),first),teamSize:size})
  for(let i=1;i<size;i++)choose(first,id(first+i))
  assert.equal(r.teams.at(-1).members.length,size)
  for(let i=r.discard.length-1;i>=0;i--)if(r.discard[i]===plus)r.deck.push(...r.discard.splice(i,1))
  first+=size
 }
 r.active=id(first)
 return {...g,first}
}

test('Picker and server agree across starting counts, previous teams, living solo counts and stacked boosts',()=>{
 for(let n=2;n<=10;n++){
  const profiles=[[]]
  if(n>=6)for(let a=2;a<=5;a++){
   profiles.push([a])
   if(n>=9)for(let b=2;b<=5&&a+b<n;b++)profiles.push([a,b])
  }
  for(const groups of profiles){
   const {first,r,show,give,id,act,choose,reject,take}=previousTeams(n,groups)
   if(n===2){
    assert(!r.deck.includes('twins'))
    assert.deepEqual(twinsSizes(r,id(0),1),[])
    continue
   }
   give(first,plus)
   if(n>=6)give(first,plus)
   const godIndex=r.players[first].hand.push({k:god,id:crypto.randomUUID()})-1
   // Include bots among the eligible targets.
   for(let i=first+1;i<n;i+=2)r.players[i].bot=true
   for(let solos=n-first;solos>=1&&solos+groups.length>=2;solos--){
    const live=solos+groups.length,view=structuredClone(show(first))
    assert.equal(!!view.twinsDiscard,live===2)
    assert.equal(view.legal[0],live===2||solos>=2)
    for(const mods of [[],[1],[godIndex],[1,godIndex],...(n>=6?[[1,2],[1,2,3]]:[])]){
     const cap=Math.min(solos,live-1,2+mods.length)
     const legal=[2,3,4,5].filter(size=>size<=cap&&(!mods.length||live>=4))
     const slots=[0,...mods]
     assert.deepEqual(twinsSizes(r,id(first),mods.length),legal)
     if(mods.length){
      assert.equal(stack.boostBase(view,slots),legal.length?'twins':undefined)
      assert.deepEqual(stack.teamSizes(view,mods.length),legal)
     }
     for(const teamSize of [2,3,4,5]){
      const submit=()=>act(first,'play',{slots,teamSize,boost:!!mods.length})
      if(!legal.includes(teamSize)){reject(submit);continue}
      const saved=structuredClone(r),targets=Array.from({length:solos-1},(_,i)=>id(first+i+1))
      submit()
      for(let step=1;step<teamSize;step++){
       assert.deepEqual(show(first).prompt.options.map(o=>o.v),targets)
       choose(first,targets.pop())
      }
      assert.equal(r.teams.at(-1).members.length,teamSize)
      assert.equal(r.retiredBoom,(saved.retiredBoom??0)+teamSize-1)
      const retiredKinds=solos===n-first?['twins','feed','grave','haunt']:['twins']
      const expected=live-teamSize+1===2?saved.deck.filter(k=>!retiredKinds.includes(k)):saved.deck
      const retired=saved.deck.length-expected.length
      assert.equal(r.deck.length,expected.length-teamSize+1)
      assert.deepEqual(r.deck.filter(k=>k!=='boom'),expected.filter(k=>k!=='boom'))
      assert.equal(r.discard.length,saved.discard.length+slots.length-Number(mods.includes(godIndex))+retired)
      assert.equal(r.discard.filter(k=>k==='twins').length,groups.length+1+(live-teamSize+1===2?saved.deck.filter(k=>k==='twins').length:0))
      assert.equal(show(first).godFree,mods.includes(godIndex))
      assert(hazardBalance(r))
      for(const key of Object.keys(r))if(!(key in saved))delete r[key]
      Object.assign(r,saved)
     }
    }
    if(solos>1)Object.assign(r.players[first+solos-1],{dead:true,cause:take('boom')})
   }
  }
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

test('The final Twins merger discards dead-player cards from both shared hands without spending a turn',()=>{
 const {r,id,give,act,choose,reload,show}=game(6)
 for(const i of [0,1]){
  r.active=id(i)
  give(i,'plusPlus','twins','feed','zombie')
  if(!i)give(2,'grave','skip','haunt')
  act(i,'play',{slots:[0,1],teamSize:3})
  choose(i,id(i+2))
  choose(i,id(i+4))
  reload()
  if(!i)assert.deepEqual(show(0).hand.map(c=>c.k),['feed','zombie','grave','skip','haunt'])
 }
 assert.equal(r.teams.length,2)
 for(let i=0;i<6;i++)assert.deepEqual(show(i).hand.map(c=>c.k),i%2?['zombie']:['zombie','skip'])
 assert.equal(r.discard.filter(k=>k==='feed').length,2)
 assert.equal(r.discard.filter(k=>k==='grave').length,1)
 assert.equal(r.discard.filter(k=>k==='haunt').length,2)
 assert(!r.deck.some(k=>['feed','grave','haunt'].includes(k)))
 assert.equal(r.active,r.teams[1].id)
 assert.equal(r.turn,1)
 assert.equal(r.debt,1)
 assert.deepEqual(r.queue,[])
})

test('A death after Twins shuts down revivals, including queued Feed, draws and recovery',()=>{
 const {r,id,give,play,act,choose,show,take,reload,reject}=game(5)
 give(0,'twins','feed','zombie','archaeology')
 give(1,'grave')
 give(2,'haunt')
 give(3,'feed')
 give(4,'zombie')
 play(0,[0],id(1))
 r.active=id(2)
 r.deck.unshift(take('boom'),take('boom'),take('boom'))
 act(2,'draw')
 assert.equal(show(0).revivalsOver,undefined)
 assert.equal(show(0).legal[0],true)
 const cardId=show(0).hand[0].id
 give(3,'zombie')
 act(3,'draw')
 act(0,'feedNow',{match:r.match,cardId,target:id(2)})
 assert.equal(show(0).queuedShuffle,cardId)
 choose(3,'die')
 assert.equal(show(0).revivalsOver,true)
 assert.equal(show(0).queuedShuffle,undefined)
 assert.equal(r.revive,true)
 for(const p of entities(r))assert(!p.hand.some(c=>['feed','grave','haunt'].includes(c.k)))
 assert.equal(show(0).hand[1].k,'archaeology')
 assert(!show(0).legal[1])
 reject(()=>act(0,'feedNow',{match:r.match,cardId,target:id(2)}))
 reload()
 act(4,'draw')
 assert.equal(show(4).prompt.options[0].label,'Defuse')
 choose(4,'0-zombie')
 assert.equal(show(4).prompt.kind,'insert')
 choose(4,'0')
 assert(r.players[2].dead&&r.players[3].dead)
 r.deck.unshift(take('haunt'))
 const turn=r.turn
 act(0,'draw')
 assert.equal(r.turn,turn+1)
 assert.deepEqual(show(0).hand.map(c=>c.k),['zombie','archaeology'])
 assert.equal(r.discard.at(-1),'haunt')
 reload()
})

test('Twins counts living sides when the merger itself closes revivals. Nope leaves them open',()=>{
 for(const nope of [true,false]){
  const {r,id,give,play,act,choose,take,show,reload}=game(4)
  give(0,'twins','haunt')
  give(1,'grave')
  give(2,'feed','nope')
  r.active=id(3)
  r.deck.unshift(take('boom'))
  act(3,'draw')
  play(0,[0],id(1))
  assert.equal(show(0).revivalsOver,undefined)
  choose(2,nope?'nope':'pass')
  assert.equal(!!show(0).revivalsOver,!nope)
  assert.deepEqual(show(0).hand.map(c=>c.k),nope?['haunt']:[])
  assert.deepEqual(show(2).hand.map(c=>c.k),nope?['feed']:['nope'])
  reload()
 }
})

test('With nobody dead, dead-only actions are disabled and Zombie saves go straight to placement',()=>{
 for(const revive of [true,false])for(const merged of [true,false]){
  const {r,id,give,play,act,choose,take,show,reload,reject}=game(5,revive)
  if(merged){give(0,'twins');play(0,[0],id(1))}
  const owner=entities(r)[0]
  const keys=['feed','grave','haunt']
  if(revive)for(const k of keys)owner.hand.push({k:take(k),id:crypto.randomUUID()})
  owner.hand.push({k:take('zombie'),id:crypto.randomUUID()},{k:'god',id:crypto.randomUUID()})
  r.deck.unshift(take('boom'))
  for(const [i,k] of keys.entries()){
   assert(!show(0).choices.includes(k))
   if(revive){
    assert.equal(show(0).legal[i],false)
    reject(()=>play(0,[i]))
   }else assert(!r.choices.includes(k))
  }
  if(revive)reject(()=>act(0,'feedNow',{match:r.match,cardId:owner.hand[0].id,target:id(2)}))
  act(0,'draw')
  choose(0,show(0).prompt.options.find(o=>o.card==='zombie').v)
  assert.equal(show(0).prompt.kind,'insert')
  choose(0,'0')
  assert.equal(r.deck[0],'boom')
  assert.equal(r.turn,2)
  assert(entities(r).every(p=>!p.dead))
  reload()
 }
})

test('Two solo survivors keep pile Twins while revival is possible and retire them otherwise',()=>{
 for(const revive of [true,false]){
  const {r,act,id,take,give,show,reload}=game(9,revive)
  give(8,'twins')
  const held=show(8).hand[0].id
  const draws=Array.from({length:7},()=>take('boom'))
  r.deck.unshift(...draws,take('twins'),take('see'),take('twins'),take('skip'))
  r.exposed=[7,8,10]
  for(let i=0;i<6;i++)act(i,'draw')
  assert.equal(r.deck.filter(k=>k==='twins').length,2)
  const remaining=r.deck.slice(1).filter(k=>revive||k!=='twins')
  act(6,'draw')
  assert.equal(r.active,id(7))
  assert.deepEqual(r.deck,remaining)
  assert.deepEqual(r.exposed,revive?[0,1,3]:[0,1])
  assert.equal(r.discard.filter(k=>k==='twins').length,revive?0:2)
  assert.equal(show(8).hand[0].id,held)
  assert.equal(show(8).revivalsOver,undefined)
  reload()
 }
})

test('A five-seat merger preserves surviving Clairvoyance markers through the final two-side cleanup',()=>{
 const g=game(6),{r,id,take,act,choose,show,reload}=g
 const play=deal(g,max)
 r.deck.unshift(take('twins'),take('feed'),take('grave'),take('haunt'))
 const bombs=()=>r.deck.flatMap((k,i)=>k==='boom'?[i]:[])
 r.watchedBooms={[id(5)]:bombs()}
 act(0,'play',{...play,teamSize:5})
 for(let i=1;i<=4;i++)choose(0,id(i))
 assert.equal(r.retiredBoom,4)
 assert(!r.deck.some(k=>['twins','feed','grave','haunt'].includes(k)))
 reload()
 assert(bombs().length>0)
 assert.deepEqual(show(5).watchedBooms,bombs())
 assert.equal(show(0).watchedBooms,undefined)
})

test('A boosted merger retires the remaining pile Twins even outside Zombie mode',()=>{
 const g=game(6,false),{r,act,id,choose,reload}=g
 const play=deal(g,max)
 act(0,'play',{...play,teamSize:5})
 for(let i=1;i<=4;i++)choose(0,id(i))
 assert.equal(entities(r).length,2)
 assert(!r.deck.includes('twins'))
 assert.equal(r.discard.filter(k=>k==='twins').length,2)
 reload()
})

test('A three-player Zombie game preserves Twins through death and revival for either holder',()=>{
 for(const holder of [0,2]){
  const {r,act,give,take,id,show,choose,play,reload,reject}=game(3)
  give(holder,'twins')
  give(1,'zombie')
  const cardId=show(holder).hand[0].id
  r.deck.unshift(take('boom'),take('boom'),take('see'))
  act(0,'draw')
  reload()
  assert.equal(show(holder).hand[0].id,cardId)
  assert.equal(show(holder).legal[0],false)
  reject(()=>play(holder,[0],id(1)))
  act(1,'draw')
  choose(1,'0-zombie')
  assert.equal(show(1).prompt.kind,'revive')
  choose(1,id(0))
  choose(1,'1')
  choose(1,'1')
  if(!holder)act(2,'draw')
  reload()
  assert.equal(show(holder).hand[0].id,cardId)
  assert.equal(show(holder).twinsDiscard,false)
  assert.equal(show(holder).legal[0],true)
  play(holder,[0],id(1))
  assert.deepEqual(r.teams[0].members,[id(holder),id(1)])
  assert.equal(show(holder).revivalsOver,true)
  reload()
 }
})

test('Grave Robber, Potluck and Garbage Collection can put Twins back before a solo revival',()=>{
 for(const k of ['grave','potluck','garbage']){
  const {r,act,give,take,choose,play,reload}=game(3,true,true)
  const holder=k==='grave'?0:2
  give(holder,'twins')
  give(1,k)
  r.deck.unshift(take('boom'))
  act(0,'draw')
  play(1)
  choose(holder,'0')
  assert(r.deck.includes('twins'))
  assert(!r.discard.includes('twins'))
  if(k==='potluck')assert.equal(r.deck[0],'twins')
  reload()
 }
})
