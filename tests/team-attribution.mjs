import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,opponents,checkRecovery} from './team-fixture.mjs'

const {view}=await import('../game/engine.ts')
const {startStudy}=await import('../game/rounds.ts')
const {setTeamAvailability}=await import('../game/entities.ts')
const {validView}=await import('../app/transport.ts')
const {teamOf}=await import('../game/model.ts')

test('Spectators get only public team fields. Conflicting roster and rotation snapshots fail validation',()=>{
 const {r,id,owner,deal,show,reload}=opponents(3)
 deal(0,'dog4')
 deal(1,'dog5')
 reload()
 const observer=view(r,null,r.time)
 assert.deepEqual(observer.teams,show(2).teams)
 assert.deepEqual(observer.hand,[])
 assert.deepEqual(Object.keys(observer.teams[0]).sort(),['activeMember','id','members','rotationIndex'])
 assert.equal(teamOf(observer,id(4)).id,owner(0).id)
 assert.equal(teamOf(observer,id(6)),undefined)
 for(const change of [
  v=>{v.teams[0].members[2]=id(4)},
  v=>{v.teams[1].members.push(id(4))},
  v=>{v.teams[1].id=id(7)},
  v=>{v.teams[1].activeMember=id(1)},
  v=>{v.teams[0].rotationIndex=3},
  v=>{v.turnSeats.reverse()},
  v=>{v.players[3].placement=11}
 ]){
  const v=structuredClone({...observer,version:1})
  change(v)
  assert(!validView(v),String(change))
 }
})

test('An inherited curse masks a teammate’s pre-merger Mark in history without changing rival views',()=>{
 const {r,id,give,show,play,choose,reload}=game(6,true,false,true)
 give(0,'mark','curse','twins')
 give(1,'attack')
 for(let i=0;i<3;i++)play(0,[0],id(1))
 choose(1,'pass')
 reload()
 assert(r.teams[0].cursed)
 for(const i of [0,1]){
  assert.deepEqual(show(i).hand,[])
  assert(show(i).log.some(e=>e.text==='One of your cards was marked.'))
  assert(!show(i).log.some(e=>e.key==='attack'||e.text.includes('holding Attack')))
 }
 assert(show(2).log.some(e=>e.text.includes('holding Attack')))
})

test('NOW, Nope and the counter retain their actual authors through controller changes and recovery',()=>{
 const {r,id,deal,play,show,choose,reload}=opponents(3)
 deal(0,'now','nope')
 deal(1,'nope')
 startStudy(r,r.time)
 play(4,[0])
 assert.equal(show(3).pending.who,id(4))
 assert.match(show(3).prompt.desc,/Pup 4 played/)
 choose(3,'nope')
 assert.equal(show(0).pending.last,id(3))
 assert.equal(show(0).cues.at(-1).from,id(3))
 checkRecovery(r,b=>{b.queue[0].nopeBy=id(4)},b=>{b.queue[0].playedBy=id(5)})
 setTeamAvailability(r,p=>p.id!==id(4))
 reload()
 assert.equal(show(2).pending.who,id(4))
 assert.equal(show(2).pending.last,id(3))
 choose(2,'nope')
 const v=show(5)
 assert.deepEqual(v.cues.filter(c=>c.kind==='nope').map(c=>c.from),[id(3),id(2)])
 assert.deepEqual(v.log.filter(e=>e.key==='nope').map(e=>e.text),['Pup 2 canceled the Nope!','Pup 3 said Nope!'])
 for(const [i,k] of [[2,'nope'],[3,'nope'],[4,'now']])assert.deepEqual(r.study.users[id(i)].played,[k])
 assert.deepEqual(r.study.users[id(0)].played,[])
 reload()
})

test('Private steal results and attack history retain the playing member after rotation',()=>{
 const {r,id,deal,play,show,choose,reload}=opponents()
 deal(0,'dog4','dog4','attack')
 deal(1,'skip')
 play(0,[0,1],id(1))
 choose(0,'0')
 play(0,[0])
 reload()
 assert.equal(show(2).teams.find(t=>t.members.includes(id(0))).activeMember,id(2))
 assert.equal(show(2).chain.at(-1).by,id(0))
 assert.equal(show(2).chain.at(-1).to,id(1))
 for(const i of [0,1,2,3]){
  const [s]=show(i).steals
  assert.equal(s.mine,i%2===0)
  assert.equal(s.by,id(0))
  assert.equal(s.from,id(1))
  assert.equal(s.card,'skip')
 }
 assert.deepEqual(show(4).steals,[])
 assert.deepEqual(view(r,null,r.time).steals,[])
})

test('The original saver stays on both reaction prompts when a teammate takes over placement',()=>{
 const {r,id,deal,act,show,take,choose,reload}=opponents(3)
 deal(0,'zombie')
 deal(1,'watch','takeOver')
 r.deck.unshift(take('boom'))
 act(0,'draw')
 setTeamAvailability(r,p=>p.id!==id(0))
 choose(2,show(2).prompt.options.find(o=>o.card==='zombie').v)
 setTeamAvailability(r,p=>p.id!==id(0)&&p.id!==id(2))
 for(const kind of ['watch','claim']){
  reload()
  assert.equal(show(1).prompt.kind,kind)
  assert.match(show(1).prompt.desc,/^Pup 2 used /)
  checkRecovery(r,b=>{b.queue[0].playedBy=id(3)})
  choose(1,'pass')
 }
 assert.equal(show(4).prompt.kind,'insert')
 assert.equal(show(4).prompt.readOnly,undefined)
 assert.equal(show(2).prompt.readOnly,true)
})

test('Sharing, dealing and intercepted hazards keep the person who completed each action',()=>{
 for(const k of ['share','arm','boom','implode']){
  const {r,id,deal,act,show,take,choose,play,reload,owner}=opponents()
  if(k==='share'||k==='arm'){
   deal(0,k)
   play(0,[0],k==='arm'?id(1):undefined)
   setTeamAvailability(r,p=>p.id!==id(0))
   if(k==='share')act(2,'choose',{v:'ok',order:[1,2,0]})
   else choose(2,'me')
  }else{
   r.active=owner(1).id
   deal(1,'take','zombie')
   play(1,[0],id(0))
   r.active=owner(0).id
   r.deck.unshift(take(k))
   act(0,'draw')
  }
  const before=show(1).prompt
  assert.match(before.desc,k==='share'?/Pup 2 shared/:k==='arm'?/Pup 2 dealt/:/from Pup 0/)
  setTeamAvailability(r,p=>p.id!==id(k==='share'||k==='arm'?2:0))
  reload()
  assert.deepEqual(show(1).prompt,before,k)
  assert.equal(show(3).prompt.readOnly,true)
  assert.equal(show(5).prompt,null)
  checkRecovery(r,b=>{b.queue[0].fromMember=id(1)})
 }
})

test('A handoff during a Nope window preserves the author of automatic effects and attack debt',()=>{
 for(const k of ['attack','reverse2','self','personal','haunt','curse','arm','take','tower','bottom']){
  const {r,id,deal,show,take,choose,play,reload,owner}=opponents(2,true,true)
  if(k==='haunt')Object.assign(owner(8),{dead:true,cause:take('boom')})
  if(k==='tower')r.stash=[take('dog4')]
  if(k==='bottom'){
   deal(0,'zombie')
   r.deck.push(take('boom'))
  }
  deal(0,k)
  deal(1,'nope')
  play(0,[k==='bottom'?1:0],['self','take','arm','curse'].includes(k)?id(1):undefined)
  assert.equal(show(1).prompt.kind,'block',k)
  setTeamAvailability(r,p=>p.id!==id(0))
  reload()
  choose(1,'pass')
  reload()
  if(k==='bottom'){
   assert.equal(r.players[0].draws,1)
   assert.equal(r.players[2].draws,0)
   assert.equal(show(2).prompt.kind,'danger')
   assert.equal(show(2).prompt.readOnly,undefined)
   assert.match(show(2).log[0].text,/Pup 0 drew/)
  }else if(['curse','arm','take','tower'].includes(k)){
   assert.match(show(1).log[0].text,/^Pup 0 /,k)
   if(k==='arm')assert.equal(show(2).prompt.readOnly,undefined)
  }else assert.equal(show(1).chain.at(-1).by,id(0),k)
 }
})
