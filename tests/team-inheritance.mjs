import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,opponents} from './team-fixture.mjs'
const {actorFor}=await import('../game/entities.ts')
const {known}=await import('../game/memory.ts')

function table(){
 const g=game(10,true,true)
 g.r.deck.push(...g.r.stash.splice(0))
 return g
}

test('A bot uses a legal Twins steal pair when no merger remains, without copying Twins',async()=>{
 const {tick}=await import('../game/engine.ts')
 for(const special of [false,true])for(const partner of ['twins','clone']){
  const {r,id,give,reload}=table()
  r.combos=special
  r.players[1].bot=true;r.active=id(1)
  for(const p of r.players.slice(2))p.dead=true
  give(1,'twins',partner)
  give(0,'see')
  assert(tick(r,r.time+2500))
  if(special){
   assert.equal(r.queue[0].type,'steal')
   assert(tick(r,r.time+2500))
   assert.equal(r.players[1].hand[0].k,'see')
  }else assert.equal(r.players[1].hand[0].k,partner)
  assert.equal(r.teams,undefined)
  assert.equal(r.turn,1)
  reload()
 }
})

test('Independent mixed teams remember only their own Future cards and placements',()=>{
 const {r,deal,owner,play,choose,take,act,reload}=opponents()
 r.players[2].bot=r.players[3].bot=true
 deal(0,'see','zombie')
 r.deck.unshift(take('boom'))
 play(0)
 choose(0,'ok')
 const first=actorFor(r,owner(0),r.players[2].id),other=actorFor(r,owner(1),r.players[3].id)
 assert.equal(known(r,first),'boom')
 assert.equal(known(r,other),undefined)
 act(0,'draw')
 choose(0,'0-zombie')
 choose(0,'2')
 assert.equal(known(r,first,2),'boom')
 assert.equal(known(r,other,2),undefined)
 reload()
})

test('Dig Deeper, Raising Heck, Swap and bottom draws use one shared deck and one team turn',()=>{
 for(const n of [2,3,4,5])for(const k of ['dig','heck','bottom']){
  const {r,deal,owner,take,play,choose,reject,show,reload}=opponents(n)
  deal(0,'swap',k)
  r.deck.unshift(take('dog4'),take('dog5'))
  r.deck.push(take('dog6'))
  play(0)
  assert.equal(r.deck[0],'dog6')
  assert.equal(r.deck.at(-1),'dog4')
  play(0)
  if(k!=='bottom'){
   assert.equal(show(2).prompt.readOnly,true)
   assert.equal(show(1).prompt,null)
   reject(()=>choose(2,'keep'))
   choose(0,k==='dig'?'second':'keep')
  }
  assert.equal(owner(0).hand[0].k,k==='dig'?'dog5':'dog4')
  assert.equal(r.turn,2)
  assert.equal(r.active,owner(1).id)
  reload()
 }
})

test('New teammates cancel internal claims and complete each outside claim in original play order',()=>{
 const {r,id,play,choose,act,give,take,reload}=table()
 // Target 1 before 0, opposite both the seat order and the merger order.
 give(4,'take','plusPlus')
 give(5,'take')
 give(0,'take','twins','plusPlus')
 r.active=id(4);play(4,[0,1],id(1))
 r.active=id(5);play(5,[0],id(0))
 r.active=id(0);play(0,[0],id(2))
 reload()
 play(0,[0,1],id(1));choose(0,id(2))
 assert.equal(r.discard.filter(k=>k==='take').length,2)
 assert.equal(r.teams[0].claim.by,id(4))
 assert.equal(r.teams[0].inheritedClaims.length,1)
 reload()
 r.attacked=true;r.debt=3;r.chain=[{to:r.active,added:3,remaining:3}]
 r.deck.unshift(take('dog4'),take('dog5'),take('dog6'))
 for(const next of [4,5,null]){
  act(0,'draw')
  assert.equal(r.teams[0].claim?.by,next===null?undefined:id(next))
  reload()
 }
 assert.deepEqual(r.players[4].hand.map(c=>c.k),['dog4','dog5'])
 assert.deepEqual(r.players[5].hand.map(c=>c.k),['dog6'])
 assert.equal(r.discard.filter(k=>k==='take').length,3)
 assert.equal(r.teams[0].inheritedClaims,undefined)
})

test('Losing a queued claimant expires only their own future interception',()=>{
 const {r,id,play,give,take,act,reload}=table()
 for(const i of [4,5]){
  give(i,'take')
  r.active=id(i);play(i,[0],id(i-4))
 }
 r.active=id(0);give(0,'twins');play(0,[0],id(1))
 r.active=id(5);r.deck.unshift(take('boom'));act(5,'draw')
 assert(r.players[5].dead)
 assert.equal(r.teams[0].claim.by,id(4))
 assert.equal(r.teams[0].inheritedClaims,undefined)
 reload()
})

test('Barking Puppies stay paired until a teammate plays them, including face-up copies',()=>{
 for(const visible of [0,1,2]){
  const {r,id,play,give,take,act,show,choose,reject,reload}=table()
  give(0,'twins')
  for(const i of [0,1]){
   if(i<visible){take('bark');r.players[i].barking=true}
   else give(i,'bark')
  }
  give(2,'zombie')
  play(0,[0],id(1))
  assert.equal(r.queue.length,0)
  assert.equal(r.teams[0].hand.length,2-visible)
  reload()
  if(visible===2){
   assert(show(0).canBark)
   reject(()=>act(1,'bark'))
   act(0,'bark')
  }else play(0)
  choose(0,id(2))
  assert.equal(show(2).prompt.kind,'danger')
  assert.equal(r.teams[0].extraBarking,undefined)
  assert.equal(r.teams[0].barking,undefined)
  reload()
 }
})

test('Teams retain Twins after Favor, a blind steal or a named request',()=>{
 for(const count of [1,2,3]){
  const {r,owner,deal,id,play,choose,show,reload}=opponents()
  deal(0,...(count===1?['favor']:Array(count).fill('dog4')))
  deal(4,'twins')
  const turn=r.turn
  play(0,Array.from({length:count},(_,i)=>i),id(4))
  if(count===1)choose(4,'0')
  else if(count===2)choose(0,'0')
  else choose(0,show(0).prompt.options.find(o=>o.card==='twins').v)
  assert.equal(r.turn,turn)
  assert.equal(r.active,owner(0).id)
  assert.deepEqual(owner(0).hand.map(c=>c.k),['twins'])
  assert.equal(owner(4).hand.length,0)
  assert.equal(r.discard.filter(k=>k==='twins').length,2)
  assert(show(0).twinsDiscard)
  reload()
 }
})

test('A solo player can take Twins from a team, then use that physical card to merge',()=>{
 for(const count of [1,2,3]){
  const {r,owner,deal,id,play,choose,show,reload}=opponents()
  deal(0,'twins')
  deal(4,...(count===1?['favor']:Array(count).fill('dog4')))
  r.active=id(4);delete r.teamTurnAt
  play(4,Array.from({length:count},(_,i)=>i),id(0))
  reload()
  if(count===1)choose(0,'0')
  else if(count===2)choose(4,'0')
  else choose(4,show(4).prompt.options.find(o=>o.card==='twins').v)
  assert.equal(owner(0).hand.length,0)
  assert.deepEqual(owner(4).hand.map(c=>c.k),['twins'])
  reload()
  play(4,[0],id(5))
  assert.equal(r.teams.length,3)
  assert.equal(r.retiredBoom,3)
  reload()
 }
})

test('Garbage Collection and Potluck can return team-held Twins to the deck',()=>{
 for(const k of ['garbage','potluck']){
  const {r,owner,deal,play,choose,show,reload}=opponents()
  deal(0,k)
  deal(1,'twins')
  play(0)
  assert.equal(show(1).prompt.options[0].card,'twins')
  assert.equal(show(3).prompt.readOnly,true)
  reload()
  choose(1,'0')
  assert.equal(owner(1).hand.length,0)
  assert.equal(r.deck.filter(c=>c==='twins').length,1)
  if(k==='potluck')assert.equal(r.deck[0],'twins')
  assert.equal(r.queue.length,0)
  reload()
 }
})
