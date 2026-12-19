import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {botPaces} from '../game/model.ts'
import {handle} from '../game/service.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const sqlite=new DatabaseSync(':memory:')
for(const entry of JSON.parse(readFileSync('./drizzle/meta/_journal.json','utf8')).entries){
 sqlite.exec(readFileSync('./drizzle/'+entry.tag+'.sql','utf8'))
}
const db={
 prepare(sql){const q=sqlite.prepare(sql);return {bind(...args){return {first:async()=>q.get(...args),all:async()=>({results:q.all(...args)}),run:()=>({meta:q.run(...args)})}}}},
 async batch(ops){sqlite.exec('BEGIN');try{const rows=ops.map(q=>q.run());sqlite.exec('COMMIT');return rows}catch(e){sqlite.exec('ROLLBACK');throw e}}
}
const tokens=Array.from({length:11},()=>crypto.randomUUID())
let code
async function api(i,action,body={},status=200){
 const request=new Request('https://game.test/api/game',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,token:tokens[i],...body})})
 const res=await handle(request,db),data=await res.json()
 assert.equal(res.status,status,JSON.stringify(data.error));return data
}
test('ten distinct guests join, reject intruders, play a complete game and save per-guest results once',async()=>{
 let r=await api(0,'create',{name:'Host'});code=r.code
 for(let j=1;j<10;j++)r=await api(j,'join',{name:'Guest'+j,dog:j%9})
 assert.equal(r.players.length,10)
 assert.equal(new Set(r.players.map(p=>p.dog)).size,10)
 await api(10,'view',{},403);await api(10,'join',{name:'Extra'},400)
 await api(1,'start',{},400);await api(1,'pack',{pack:'good'},400)
 r=await api(0,'start')
 assert.equal(r.hand.length,8)
 assert.equal(r.pile,115)
 const old=r.step
 const ids=r.players.map(p=>p.id)
 await api(1,'draw',{step:old},400)
 const both=await Promise.all([0,1].map(async()=>{const response=await handle(new Request('https://game.test/api/game',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'draw',step:old,code,token:tokens[0]})}),db);return response.status}))
 assert.deepEqual(both.sort(),[200,400])
 for(let i=0;i<300;i++){
   r=await api(0,'view')
   if(r.phase==='end')break
   const a=ids.indexOf(r.focus)
   const pv=await api(a,'view')
   if(pv.prompt){
    const v=pv.prompt.kind==='danger'?'die':'0'
    await api(a,'choose',{v,step:pv.step})
   }else await api(a,'draw',{step:pv.step})
 }
 assert.equal(r.phase,'end')
 const all=await Promise.all(ids.map((_,i)=>api(i,'stats')))
 assert.equal(all.reduce((s,v)=>s+v.wins,0),1)
 assert.equal(all.reduce((s,v)=>s+v.games,0),10)
 assert.equal(all.reduce((s,v)=>s+v.deaths,0),9)
 assert.equal(all[ids.indexOf(r.winner)].wins,1)
 const again=await api(0,'lobby');assert.equal(again.phase,'lobby')
 assert.equal((await api(0,'start')).round,2)
 assert.equal((await api(0,'stats')).games,1)
})

const day=86_400_000
function freshClock(t){
 sqlite.exec('DELETE FROM rooms; DELETE FROM results')
 let now=1_800_000_000_000
 t.mock.method(Date,'now',()=>now)
 return ms=>{now+=ms}
}
const saved=async i=>(await api(i,'saved')).rooms
const state=()=>JSON.parse(sqlite.prepare('SELECT data FROM rooms WHERE code=?').get(code).data)
test('Combo results are private across polls, large hands, missed requests and rejoining a saved game',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Taker'})).code
 const from=(await api(1,'join',{name:'Target'})).me
 await api(2,'join',{name:'Observer'})
 const start=await api(0,'start'),r=state()
 const many=Array(24).fill('skip')
 const hand=(...keys)=>keys.map(k=>({k,id:crypto.randomUUID()}))
 r.players[0].hand=hand('dog4','dog4','dog5','dog5','clone','dog6','dog6','dog6',...many)
 r.players[1].hand=hand(...many,'alterNow','zombie')
 r.players[2].hand=hand('skip')
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 let step=start.step
 const results=[]
 for(const [kind,card,result] of [['two','alterNow','hand'],['three','zombie','hand'],['three','dog7','miss']]){
  const pick=await api(0,'play',{step,slots:kind==='two'?[0,1]:[0,1,2],target:from})
  assert.equal(pick.prompt.kind,kind==='two'?'steal':'request')
  if(kind==='two')assert(pick.prompt.options.every(o=>!o.card))
  const v=kind==='two'?pick.prompt.options.find(o=>o.v==='24').v:pick.prompt.options.find(o=>o.card===card).v
  const after=await api(0,'choose',{step:pick.step,v})
  step=after.step
  const lost=await api(1,'view'),watch=await api(2,'view')
  results.unshift({turn:1,seq:after.log[0].seq,by:start.me,from,kind,card,result})
  assert.deepEqual(after.steals,results)
  assert.deepEqual(lost.steals,results)
  assert.deepEqual(watch.steals,[])
  assert.equal(after.hand.length,pick.hand.length+Number(result==='hand'))
  assert.equal(lost.hand.length,pick.players[1].count-Number(result==='hand'))
  if(result==='hand')assert.equal(after.hand.at(-1).k,card)
  assert(!/alterNow|Alter the Future NOW|zombie"|Zombie Defuse|dog7|Vampire Dog/.test(JSON.stringify({...watch,packs:[]})))
  assert(watch.cues.every(c=>c.kind!=='move'||!c.k))
  assert.equal((await api(1,'view',{step})).same,true)
 }
 const paused=await api(0,'pause',{step})
 assert.deepEqual((await api(1,'rejoin')).steals,results)
 assert.deepEqual((await api(2,'rejoin')).steals,[])
 await api(0,'resume',{step:paused.step})
 const finished=state()
 finished.log=[];finished.phase='end';finished.winner=start.me
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(finished),code)
 assert.deepEqual((await api(0,'view')).steals,results)
 assert.deepEqual((await api(0,'lobby')).steals,[])
 assert.deepEqual((await api(0,'start')).steals,[])
})
test('a saved room belongs to the browser, never the nickname or invite. Lobby and multiple rooms survive',async t=>{
 const wait=freshClock(t)
 const host=await api(0,'create',{name:'Rocket',dog:3});code=host.code
 await api(0,'revive')
 await api(0,'bot')
 const member=await api(1,'join',{name:'Map'})
 assert.deepEqual(await saved(2),[])
 await api(2,'rejoin',{name:'Rocket'},403)
 const before=state()
 const [room]=await saved(1)
 assert.deepEqual(Object.keys(room).sort(),['code','dog','name','pausedAt','phase','round','total','turn'])
 assert.equal(room.code,code)
 assert.equal(room.name,'Map')
 assert.deepEqual(state(),before)
 await api(1,'leave')
 assert.deepEqual(await saved(1),[])
 await api(1,'rejoin',{},403)
 await api(0,'save')
 wait(2*day)
 const other=await api(0,'create',{name:'New'})
 assert.deepEqual((await saved(0)).map(s=>s.code),[other.code,code])
 const r=await api(0,'rejoin')
 assert.equal(r.host,host.me)
 assert.equal(r.revive,false)
 assert.equal(r.players.length,2)
 assert(!r.players.some(p=>p.id===member.me))
})
test('host saves a live match for 29 days, freezes every seat and restores the exact hand, deck, debt and turn',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 const friend=await api(1,'join',{name:'Friend'})
 const game=await api(0,'start')
 const theirs=await api(1,'view')
 const before=state()
 wait(4000)
 await api(1,'pause',{step:game.step},400)
 const pause=await api(0,'pause',{step:game.step})
 assert.equal(pause.pausedAt,Date.now())
 assert(pause.legal.every(x=>!x))
 await api(0,'draw',{step:pause.step},400)
 await api(1,'resume',{step:pause.step},400)
 await api(1,'leave',{},400)
 await api(2,'rejoin',{},403)
 await api(2,'join',{name:'Other'},400)
 wait(29*day)
 const frozen=state()
 assert.equal((await saved(0))[0].pausedAt,pause.pausedAt)
 assert.equal((await api(1,'view')).pausedAt,pause.pausedAt)
 assert.deepEqual(state(),frozen)
 const guest=await api(1,'rejoin')
 assert.equal(guest.me,friend.me)
 assert.deepEqual(guest.hand,theirs.hand)
 const back=await api(0,'rejoin')
 assert.equal(back.me,game.me)
 assert.deepEqual(back.hand,game.hand)
 const r=await api(0,'resume',{step:back.step})
 assert.equal(r.pausedAt,undefined)
 assert.equal(Date.now()-r.time,4000)
 assert.deepEqual(state(),{...before,step:before.step+2,time:before.time+29*day})
 assert.equal((await api(0,'stats')).games,0)
 await api(0,'resume',{step:back.step},400)
 await api(0,'draw',{step:r.step})
 assert.equal(state().players[0].draws,1)
})
test('closing all tabs suspends the turn, but a connected table still enforces timeouts',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 const g=await api(0,'start')
 wait(2*day)
 const r=await api(0,'rejoin')
 assert.equal(r.turn,g.turn)
 assert.equal(r.time,Date.now())
 assert.deepEqual(r.hand,g.hand)
 for(let i=0;i<24;i++){
  wait(5000)
  await api(1,'view')
 }
 assert.equal(state().players[0].draws,1)
})
test('leaving with a bot keeps the correct hand and transfers host. Last human leaving saves instead',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 const friend=await api(1,'join',{name:'Friend'})
 const hand=(await api(0,'start')).hand
 await api(0,'leave')
 assert.equal((await saved(0))[0].code,code)
 await api(0,'view',{},403)
 const table=await api(1,'view')
 assert.equal(table.host,friend.me)
 assert(table.players[0].away)
 await api(1,'leave')
 wait(3*day)
 const back=await api(0,'rejoin')
 assert.deepEqual(back.hand,hand)
 assert(!back.players[0].away)
 assert.equal(back.players.length,2)
 assert(back.pausedAt)
 assert.equal(back.host,friend.me)
 await api(1,'resume',{step:back.step})
})
test('room retention uses last activity and expires after 30 days, without extending it by listing',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 wait(29*day)
 assert.equal((await saved(0)).length,1)
 wait(day)
 assert.deepEqual(await saved(0),[])
 await api(0,'rejoin',{},404)
 await api(1,'create',{name:'New'})
 assert.equal(sqlite.prepare('SELECT code FROM rooms WHERE code=?').get(code),undefined)
})

test('Shuffle NOW takes the open gap ahead of a due bot with no change to bot cadence',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 const game=await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'now'},{k:'skip'}] // An existing save from before card IDs.
 r.players[1].hand=[]
 r.active=r.players[1].id
 r.deck=['see','skip','attack']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const before=await api(0,'rejoin')
 const cardId=before.hand[0].id
 assert(cardId)
 assert.equal((await api(0,'view')).hand[0].id,cardId)
 wait(botPaces[0].move+1)
 const result=await api(0,'shuffleNow',{match:game.match,cardId,step:game.step-1})
 assert.equal(result.active,r.active)
 assert.equal(result.players[1].draws,0)
 assert.equal(result.top,'now')
 assert.equal(result.hand.length,1)
 assert.equal(result.hand[0].id,before.hand[1].id)
 assert.equal(result.log[0].text,'The draw pile was shuffled.')
 wait(botPaces[0].move-1);assert.equal((await api(0,'view')).players[1].draws,0)
 wait(1);assert.equal((await api(0,'view')).players[1].draws,1)
})
test('A shuffle survives several bot updates, save and resume, without restarting a choice or exposing it',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 await api(0,'bot')
 await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'now',id:'my-card'}]
 r.players[1].hand=[{k:'see',id:'friends-card'}]
 r.players[2].hand=[]
 r.active=r.players[2].id
 r.deck=['dog4','skip','bottom','dig']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const before=await api(0,'view')
 wait(botPaces[0].move+1)
 const after=await api(0,'view')
 assert.equal(after.active,before.me)
 const turn=await api(0,'draw',{step:after.step})
 const decision=await api(1,'play',{step:turn.step,slots:[0]})
 assert.equal(decision.prompt.kind,'peek')
 wait(400)
 const request={match:before.match,cardId:before.hand[0].id,step:before.step}
 const queued=await api(0,'shuffleNow',request)
 assert.equal(queued.queuedShuffle,request.cardId)
 assert.equal(queued.step,decision.step)
 assert.equal(queued.time,decision.time)
 assert.equal((await api(0,'view',{step:queued.step})).queuedShuffle,request.cardId)
 assert.equal((await api(1,'view',{step:queued.step})).same,true)
 assert.deepEqual((await api(1,'view')).prompt,decision.prompt)
 const pause=await api(0,'pause',{step:queued.step})
 await api(0,'shuffleNow',request,400)
 wait(day)
 const back=await api(0,'resume',{step:pause.step})
 assert.equal(back.queuedShuffle,request.cardId)
 await api(1,'choose',{step:back.step,v:'ok'})
 const final=await api(0,'view')
 assert.equal(final.queuedShuffle,undefined)
 assert.equal(final.top,'now')
 assert.equal(final.players[0].played,1)
 assert.equal(final.hand[0].k,'skip')
})
test('A simultaneous bot poll and delayed Play Shuffle NOW cannot drop or duplicate the card',async t=>{
 const wait=freshClock(t)
 const write=db.batch
 let interleave
 // Control which write wins on the same room stamp. Starting two requests
 // in order cannot guarantee the order in which guest hashing completes.
 t.mock.method(db,'batch',async ops=>{
  const first=interleave
  interleave=undefined
  if(first)await first()
  return write(ops)
 })
 for(const botFirst of [true,false]){
  code=(await api(0,'create',{name:'Host'})).code
  await api(1,'join',{name:'Friend'})
  await api(0,'bot')
  await api(0,'start')
  const r=state()
  r.players[0].hand=[{k:'now',id:'shuffle'}]
  r.players[1].hand=[]
  r.players[2].hand=[]
  r.active=r.players[2].id
  r.deck=['dog5','dog7','skip']
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
  wait(botPaces[0].move+1)
  const poll=()=>api(1,'view',{step:r.step})
  const play=()=>api(0,'shuffleNow',{match:r.match,cardId:'shuffle',step:r.step})
  interleave=botFirst?poll:play
  if(botFirst)await play()
  else await poll()
  const result=state()
  assert.deepEqual(result.discard,['now'])
  assert.equal(result.players[0].played,1)
  assert.equal(result.players[0].hand.length,0)
  assert.equal(result.players[2].draws,Number(botFirst))
 }
})

test('A saved Raising Heck choice stays private and a simultaneous submission transfers the claimed draw once',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 await api(2,'join',{name:'Observer'})
 await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'take',id:'mine'},{k:'skip',id:'skip'}]
 r.players[1].hand=[{k:'heck',id:'theirs'}]
 r.players[2].hand=[]
 r.deck=['boom','up','dog4']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const claimed=await api(0,'play',{step:r.step,slots:[0],target:r.players[1].id})
 const skipped=await api(0,'play',{step:claimed.step,slots:[0]})
 const look=await api(1,'play',{step:skipped.step,slots:[0]})
 assert.deepEqual(look.prompt.cards,['dog4'])
 assert.equal(look.prompt.options[0].label,'Give to Host')
 assert.equal((await api(0,'view')).prompt,null)
 const paused=await api(0,'pause',{step:look.step})
 wait(2*day)
 assert.equal((await api(1,'rejoin')).prompt,null)
 const resumed=await api(0,'resume',{step:paused.step})
 assert.equal(resumed.players[1].claim.by,resumed.me)
 assert.deepEqual((await api(1,'view')).prompt.cards,['dog4'])
 assert(!JSON.stringify(await api(2,'view')).includes('dog4'))
 const status=await Promise.all([1,2].map(async()=>{
  const req=new Request('https://game.test/api/game',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'choose',token:tokens[1],code,step:resumed.step,v:'keep'})})
  return (await handle(req,db)).status
 }))
 assert.deepEqual(status.sort(),[200,400])
 const after=state()
 assert.deepEqual(after.players[0].hand.map(c=>c.k),['dog4'])
 assert.equal(after.players[1].draws,1)
 assert(!after.players[1].claim)
 assert.equal(after.active,r.players[2].id)
 assert.deepEqual(after.deck,['boom','up'])
 assert.equal(after.discard.filter(k=>k==='take').length,1)
 assert(!JSON.stringify(await api(2,'view')).includes('dog4'))
})
test('Round feedback is limited to the guest’s finished games, is replaceable and keeps other hands private',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 const game=await api(0,'start')
 const r=state()
 r.deck=['up'];r.players[0].hand=[{k:'swap',id:'test'}]
 r.study.users[r.players[0].id].held=['swap']
 r.study.users[r.players[1].id].held=['attack']
 r.players[1].hand=[{k:'attack',id:'second'}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const match=r.match,rating={card:'attack',tag:'strong'}
 await api(0,'rate',{match,rating},400)
 wait(2100)
 const end=await api(0,'draw',{step:game.step})
 assert.equal(end.phase,'end')
 assert(!end.study&&!end.known)
 await api(2,'rate',{match,rating},400)
 await api(0,'rate',{match,rating:{card:'haunt',tag:'strong'}},400)
 await api(0,'rate',{match,rating:{card:'attack',tag:'custom'}},400)
 const [mine]=(await api(0,'rate',{match,rating})).recent
 assert.deepEqual(mine.mine,rating)
 assert.equal(mine.people,2)
 assert.equal(mine.ms,2100)
 assert.deepEqual(mine.held,['swap'])
 assert.equal(mine.waits.count,0)
 const [theirs]=(await api(1,'stats')).recent
 assert(!theirs.mine);assert.deepEqual(theirs.ratings,[rating]);assert.deepEqual(theirs.held,['attack'])
 const updated={card:'skip',tag:'frustrating'}
 assert.deepEqual((await api(0,'rate',{match,rating:updated})).recent[0].ratings,[updated])
 assert.deepEqual((await api(0,'rate',{match,rating:null})).recent[0].ratings,[])
 assert.deepEqual((await api(2,'stats')).recent,[])
 assert.equal((await api(0,'stats')).games,1)
})
test('A saved round dealt before reporting still resumes and scores without inventing playtest data',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 const game=await api(0,'start'),r=state()
 delete r.study;r.deck=['up']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const end=await api(0,'draw',{step:game.step})
 assert.equal(end.phase,'end')
 const stats=await api(0,'stats')
 assert.equal(stats.games,1);assert.deepEqual(stats.recent,[])
 assert.equal(stats.history[0].finished,Date.now());assert(stats.history[0].summaryOnly)
})
test('Thirty solo games never displace friends from the multiplayer playtest sample',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Tester'})).code
 const guest=state().players[0].guest
 const add=sqlite.prepare('INSERT INTO results (guest,match,win,score,draws,blasts,tricks,review,finished) VALUES(?,?,0,0,0,0,0,?,?)')
 for(let i=0;i<65;i++)add.run(guest,crypto.randomUUID(),JSON.stringify({people:i<32?2:1}),i)
 const {recent:games,history}=await api(0,'stats')
 assert.equal(history.length,65)
 assert.equal(history.filter(g=>g.people>1).length,32)
 const oldest=history.at(-1)
 assert.equal((await api(0,'report',{match:oldest.match})).finished,0)
 await api(1,'report',{match:oldest.match},400)
 assert.equal(games.length,60)
 assert.equal(games.filter(g=>g.people===1).length,30)
 assert.equal(games.at(-1).finished,2)
 assert.equal(games[0].finished,64)
})
test('A saved curse never discloses a held card or takes a client-selected slot after rejoining',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 await api(0,'curse')
 const v=await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'curse',id:'curse-card'}]
 r.players[1].hand=[{k:'now',id:'hidden-item'}]
 r.deck=['dog6','boom']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const used=await api(0,'play',{step:v.step,slots:[0],target:r.players[1].id})
 assert(used.players[1].cursed)
 const paused=await api(0,'pause',{step:used.step})
 wait(day)
 const rejoined=await api(1,'rejoin')
 assert(rejoined.players[1].cursed)
 assert.deepEqual(rejoined.hand,[])
 assert(!JSON.stringify(rejoined).includes('hidden-item'))
 const resume=await api(0,'resume',{step:paused.step})
 await api(1,'shuffleNow',{match:v.match,cardId:'hidden-item'},400)
 await api(1,'play',{step:resume.step,slots:[0]},400)
 const flipped=await api(1,'blind',{step:resume.step})
 assert(flipped.players[1].cursed)
 assert.equal(flipped.top,'now')
 assert.equal(flipped.players[1].count,0)
})

test('Manual hand order persists privately and a two-card steal locks the chosen positions, even during a later drag',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Taker'})).code
 const from=(await api(1,'join',{name:'Target'})).me
 await api(2,'join',{name:'Observer'})
 const game=await api(0,'start'),r=state()
 r.players[0].hand=['dog4','dog4','dog5','dog5'].map(k=>({k,id:crypto.randomUUID()}))
 r.players[1].hand=['zombie','skip','skip','god'].map(k=>({k,id:crypto.randomUUID()}))
 r.players[2].hand=[]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const target=await api(1,'view')
 const [save,a,b,god]=target.hand.map(c=>c.id)
 const layout=[b,god,save,a]
 const req={layout,match:game.match}
 await api(1,'arrange',{...req,layout:[a,a,b,god]},400)
 await api(1,'arrange',{...req,match:'old'},400)
 await api(0,'arrange',req,400)
 const moved=await api(1,'arrange',req)
 assert.equal(moved.step,game.step)
 assert.equal(moved.time,game.time)
 assert.deepEqual((await api(1,'rejoin')).layout,layout)
 assert.deepEqual(moved.hand,target.hand)
 const pick=await api(0,'play',{step:game.step,slots:[0,1],target:from})
 assert.deepEqual(pick.prompt.options.map(o=>o.label),['Card 1','God Dog','Card 3','Card 4'])
 assert.deepEqual(pick.prompt.options.map(o=>o.v),['0','1','2','3'])
 for(const v of [pick,await api(2,'view')])for(const id of layout)assert(!JSON.stringify(v).includes(id))
 await api(1,'arrange',{...req,layout:[a,b,god,save]})
 assert.deepEqual((await api(0,'view')).prompt,pick.prompt)
 const taken=await api(0,'choose',{step:pick.step,v:'2'})
 assert.equal(taken.hand.at(-1).k,'zombie')
 assert.notEqual(taken.hand.at(-1).id,save)
 const second=await api(0,'play',{step:taken.step,slots:[0,1],target:from})
 assert.deepEqual(second.prompt.options.map(o=>o.label),['Card 1','Card 2','God Dog'])
 await api(0,'choose',{step:second.step,v:'1'})
 assert.deepEqual((await api(1,'view')).hand.map(c=>c.id),[a,god])
})
test('Shuffle NOW and an active Alter NOW commit exactly once in either database write order',async t=>{
 freshClock(t)
 const write=db.batch
 let interrupt
 t.mock.method(db,'batch',async ops=>{
  const run=interrupt
  interrupt=undefined
  if(run)await run()
  return write(ops)
 })
 for(const shuffleFirst of [true,false]){
  code=(await api(0,'create',{name:'Active'})).code
  await api(1,'join',{name:'Planner'})
  await api(2,'join',{name:'Mixer'})
  const {match}=await api(0,'start'),r=state()
  r.players[0].hand=[]
  r.players[1].hand=[{k:'alterNow',id:'plan'}]
  r.players[2].hand=[{k:'now',id:'mix'}]
  r.deck=['dog5','skip','boom','attack','see']
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
  const decision=await api(1,'alterNow',{cardId:'plan',match})
  const {step}=decision
  assert.equal(decision.prompt.kind,'order')
  assert.equal((await api(2,'view')).prompt,null)
  const confirm=()=>api(1,'choose',{step,order:[2,0,1]})
  const shuffle=async()=>{
   const v=await api(2,'shuffleNow',{match,cardId:'mix',step})
   if(v.queuedShuffle){
    assert.deepEqual((await api(1,'view')).prompt,decision.prompt)
    assert.deepEqual(state().deck,r.deck)
    assert.equal(v.step,step)
   }
  }
  interrupt=shuffleFirst?shuffle:confirm
  await (shuffleFirst?confirm:shuffle)()
  const final=state()
  assert.deepEqual(final.discard,['alterNow','now'])
  assert.deepEqual([...final.deck].sort(),[...r.deck].sort())
  assert.equal(final.queue.length,0)
  assert.equal(final.shuffles.length,0)
  assert.equal(final.active,r.active)
  assert.equal(final.cues.filter(c=>c.kind==='shuffle').length,1)
  assert(final.log.findIndex(l=>l.text.includes('was shuffled'))<final.log.findIndex(l=>l.text.includes('returned the cards')))
  await api(1,'choose',{step,order:[0,1,2]},400)
  assert.deepEqual(state().deck,final.deck)
 }
})
test('A real off-turn Feed NOW reaches the chosen dead seat before a due bot can move',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 const target=(await api(1,'join',{name:'Friend'})).me
 await api(0,'bot')
 const game=await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'feed',id:'give'}]
 r.players[1].hand=[]
 r.players[1].dead=true
 r.players[2].hand=[{k:'dog5'}]
 r.active=r.players[2].id
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 wait(botPaces[0].move+1)
 const result=await api(0,'feedNow',{step:game.step-1,match:game.match,cardId:'give',target})
 assert.equal(result.top,'feed')
 assert.equal(result.hand.length,0)
 assert.equal(result.active,r.active)
 assert.equal(result.players[2].draws,0)
 wait(botPaces[0].move+1)
 const friend=await api(1,'view')
 assert.equal(friend.hand[0].k,'dog5')
 assert.equal(friend.active,r.active)
 assert.equal(friend.turn,game.turn)
})

test('Solo bot tables expire after a grace period, while active, saved and paused tables survive',async t=>{
 const wait=freshClock(t)
 for(const playing of [false,true]){
  code=(await api(0,'create',{name:'Host'})).code
  await api(0,'bot')
  if(playing)await api(0,'start')
  wait(45000)
  await api(0,'view')
  wait(30000)
  assert.equal((await saved(0)).length,1)
  wait(30000)
  if(playing)await api(0,'rejoin',{},404)
  assert.deepEqual(await saved(0),[])
  assert(!sqlite.prepare('SELECT 1 FROM rooms WHERE code=?').get(code))
 }
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 await api(0,'save')
 wait(day)
 await api(0,'rejoin')
 const start=await api(0,'start')
 await api(0,'pause',{step:start.step})
 wait(day)
 assert.equal((await saved(0))[0].code,code)
 await api(1,'forget',{},403)
 await api(0,'forget')
 await api(0,'view',{},404)
})
test('A former lobby member gets an invite, removal clears it and leaves other humans alone',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Two'})
 await api(2,'join',{name:'Three'})
 await api(1,'leave')
 wait(day)
 const [invite]=(await api(1,'saved')).invites
 assert.equal(invite.code,code)
 assert.equal(invite.name,'Two')
 assert.equal((await api(3,'saved')).invites.length,0)
 assert(!('invites' in await api(0,'view')))
 await api(1,'join',{name:invite.name,dog:invite.dog})
 assert.deepEqual((await api(1,'saved')).invites,[])
 await api(1,'leave')
 await api(1,'forget')
 assert.deepEqual((await api(1,'saved')).invites,[])
 await api(0,'forget')
 assert.deepEqual(await saved(0),[])
 const r=await api(2,'view')
 assert.equal(r.me,r.host)
 assert.equal(r.players.length,1)
})
test('Default pups are unique during concurrent joins and old duplicates are repaired',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await Promise.all([1,2,3].map(i=>api(i,'join',{dog:0,name:'Human'+i})))
 for(let i=4;i<10;i++)await api(0,'bot')
 const r=state()
 assert.equal(new Set(r.players.map(p=>p.dog)).size,10)
 assert.equal((await api(1,'pups')).taken.length,9)
 r.players[2].dog=0
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const fixed=await api(0,'view',{step:r.step})
 assert.equal(new Set(fixed.players.map(p=>p.dog)).size,10)
 assert.equal(fixed.players[0].dog,0)
 assert.equal((await api(2,'rejoin')).players[2].dog,fixed.players[2].dog)
})
test('Six morning rounds count once each for every human, even offline and after removing the room',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 const finishes=[]
 wait(Date.parse('2026-12-18T07:00:00-05:00')-Date.now())
 for(const minute of [11,24,33,40,46,60]){
  await api(0,'start')
  const r=state()
  r.deck=['up']
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
  wait(Date.parse('2026-12-18T07:00:00-05:00')+minute*60000-Date.now())
  await api(0,'rejoin')
  const result=await api(0,'draw',{step:state().step})
  assert.equal(result.phase,'end')
  finishes.unshift(Date.now())
  await api(0,'view')
  await api(0,'lobby')
 }
 await api(0,'forget')
 await api(1,'forget')
 wait(31*day)
 for(const i of [0,1]){
  const stats=await api(i,'stats')
  assert.equal(stats.games,6)
  assert.deepEqual(stats.history.filter(g=>g.people>1).map(g=>g.finished),finishes)
  assert.equal(new Set(stats.history.map(g=>g.match)).size,6)
 }
})

test('Speed taps are shared across polls, cannot skip a human and do not restart the Nope window',async t=>{
 const wait=freshClock(t)
 const lobby=await api(0,'create',{name:'Host'})
 code=lobby.code
 assert.equal(lobby.meter,false)
 await api(1,'join',{name:'Guest'})
 await api(0,'bot');await api(0,'bot')
 const game=await api(0,'start')
 const change={match:game.match,v:'0'}
 await api(1,'botSpeed',change,400)
 const r=state()
 r.players[0].dead=r.players[1].dead=true
 r.active=r.players[2].id
 r.players[0].hand=[{k:'nope',id:'defend'}]
 r.players[1].hand=r.players[2].hand=r.players[3].hand=[]
 r.queue=[{type:'block',who:r.active,to:r.active,k:'skip',seq:['skip'],until:Date.now()+10000,pass:[],eligible:[r.players[0].id]}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 await api(1,'botSpeed',change,400)
 const before=await api(0,'view')
 wait(300)
 const fast=await api(0,'botSpeed',change)
 assert.equal(fast.botTier,1)
 assert.equal(fast.step,before.step)
 assert.equal(fast.time,before.time)
 assert.equal(fast.prompt.until,before.prompt.until)
 const guest=await api(1,'view',{step:before.step})
 assert.equal(guest.botTier,1)
 assert.equal(guest.prompt,null)
 assert.equal((await api(0,'botSpeed',change)).step,fast.step)
 for(const v of ['1','2'])await api(0,'botSpeed',{...change,v})
 wait(600)
 assert.equal((await api(0,'view')).prompt.until,before.prompt.until)
})
