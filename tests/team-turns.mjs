import {game,lobby,checkViews} from './team-fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'

const {apply,tick}=await import('../game/engine.ts')
const {turnMs}=await import('../game/model.ts')

// Keep actual turns and card counts while making each ordinary draw safe.
function draw({r,take,act},i){
 r.deck.unshift(take(r.deck.find(k=>k.startsWith('dog'))))
 act(i,'draw')
}
function rotation(g,...expected){
 assert.deepEqual(g.r.teams.map(t=>t.activeMember),expected.map(g.id))
 for(const t of g.r.teams)assert.equal(t.members[t.rotationIndex],t.activeMember)
}
function pair(cards=[],n=4,revive=true){
 const g=game(n,revive)
 g.give(0,'twins',...cards)
 g.play(0,[0],g.id(n-1))
 return g
}

test('Two independent teams rotate through all their members once per visit, including after reload',()=>{
 const g=game(7),{r,id,give,play,choose,reload,reject,act,show}=g
 give(0,'twins')
 give(1,'twins','plusPlus')
 play(0,[0],id(4))
 draw(g,0)
 play(1,[0,1],id(5))
 choose(1,id(6))
 rotation(g,4,1)
 for(const [first,second,next] of [[4,1,5],[0,5,6],[4,6,1]]){
  assert.equal(show(2).active,id(second))
  draw(g,second)
  rotation(g,first,next)
  draw(g,2)
  draw(g,3)
  reload()
  assert.equal(r.active,r.teams[0].id)
  assert.equal(show(1).active,id(first))
  reject(()=>act(first===4?0:4,'draw'))
  draw(g,first)
  rotation(g,first===4?0:4,next)
 }
 reload()
})

test('The active teammate handles targeting, drawing, Defuse and placement while the original host retains pause authority',()=>{
 for(const revive of [false,true]){
  const g=pair(['zombie','self'],4,revive)
  const {r,id,act,play,show,choose,reject,take,reload}=g
  for(const i of [0,1,2])draw(g,i)
  rotation(g,3)
  assert.equal(r.host,id(0))
  reject(()=>act(3,'pause'))
  act(0,'pause')
  reject(()=>act(3,'resume'))
  act(0,'resume')
  reject(()=>act(0,'draw'))
  r.deck.unshift(take('boom'))
  act(3,'draw')
  const danger=show(3).prompt
  assert.equal(danger.kind,'danger')
  const save=danger.options.find(o=>o.card==='zombie').v
  reject(()=>choose(0,save))
  choose(3,save)
  assert.equal(show(3).prompt.kind,'insert')
  reload()
  reject(()=>choose(0,'2'))
  choose(3,'2')
  assert.equal(r.deck[2],'boom')
  assert.equal(r.active,id(1))
  rotation(g,0)
  for(const i of [1,2])draw(g,i)
  reject(()=>play(3))
  play(0)
  assert.equal(show(0).prompt.kind,'target')
  reject(()=>choose(3,id(1)))
  choose(0,id(1))
  assert.equal(r.active,id(1))
  assert.equal(r.debt,2)
  rotation(g,3)
  reload()
 }
})

test('Stacked attacks keep one controller through Skip and a draw, then Super Skip clears the remaining debt',()=>{
 const g=pair(['skip','super']),{r,id,play,reject,act,reload}=g
 g.give(1,'attack')
 g.give(2,'attack')
 draw(g,0)
 play(1)
 play(2)
 assert.equal(r.debt,4)
 rotation(g,3)
 const step=r.step
 play(3)
 reject(()=>act(3,'play',{slots:[0],step}))
 reject(()=>play(0))
 assert.equal(r.debt,3)
 draw(g,3)
 reload()
 rotation(g,3)
 assert.equal(r.debt,2)
 play(3)
 assert.equal(r.active,id(1))
 assert.equal(r.debt,1)
 assert.equal(r.attacked,false)
 assert.equal(r.chain,undefined)
 rotation(g,0)
})

for(const size of [2,3,4,5])test('A Noped outgoing Attack keeps all owed turns with one member of a '+size+'-player team',()=>{
 for(const rivalTeam of [false,true])for(const card of ['attack','self'])for(const owed of [2,4]){
  const g=game(size+4),{r,id,give,play,choose,act,show,reload,reject}=g
  const members=[0,...Array.from({length:size-1},(_,i)=>5+i)]
  const [tim,bob]=members,last=rivalTeam?3:4
  give(tim,'twins',...['plusPlus','plusPlus'].slice(0,size-2))
  if(size===5)r.players[tim].hand.push({k:'god',id:crypto.randomUUID()})
  give(bob,card)
  act(tim,'play',{slots:members.slice(1).map((_,i)=>i),teamSize:size})
  for(const i of members.slice(1))choose(tim,id(i))
  assert.deepEqual(r.teams[0].members,members.map(id))
  draw(g,tim)
  if(rivalTeam){
   give(1,'twins','nope')
   play(1,[0],id(4))
  }else give(1,'nope')
  for(let i=1;i<=last;i++){
   if(i<=last-owed/2)draw(g,i)
   else{
    // Six seats have only two ordinary Attacks. Aim the first link at the next seat.
    const targeted=size===2&&card==='attack'&&i<last
    give(i,targeted?'self':'attack')
    play(i,[0],targeted?id(i+1):undefined)
    choose(1,'pass')
   }
  }
  const {turn,active,teamTurnAt}=r,chain=structuredClone(r.chain)
  assert.equal(show(bob).active,id(bob))
  assert.equal(r.debt,owed)
  play(bob,[0],card==='self'?id(rivalTeam?4:1):undefined)
  assert.equal(show(1).prompt.kind,'block')
  choose(1,'nope')
  reload()
  assert.deepEqual(r.discard.slice(-2),[card,'nope'])
  assert.deepEqual([r.turn,r.active,r.teamTurnAt,r.chain],[turn,active,teamTurnAt,chain])
  for(let left=owed;left>0;left--){
   assert.equal(r.attacked,true)
   assert.equal(r.debt,left)
   for(const i of members){
    assert.equal(show(i).active,id(bob))
    if(i!==bob)reject(()=>act(i,'draw'))
   }
   draw(g,bob)
   reload()
  }
  assert.equal(r.attacked,false)
  assert.equal(r.chain,undefined)
  assert.equal(show(tim).active,id(rivalTeam?4:1))
  assert.equal(r.teams[0].activeMember,id(members[2%size]))
  // Play around the table. The next member gets one ordinary turn.
  for(let i=1;i<=last;i++)draw(g,rivalTeam&&i===1?4:i)
  assert.equal(show(tim).active,id(members[2%size]))
  draw(g,members[2%size])
  assert.equal(r.teams[0].activeMember,id(members[3%size]))
 }
})

test('A targeted attack uses the controller displayed at the team’s original position',()=>{
 const g=pair(),{r,play,give,show,act,id,reload,reject}=g
 draw(g,0)
 give(1,'self')
 assert.deepEqual(show(1).turnSeats,[3,1,2])
 reject(()=>play(1,[0],id(0)))
 play(1,[0],id(3))
 assert.equal(r.active,r.teams[0].id)
 assert.equal(r.debt,2)
 reject(()=>act(0,'draw'))
 draw(g,3)
 assert.equal(r.debt,1)
 reload()
})

test('Only the assigned defender can answer Favor, without taking over the next team turn',()=>{
 for(const delegated of [false,true]){
  const g=pair(['see']),{r,id,give,play,show,choose,reject,reload}=g
  give(1,'favor')
  draw(g,0)
  rotation(g,3)
  play(1,[0],r.teams[0].id)
  assert.equal(r.queue[0].type,'give')
  if(delegated)r.queue[0].controller=id(0)
  const controller=delegated?0:3,other=delegated?3:0
  const option=show(controller).prompt.options.find(o=>o.card==='see')
  assert(option)
  reject(()=>choose(other,option.v))
  choose(controller,option.v)
  reject(()=>choose(controller,option.v))
  assert.deepEqual(r.players[1].hand.map(c=>c.k),['see'])
  assert.equal(r.active,id(1))
  rotation(g,3)
  reload()
 }
})

test('Personal Attack adds three to existing debt without rotating the team',()=>{
 // Keep Barking enabled and use three seats so there is no Tower stash.
 const {r,act}=lobby(3)
 act(0,'start')
 for(const p of r.players)r.deck.push(...p.hand.splice(0).map(c=>c.k))
 function deal(i,...keys){
  for(const k of keys){
   const slot=r.deck.indexOf(k)
   assert.notEqual(slot,-1)
   r.players[i].hand.push({k:r.deck.splice(slot,1)[0],id:crypto.randomUUID()})
  }
 }
 deal(0,'twins','skip','personal','skip','super')
 deal(1,'attack')
 const play=(i,target)=>act(i,'play',{slots:[0],target})
 play(0,r.players[2].id)
 play(0)
 play(1)
 const team=r.teams[0]
 assert.equal(r.debt,2)
 play(2)
 assert.equal(r.debt,5)
 assert.equal(team.activeMember,r.players[2].id)
 play(2)
 assert.equal(r.debt,4)
 assert.equal(team.activeMember,r.players[2].id)
 play(2)
 assert.equal(team.activeMember,r.players[0].id)
 assert.equal(r.active,r.players[1].id)
 checkViews(r)
})

test('Reverse and Reverse 2x switch once on departure and never again on return, including heads-up play',()=>{
 for(const card of ['reverse','reverse2'])for(const n of [3,4]){
  const g=pair([card],n),{r,id,play,show}=g
  const before=show(0).time
  play(0)
  rotation(g,n-1)
  assert.equal(r.direction,n===3&&card==='reverse'?1:-1)
  assert.equal(r.active,id(n-2))
  assert.equal(r.debt,card==='reverse2'?2:1)
  assert(show(0).time>before)
  if(card==='reverse2')draw(g,n-2)
  for(let i=n-2;i>=1;i--)draw(g,i)
  rotation(g,n-1)
  assert.equal(show(0).active,id(n-1))
  assert.equal(r.turn,n+Number(card==='reverse2'))
 }
})

test('Reverse mid-attack hands off the remaining turns, then normal completion rotates the trio once more',()=>{
 const g=game(5),{r,id,give,play,choose,reject,act,reload}=g
 give(0,'twins','plusPlus','reverse','skip')
 give(1,'attack')
 give(2,'attack')
 play(0,[0,1],id(3))
 choose(0,id(4))
 draw(g,0)
 play(1)
 play(2)
 rotation(g,3)
 play(3)
 assert.equal(r.direction,-1)
 assert.equal(r.active,r.teams[0].id)
 assert.equal(r.debt,3)
 rotation(g,4)
 reject(()=>act(3,'draw'))
 play(4)
 draw(g,4)
 assert.equal(r.debt,1)
 reload()
 rotation(g,4)
 draw(g,4)
 rotation(g,0)
 assert.equal(r.active,id(2))
})

test('Reverse on the last owed turn and Reverse 2x at either debt level switch once and preserve attack accounting',()=>{
 for(const card of ['reverse','reverse2'])for(const owed of card==='reverse'?[1]:[1,2]){
  const g=pair(owed===1?['skip',card]:[card]),{r,id,give,play}=g
  give(2,'attack')
  draw(g,0)
  draw(g,1)
  play(2)
  if(owed===1)play(3)
  rotation(g,3)
  assert.equal(r.debt,owed)
  const turn=r.turn
  play(3)
  rotation(g,0)
  assert.equal(r.direction,-1)
  assert.equal(r.active,id(2))
  assert.equal(r.turn,turn+1)
  assert.equal(r.attacked,card==='reverse2')
  assert.equal(r.debt,card==='reverse2'?owed+2:1)
 }
})

test('Neither pending nor Noped reversals switch a teammate, reduce attack debt or change direction',()=>{
 for(const card of ['reverse','reverse2']){
  const g=pair([card]),{r,give,play,choose,show,reload}=g
  give(2,'attack')
  draw(g,0)
  draw(g,1)
  play(2)
  give(1,'nope')
  const {active,turn}=r
  play(3)
  assert.equal(show(1).prompt.kind,'block')
  rotation(g,3)
  choose(1,'nope')
  assert.deepEqual([r.active,r.turn,r.debt,r.direction],[active,turn,2,1])
  assert.deepEqual(r.discard.slice(-2),[card,'nope'])
  rotation(g,3)
  reload()
 }
})

test('Mid-stack Reverse preserves the shared clock through reload and pause, and respects untimed mode',()=>{
 for(const mode of ['timed','paused','untimed']){
  const g=pair(['reverse']),{r,id,give,play,take,reload,show}=g
  r.untimed=mode==='untimed'
  give(2,'attack')
  draw(g,0)
  draw(g,1)
  play(2)
  r.deck.unshift(take('dog4'))
  const start=show(3).time
  apply(r,'P3',{action:'play',slots:[0],step:r.step},start+turnMs/2)
  reload()
  rotation(g,0)
  assert.equal(r.debt,1)
  assert.equal(show(0).time,start)
  assert.equal(show(0).time,show(3).time)
  let deadline=start+turnMs
  if(mode==='paused'){
   const paused=start+turnMs/2+1000
   apply(r,'P0',{action:'pause',step:r.step},paused)
   assert.equal(tick(r,deadline),false)
   apply(r,'P0',{action:'resume',step:r.step},paused+turnMs)
   assert.equal(show(3).time,start+turnMs)
   deadline+=turnMs
  }
  assert.equal(tick(r,deadline-1),false)
  assert.equal(tick(r,deadline),!r.untimed)
  assert.equal(r.active,r.untimed?r.teams[0].id:id(2))
  rotation(g,r.untimed?0:3)
 }
})
