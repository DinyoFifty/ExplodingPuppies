import assert from 'node:assert/strict'
import {test} from 'node:test'
import {opponents} from './team-fixture.mjs'

const {hazardBalance}=await import('../game/twins.ts')
const {view}=await import('../game/engine.ts')
const faces=p=>p.hand.map(c=>c.k)
const members=(side,size)=>Array.from({length:size},(_,i)=>side+2*i)
const maximum={slots:[0,1,2,3],boost:true}

test('Risk counts a shared hidden bomb once and conceals it until a mark makes it public',()=>{
 const {r,deal,owner,act,show,reload,take}=opponents(4)
 deal(0,'streak')
 // Leave ten draws with two bombs and one face-down Imploding Puppy.
 const pile=['boom','boom','boom','implode',...Array(7).fill('dog4')].map(take)
 r.discard.push(...r.deck)
 r.deck=pile
 act(0,'draw')
 for(const i of members(0,4))assert.equal(show(i).risk,'20%')
 for(const i of [...members(1,4),8,9])assert.equal(show(i).risk,'20–30%')
 assert.equal(view(r,null,r.time).risk,'?')
 owner(0).hand.find(c=>c.k==='boom').mark=true
 for(const i of [...members(1,4),8,9])assert.equal(show(i).risk,'20%')
 reload()
})

test('An exhausted Tower passes only the outstanding Favor choices to the defending team',()=>{
 for(const available of [1,2,3]){
  const {owner,take,deal,id,act,show,choose,reload}=opponents(3)
  owner(1).protection=Array.from({length:available},()=>take('see'))
  deal(0,'favor','plusPlus','plusPlus','god')
  deal(1,'dog4','dog5','dog6','dog7')
  act(0,'play',{...maximum,target:id(1)})
  reload()
  assert.equal(owner(1).protection.length,0)
  assert.equal(show(5).prompt.select??1,4-available)
  choose(1,['0','1','2'].slice(0,4-available).join(','))
  assert.deepEqual(faces(owner(0)),[...Array(available).fill('see'),...['dog4','dog5','dog6'].slice(0,4-available)])
  reload()
 }
})

test('Feed the Dead cannot donate a hidden bomb and Potluck cannot return God Dog to the pile',()=>{
 for(const feed of [true,false]){
  const {r,owner,take,deal,id,act,show,choose,reload,reject}=opponents(3)
  const cards=['dog4','dog5','dog6','dog7']
  if(feed)Object.assign(owner(6),{dead:true,cause:take('boom')})
  deal(0,feed?'feed':'potluck','plusPlus','plusPlus',...feed?['god']:[])
  deal(1,...feed?['boom','streak']:['god'],...cards)
  act(0,'play',feed?{...maximum,target:id(6)}:{slots:[0,1,2]})
  const m=show(1).prompt
  assert(!m.options.some(o=>o.v==='0'))
  reject(()=>choose(1,feed?'0,2,3,4':'0,1,2'))
  reload()
  choose(1,feed?'2,3,4,5':'1,2,3')
  if(feed){
   assert.deepEqual(faces(owner(6)),cards)
   assert.deepEqual(faces(owner(1)),['boom','streak'])
  }else{
   assert.deepEqual(r.deck.slice(0,3),cards.slice(0,3).reverse())
   assert.deepEqual(faces(owner(1)),['god','dog7'])
  }
  reload()
 }
})

test('Dig Deeper, Raising Heck and Draw from the Bottom deliver only actual draws to a claiming team',()=>{
 const {r,owner,take,deal,id,play,act,show,choose,reload}=opponents(5)
 deal(0,'take','plusPlus','plusPlus','god','attack')
 deal(1,'heck','dig','bottom')
 act(0,'play',{...maximum,target:id(1)})
 play(0)
 r.deck.unshift(take('dog4'))
 r.deck.push(take('dog5'))
 play(1)
 assert.equal(show(9).prompt.cards[0],'dog5')
 assert.equal(show(0).prompt,null)
 choose(1,'top')
 assert.equal(owner(1).claim.remaining,4)
 play(1)
 assert.equal(show(1).prompt.cards[0],'dog5')
 choose(1,'second')
 assert.deepEqual(faces(owner(0)),['dog4'])
 assert.equal(owner(1).claim.remaining,3)
 r.deck.unshift(take('dog6'))
 r.deck.push(take('dog7'))
 act(2,'draw')
 play(3)
 assert.deepEqual(faces(owner(0)),['dog4','dog6','dog7'])
 assert.equal(owner(1).claim.remaining,2)
 reload()
})

for(const size of [1,2,3,4,5]){
 const title=size===1?'Solo opponents':size+' vs '+size
 test(title+' expose one rival, frozen hand positions, named requests and one defensive decision',()=>{
  const {r,id,act,deal,owner,show,play,choose,reload,reject}=opponents(size)
  deal(0,'dog4','feral','dog5','dog5','dog5','favor')
  deal(1,'dog7','see','skip','attack','god')
  owner(1).hand[3].mark=true
  const arrange=layout=>act(size>1?3:1,'arrange',{match:r.match,layout,layoutVersion:show(1).layoutVersion})
  const order=owner(1).hand.map(c=>c.id)
  arrange(order.toReversed())
  play(0,[0,1])
  assert.deepEqual(show(0).prompt.options.map(o=>o.v),[owner(1).id])
  choose(0,owner(1).id)
  const offer=show(0).prompt.options
  assert.deepEqual(offer.map(o=>o.card),['god','attack',undefined,undefined,undefined])
  assert.equal(show(1).prompt,null)
  assert.equal(view(r,null,r.time).prompt,null)
  arrange(order)
  reload()
  assert.deepEqual(show(0).prompt.options,offer)
  choose(0,'0')
  play(0,[0,1,2],id(1))
  const request=show(0).prompt
  assert.equal(request.kind,'request')
  assert(request.options.some(o=>o.card==='streak')) // Includes eligible cards they do not hold.
  choose(0,request.options.find(o=>o.card==='attack').v)
  play(0,[0],id(1))
  assert.equal(show(0).prompt,null)
  for(const i of members(1,size)){
   assert.deepEqual(show(i).prompt.options.map(o=>o.card),['dog7','see','skip'])
   if(i!==1)reject(()=>choose(i,'2'))
  }
  choose(1,'2')
  for(const i of members(0,size))assert.deepEqual(faces(show(i)),['god','attack','skip'])
  for(const i of members(1,size))assert.deepEqual(faces(show(i)),['dog7','see'])
  if(size<5)assert.deepEqual(show(9).steals,[])
  assert.deepEqual(view(r,null,r.time).steals,[])
  reload()
 })

 test(title+' keep God Dog and Clone as special combo wildcards without boosting',()=>{
  const {r,deal,id,owner,play,choose,show,reload}=opponents(size)
  r.combos=true
  deal(0,'attack','god','skip','skip','clone')
  deal(1,'dog4','see','attack')
  play(0,[0,1],id(1))
  assert.equal(show(0).prompt.kind,'steal')
  choose(0,'0')
  assert(show(1).godFree)
  play(0,[0,1,2],id(1))
  choose(0,show(0).prompt.options.find(o=>o.card==='attack').v)
  assert.deepEqual(faces(owner(0)),['dog4','attack'])
  assert.equal(r.debt,1)
  assert.equal(r.active,owner(0).id)
  reload()
 })

 test(title+' use a single Tower for both combo steals and a four-card Favor',()=>{
  const {r,deal,take,act,play,owner,id,show,reload}=opponents(size)
  r.stash=Array.from({length:6},()=>take('dog6'))
  deal(1,'tower','skip')
  r.active=owner(1).id
  play(1)
  r.active=owner(0).id
  deal(0,'dog4','dog4','dog5','dog5','dog5','favor','plusPlus','plusPlus','god')
  play(0,[0,1],id(1))
  play(0,[0,1,2],id(1))
  for(const i of members(1,size))assert.equal(show(0).players[i].tower,4)
  act(0,'play',{...maximum,target:id(1)})
  assert.equal(r.queue.length,0)
  assert.deepEqual(faces(owner(0)),Array(6).fill('dog6'))
  assert.deepEqual(faces(owner(1)),['skip'])
  for(const i of members(1,size))assert(!show(0).players[i].tower)
  reload()
 })

 test(title+' keep the duel assignment private and resolve one Devil Dog save',()=>{
  const {r,deal,id,play,owner,choose,show,reload,reject}=opponents(size)
  deal(0,'arm');deal(1,'zombie')
  const deck=r.deck.slice()
  play(0,[0],id(1))
  assert.equal(show(1).prompt,null)
  choose(0,'me')
  reload()
  assert.equal(show(0).prompt,null)
  for(const i of members(1,size)){
   const m=show(i).prompt
   assert.equal(m.kind,'duel')
   assert(!JSON.stringify(m).includes(owner(0).id))
   if(i!==1)reject(()=>choose(i,'swap'))
  }
  choose(1,'keep')
  choose(1,'0-zombie')
  assert.deepEqual(faces(owner(0)),['god'])
  assert.deepEqual(faces(owner(1)),[])
  assert(!show(1).godFree)
  assert(!r.discard.includes('devil'))
  assert.deepEqual(r.deck,deck)
  assert.equal(r.active,owner(1).id)
  reload()
 })

 test(title+' share the explosion when Favor takes their Streaking Puppy',()=>{
  const {r,deal,act,take,play,show,owner,choose,reload}=opponents(size)
  deal(0,'streak');deal(1,'favor')
  r.deck.unshift(take('boom'))
  act(0,'draw')
  assert.deepEqual(faces(owner(0)),['streak','boom'])
  assert(hazardBalance(r))
  for(const i of members(0,size))assert.equal(show(i).risk,show(0).risk)
  assert.equal(view(r,null,r.time).risk,'?')
  play(1,[0],owner(0).activeMember??owner(0).id)
  choose(size>1?2:0,'0')
  assert(owner(0).dead)
  assert.deepEqual(faces(owner(1)),['streak'])
  for(const i of members(0,size))assert(show(1).players[i].dead)
  assert(hazardBalance(r))
  reload()
 })

 test(title+' share Curse and hide all hand identities, marks and ordering from the cursed side',()=>{
  const {r,deal,play,id,owner,show,reload}=opponents(size,true,true)
  deal(0,'curse');deal(1,'skip','god','see')
  owner(1).hand[0].mark=true
  play(0,[0],id(1))
  assert(!owner(0).cursed)
  for(const i of members(1,size)){
   const v=show(i)
   assert(v.players[i].cursed)
   assert.deepEqual(v.hand,[])
   assert.deepEqual(v.players[i].marks,[])
   assert(!v.players[i].god)
   assert.equal(v.layout,undefined)
   assert.equal(v.risk,'?')
  }
  assert.equal(view(r,null,r.time).prompt,null)
  reload()
 })

 test(title+' share one Defuse, one private placement and one lethal Imploding Puppy',()=>{
  const {r,deal,act,play,take,choose,show,owner,reload}=opponents(size,false)
  deal(0,'zombie','dog4');deal(1,'zombie','skip')
  r.deck.unshift(take('boom'),take('implode'))
  act(0,'draw')
  choose(0,'0-zombie')
  assert.equal(show(0).prompt.kind,'insert')
  choose(0,String(r.deck.length))
  act(1,'draw')
  assert.equal(show(1).prompt.cards[0],'up')
  assert.equal(show(0).prompt,null)
  choose(1,'0')
  assert(hazardBalance(r))
  reload()
  // With a third entity, send the armed card back to the team that placed it.
  if(size<5){deal(2*size,'reverse');play(2*size)}
  const next=show(0).players.findIndex(p=>p.id===show(0).active)
  const eliminated=owner(next)
  assert.equal(eliminated,owner(size<5?1:0))
  act(next,'draw')
  assert(eliminated.dead)
  assert.equal(eliminated.cause,'up')
  assert.equal(eliminated.hand.length,0)
  assert(hazardBalance(r))
  reload()
 })

 test(title+' die to one explosion and revive together when the match continues',()=>{
  const {r,deal,act,take,choose,show,owner,reload}=opponents(size)
  deal(0,'skip');deal(1,'zombie')
  r.deck.unshift(take('boom'))
  act(0,'draw')
  assert(hazardBalance(r))
  for(const i of members(0,size))assert(show(1).players[i].dead)
  reload()
  if(size===5){
   assert.equal(r.phase,'end')
   assert.equal(r.winner,owner(1).id)
   return
  }
  r.deck.unshift(take('boom'))
  act(1,'draw')
  choose(1,'0-zombie')
  const m=show(1).prompt
  assert.equal(m.kind,'revive')
  assert.deepEqual(m.options.map(o=>o.v),[owner(0).id])
  choose(1,m.options[0].v)
  for(const i of members(0,size))assert(!show(1).players[i].dead)
  assert.deepEqual(faces(owner(0)),['skip'])
  assert(hazardBalance(r))
  reload()
  choose(1,'0');choose(1,'0')
  assert.deepEqual(r.deck.slice(0,2),['boom','boom'])
  assert(hazardBalance(r))
  reload()
 })
}
