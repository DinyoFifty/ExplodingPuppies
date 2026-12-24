import {test} from 'node:test'
import assert from 'node:assert/strict'
import {game,opponents,checkRecovery} from './team-fixture.mjs'

const {tick}=await import('../game/engine.ts')
const {setTeamAvailability}=await import('../game/entities.ts')
const {botPaces,turnMs}=await import('../game/model.ts')

function pair(keys=[],n=4,bark=false){
 const g=game(n,true,bark)
 g.give(0,'twins',...keys)
 g.play(0,[0],g.id(1))
 return g
}
function draw({act,r,take},i){
 r.deck.unshift(take(r.deck.find(k=>k.startsWith('dog'))))
 act(i,'draw')
}
function botLeader(g){
 g.r.host=g.id(2)
 g.r.players[0].bot=true
 g.r.untimed=true
 g.r.botTier=3
}

test('Only the first teammate can answer each Nope window, including a counter and a late pass',()=>{
 for(const answer of ['nope','pass']){
  const g=pair(['nope','nope']),{r,show,give,act,reject,id,play,choose,reload}=g
  draw(g,0)
  give(2,'attack','nope')
  give(3,'nope')
  play(2)
  const {until:window}=show(0).prompt,step=r.step
  assert.equal(show(1).prompt.until,window)
  assert.equal(r.queue[0].eligible.filter(x=>x===r.teams[0].id).length,1)
  act(0,'choose',{v:answer,window,step})
  reject(()=>act(1,'choose',{v:'nope',window,step}))
  assert.equal(show(1).prompt,null)
  if(answer==='nope'){
   assert.equal(r.players[0].played,2)
   assert.equal(r.teams[0].hand.filter(c=>c.k==='nope').length,1)
   choose(2,'nope')
   assert(show(0).prompt.until>window)
   reject(()=>act(1,'choose',{v:'pass',window,step}))
   choose(1,'nope')
   assert.equal(r.players[1].played,1)
   assert.equal(show(0).prompt,null)
  }
  choose(3,'pass')
  assert.equal(r.discard.filter(k=>k==='nope').length,answer==='nope'?3:0)
  assert.equal(r.active,answer==='nope'?id(2):id(3))
  reload()
 }
})

test('Ultra never plays or passes a shared reaction over an eligible human teammate',()=>{
 const g=pair(['nope']),{r,play,give,show,choose,id,act}=g
 draw(g,0)
 r.players[1].bot=true
 r.botTier=3
 give(2,'attack')
 play(2)
 assert.equal(show(0).prompt.kind,'block')
 assert.equal(tick(r,r.time+botPaces[3].response),false)
 assert.equal(tick(r,r.queue[0].until-1),false)
 choose(0,'nope')
 assert.equal(r.active,id(2))
 assert.equal(r.teams[0].activeMember,id(1))
 // An inactive host can still set speed, but being the controller never grants a crown.
 act(0,'botSpeed',{v:'-',botTier:3,match:r.match})
 assert.equal(r.botTier,1)
})

test('Mixed teams respect personal response settings and never opt a human out through the active member',()=>{
 const g=pair(['nope']),{r,give,show,play,choose,reject}=g
 draw(g,0)
 give(2,'attack')
 r.players[1].prefs={rules:{attack:'never'},delay:0}
 play(2)
 assert.equal(show(1).prompt,null)
 assert.equal(show(0).prompt.kind,'block')
 reject(()=>choose(1,'nope'))
 choose(0,'nope')
 assert.equal(r.queue.length,0)
})

test('Inactive teammates may play physical NOWs without taking normal control or spending a second copy',()=>{
 const {r,id,show,play,act,reject,reload}=pair(['skip','clone','now','now'],6)
 assert.deepEqual(show(1).legal,[false,false,true,true])
 for(const slots of [[0],[1],[0,1],[2,3],[0,2]])reject(()=>play(1,slots))
 const {step,match}=r,cardId=show(1).hand[2].id
 act(1,'shuffleNow',{cardId,match})
 reject(()=>act(0,'shuffleNow',{cardId,match}))
 reject(()=>act(0,'play',{slots:[2],step}))
 reject(()=>play(1,[1]))
 play(1,[2])
 assert.equal(r.discard.filter(k=>k==='now').length,2)
 assert.equal(r.players[1].played,2)
 assert.equal(r.players[0].played,1)
 assert.equal(r.teams[0].activeMember,id(0))
 assert.equal(r.turn,1)
 reload()
})

test('An inactive teammate can play Clairvoyance NOW once and cannot take over placement',()=>{
 const {r,id,give,act,choose,show,take,reject,reload}=pair(['watch'])
 r.deck.unshift(take('dog5'),take('boom'))
 give(2,'zombie')
 act(0,'draw')
 act(2,'draw')
 choose(2,show(2).prompt.options.find(o=>o.card==='zombie').v)
 assert.equal(show(0).prompt.kind,'watch')
 assert.equal(show(1).prompt.kind,'watch')
 choose(0,'watch')
 assert.equal(r.players[0].played,2)
 assert.equal(r.teams[0].activeMember,id(1))
 assert.equal(show(2).prompt.kind,'insert')
 reject(()=>choose(1,'watch'))
 reject(()=>choose(0,'0'))
 choose(2,'0')
 assert.equal(r.active,id(3))
 assert.equal(r.discard.filter(k=>k==='watch').length,1)
 reload()
 for(const i of [0,1,2,3])assert.deepEqual(show(i).watchedBooms,i<2?[0]:undefined)
})

test('Both teammates keep one unanswered Clairvoyance through a saved Nope window',()=>{
 const g=pair(['watch'],6),{r,show,give,act,choose,take,reload}=g
 draw(g,0)
 r.deck.unshift(take('boom'))
 give(2,'zombie');give(3,'watch');give(4,'nope')
 act(2,'draw')
 choose(2,show(2).prompt.options.find(o=>o.card==='zombie').v)
 choose(3,'watch')
 reload()
 assert.equal(show(0).pausedWatch.kind,'watch')
 assert.deepEqual(show(1).pausedWatch,show(0).pausedWatch)
 assert.equal(show(4).pausedWatch,undefined)
 choose(4,'pass')
 choose(1,'watch')
 assert.equal(show(0).pausedWatch,undefined)
 assert.equal(show(1).pausedWatch,undefined)
 choose(4,'pass')
 assert.equal(show(2).prompt.kind,'insert')
 reload()
})
test('Feed the Dead NOW validates the recipient and allows a noncontroller to choose the target',()=>{
 const {r,id,play,give,act,show,reject,choose,reload}=pair(['feed','skip'],5)
 r.players[3].dead=true
 give(2,'dog5')
 const cardId=show(1).hand[0].id
 reject(()=>act(1,'feedNow',{match:r.match,cardId,target:id(2)}))
 play(1,[0])
 assert.equal(show(1).prompt.kind,'target')
 assert.deepEqual(show(0).prompt,{...show(1).prompt,readOnly:true})
 reject(()=>choose(0,id(3)))
 choose(1,id(3))
 choose(2,'0')
 assert.equal(r.players[3].hand[0].k,'dog5')
 assert.equal(r.teams[0].activeMember,id(0))
 assert.equal(r.turn,1)
 reload()
})

test('A cursed noncontroller can try a blind NOW but cannot play a regular card for the team',()=>{
 for(const k of ['skip','now']){
  const {r,id,act,show,reload}=pair([k])
  r.curse=true;r.teams[0].cursed=true
  assert.deepEqual(show(1).hand,[])
  act(1,'blind')
  assert.equal(r.discard.at(-1),k)
  assert.equal(r.turn,1)
  assert.equal(r.teams[0].activeMember,id(0))
  assert.equal(r.log.some(e=>e.text.includes('draw pile was shuffled')),k==='now')
  reload()
 }
})

test('Raising Heck keeps the flipped copy visible and moves team memory with the pile',()=>{
 for(const key of ['boom','implode']){
  const {r,play,choose,show,take,reload}=pair(['flip4','swap','heck'],5)
  const team=r.teams[0].id
  r.players[1].bot=true
  const hidden=take('boom')
  r.deck.splice(3,0,take(key))
  r.deck.push(hidden) // Another copy stays hidden when the first one moves.
  const face=key==='implode'?'up':key
  play(0)
  play(0)
  assert.equal(r.deck[0],'boom')
  assert.equal(r.deck.at(-1),face)
  r.known={[team]:{0:'boom'}}
  play(0)
  reload()
  assert.deepEqual(show(1).prompt.cards,[face])
  assert.equal(show(2).prompt,null)
  choose(0,'top')
  reload()
  assert.equal(r.turn,2)
  assert.deepEqual(r.known[team],{0:face,1:'boom'})
  for(let i=0;i<r.players.length;i++){
   const {revealed,risk}=show(i)
   assert.deepEqual(revealed.filter(c=>c.at<2),[{at:0,k:face}])
   assert.equal(risk,'100%')
  }
 }
})

test('A curse inherited during Twins cancels named NOW plays without spending modifiers or blocking other players',()=>{
 for(const key of ['now','alterNow']){
  const {r,give,id,play,act,show,choose,reload}=game(8,true,true,true)
  r.deck.push(...r.stash.splice(0))
  give(0,'curse','twins',key,...(key==='now'?[]:['plusPlus','plusPlus']))
  give(1,'dog4')
  give(2,'now')
  play(0,[0],id(1))
  play(0,[0],id(1))
  const {match}=r,[cardId,...plusIds]=show(0).hand.map(c=>c.id)
  act(0,key==='now'?'shuffleNow':'alterNow',{match,cardId,...(plusIds.length?{plusIds}:{})})
  act(2,'shuffleNow',{match,cardId:show(2).hand[0].id})
  reload()
  choose(1,'pass')
  assert.equal(r.teams[0].cursed,true)
  assert.deepEqual(r.teams[0].hand.slice(0,-1).map(c=>c.id),[cardId,...plusIds])
  assert.deepEqual(r.shuffles,[])
  assert.deepEqual(r.discard,['curse','twins','now'])
  assert.equal(show(0).pending.who,id(2))
  assert.deepEqual(show(1).hand,[])
  choose(1,'pass')
  reload()
 }
})

test('An uncursed merger preserves a queued Alter NOW and its original controller',()=>{
 const {r,give,id,play,act,show,choose,reload}=game(6,true,true)
 r.deck.push(...r.stash.splice(0))
 give(0,'twins')
 give(1,'alterNow','plusPlus')
 give(2,'nope')
 play(0,[0],id(1))
 const [cardId,plusId]=show(1).hand.map(c=>c.id)
 act(1,'alterNow',{match:r.match,cardId,plusId})
 reload()
 choose(2,'pass')
 choose(2,'pass')
 reload()
 assert.equal(show(1).prompt.cards.length,4)
 assert.deepEqual(show(0).prompt,{...show(1).prompt,readOnly:true})
 assert.equal(show(2).prompt,null)
})

test('Ultra shows only teammates the actual bot order through a late poll, then shares only the confirmed cards',()=>{
 for(const share of [false,true]){
  const g=opponents(5),{r,deal,take,show,act,reject,reload}=g
  botLeader(g)
  r.players[1].bot=true
  r.playedTurn=0 // Fresh turn after the two fixture mergers.
  if(share)deal(0,'share')
  else deal(0,'alter5','plusPlus','plusPlus','god')
  r.deck.unshift(take('boom'),take('dog4'),take('dog5'))
  assert(tick(r,r.time+100))
  const pile=r.deck.slice(),m=show(2).prompt
  assert.equal(m.readOnly,true)
  assert.equal(m.previewUntil,r.time+(share?3400:4400))
  assert.deepEqual(m.cards,pile.slice(0,share?3:8))
  assert.deepEqual(show(8).prompt,m)
  assert.equal(show(3).prompt,null)
  const expected=m.draft.order.map(i=>m.cards[i])
  assert.equal(expected[0],'dog4')
  reject(()=>act(2,'choose',{order:m.draft.order}))
  assert(!tick(r,m.previewUntil-1))
  reload()
  assert.deepEqual(show(2).prompt,m)
  assert.deepEqual(r.deck,pile)
  assert(tick(r,share?m.previewUntil:r.time+6000))
  assert.deepEqual(r.deck.slice(0,expected.length),expected)
  assert.equal(show(2).prompt,null)
  if(share){
   assert.deepEqual(show(3).prompt.cards,expected)
   const sharedUntil=show(3).prompt.previewUntil
   assert.equal(sharedUntil,r.time+3400)
   assert(!tick(r,sharedUntil-1))
   assert(tick(r,sharedUntil))
  }
  reload()
 }
})

test('An Ultra bot takeover gives teammates time to read the inherited order without resetting the turn',()=>{
 const {r,deal,id,act,show,play,reload}=opponents(3)
 r.players[2].bot=true
 r.host=id(4)
 r.botTier=3
 deal(0,'alter')
 play(0)
 const order=[2,0,1],expected=order.map(i=>r.deck[i])
 act(0,'preview',{match:r.match,revision:0,order})
 const start=show(4).time,handoff=r.time+7000
 assert(setTeamAvailability(r,p=>p.id!==id(0),handoff))
 const m=show(4).prompt
 assert.equal(m.previewUntil,handoff+3400)
 assert.deepEqual(m.draft,{revision:1,order})
 assert.equal(show(4).time,start)
 reload()
 assert(!tick(r,m.previewUntil-1))
 assert(tick(r,m.previewUntil))
 assert.deepEqual(r.deck.slice(0,3),expected)
})

test('Only Ultra with a human teammate watching slows private bot reveals',()=>{
 for(const [card,k,ms] of [
  ['dig','dig',3400],['heck','heck',3400],['zombie','danger',3400],
  ['see','peek',3400],['see5','peek',3800]
 ]){
  const g=pair([card]),{r,show,take}=g
  botLeader(g)
  if(k==='danger')r.deck.unshift(take('boom'))
  assert(tick(r,r.time+100))
  assert.equal(show(1).prompt.kind,k)
  assert.equal(show(1).prompt.previewUntil,r.time+ms)
  assert.equal(show(2).prompt,null)
  assert(!tick(r,r.time+ms-1))
  assert(tick(r,r.time+ms))
 }
 for(const mode of [0,1,2,'offline','bot']){
  const g=pair(['see']),{r,show,id}=g
  botLeader(g)
  if(mode==='offline')setTeamAvailability(r,p=>p.id!==id(1))
  else if(mode==='bot')r.players[1].bot=true
  else r.botTier=mode
  const {move}=botPaces[r.botTier]
  assert(tick(r,r.time+move))
  assert.equal(show(1).prompt.kind,'peek')
  assert.equal(show(1).prompt.previewUntil,undefined)
  assert(!tick(r,r.time+move-1))
  assert(tick(r,r.time+move))
 }
})

test('Ultra lets teammates read Favor and both sides of Armageddon without revealing or taking the choice',()=>{
 for(const cards of [['favor'],['plusPlus','favor'],['arm']]){
  const {r,id,play,deal,show,choose,reload,reject}=opponents(3)
  deal(0,...cards)
  deal(1,'skip','zombie','dog7')
  r.botTier=3
  r.players[1].bot=true
  play(0,cards.map((_,i)=>i),id(1))
  const duel=cards[0]==='arm'
  if(duel){
   assert.equal(show(2).prompt.previewUntil,undefined) // A human holds the deal.
   r.host=id(2)
   r.players[0].bot=true
   assert.equal(show(2).prompt.kind,'deal')
   assert.equal(show(2).prompt.previewUntil,r.time+3400)
   assert.equal(show(3).prompt,null)
   assert(!tick(r,r.time+3399))
   assert(tick(r,r.time+3400))
  }
  const m=show(3).prompt
  assert.equal(m.kind,duel?'duel':'give')
  assert.equal(m.previewUntil,r.time+3400)
  assert.equal(m.readOnly,true)
  assert.deepEqual(show(5).prompt,m)
  assert.equal(show(2).prompt,null)
  assert.equal(show(1).prompt.previewUntil,undefined)
  if(duel)assert.deepEqual(m.options.map(o=>o.card),[undefined,undefined])
  reject(()=>choose(3,duel?'keep':cards.length===2?'0,1':'0'))
  assert(!tick(r,m.previewUntil-1))
  reload()
  assert.deepEqual(show(3).prompt,m)
  assert(tick(r,m.previewUntil))
  if(duel)assert.equal([...show(0).hand,...show(1).hand].filter(c=>c.k==='god').length,1)
  else assert.equal(show(0).hand.length,cards.length)
  reload()
 }
})

test('Ultra waits for a watched save and reinsertion, but not for every blind flip',()=>{
 for(const blind of [true,false]){
  const g=pair(['zombie']),{r,take,show,act}=g
  r.teams[0].cursed=blind
  r.deck.unshift(take('boom'))
  act(0,'draw')
  botLeader(g)
  assert.equal(show(1).prompt.kind,'danger')
  assert.equal(show(1).prompt.previewUntil,blind?undefined:r.time+3400)
  assert(tick(r,r.time+(blind?100:3400)))
  const m=show(1).prompt
  assert.equal(m.kind,'insert')
  assert.equal(m.previewUntil,r.time+3400)
  assert(!tick(r,m.previewUntil-1))
  assert(tick(r,m.previewUntil))
  assert(show(1).log.some(e=>e.placement))
  assert(!show(2).log.some(e=>e.placement))
 }
})

test('A queued Alter NOW follows the human who reserved it, even behind a bot and through a Nope window',()=>{
 const {r,give,play,show,act,id,reject,choose,reload}=pair(['see','alterNow','plusPlus'],3,true)
 // Deal before the reveal so taking a Nope cannot change the shown pile.
 give(2,'nope')
 play(0)
 choose(2,'pass')
 botLeader({r,id})
 const {match}=r,[cardId,plusId]=show(1).hand.map(c=>c.id)
 act(1,'alterNow',{match,cardId,plusId})
 assert.equal(show(0).queuedShuffle,undefined)
 assert.equal(show(1).queuedShuffle,cardId)
 reload()
 assert(!tick(r,r.time+botPaces[3].move))
 assert(!tick(r,r.time+3399))
 assert.equal(show(1).queuedShuffle,cardId)
 assert(tick(r,r.time+3400))
 assert.equal(show(2).prompt.kind,'block')
 choose(2,'pass')
 assert.equal(show(1).prompt.kind,'order')
 assert.equal(show(1).prompt.cards.length,4)
 assert.deepEqual(show(0).prompt,{...show(1).prompt,readOnly:true})
 assert.equal(show(2).prompt,null)
 assert.equal(show(1).active,id(0))
 assert.equal(show(1).focus,id(1))
 reload()
 assert.equal(tick(r,r.time+turnMs*2),false)
 const order=[3,1,0,2],expected=order.map(i=>r.deck[i])
 reject(()=>act(0,'choose',{v:'',order}))
 act(1,'choose',{v:'',order})
 assert.deepEqual(r.deck.slice(0,4),expected)
 assert.deepEqual(r.discard.slice(-2),['plusPlus','alterNow'])
 assert.equal(r.teams[0].activeMember,id(0))
 reload()
})

test('Card ID reservations and cancellation belong to one teammate, including Plus Plus',()=>{
 const {r,play,act,show,choose,reject,reload}=pair(['see','alterNow','plusPlus','now'],3,true)
 play(0)
 const {match}=r,[cardId,plusId,other]=show(1).hand.map(c=>c.id)
 const first={match,cardId,plusId}
 act(1,'alterNow',first)
 reject(()=>act(0,'alterNow',first))
 reject(()=>act(0,'cancelNow',first))
 act(0,'shuffleNow',{match,cardId:other})
 assert.equal(r.shuffles.length,2)
 assert.equal(show(0).queuedShuffle,other)
 assert.equal(show(1).queuedShuffle,cardId)
 reload()
 act(1,'cancelNow',first)
 choose(0,'ok')
 assert.equal(r.discard.at(-1),'now')
 assert.deepEqual(show(1).hand.map(c=>c.k),['alterNow','plusPlus'])
 reload()
})

test('Human reinsertion assigned under a bot leader keeps the human deadline at all speeds',()=>{
 for(const tier of [0,1,3])for(const untimed of [true,false]){
  const g=pair(['zombie']),{r,id,take,act,show,choose,reload}=g
  r.deck.unshift(take('boom'))
  act(0,'draw')
  r.queue[0].controller=id(1)
  botLeader(g)
  r.botTier=tier
  r.untimed=untimed
  assert.equal(tick(r,r.time+7000),false)
  choose(1,show(1).prompt.options.find(o=>o.card==='zombie').v)
  const deadline=show(1).prompt.until
  assert.equal(show(1).prompt.kind,'insert')
  reload()
  assert.equal(tick(r,deadline-1),false)
  assert.equal(tick(r,deadline),!untimed)
  if(untimed)choose(1,'0')
  assert.equal(r.active,id(2))
  reload()
 }
})

test('All-bot and mixed teams rotate at each configured speed without accelerating the next human',()=>{
 for(const tier of [0,1,3])for(const allBots of [true,false]){
  const g=pair(),{r,id,take,reload}=g
  botLeader(g)
  r.players[1].bot=allBots
  r.botTier=tier
  r.deck.unshift(take('dog4'))
  const due=r.time+botPaces[tier].move
  assert(!tick(r,due-1))
  assert(tick(r,due))
  assert.equal(r.active,id(2))
  assert.equal(r.teams[0].activeMember,id(1))
  draw(g,2)
  draw(g,3)
  r.deck.unshift(take('dog4'))
  assert.equal(tick(r,r.time+botPaces[tier].move),allBots)
  if(!allBots)assert.equal(tick(r,r.time+turnMs*2),false)
  reload()
 }
})

test('Independent teams hand off an assigned action without losing rotation, deadlines, or private state',()=>{
 const g=game(6),{r,give,id,play,show,reload}=g
 give(0,'twins','alter')
 give(2,'twins')
 play(0,[0],id(1))
 draw(g,0)
 play(2,[0],id(3))
 draw(g,2)
 draw(g,4)
 draw(g,5)
 play(1)
 const before=show(1).prompt,other=structuredClone(r.teams[1])
 const start=show(1).time
 assert(setTeamAvailability(r,p=>p.id!==id(1)))
 assert.deepEqual(show(1).prompt,{...before,readOnly:true})
 assert.deepEqual(show(0).prompt,before)
 assert.deepEqual(r.teams[1],other)
 assert(!setTeamAvailability(r,()=>true))
 assert.equal(show(0).time,start)
 assert.equal(show(0).active,id(0))
 assert.equal(show(2).prompt,null)
 assert.equal(show(3).prompt,null)
 reload()
 checkRecovery(r,bad=>{bad.teamTurnAt=bad.time+1},bad=>{bad.teams[1].botSince='bad'})
})
