import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tick} from '../game/engine.ts'
import {botPaces} from '../game/model.ts'
import {game} from './team-fixture.mjs'

test('Eight bot passes leave the ninth seat time to Nope at every speed and window',()=>{
 for(const [tier,pace] of botPaces.entries())for(const seconds of [6,10,15,120]){
  const {r,give,id,play,reload}=game(10)
  r.reaction=seconds
  r.botTier=tier
  r.untimed=seconds===6
  give(0,'self')
  for(let i=1;i<10;i++){
   r.players[i].bot=true
   give(i,'nope')
  }
  play(0,[0],id(9))
  assert.equal(r.queue[0].eligible.length,9)
  const opened=r.time,step=r.step
  const firstPoll=Math.ceil(pace.response/pace.poll)*pace.poll
  assert(!tick(r,opened+pace.response-1))
  assert(tick(r,opened+firstPoll))
  assert.equal(r.step,step+1)
  assert.equal(r.queue[0].n,1)
  assert.equal(r.queue[0].to,id(9))
  assert.equal(r.queue[0].until,r.time+seconds*1000)
  assert.deepEqual(r.queue[0].pass,[])
  reload()
  assert(!tick(r,r.time+pace.response-1))
  assert(tick(r,r.time+firstPoll))
  assert.equal(r.queue.length,0)
  assert.equal(r.active,id(0))
  assert.equal(r.debt,1)
  assert.deepEqual(r.discard,['self','nope'])
 }
})

test('An automatic Pass cannot consume the last poll before a six-second deadline',()=>{
 const {r,give,id,play,show,act}=game(5)
 r.reaction=6
 act(1,'preferences',{prefs:{rules:{self:'always'},delay:5}})
 give(0,'self')
 for(let i=2;i<5;i++){
  r.players[i].bot=true
  give(i,'nope')
 }
 play(0,[0],id(4))
 assert.equal(show(1).prompt.passAt,r.time+5000)
 assert(tick(r,r.time+5999))
 assert.equal(r.queue[0].n,1)
 assert.equal(r.queue[0].to,id(4))
})

test('Mixed-team humans retain a counter after bot passes, reload and a speed change',()=>{
 const {r,give,id,play,show,reload,act}=game(6)
 give(0,'twins','self','nope')
 play(0,[0],id(1))
 for(let i=1;i<6;i++)r.players[i].bot=true
 for(let i=2;i<6;i++)give(i,'nope')
 r.botTier=3
 play(0,[0],id(5))
 assert(tick(r,r.time+botPaces[3].response))
 const {until:window}=show(0).prompt,step=r.step
 assert.equal(r.queue[0].n,1)
 act(0,'botSpeed',{match:r.match,v:'-',botTier:3})
 assert.equal(r.botTier,1)
 assert(!tick(r,r.time+botPaces[0].response-1))
 assert(tick(r,r.time+botPaces[0].response))
 assert.deepEqual(r.queue[0].pass,[id(2),id(3),id(4)])
 assert.equal(show(0).prompt.until,window)
 reload()
 act(0,'choose',{step,window,v:'nope'})
 assert.equal(r.queue[0].n,2)
 assert(r.queue[0].until>window)
 assert.equal(r.teams[0].hand.length,0)
})

test('A missed blind Clairvoyance ends this poll before another bot can play',t=>{
 const {r,give,take,act,choose,play,id}=game(5,true,false,true)
 give(0,'curse','zombie')
 give(1,'skip')
 give(2,'watch')
 play(0,[0],id(1))
 r.players[1].bot=r.players[2].bot=true
 r.deck.unshift(take('boom'))
 act(0,'draw')
 choose(0,'0-zombie')
 t.mock.method(crypto,'getRandomValues',a=>a.fill(0))
 assert(tick(r,r.time+botPaces[0].response))
 assert.equal(r.discard.at(-1),'skip')
 assert.equal(r.queue[0].type,'watch')
 assert.deepEqual(r.queue[0].pass,[id(1)])
 assert.equal(r.players[2].hand.length,1)
 assert(tick(r,r.time+botPaces[0].response))
 assert.equal(r.discard.at(-1),'watch')
})
