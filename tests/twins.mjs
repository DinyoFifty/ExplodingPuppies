import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,lobby,checkRecovery} from './team-fixture.mjs'

const {extraPreview,tableCounts}=await import('../game/model.ts')
const {tick,Invalid}=await import('../game/engine.ts')
const {entities,entityFor}=await import('../game/entities.ts')
const {inventory,checkHandIds}=await import('../game/integrity.ts')
const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
const {mergeTwins}=await import('../game/twins.ts')
const {validView}=await import('../app/transport.ts')

test('Twins respects the starting headcount, including bots, without changing Plus Plus or old deals',()=>{
 for(let n=2;n<=10;n++)for(const bots of [false,true]){
  const {r,act}=lobby(n,bots)
  if(bots){act(0,'full');act(0,'quick')}
  const twins=[0,1,1,1,2,2,2,3,3][n-2]
  const counts=tableCounts(r,n)
  assert.equal(counts.twins??0,twins)
  assert.equal(counts.plusPlus,n<6?1:2)
  act(0,'start')
  const actual=inventory(r)
  assert.equal(actual.twins??0,twins)
  assert.equal(actual.plusPlus,counts.plusPlus)
  assert.equal(r.choices.includes('twins'),twins>0)
  assert.equal(tableCounts({...r,deckVersion:12},n).twins,undefined)
  checkRecovery(r,bad=>{bad.deck.push('twins')})
 }
 const {r,act}=lobby(2)
 const enabled=()=>extraPreview(r.extraPuppies,r.players.length).find(x=>x.id==='twins').eligible
 assert(!enabled())
 assert.throws(()=>act(0,'extraPuppies',{target:'twins',v:'off'}),Invalid)
 act(0,'bot')
 assert(enabled())
 act(0,'kick',{target:r.players[2].id})
 assert(!enabled())
 act(0,'bot')
 assert(enabled())
 act(0,'extraPuppies',{target:'twins',v:'off'})
 act(0,'start')
 assert.equal(inventory(r).twins,undefined)
 r.deckVersion=12
 const checkpoint=serializeRoom(r)
 assert.equal(snapshot({code:r.code,data:checkpoint}).recovered,false)
 r.deck.push('twins')
 const restored=snapshot({code:r.code,data:JSON.stringify(r),checkpoint})
 assert(restored.recovered)
 assert.deepEqual(restored.room,JSON.parse(checkpoint))
})

test('Twins picks one living solo, preserves identities and position, and discards inherited copies',()=>{
 const {r,id,give,play,show,reject,choose,reload}=game(6)
 give(0,'twins','skip')
 give(3,'twins','see')
 give(4,'nope')
 r.players[5].dead=true
 r.players[3].wins=4
 r.players[3].hipBat=2
 const roster=()=>r.players.map(({id,guest,name,dog,wins})=>({id,guest,name,dog,wins}))
 const identities=roster(),held=[r.players[0].hand[1],r.players[3].hand[1]]
 const pile=r.deck.slice()
 reject(()=>play(0,[0],id(5)))
 reject(()=>play(0,[0],id(0)))
 reject(()=>play(0,[0],'unknown'))
 play(0)
 assert.equal(show(0).prompt.kind,'target')
 assert.deepEqual(show(0).prompt.options.map(o=>o.v),[1,2,3,4].map(id))
 assert.deepEqual(r.discard,[])
 reject(()=>choose(0,'pass'))
 reject(()=>choose(3,id(4)))
 reload()
 choose(0,id(3))
 assert.equal(show(4).prompt.kind,'block')
 assert.equal(r.teams,undefined)
 assert.deepEqual(r.deck,pile)
 reload()
 choose(4,'pass')
 reload()
 const [team]=r.teams
 assert.deepEqual(team.members,[id(0),id(3)])
 assert.equal(team.activeMember,id(0))
 assert.equal(r.active,team.id)
 assert.equal(r.host,id(0))
 assert.deepEqual(roster(),identities)
 assert.deepEqual(entities(r).map(p=>p.id),[team.id,id(1),id(2),id(4),id(5)])
 assert.deepEqual(team.hand,held)
 assert.equal(team.hipBat,2)
 assert.equal(entityFor(r,r.players[3]),team)
 assert.deepEqual(r.players[0].hand,[])
 assert.deepEqual(r.players[3].hand,[])
 assert.deepEqual(r.discard,['twins','twins'])
 assert.equal(r.retiredBoom,1)
 assert.equal(r.deck.length,pile.length-1)
 assert.equal(r.turn,1)
})

test('Plus Plus selects two distinct rivals before spending cards and Nope cancels the entire play',()=>{
 for(const boosted of [false,true]){
  const {r,id,give,play,show,choose,reject,reload}=game(4)
  give(0,'twins','plusPlus')
  give(1,'nope')
  const pile=r.deck.slice()
  play(0,boosted?[0,1]:[0],id(1))
  if(boosted){
   assert.equal(show(0).prompt.kind,'target')
   assert.deepEqual(show(0).prompt.options.map(o=>o.v),[id(2),id(3)])
   assert.equal(r.players[0].hand.length,2)
   assert.deepEqual(r.discard,[])
   reject(()=>choose(0,id(1)))
   checkRecovery(r,bad=>{bad.queue[0].ids=['0','0']},bad=>{bad.queue[0].twins=[id(0)]})
   reload()
   choose(0,id(2))
   checkRecovery(r,bad=>{bad.queue[0].twins=[id(1),id(1)]})
  }
  const spent=boosted?['plusPlus','twins']:['twins']
  assert.deepEqual(show(1).pending.cards,spent)
  assert.equal(show(3).pending.secondTarget,boosted?id(2):undefined)
  assert.deepEqual(r.discard,spent)
  checkRecovery(r,
   bad=>{bad.queue[0].discardAt=1},
   bad=>{bad.queue[0].seq[0]='clone'},
   bad=>{bad.discard[0]='skip'},
   bad=>{bad.queue[0].twins[0]=bad.queue[0].aim=id(0)})
  reload()
  choose(1,'nope')
  reload()
  assert.deepEqual(r.discard,[...spent,'nope'])
  assert.equal(r.teams,undefined)
  assert.equal(r.active,id(0))
  assert.deepEqual(r.deck,pile)
  assert.equal(r.retiredBoom??0,0)
  checkRecovery(r,bad=>{bad.discard.splice(bad.discard.indexOf('twins'),1)})
 }
})

test('A blind Nope can kill a target during the reaction window. The cards stay spent and hazards stay in place',t=>{
 for(const boosted of [false,true]){
  const {r,id,give,play,choose,reload}=game(4)
  give(0,'twins','plusPlus')
  give(1,'boom','streak')
  give(3,'nope')
  r.curse=true;r.players[1].cursed=true
  const pile=r.deck.slice()
  play(0,boosted?[1,0]:[0],id(1))
  if(boosted)choose(0,id(2))
  // Flip the hidden bomb first so the pending save also crosses a restart.
  const roll=t.mock.method(crypto,'getRandomValues',a=>a.fill(0))
  choose(1,'blind')
  roll.mock.restore()
  assert.equal(r.queue[0].type,'danger')
  reload()
  choose(1,'die')
  assert(r.players[1].dead)
  assert.equal(r.queue[0].type,'block')
  reload()
  choose(3,'pass')
  assert.deepEqual(r.queue,[])
  assert.equal(r.teams,undefined)
  assert.equal(r.retiredBoom,undefined)
  assert.deepEqual(r.discard,boosted?['plusPlus','twins']:['twins'])
  assert.deepEqual(r.deck,pile)
  assert.equal(r.active,id(0))
  reload()
 }
})

test('Boosted Twins survives a counter-Nope and preserves hidden bombs, orientations and the remaining pile order',()=>{
 for(const revive of [false,true])for(const armed of [false,true]){
  const {r,id,give,play,choose,reload}=game(4,revive)
  give(0,'plusPlus','twins','nope')
  give(1,'nope')
  give(2,'streak','boom')
  give(3,'skip')
  const held=r.players[2].hand.slice()
  if(armed)r.deck[r.deck.indexOf('implode')]='up'
  const shown=r.deck.findIndex(k=>k==='see')
  r.exposed=[shown]
  const stays=k=>!['boom','feed','grave','haunt'].includes(k)
  const remaining=r.deck.filter(stays)
  const position=r.deck.slice(0,shown).filter(stays).length
  play(0,[0,1])
  reload()
  choose(0,id(2))
  reload()
  choose(0,id(3))
  choose(1,'nope')
  assert.equal(r.teams,undefined)
  choose(0,'nope')
  reload()
  const [team]=r.teams
  assert.deepEqual(team.members,[id(0),id(2),id(3)])
  assert.deepEqual(team.hand.slice(0,2),held)
  assert.equal(r.retiredBoom,2)
  assert.deepEqual(r.deck,remaining)
  assert.deepEqual(r.exposed,[position])
  assert.equal(entities(r).length,2)
  assert.equal(r.turn,1)
 }
})

test('Insufficient pile copies or lethal hazards reject the whole merger, even before target selection',()=>{
 for(const boosted of [false,true])for(const insufficient of ['copies','hazards']){
  const {r,give,take,play,reject,id}=game(5)
  give(0,'twins','plusPlus')
  // Keep enough removable bombs in the second case, but too few hazards
  // to eliminate all remaining opponents once Streaking hides a bomb.
  const keep=insufficient==='copies'?Number(boosted):3
  while(r.deck.filter(k=>k==='boom').length>keep)r.discard.push(take('boom'))
  const slots=boosted?[0,1]:[0]
  reject(()=>play(0,slots))
  reject(()=>play(0,slots,id(1)))
 }
})

test('Only two Twins or one Twins with Clone can pay for a special steal pair',()=>{
 for(const other of ['twins','clone'])for(const slots of [[0,1],[1,0]]){
  const {r,id,play,give,show,choose,reject,reload}=game(6)
  give(0,'twins',other)
  give(1,'skip','see')
  give(2,'nope')
  const deck=r.deck.slice()
  reject(()=>play(0,slots,id(1)))
  r.combos=true
  play(0,slots)
  assert.equal(r.queue[0].v,'two')
  assert.deepEqual(r.queue[0].seq,['twins',other])
  assert.equal(r.discard.length,0)
  checkRecovery(r,
   bad=>{bad.combos=false},
   bad=>{bad.queue[0].ids=['0','0']},
   bad=>{bad.queue[0].v='three'},
   bad=>{bad.queue[0].seq=['twins',other==='clone'?'twins':'clone']})
  reload()
  choose(0,id(1))
  assert.deepEqual(r.discard,['twins',other])
  assert.deepEqual(show(2).pending.cards,r.discard)
  checkRecovery(r,
   bad=>{bad.queue[0].k='twins'},
   bad=>{bad.queue[0].seq=['twins','god']},
   bad=>{bad.queue[0].seq.push('twins')},
   bad=>{bad.queue[0].discardAt=1})
  reload()
  const nope=slots[0]===1
  choose(2,nope?'nope':'pass')
  if(!nope){
   assert.equal(show(0).prompt.kind,'steal')
   choose(0,'1')
  }
  assert.deepEqual(r.players[0].hand.map(c=>c.k),nope?[]:['see'])
  assert.deepEqual(r.queue,[])
  assert.equal(r.teams,undefined)
  assert.equal(r.retiredBoom,undefined)
  assert.deepEqual(r.deck,deck)
  reload()
 }
})

test('God Dog, Clone and special combos cannot bypass Twins merger restrictions',()=>{
 const {r,give,play,act,id,reject,show,reload}=game(9)
 r.combos=true
 give(0,'twins','twins','twins','clone','plusPlus')
 give(1,'see')
 const hand=r.players[0].hand
 hand.push({k:'god',id:crypto.randomUUID()})
 assert(!show(0).choices.includes('twins'))
 const v={...show(0),version:1}
 assert(validView(v))
 assert(!validView({...v,choices:[...v.choices,'twins']}))
 reject(()=>act(0,'play',{slots:[5],v:'twins',target:id(1)}))
 for(const slots of [[0,1,2],[0,1,3],[0,5],[0,4,1]])reject(()=>play(0,slots,id(1)))
 r.discard.push(hand.splice(2,1)[0].k)
 assert.equal(show(0).legal[2],false)
 const forged={...show(0),version:1}
 forged.legal[2]=true
 assert(!validView(forged))
 reject(()=>play(0,[2],id(1)))
 reject(()=>act(0,'play',{slots:[2,3],target:id(1),boost:true}))
 reject(()=>act(0,'play',{slots:[2,3],target:id(1),v:'twins'}))
 play(0,[2,3],id(1))
 assert.equal(r.queue[0].type,'steal')
 assert.equal(r.teams,undefined)
 reload()
})

test('A blind God Dog cannot imitate Twins before or after a bot takes over the decision',()=>{
 const {r,act,id,show,choose,reject,reload}=game(4)
 r.active=id(1)
 r.curse=true;r.players[1].cursed=true
 r.players[1].hand.push({k:'god',id:crypto.randomUUID()})
 r.choices=['twins','skip']
 act(1,'blind')
 assert.equal(show(1).prompt.kind,'wild')
 assert.deepEqual(show(1).prompt.options.map(o=>o.v),['skip'])
 reject(()=>choose(1,'twins'))
 reload()
 r.players[1].bot=true
 assert(tick(r,r.time+4000))
 assert.equal(r.teams,undefined)
 assert.equal(r.active,id(2))
 assert.deepEqual(r.discard,[])
 reload()
})

test('No Archaeology play can recover a spent Twins. Clients reject invalid recovery and wild prompts',()=>{
 for(const boosted of [false,true]){
  const {r,give,take,show,play,choose,reject,reload}=game(4)
  give(0,'archaeology','plusPlus')
  r.discard.push(take('twins'))
  const slots=boosted?[0,1]:[0]
  assert(!show(0).legal[0])
  reject(()=>play(0,slots))
  r.discard.push(take('skip'),take('see'))
  play(0,slots)
  const v={...show(0),version:1}
  assert(validView(v))
  assert.equal(v.prompt.kind,'recover')
  assert.deepEqual(v.prompt.options.map(o=>o.v).sort(),['see','skip'])
  for(const kind of ['recover','wild']){
   const prompt={...v.prompt,kind,options:[{v:'twins',label:'Twins',card:'twins'}]}
   assert(!validView({...v,prompt}))
  }
  reload()
  reject(()=>choose(0,boosted?'skip,twins':'twins'))
  choose(0,boosted?'see,skip':'skip')
  assert(!r.deck.includes('twins'))
  assert.equal(r.discard[0],'twins')
  reload()
 }
})

test('Bots use the same physical Twins, imitation and Archaeology checks as humans',()=>{
 for(const mode of ['copy','recover','merge']){
  const {r,give,take,id,reload}=game(4)
  r.active=id(1)
  r.players[1].bot=true
  if(mode==='merge')give(1,'twins','plusPlus')
  else{
   give(1,'archaeology','clone')
   if(mode==='recover')r.discard.push(take('skip'))
   r.discard.push(take('twins'))
   r.deck.unshift(take('see'))
  }
  const advance=()=>assert(tick(r,r.time+4000))
  advance()
  while(r.queue.length&&r.step<20)advance()
  assert(!r.queue.length)
  if(mode==='merge'){
   assert.equal(r.teams[0].members.length,3)
   assert.deepEqual(r.discard,['plusPlus','twins','feed','grave','haunt','haunt'])
  }else{
   assert.equal(r.teams,undefined)
   assert(!r.deck.includes('twins'))
   assert.deepEqual(r.discard,mode==='recover'?['twins','archaeology']:['twins'])
   assert(r.players[1].hand.some(c=>c.k==='clone'))
  }
  checkHandIds(r,true)
  reload()
 }
})

test('Automatic refills leave every discarded Twins out for humans and bots, even if none can refill',()=>{
 for(const bot of [false,true])for(const empty of [false,true]){
  const {r,act,id}=game(6)
  r.active=id(1)
  r.players[1].bot=bot
  r.deck=[]
  r.discard=empty?['twins','twins']:['twins','skip','twins','see']
  const before=inventory(r)
  if(bot)assert(tick(r,r.time+4000))
  else act(1,'draw')
  assert.deepEqual(r.discard,['twins','twins'])
  assert(!r.deck.includes('twins'))
  assert.equal(r.phase,empty?'end':'play')
  assert.equal(r.deck.length,empty?0:1)
  assert.deepEqual(inventory(r),before)
 }
})

test('At three living entities Plus Plus is unavailable. At two, Twins can be discarded without using a turn',()=>{
 const {r,give,play,id,reject,show,reload}=game(3)
 give(0,'twins','plusPlus','clone')
 give(1,'nope')
 reject(()=>play(0,[1,0],id(1)))
 assert.equal(show(0).legal[0],true)
 r.players[2].dead=true
 r.attacked=true;r.debt=3;r.chain=[{to:r.active,added:3,remaining:3}]
 const pile=r.deck.slice()
 reject(()=>play(0,[0,1]))
 play(0)
 assert.deepEqual(r.queue,[])
 assert.deepEqual(r.discard,['twins'])
 assert.equal(r.teams,undefined)
 assert.equal(r.active,id(0))
 assert.equal(r.debt,3)
 assert.equal(r.turn,1)
 assert.deepEqual(r.deck,pile)
 reject(()=>play(0,[1]))
 reload()
})

test('A team keeps a private Twins draw and can discard it without merging or paying another turn',()=>{
 const {r,act,play,give,id,take,reload,reject,show}=game(6)
 give(0,'twins','skip','plusPlus')
 give(1,'see')
 r.deck.unshift(take('twins'))
 r.attacked=true;r.debt=3;r.chain=[{to:r.active,added:3,remaining:3}]
 play(0,[0],id(1))
 const team=r.teams[0],hand=structuredClone(team.hand)
 assert.equal(r.debt,3)
 reject(()=>act(1,'draw'))
 act(0,'draw')
 assert.equal(r.debt,2)
 assert.equal(r.turn,2)
 assert.equal(r.active,team.id)
 const slot=hand.length
 assert.deepEqual(team.hand.slice(0,slot),hand)
 assert.equal(team.hand[slot].k,'twins')
 assert.deepEqual(r.discard,['twins'])
 assert.equal(show(0).twinsDiscard,true)
 assert.equal(show(0).twinsBoost,false)
 assert.deepEqual(show(0).twinsSizes,[])
 assert(show(0).legal[slot])
 assert.equal(show(1).hand[slot].id,team.hand[slot].id)
 assert(!show(1).legal[slot])
 assert(!show(2).log.some(e=>e.text.includes('drew Twins')))
 reload()
 reject(()=>play(1,[slot]))
 reject(()=>play(0,[slot],id(2)))
 reject(()=>play(0,[1,slot]))
 const pile=r.deck.slice(),time=show(0).time
 play(0,[slot])
 assert.deepEqual(r.teams[0].hand,hand)
 assert.deepEqual(r.discard,['twins','twins'])
 assert.equal(r.retiredBoom,1)
 assert.equal(r.teams.length,1)
 assert.deepEqual(r.deck,pile)
 assert.deepEqual(r.queue,[])
 assert.equal(show(0).time,time)
 assert.equal(r.debt,2)
 assert.equal(r.turn,2)
 assert.equal(r.active,team.id)
 reload()
})

test('A team counts once when it is the last opponent of a solo player',()=>{
 const {r,act,id,give,take,play,reject,reload}=game(6)
 give(0,'twins')
 give(2,'twins','plusPlus')
 r.players[4].dead=r.players[5].dead=true
 r.deck.unshift(take('skip'))
 play(0,[0],id(1))
 act(0,'draw')
 assert.equal(r.active,id(2))
 reject(()=>play(2,[0,1]))
 r.players[3].dead=true
 play(2)
 assert.equal(r.active,id(2))
 assert.equal(r.turn,2)
 assert.equal(r.retiredBoom,1)
 assert.deepEqual(r.discard,['twins','twins'])
 reload()
})

test('Independent mergers keep their seats and private hands separate and cannot absorb an existing team',()=>{
 const {r,act,play,show,choose,give,id,take,reload,reject}=game(9)
 give(0,'twins','see')
 give(1,'twins','plusPlus','skip')
 give(2,'twins')
 give(3,'attack')
 give(4,'dog4')
 give(5,'dog5')
 r.deck.unshift(take('dog6'),take('dog7'))
 play(0,[0],id(3))
 act(0,'draw')
 assert.equal(r.active,id(1))
 const pair=structuredClone(r.teams[0])
 for(const target of [id(0),id(3),pair.id])reject(()=>play(1,[0],target))
 play(1,[0,1])
 assert.deepEqual(show(1).prompt.options.map(o=>o.v),[2,4,5,6,7,8].map(id))
 choose(1,id(4))
 choose(1,id(5))
 reload()
 const trio=entityFor(r,r.players[1])
 assert.deepEqual(entities(r).map(p=>p.id),[pair.id,trio.id,id(2),id(6),id(7),id(8)])
 assert.deepEqual(entityFor(r,r.players[3]),pair)
 assert.deepEqual(trio.hand.map(c=>c.k),['skip','dog4','dog5'])
 assert.equal(r.retiredBoom,3)
 act(1,'draw')
 assert.equal(r.active,id(2))
 play(2)
 assert.deepEqual(show(2).prompt.options.map(o=>o.v),[6,7,8].map(id))
 for(const target of [pair.id,trio.id,id(1),id(4)])reject(()=>choose(2,target))
 reload()
})

test('Twins removes only the selected bomb markers and shares surviving positions within the new team',()=>{
 for(const picked of [0,1,2]){
  const {r,id,take,show,reload}=game(6)
  r.discard.push(take('twins'))
  r.deck.unshift(take('boom'),take('see'),take('boom'),take('skip'),take('boom'))
  r.watchedBooms={[id(0)]:[0,2],[id(1)]:[2,4],[id(2)]:[2]}
  const play={type:'block',who:id(0),k:'twins',aim:id(1),twins:[id(1)],seq:['twins'],discardAt:0}
  mergeTwins(r,play,()=>picked,'team')
  const expected=[[1,3],[0,3],[0,2]][picked]
  reload()
  for(const i of [0,1])assert.deepEqual(show(i).watchedBooms,expected)
  assert.deepEqual(show(2).watchedBooms,[[1],undefined,[2]][picked])
  assert.equal(show(3).watchedBooms,undefined)
 }
})

test('Only one marked or unmarked save survives formation, with random face-down returns and no Tower loss',()=>{
 for(const kept of [0,1,2]){
  const {r,give,id,take}=game(6)
  give(0,'zombie','zombie')
  give(1,'zombie')
  const saves=r.players.flatMap(p=>p.hand)
  saves[0].k='defuse' // Legacy Defuse and current Zombie Defuse share one limit.
  r.supply=inventory(r)
  saves[1].mark=true
  r.players[1].tower=1
  r.stash=[take('zombie')]
  r.discard.push(take('twins'))
  r.deck.unshift(take('boom'),take('see'),take('implode'))
  r.exposed=[1]
  r.known={[id(3)]:{1:'see'}}
  const watched=r.deck.indexOf('boom',1)
  r.watchedBooms={[id(3)]:[0,watched]}
  const before=inventory(r),deck=r.deck.slice(1),bombs=r.deck.filter(k=>k==='boom').length
  const play={type:'block',who:id(0),k:'twins',aim:id(1),twins:[id(1)],seq:['twins'],discardAt:0}
  // Reject an invalid final placement before removing a bomb or moving any card.
  const original=structuredClone(r)
  let calls=0
  assert.throws(()=>mergeTwins(r,play,n=>++calls===4?n:0,'team'),/Invalid Twins draw/)
  assert.deepEqual(r,original)
  const bounds=[],rolls=[0,kept,0,deck.length+1]
  const team=mergeTwins(r,play,n=>{bounds.push(n);return rolls.shift()},'team')
  assert.deepEqual(bounds,[bombs,3,deck.length+1,deck.length+2])
  const extras=saves.filter((_,i)=>i!==kept)
  assert.deepEqual(team.hand,[saves[kept]])
  assert.deepEqual(team.layout,[saves[kept].id])
  assert.deepEqual(team.protection,['zombie'])
  assert.deepEqual(r.deck,[extras[0].k,...deck,extras[1].k])
  assert.deepEqual(r.exposed,[1])
  assert.equal(r.known,undefined)
  assert.deepEqual(r.watchedBooms,{[id(3)]:[watched]})
  assert.deepEqual(r.discard,['twins'])
  assert.deepEqual(inventory(r),before)
  const data=serializeRoom(r)
  assert.deepEqual(snapshot({code:r.code,data}).room,JSON.parse(data))
 }
})

test('Merger samples distinct bombs and keeps the first seat, controllers and status effects attached to their owners',()=>{
 const {r,id,give,take}=game(6)
 give(0,'now','skip')
 give(2,'attack','now')
 const [host,,actor]=r.players
 r.active=actor.id
 host.hipBat=2
 r.curse=true;host.cursed=true
 actor.hipBat=1
 actor.tower=2
 r.stash=[take('see'),take('favor')]
 const protection=r.stash.slice()
 r.queue=[{type:'give',who:host.id,k:'favor',to:id(3)}]
 r.shuffles=[{who:host.id,kind:'now',cardId:host.hand[0].id},{who:actor.id,kind:'now',cardId:actor.hand[1].id}]
 r.known={[id(4)]:{0:r.deck[0]}}
 const play={type:'block',who:actor.id,k:'twins',aim:host.id,twins:[host.id,id(4)],seq:['plusPlus','twins'],enhanced:true,discardAt:0}
 assert.throws(()=>mergeTwins(r,play,()=>0,'team'),/Invalid Twins merger/)
 r.discard.push(take('plusPlus'),take('twins'))
 const before=inventory(r),bombs=r.deck.flatMap((k,i)=>k==='boom'?[i]:[])
 const expected=r.deck.filter((_,i)=>i!==bombs[1]&&i!==bombs[2])
 const sizes=[]
 const team=mergeTwins(r,play,n=>{sizes.push(n);return 1},'team')
 assert.deepEqual(sizes,[bombs.length,bombs.length-1])
 assert.deepEqual(r.deck,expected)
 assert.equal(r.known,undefined)
 assert.equal(r.host,host.id)
 assert.deepEqual(entities(r).map(p=>p.id),[id(1),team.id,id(3),id(5)])
 assert.equal(team.cursed,true)
 assert.equal(team.hipBat,3)
 assert.deepEqual(team.protection,protection)
 const jobs=[...r.queue,...r.shuffles]
 assert(jobs.every(j=>j.who===team.id))
 assert.deepEqual(jobs.map(j=>j.controller),[host.id,host.id,actor.id])
 assert.deepEqual(inventory(r),before)
 const data=serializeRoom(r)
 assert.deepEqual(snapshot({code:r.code,data}).room,JSON.parse(data))
 checkRecovery(r,
  bad=>{bad.retiredBoom=1},
  bad=>{delete bad.retiredBoom},
  bad=>{bad.discard.pop()},
  bad=>{bad.teams[0].extraBarking=true},
  bad=>{bad.teams[0].inheritedClaims=[{by:id(1),target:id(3),card:'take'}]},
  bad=>{bad.shuffles[1].controller=host.id},
  bad=>{bad.shuffles[1].cardId=bad.shuffles[0].cardId})
})
