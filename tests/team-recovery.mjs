import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,opponents,checkRecovery} from './team-fixture.mjs'

const {apply,Invalid,view}=await import('../game/engine.ts')
const {accessFor,entityFor,setTeamAvailability}=await import('../game/entities.ts')
const {connected,ownsLease,playerView,presence,serializeRoom,snapshot,validateGameState,touch,updateHost}=await import('../game/lifecycle.ts')
const {inventory}=await import('../game/integrity.ts')
const {tableCounts}=await import('../game/model.ts')

function restore(r){
 const data=serializeRoom(r)
 const {room,recovered}=snapshot({code:r.code,data})
 assert(!recovered)
 assert.deepEqual(room,JSON.parse(data))
 return room
}
const send=(r,i,action,args={},now=r.time+1)=>apply(r,r.players[i].guest,{action,step:r.step,...args},now)
const show=(r,i)=>view(r,i===null?null:r.players[i].guest,r.time)
const profile=r=>r.players.map(({id,guest,name,dog,prefs})=>({id,guest,name,dog,prefs}))

test('A saved version 13 deal keeps its inventory and guide until the next round',()=>{
 const {r,take}=game(10)
 const next=inventory(r)
 // Rebuild the previous ten-seat supply and put nine lethal draws first.
 r.deckVersion=13;delete r.supply
 r.deck.push('reverse2','reverse2','flip4','flip4','hipBat','archaeology',
  'attack','attack','attack','see','see','see')
 r.deck.unshift(...Array.from({length:9},()=>take('boom')))
 const saved=restore(r)
 const previous=inventory(saved)
 assert.deepEqual(tableCounts(show(saved,0),10),previous)
 for(let i=0;i<9;i++)send(saved,i,'draw')
 assert.equal(saved.phase,'end')
 assert.deepEqual(tableCounts(show(saved,0),10),previous)
 send(saved,0,'lobby')
 assert.deepEqual(tableCounts(show(saved,0),10),next)
 send(saved,0,'start')
 assert.equal(saved.deckVersion,14)
 assert.deepEqual(inventory(restore(saved)),next)
})

test('Two offline teams recover a paused four-card Favor, separate controllers and private selections',()=>{
 const g=opponents(5),{deal,id}=g
 let r=g.r,peers=presence()
 deal(0,'favor','plusPlus','plusPlus','god')
 deal(1,'dog4','dog5','dog6','dog7')
 const before=inventory(r),users=profile(r)
 r.debt=3;r.attacked=true;r.chain=[{to:r.active,remaining:3,added:3}]
 const bind=(i,action,tabId=crypto.randomUUID())=>{
  touch(r,peers,r.players[i],{action,tabId,reclaim:true},r.time)
  return peers.seats[id(i)]
 }
 for(let i=0;i<10;i++)bind(i,'rejoin')
 const refresh=()=>setTeamAvailability(r,p=>connected(peers,p,r.time))
 send(r,0,'play',{slots:[0,1,2,3]})
 const clock=r.teamTurnAt
 send(r,0,'pause')
 for(let i=0;i<10;i++)bind(i,'disconnect',peers.seats[id(i)].tab)
 assert(!updateHost(r,peers,r.time,false))
 assert.equal(peers.sleep,r.time)
 r=restore(r)
 peers=presence({presence:JSON.stringify(peers)})
 assert(!refresh())
 assert.deepEqual(r.queue[0].seq,['plusPlus','plusPlus','god','favor'])
 assert.equal(r.queue[0].boosts,3)
 const old=peers.seats[id(8)],fresh=bind(8,'rejoin')
 assert(!ownsLease(fresh,{tabId:old.tab,leaseEpoch:old.epoch,action:'choose'}))
 assert.equal(fresh.resumeToken,old.resumeToken)
 bind(9,'rejoin')
 assert(refresh())
 bind(0,'rejoin')
 assert(!refresh())
 assert(!updateHost(r,peers,r.time,true))
 assert.equal(peers.sleep,undefined)
 assert.equal(r.host,id(0))
 assert.equal(entityFor(r,r.players[0]).activeMember,id(8))
 assert.equal(entityFor(r,r.players[1]).activeMember,id(9))
 assert.throws(()=>send(r,8,'resume'),Invalid)
 send(r,0,'resume',{},r.pausedAt+60000)
 assert.equal(r.teamTurnAt,clock+60000)
 assert.equal(show(r,0).prompt.readOnly,true)
 const target=entityFor(r,r.players[9]).id
 assert.throws(()=>send(r,0,'choose',{v:target}),Invalid)
 send(r,8,'choose',{v:target})
 assert.equal(show(r,9).prompt.select,4)
 send(r,9,'preview',{match:r.match,revision:0,v:'3,1'})
 send(r,0,'pause')
 r=restore(r)
 send(r,0,'resume',{},r.pausedAt+1000)
 const publicView=playerView(r,null,peers,r.time,7,true)
 assert.equal(publicView.prompt,null)
 assert.equal(publicView.resumeToken,undefined)
 assert.equal(show(r,8).prompt,null)
 assert.deepEqual(show(r,1).prompt.draft,{revision:1,v:'3,1'})
 assert.equal(show(r,1).prompt.readOnly,true)
 assert(accessFor(r,r.players[9].guest).controls)
 assert.throws(()=>send(r,9,'choose',{revision:0,v:'3,1,0,2'}),Invalid)
 send(r,9,'preview',{match:r.match,revision:1,v:'3,1,0,2'})
 send(r,9,'choose',{revision:2,v:'3,1,0,2'})
 assert.deepEqual(show(r,0).hand.map(c=>c.k),['dog7','dog5','dog4','dog6'])
 assert.equal(r.debt,3)
 assert.equal(r.teamTurnAt,clock+61000)
 assert.deepEqual(profile(r),users)
 assert.deepEqual(inventory(restore(r)),before)
})

test('Pausing during a partial Twins declaration retains the chosen size, targets and unused stack',()=>{
 const g=game(10),{give,id,play}=g
 let r=g.r
 give(0,'twins')
 play(0,[0],id(1))
 r.deck.unshift(g.take('dog4'))
 g.act(0,'draw')
 give(2,'twins','plusPlus','plusPlus')
 r.players[2].hand.push({k:'god',id:crypto.randomUUID()})
 send(r,2,'play',{slots:[0,1,2,3],teamSize:4,target:id(3)})
 send(r,2,'choose',{v:id(4)})
 const step=r.step,hand=show(r,2).hand,options=show(r,2).prompt.options
 send(r,0,'pause')
 r=restore(r)
 send(r,0,'resume',{},r.pausedAt+2500)
 assert.equal(r.queue[0].teamSize,4)
 assert.deepEqual(r.queue[0].twins,[id(3),id(4)])
 assert.deepEqual(show(r,2).hand,hand)
 assert.deepEqual(show(r,2).prompt.options,options)
 assert.equal(show(r,1).prompt,null)
 assert.throws(()=>send(r,2,'choose',{step,v:id(5)}),Invalid)
 send(r,2,'choose',{v:id(5)})
 assert.deepEqual(entityFor(r,r.players[2]).members,[2,3,4,5].map(id))
 assert.equal(r.retiredBoom,4)
 assert.deepEqual(restore(r).discard,['twins','plusPlus','plusPlus','twins'])
})

test('A revived opponent and the original draw have separate private placement drafts and confirmation steps',()=>{
 const g=opponents(4),{deal,take,id}=g
 let r=g.r
 deal(0,'zombie')
 Object.assign(r.players[8],{dead:true,cause:take('boom')})
 r.deck.unshift(take('boom'))
 const before=inventory(r)
 send(r,0,'draw')
 send(r,0,'choose',{v:show(r,0).prompt.options.find(o=>o.card==='zombie').v})
 send(r,0,'choose',{v:id(8)})
 assert.equal(r.queue.filter(j=>j.type==='insert').length,2)
 send(r,0,'preview',{match:r.match,revision:0,v:'4'})
 send(r,0,'pause')
 r=restore(r)
 send(r,0,'resume',{},r.pausedAt+5000)
 assert.deepEqual(show(r,6).prompt.draft,{revision:1,v:'4'})
 for(const i of [1,7,8,9,null])assert.equal(show(r,i).prompt,null)
 const edit={step:r.step,revision:1,v:'4'}
 send(r,0,'choose',edit)
 r=restore(r)
 assert.deepEqual(show(r,0).prompt.draft,{revision:0,v:'0'})
 assert.throws(()=>send(r,0,'choose',edit),Invalid)
 send(r,0,'preview',{match:r.match,revision:0,v:'2'})
 r=restore(r)
 send(r,0,'choose',{revision:1,v:'2'})
 assert.equal(r.deck[2],'boom')
 assert.equal(r.deck[5],'boom')
 assert.deepEqual(inventory(r),before)
})

test('Recovery rejects mismatched undrafted reveals, stale team reservations and duplicate steal positions',()=>{
 const {r,deal,id,play,show,act,choose}=opponents(3)
 deal(0,'alter5','dog4','dog4')
 deal(1,'now','see','skip')
 play(0)
 const cardId=show(1).hand[0].id
 act(3,'shuffleNow',{cardId,match:r.match})
 checkRecovery(r,
  bad=>{bad.queue[0].seq[0]=bad.deck[0]==='see'?'skip':'see'},
  bad=>{bad.shuffles[0].cardId='missing'},
  bad=>{bad.shuffles[0].controller=id(4)})
 act(3,'cancelNow',{cardId,match:r.match})
 act(0,'choose',{order:[0,1,2,3,4]})
 play(0,[0,1],id(1))
 assert.equal(show(0).prompt.kind,'steal')
 checkRecovery(r,bad=>{bad.queue[0].ids=['0','1','1']},bad=>{bad.queue[0].ids.pop()})
 choose(0,'1')
 assert.equal(show(4).hand[0].k,'see')
})

test('The first snapshot of a saved team with implicit ordering uses the physical hand order',()=>{
 const {r,owner,deal,show,reload}=opponents(3)
 deal(0,'see','skip','attack')
 owner(0).layout=[]
 const before=r.step
 reload()
 assert.deepEqual(show(4).layout,show(0).hand.map(c=>c.id))
 assert.equal(r.step,before)
})

test('Saved solo games keep their original wire format and private turn',()=>{
 const {r,give,play}=game(2)
 r.deckVersion=12
 give(0,'see')
 play(0)
 const data=JSON.stringify(r),room=restore(r)
 assert.equal(JSON.stringify(room),data)
 assert.equal(show(room,1).prompt,null)
 assert.deepEqual(show(room,0).prompt.cards,room.deck.slice(0,3))
 assert(room.players.every(p=>!('placement' in p)))
})

test('Revival clears the whole team’s provisional rank and can repeat another elimination rank',()=>{
 const {r,deal,act,owner,show,choose,take}=opponents(3)
 const explode=i=>{
  r.deck.unshift(take('boom'))
  act(i,'draw')
 }
 explode(0)
 explode(1)
 assert.equal(owner(0).placement,6)
 assert.equal(owner(1).placement,5)
 deal(6,'zombie')
 explode(6)
 choose(6,show(6).prompt.options.find(o=>o.card==='zombie').v)
 choose(6,owner(0).id)
 assert.equal(owner(0).placement,undefined)
 for(let i=0;i<2;i++)choose(6,'0')
 explode(7)
 assert.equal(owner(7).placement,owner(1).placement)
 const saved=restore(r)
 assert.equal(entityFor(saved,saved.players[2]).placement,undefined)
 assert.equal(entityFor(saved,saved.players[3]).placement,5)
 checkRecovery(r,bad=>{bad.players[7].placement=11},bad=>{bad.players[8].placement=3})
})

test('Final placement belongs to the two entities. The lobby retains profiles and settings only',()=>{
 const {r,take,act,id}=opponents(5)
 const users=profile(r),match=r.match
 const settings=({packs,revive,reaction,extraPuppies,untimed,combos,quick})=>
  ({packs,revive,reaction,extraPuppies,untimed,combos,quick})
 const prefs=structuredClone(settings(r))
 r.deck.unshift(take('boom'))
 act(0,'draw')
 const end=restore(r)
 assert.equal(end.phase,'end')
 const winner=entityFor(end,end.players[1]),out=entityFor(end,end.players[0])
 assert.equal(end.winner,winner.id)
 assert.equal(winner.placement,1)
 assert.equal(out.placement,2)
 assert(end.players.every(p=>p.placement===undefined))
 assert.deepEqual(show(end,8).players.map(p=>p.placement),[2,1,2,1,2,1,2,1,2,1])
 checkRecovery(end,
  bad=>{bad.winner=id(1)},
  bad=>{bad.players[0].placement=2},
  bad=>{bad.teams[0].members[4]=bad.teams[1].members[4]},
  bad=>{bad.teams[0].activeMember=bad.teams[1].activeMember},
  bad=>{bad.teams[0].placement=0},
  bad=>{delete bad.teams[1].placement},
  bad=>{bad.teams[1].placement=3},
  bad=>{bad.teams[1].placement=1})
 const old=structuredClone(end)
 for(const t of old.teams)delete t.placement
 assert.equal(restore(old).winner,winner.id)
 send(end,0,'lobby')
 const lobby=restore(end)
 assert.equal(lobby.match,'')
 assert.equal(lobby.host,id(0))
 assert.deepEqual(profile(lobby),users)
 assert.deepEqual(settings(lobby),prefs)
 for(const key of ['teams','teamTurnAt','retiredBoom','shuffles','chain','steals'])assert.equal(lobby[key],undefined)
 assert(lobby.players.every(p=>!p.hand.length&&!p.dead&&p.placement===undefined))
 assert.equal(lobby.queue.length,0)
 send(lobby,0,'start')
 const next=restore(lobby)
 assert(next.match&&next.match!==match)
 assert.equal(next.teams,undefined)
 assert.equal(entityFor(next,next.players[8]),next.players[8])
 assert.deepEqual(profile(next),users)
})

test('The dealt supply includes pending hazards, excludes references and survives deterministic validation',t=>{
 const events=[]
 t.mock.method(console,'error',line=>events.push(JSON.parse(line)))
 const {r,id,give,take,play}=game(4,true,false,true)
 give(0,'favor','dog4')
 give(1,'nope','dog5')
 give(2,'twins')
 r.players[0].hand[1].mark=true
 play(0,[0],id(1))
 const j=r.queue[0]
 assert.equal(j.type,'block')
 assert.deepEqual(j.eligible,[id(1)])
 const stable=structuredClone(r)
 validateGameState(r)
 validateGameState(r)
 assert.deepEqual(r,stable)
 // The spent Favor already lives in the discard. Only a physical bomb
 // leaves the pile when a second decision suspends the original window.
 const hazard=take('boom')
 r.queue.unshift({type:'danger',who:id(3),k:hazard})
 validateGameState(r)
 r.queue[0].type='insert'
 const checkpoint=serializeRoom(r)
 assert.deepEqual(events,[])
 for(const [reason,damage] of [
  ['inventory',s=>s.queue.shift()],
  ['inventory',s=>s.discard.push('favor')],
  ['inventory',s=>s.players[1].hand.pop()],
  ['inventory',s=>s.deck.push('dog5')],
  ['inventory',s=>s.stash=['dog5']],
  ['hand_id',s=>s.players[0].hand[0].id=s.players[1].hand[0].id],
  ['ownership',s=>s.players[2].hand.pop()],
  ['ownership',s=>s.deck.push('devil')],
  ['ownership',s=>s.queue[0].who='unknown'],
  ['ownership',s=>s.queue[1].pass=['unknown']],
  ['status',s=>s.players[0].hand[0].mark='marked'],
  ['status',s=>s.players[1].curseUntilDraw=true],
  ['status',s=>s.players[1].dead=1],
  ['phase',s=>s.players[0].dead=true],
  ['attack',s=>s.debt=-1],
  ['reaction',s=>s.queue[1].eligible.push(id(1))],
  ['reaction',s=>s.queue[1].pass=[id(1),id(1)]],
  ['reaction',s=>s.queue[1].auto={[id(1)]:j.until+1}],
  ['reaction',s=>s.queue[1].windowId=s.step+1],
  ['snapshot',s=>s.exposed=[s.deck.length]]
 ]){
  const bad=structuredClone(r)
  damage(bad)
  assert.throws(()=>serializeRoom(bad),Error,String(damage))
  assert.deepEqual(events.pop(),{event:'game.invariant',reason},String(damage))
  const restored=snapshot({code:r.code,data:JSON.stringify(bad),checkpoint})
  assert(restored.recovered)
  assert.deepEqual(restored.room,JSON.parse(checkpoint))
  assert.deepEqual(events.pop(),{event:'game.invariant',reason})
 }
 assert.deepEqual(events,[])
})

test('Finished history survives reload from the first move and keeps private draws private',async()=>{
 const {boundedView,validView}=await import('../app/transport.ts')
 const {r,show,act,take,reload}=game(6)
 const opening=show(0).log[0]
 const safe=Array.from({length:48},()=>take(r.deck.find(k=>!['boom','implode','streak','twins','zombie','god','nope','watch','takeOver'].includes(k))))
 r.deck.unshift(...safe)
 for(let i=0;i<48;i++){
  act(i%6,'draw')
  if(i===0)assert.match(show(0).log[0].text,/You drew/)
  if(i===28)reload()
 }
 assert.equal(r.log.length,55)
 assert(!show(0).log.some(e=>e.seq===opening.seq))
 assert(!('earlierLog' in show(0)))
 const firstDraw=r.earlierLog.find(e=>e.for===r.players[0].id)
 assert(firstDraw)
 reload()
 for(let i=0;i<5;i++){
  r.deck.unshift(take('boom'))
  act(i,'draw')
 }
 assert.equal(r.phase,'end')
 reload()
 for(const i of [0,1,null]){
  const v=boundedView({...view(r,i==null?null:'P'+i,r.time),version:1})
  assert(validView(v))
  assert.equal(v.log.at(-1).seq,opening.seq)
  assert.equal(v.log.length,1+48+10+1+(i==null?0:8))
  assert(!v.log.some(e=>e.key==='twins'))
  assert.equal(v.log.some(e=>e.seq===firstDraw.seq),i===0)
  assert(v.log.every((e,j)=>!j||e.seq<v.log[j-1].seq))
  assert(!JSON.stringify(v.log).includes('"for":'))
 }
 act(0,'lobby')
 assert.equal(r.earlierLog,undefined)
 assert.deepEqual(show(0).log,[])
})
