import {game} from './team-fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const {boostBase,boostedText,canMatch,deselect,matches,nowBoost,partnerFlags,teamSizes}=await import('../app/stack.ts')
const {validView}=await import('../app/transport.ts')
const {plusEffects,stackOrder}=await import('../game/model.ts')

function stack(...keys){
 const g=game(7)
 g.r.active=g.id(0)
 g.give(0,...keys,'plusPlus','plusPlus')
 g.r.players[0].hand.push({k:'god',id:crypto.randomUUID()})
 return g
}
function orders(slots){
 return slots.length?slots.flatMap(i=>orders(slots.filter(x=>x!==i)).map(xs=>[i,...xs])):[[]]
}

test('All 24 selection orders reach the same physical stack and respect the legal size list',()=>{
 const g=stack('twins')
 const v=g.show(0)
 assert.deepEqual(v.twinsSizes,[2,3,4,5])
 assert.equal(v.godBoost,true)
 for(const order of orders([0,1,2,3])){
  for(let i=1;i<order.length;i++)assert(matches(v,order.slice(0,i)).includes(order[i]))
  assert.equal(boostBase(v,order),'twins')
  assert.deepEqual(stackOrder(v.hand,order,v.top,v.godBoost).map(i=>v.hand[i].k),['plusPlus','plusPlus','god','twins'])
  for(const i of order)assert.deepEqual(deselect(v,order,i),order.filter(x=>x!==i))
 }
 assert.deepEqual(teamSizes(v,1),[2,3])
 assert.deepEqual(teamSizes(v,2),[2,3,4])
 assert.deepEqual(teamSizes({...v,twinsSizes:[2,3]},3),[2,3])
 assert.equal(boostBase({...v,twinsSizes:[]},[0,1]),undefined)
 assert.equal(boostBase(v,[1,2,3]),undefined)
 assert.equal(boostBase(v,[0,1,1]),undefined)
})

test('God Dog as a boost and as a match remain distinct, and old decks keep one physical boost',()=>{
 const g=stack('attack','clone')
 g.give(1,'skip')
 const v={...g.show(0),combos:true}
 assert.equal(canMatch(v,[0,4]),true)
 assert.equal(boostBase(v,[0,4]),'attack')
 assert.equal(canMatch({...v,combos:false},[0,4]),false)
 assert.equal(boostBase(v,[0,1,2]),undefined)
 assert.equal(boostBase(v,[1,2,4]),undefined)
 assert.equal(boostBase({...v,godBoost:false},[0,4]),undefined)
 const old={...v,deckVersion:12}
 assert.equal(boostBase(old,[0,4]),undefined)
 assert.equal(boostBase(old,[0,2,3]),undefined)
 assert.equal(boostBase(old,[0,2]),'attack')
 assert.deepEqual(matches(old,[2]),[0])
})

test('Plus Plus steal pairs highlight in both orders without copying a discard or requiring a boostable card',()=>{
 const g=game(7)
 g.r.combos=true
 g.give(0,'plusPlus','plusPlus','clone')
 const empty=g.show(0)
 assert.deepEqual(partnerFlags(empty),[false,false,false])
 g.give(1,'skip')
 const v=g.show(0)
 assert.deepEqual(v.legal,[false,false,false])
 assert.deepEqual(partnerFlags(v),[true,true,true])
 for(const [a,b] of [[0,1],[1,0],[0,2],[2,0]]){
  assert(canMatch(v,[a,b]))
  assert(matches(v,[a]).includes(b))
  assert.equal(boostBase(v,[a,b]),undefined)
  assert.deepEqual(matches(v,[a,b]),[])
  assert.deepEqual(stackOrder(v.hand,[a,b],v.top),a===2?[b,a]:[a,b])
 }
 for(const other of [{combos:false},{deckVersion:12},{waiting:'Nope'},{active:g.id(1)}]){
  assert.deepEqual(partnerFlags({...v,...other}),[false,false,false])
 }
 for(const slots of [[0,0],[0,1,2]])assert(!canMatch(v,slots))
})

test('A selected Plus Plus pair can still add a base and God Dog in any order',()=>{
 const g=stack('attack')
 g.r.combos=true
 g.give(1,'skip')
 const v=g.show(0)
 assert(canMatch(v,[1,2]))
 assert(!canMatch(v,[1,3]))
 assert.deepEqual(matches(v,[1,2]),[0,3])
 for(const slots of [[0,1,2],[0,1,2,3]])for(const order of orders(slots)){
  for(let i=1;i<order.length;i++)assert(matches(v,order.slice(0,i)).includes(order[i]))
  assert.equal(boostBase(v,order),'attack')
  assert(!canMatch(v,order))
 }
 assert.deepEqual(deselect(v,[1,2,0],0),[1,2])
})

test('Special combos allow only a Twins pair or Twins with Clone, even when neither card can play alone',()=>{
 const g=game(9)
 g.r.active=g.id(0)
 g.r.combos=true
 g.give(0,'twins','twins','clone')
 g.give(1,'skip')
 g.r.players[0].hand.push({k:'god',id:crypto.randomUUID()})
 g.r.discard.push(g.take('twins'))
 const live=g.show(0)
 assert.equal(boostBase(live,[0,3]),'twins')
 assert.equal(canMatch(live,[0,3]),false)
 // Move the bombs out of the draw pile so a merger is unavailable.
 while(g.r.deck.includes('boom'))g.give(8,'boom')
 const v=g.show(0)
 assert.equal(v.top,'twins')
 assert.deepEqual(v.legal.slice(0,3),[false,false,false])
 assert(validView({...v,version:1}))
 for(const slots of [[0,1],[1,0],[0,2],[2,0]]){
  assert(canMatch(v,slots))
  assert(matches(v,[slots[0]]).includes(slots[1]))
  assert.deepEqual(matches(v,slots),[])
  assert.equal(boostBase(v,slots),undefined)
  assert(!matches({...v,combos:false},[slots[0]]).includes(slots[1]))
 }
 assert.deepEqual(matches(v,[0]),[1,2])
 assert(!canMatch(v,[0,1,2]))
 assert(!canMatch(v,[3,0]))
})

test('Off-turn NOW controls preserve physical modifier IDs and reject missing or repeated copies',()=>{
 const g=stack('feed')
 g.r.active=g.id(1)
 g.r.players[2].dead=true
 const v=g.show(0)
 const [base,a,b,god]=v.hand.map(c=>c.id)
 assert.deepEqual(nowBoost(v,0,[]),{})
 assert.deepEqual(nowBoost(v,0,[a]),{plusId:a})
 assert.deepEqual(nowBoost(v,0,[god]),{plusIds:[god]})
 assert.deepEqual(nowBoost(v,0,[god,b,a]),{plusIds:[b,a,god]})
 for(const invalid of [[base],[b,b],['old',a],[a,god,god]])assert.equal(nowBoost(v,0,invalid),undefined)
 const changed={...v,hand:v.hand.filter(c=>c.id!==a)}
 assert.equal(nowBoost(changed,0,[a]),undefined)
 assert.deepEqual(nowBoost(changed,0,[b]),{plusId:b})
})

test('Descriptions cover every boosted action and use the selected amount',()=>{
 for(const [key,effect] of Object.entries(plusEffects)){
  if(key==='twins')continue // The picker describes the actual chosen team size.
  assert.equal(boostedText(key,1),effect.desc)
  for(const n of [2,3])assert(boostedText(key,n).includes(String(effect.amount+n-1)),key)
 }
})

test('Transport accepts scaled claims and committed picks while precommit selections stay private',()=>{
 const {give,id,act,choose,show}=stack('twins')
 give(6,'nope')
 const v={...show(0),version:1}
 assert(validView(v))
 for(const twinsSizes of [[2,2],[2,6],[1],[3.5],'3'])assert(!validView({...v,twinsSizes}))
 assert(!validView({...v,godBoost:1}))
 const claim=(remaining,deckVersion=v.deckVersion)=>validView({...v,deckVersion,players:v.players.map((p,i)=>i?p:{...p,claim:{by:id(1),remaining}})})
 for(const n of [1,2,3,4])assert(claim(n))
 for(const n of [0,2.5,5])assert(!claim(n))
 assert(!claim(3,12))
 act(0,'play',{slots:[0,1,2,3],boost:true,teamSize:5})
 for(let i=1;i<=4;i++){
  assert.equal(show(0).prompt.kind,'target')
  assert.equal(show(6).prompt,null)
  assert(!show(6).pending)
  choose(0,id(i))
 }
 const w={...show(6),version:1}
 assert(validView(w))
 assert.deepEqual(w.pending.targets,[1,2,3,4].map(id))
 for(const targets of [[],[id(0)],[id(1),id(1)],['missing'],[1,2,3,4,5].map(id)]){
  assert(!validView({...w,pending:{...w.pending,targets}}))
 }
})
