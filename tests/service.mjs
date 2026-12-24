import {schema,database,adapter} from './service-fixture.mjs'
import {botPaces,presenceGraceMs} from '../game/model.ts'
import {dispatch,failure,identity,readPreferences} from '../game/service.ts'
import {permitted,slowDown} from '../game/limits.ts'
import {directorySeats} from '../game/lifecycle.ts'
import {savedRoom} from '../game/profile.ts'
import {readCommand,Oversize} from '../game/protocol.ts'
import {check,Invalid,roomCode} from '../game/engine.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
// These tiny, scripted deals replace the real deal and predate stored counts.
// They still run the complete inventory comparison on every transition.
function shortDeal(r){
 delete r.supply
 return JSON.stringify(r)
}
function finishRound(r,winner){
 Object.assign(r,{phase:'end',winner,active:'',debt:0})
 for(const p of r.players)if(p.id!==winner){p.dead=true;p.cause='devil'}
}
let sqlite=database()
const db=adapter(()=>sqlite)
// Drive the service with the test clock, including expiry and seat publication
// that the Worker normally runs in separate Durable Objects.
async function handle(request,db){
 try{
  check(request.headers.get('content-type')==='application/json','JSON required.')
  const c=await readCommand(request)
  const guest=await identity(c)
  const now=Date.now()
  if(!['view','spectate'].includes(c.action)&&
    !await permitted(db,c.action,guest,request.headers.get('CF-Connecting-IP'),now))return slowDown()
  if(!c.prefs&&['create','join','rejoin'].includes(c.action))c.prefs=(await readPreferences(db,guest))?.reactions
  if(c.action==='saved'){
   sqlite.prepare('DELETE FROM rooms WHERE expires_at<=?').run(now)
   const rooms=[]
   for(const row of sqlite.prepare('SELECT * FROM rooms ORDER BY touched DESC').all()){
    const seat=directorySeats(row).find(s=>s.guest===guest)
    if(!seat)continue
    const summary=savedRoom(seat.summary)
    assert(summary)
    rooms.push({...summary,sleeping:summary.sleeping||now-row.touched>=presenceGraceMs})
   }
   return Response.json({rooms,invites:[]})
  }
  return await dispatch(db,c,guest,now,c.action==='create'?roomCode():c.code)
 }catch(error){return failure(error)}
}
const tokens=Array.from({length:11},()=>crypto.randomUUID())
let code
async function api(i,action,body={},status=200){
 const request=new Request('https://game.test/api/game',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code:action==='create'?undefined:code,token:tokens[i],...body})})
 const res=await handle(request,db),data=await res.json()
 assert.equal(res.status,status,JSON.stringify(data?.error));return data
}
test('ten distinct guests join, reject intruders, play a complete game and save per-guest results once',async()=>{
 let r=await api(0,'create',{name:'Host'});code=r.code
 for(let j=1;j<10;j++)r=await api(j,'join',{name:'Guest'+j,dog:j%9})
 assert.equal(r.players.length,10)
 assert.equal(new Set(r.players.map(p=>p.dog)).size,10)
 await api(10,'view',{},403);await api(10,'join',{name:'Extra'},400)
 await api(1,'start',{},400);await api(1,'pack',{pack:'good'},400)
 const on=await api(0,'extraPuppies',{step:r.step,v:'on'})
 const preview=await api(0,'extraPuppies',{step:on.step,target:'flip4',v:'off'})
 r=await api(0,'start')
 assert.deepEqual(r.extraPuppies,preview.extraPuppies)
 await api(0,'extraPuppies',{step:r.step,v:'off'},400)
 assert.equal(r.hand.length,8)
 // Flip 4 is off, so only Reverse 2x offsets base cards (three Attacks).
 assert.equal(r.pile,115+2+1+2+2+2+3-3)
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
 await api(0,'extraPuppies',{step:r.step,v:'off'},400)
 const again=await api(0,'lobby');assert.equal(again.phase,'lobby')
 assert.deepEqual(again.extraPuppies,preview.extraPuppies)
 assert.equal((await api(0,'start')).round,2)
 assert.equal((await api(0,'stats')).games,1)
})

const hour=3600000,day=24*hour
function freshClock(t){
 sqlite.exec('DELETE FROM game_limits; DELETE FROM rooms; DELETE FROM results; DELETE FROM player_profiles')
 let now=1_800_000_000_000
 t.mock.method(Date,'now',()=>now)
 return ms=>{now+=ms}
}
const saved=async i=>(await api(i,'saved')).rooms
const state=()=>JSON.parse(sqlite.prepare('SELECT data FROM rooms WHERE code=?').get(code).data)
test('An enhanced six-card order and transferred Defuse stay private across saved-room requests',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Rival'})
 const lobby=await api(2,'join',{name:'Observer'})
 await api(0,'extraPuppies',{step:lobby.step,v:'on'})
 const start=await api(0,'start'),r=state()
 const hand=(...keys)=>keys.map(k=>({k,id:crypto.randomUUID()}))
 r.players[0].hand=hand('alter5','plusPlus','zombie')
 r.players[1].hand=hand('takeOver')
 r.players[2].hand=hand('dog4','twins') // Keep the deal's physical Twins through recovery.
 r.deck=['boom','dog4','dog5','see','skip','attack']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const order=await api(0,'play',{step:start.step,slots:[0,1]})
 assert.deepEqual(order.prompt.cards,r.deck)
 assert.equal((await api(2,'view')).prompt,null)
 const done=await api(0,'choose',{step:order.step,order:[0,5,4,3,2,1]})
 const danger=await api(0,'draw',{step:done.step})
 const save=await api(0,'choose',{step:danger.step,v:'0-zombie'})
 assert.equal(save.prompt,null)
 const claim=await api(1,'view')
 assert.equal(claim.prompt.kind,'claim')
 const take={step:claim.step,v:'takeOver',window:claim.prompt.until}
 const placed=await api(1,'choose',take)
 assert.equal(placed.prompt.kind,'insert')
 await api(1,'choose',take,400)
 const paused=await api(0,'pause',{step:placed.step})
 await api(1,'rejoin')
 const resumed=await api(0,'resume',{step:paused.step})
 assert.equal(resumed.prompt,null)
 const insert=await api(1,'view')
 assert.equal(insert.prompt.kind,'insert')
 const confirm={step:insert.step,v:'2'}
 await api(0,'choose',confirm,400)
 const result=await api(1,'choose',confirm)
 await api(1,'choose',confirm,400)
 assert.deepEqual(state().deck,['attack','skip','boom','see','dog5','dog4'])
 assert(result.log.some(x=>x.placement?.slot===3))
 for(const i of [0,2])assert(!(await api(i,'view')).log.some(x=>x.placement))
})
test('Combo results are private across polls, large hands, missed requests and rejoining a saved game',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Taker'})).code
 const from=(await api(1,'join',{name:'Target'})).me
 await api(2,'join',{name:'Observer'})
 assert.equal((await api(0,'view')).combos,false)
 assert.equal((await api(0,'combos')).combos,true)
 const start=await api(0,'start'),r=state()
 const many=Array(24).fill('skip')
 const hand=(...keys)=>keys.map(k=>({k,id:crypto.randomUUID()}))
 r.players[0].hand=hand('dog4','dog4','dog5','dog5','clone','dog6','dog6','dog6',...many)
 r.players[1].hand=hand(...many,'alterNow','zombie')
 r.players[2].hand=hand('skip')
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
 finished.log=[];finishRound(finished,start.me)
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
 assert.deepEqual(Object.keys(room).sort(),['code','dog','leaseEpoch','name','phase','round','sleeping','total','turn'])
 assert.equal(room.code,code)
 assert.equal(room.name,'Map')
 assert.deepEqual(state(),before)
 await api(1,'leave')
 assert.deepEqual(await saved(1),[])
 await api(1,'rejoin',{},410)
 await api(0,'save')
 wait(hour)
 const other=await api(0,'create',{name:'New'})
 assert.deepEqual((await saved(0)).map(s=>s.code),[other.code,code])
 const r=await api(0,'rejoin')
 assert.equal(r.host,host.me)
 assert.equal(r.revive,false)
 assert.equal(r.players.length,2)
 assert(!r.players.some(p=>p.id===member.me))
})
test('host saves a live match for 23 hours, freezes every seat and restores the exact hand, deck, debt and turn',async t=>{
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
 await api(2,'leave',{},403)
 await api(2,'rejoin',{},403)
 await api(2,'join',{name:'Other'},400)
 wait(23*hour)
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
 assert.deepEqual(state(),{...before,step:before.step+2,time:before.time+23*hour})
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
 wait(12*hour)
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
test('A manual departure hands the seat to a bot and preserves the other human’s save and host rights',async t=>{
 const wait=freshClock(t)
 for(const action of ['leave','forget'])for(const paused of [true,false]){
  code=(await api(0,'create',{name:'Host'})).code
  const friend=await api(1,'join',{name:'Friend'})
  const game=await api(0,'start')
  const before=state()
  if(paused)await api(0,'pause',{step:game.step})
  await api(0,action)
  assert.deepEqual(await saved(0),[])
  await api(0,'view',{},403)
  await api(0,'rejoin',{},410)
  await api(0,'join',{name:'Host'},400)
  await api(0,'rejoin',{},410)
  const table=await api(1,'view')
  assert.equal(table.host,friend.me)
  assert(table.players[0].bot)
  assert.equal(table.players[0].id,game.me)
  assert.notEqual(state().players[0].guest,before.players[0].guest)
  assert.deepEqual(state().players[0].hand,before.players[0].hand)
  assert.deepEqual(state().deck,before.deck)
  wait(12*hour)
  assert.equal((await saved(1))[0].code,code)
  const back=await api(1,'rejoin')
  assert.equal(back.host,friend.me)
  if(paused)await api(1,'resume',{step:back.step})
  wait(botPaces[0].move+1)
  assert((await api(1,'view')).step>back.step)
  await api(1,'forget')
  await api(1,'rejoin',{},404)
  assert.equal(sqlite.prepare('SELECT count(*) n FROM room_dismissals WHERE code=?').get(code).n,0)
 }
})
test('lobby retention uses last activity and expires after two hours, without extending it by listing',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 wait(hour)
 assert.equal((await saved(0)).length,1)
 wait(hour)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
 wait(hour)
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
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const claimed=await api(0,'play',{step:r.step,slots:[0],target:r.players[1].id})
 const skipped=await api(0,'play',{step:claimed.step,slots:[0]})
 const look=await api(1,'play',{step:skipped.step,slots:[0]})
 assert.deepEqual(look.prompt.cards,['dog4'])
 assert.equal(look.prompt.options[0].label,'Give to Host')
 assert.equal((await api(0,'view')).prompt,null)
 const paused=await api(0,'pause',{step:look.step})
 wait(12*hour)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const match=r.match,rating={card:'attack',tag:'strong'}
 await api(0,'rate',{match,rating},400)
 wait(2100)
 // A client cannot supply the outcome or replace the forced implosion.
 const end=await api(0,'draw',{step:game.step,winner:game.me,win:1,score:99,draws:99,deck:['skip']})
 assert.equal(end.phase,'end')
 assert.equal(end.winner,game.players[1].id)
 const stats=await api(0,'stats')
 assert.deepEqual([stats.games,stats.wins,stats.saves,stats.draws],[1,0,0,1])
 assert.equal((await api(1,'stats')).wins,1)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const end=await api(0,'draw',{step:game.step})
 assert.equal(end.phase,'end')
 const stats=await api(0,'stats')
 assert.equal(stats.games,1);assert.deepEqual(stats.recent,[])
 assert.equal(stats.history[0].finished,Date.now());assert(stats.history[0].summaryOnly)
})
const reviewFor=people=>({people,size:3,revive:true,quick:false,ms:123,turns:4,peak:2,
 waits:{count:0,revived:0,ms:0,longest:0,turns:0,active:0,plays:0},held:['attack'],played:[],pool:['attack','skip']})
test('Malformed reports and individual votes do not hide valid stats, expose saved fields or change totals',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Tester'})).code
 const guest=state().players[0].guest,match=crypto.randomUUID()
 const add=sqlite.prepare('INSERT INTO results (guest,match,win,score,draws,blasts,tricks,review,feedback,finished) VALUES(?,?,0,1,2,0,0,?,?,?)')
 const valid=reviewFor(2),vote={card:'attack',tag:'strong'}
 add.run(guest,match,JSON.stringify({...valid,privateField:'hidden'}),'{',10)
 add.run('friend',match,JSON.stringify(valid),JSON.stringify({...vote,guest:'hidden'}),11)
 add.run('broken',match,JSON.stringify(valid),'null',12)
 add.run('bad-tag',match,JSON.stringify(valid),JSON.stringify({card:'attack',tag:'constructor'}),13)
 const broken=['{','null','[]',JSON.stringify({...valid,schemaVersion:9}),JSON.stringify({...valid,people:-2}),
  JSON.stringify({...valid,waits:null}),JSON.stringify({...valid,held:['constructor']})]
 const badMatch=crypto.randomUUID()
 broken.forEach((raw,i)=>add.run(guest,i?crypto.randomUUID():badMatch,raw,null,20+i))
 const stats=await api(0,'stats')
 assert.equal(stats.games,broken.length+1)
 assert.equal(stats.draws,stats.games*2)
 assert.deepEqual(stats.recent.map(r=>r.match),[match])
 assert.deepEqual(stats.recent[0].ratings,[vote])
 assert.equal(stats.recent[0].mine,undefined)
 assert(!JSON.stringify(stats).includes('hidden'))
 assert(stats.history.some(row=>row.match===match))
 assert(!stats.history.some(row=>row.match===badMatch))
 assert.deepEqual(await api(0,'report',{match}),stats.recent[0])
 await api(0,'report',{match:badMatch},400)
 await api(0,'rate',{match:badMatch,rating:vote},400)
 assert.deepEqual((await api(0,'rate',{match,rating:vote})).recent[0].mine,vote)
})
test('Thirty solo games never displace friends from the multiplayer playtest sample',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Tester'})).code
 const guest=state().players[0].guest
 const add=sqlite.prepare('INSERT INTO results (guest,match,win,score,draws,blasts,tricks,review,finished) VALUES(?,?,0,0,0,0,0,?,?)')
 for(let i=0;i<65;i++)add.run(guest,crypto.randomUUID(),JSON.stringify(reviewFor(i<32?2:1)),i)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const used=await api(0,'play',{step:v.step,slots:[0],target:r.players[1].id})
 assert(used.players[1].cursed)
 const paused=await api(0,'pause',{step:used.step})
 wait(hour)
 const rejoined=await api(1,'rejoin')
 assert(rejoined.players[1].cursed)
 assert.deepEqual(rejoined.hand,[])
 assert(!JSON.stringify(rejoined).includes('hidden-item'))
 const resume=await api(0,'resume',{step:paused.step})
 await api(1,'shuffleNow',{match:v.match,cardId:'hidden-item'},400)
 await api(1,'arrange',{match:v.match,layout:['hidden-item']},400)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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

test('Solo bot rooms obey the phase deadline measured from their latest heartbeat',async t=>{
 const wait=freshClock(t)
 for(const playing of [false,true]){
  code=(await api(0,'create',{name:'Host'})).code
  await api(0,'bot')
  if(playing)await api(0,'start')
  wait(45000)
  await api(0,'view')
  wait(30000)
  assert.equal((await saved(0)).length,1)
  wait((playing?day:2*hour)-30000)
  if(playing)await api(0,'rejoin',{},404)
  assert.deepEqual(await saved(0),[])
  assert(!sqlite.prepare('SELECT 1 FROM rooms WHERE code=?').get(code))
 }
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 await api(0,'save')
 wait(hour)
 await api(0,'rejoin')
 const start=await api(0,'start')
 await api(0,'pause',{step:start.step})
 wait(hour)
 assert.equal((await saved(0))[0].code,code)
 await api(1,'forget',{},403)
 await api(0,'forget')
 await api(0,'view',{},404)
})
test('A lobby exit never creates an invite. Only a successful explicit join clears that player’s dismissal',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Two'})
 await api(2,'join',{name:'Three'})
 await api(1,'leave')
 wait(hour)
 assert.deepEqual(await api(1,'saved'),{rooms:[],invites:[]})
 await api(1,'rejoin',{},410)
 await api(1,'forget')
 await api(1,'join',{name:'Three'},400)
 await api(1,'rejoin',{},410)
 assert.equal((await saved(2))[0].code,code)
 assert(!('invites' in await api(0,'view')))
 const joined=await api(1,'join',{name:'Two'})
 assert.equal((await api(1,'rejoin')).me,joined.me)
 assert.equal((await saved(1))[0].code,code)
 await api(1,'forget')
 await api(0,'forget')
 assert.deepEqual(await saved(0),[])
 assert.deepEqual(await saved(1),[])
 assert.equal((await saved(2))[0].code,code)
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
 wait(Date.parse('2026-12-18T07:00:00-05:00')-Date.now())
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 const finishes=[]
 for(const minute of [11,24,33,40,46,60]){
  await api(0,'start')
  const r=state()
  r.deck=['up']
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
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

test('Extra Puppies keeps host choices through saving, eligibility changes and host transfer',async t=>{
 freshClock(t)
 let r=await api(0,'create',{name:'Host'})
 code=r.code
 r=await api(1,'join',{name:'Guest'})
 assert.equal(r.extraPuppies,undefined)
 const edit=(v,target,player=0,status=200,step=r.step)=>api(player,'extraPuppies',{v,target,step},status)
 await edit('on',undefined,1,400)
 await edit('off','flip4',0,400)
 await edit('yes',undefined,0,400)
 r=await edit('on')
 assert.deepEqual(r.extraPuppies,{enabled:true,excluded:[]})
 for(const id of ['twins','god','__proto__','', 'unknown'])await edit('off',id,0,400)
 await edit('off','all',1,400)
 await edit('off','flip4',0,400,r.step-1)
 const before=r.step
 r=await edit('off','all')
 assert.equal(r.step,before+1)
 assert.equal(r.extraPuppies.excluded.length,6)
 assert(!r.extraPuppies.excluded.includes('twins'))
 r=await api(0,'bot')
 r=await edit('on','all')
 r=await edit('off','twins')
 r=await api(0,'kick',{target:r.players.find(p=>p.bot).id})
 r=await edit('off','all')
 r=await edit('on','all')
 assert.deepEqual(r.extraPuppies.excluded,['twins'])
 r=await edit('off','hipBat')
 r=await edit('off')
 await api(0,'save')
 const saved=await api(0,'rejoin')
 assert.deepEqual(saved.extraPuppies,{enabled:false,excluded:['twins','hipBat']})
 r=await api(0,'bot')
 r=await edit('on')
 assert.deepEqual(r.extraPuppies.excluded,['twins','hipBat'])
 assert.deepEqual((await api(1,'view')).extraPuppies,r.extraPuppies)
 await api(0,'leave')
 r=await api(1,'view')
 assert.equal(r.host,r.me)
 await edit('on','twins',1,400)
 r=await api(1,'bot')
 assert.deepEqual((await edit('on','twins',1)).extraPuppies.excluded,['hipBat'])
})

test('Non-team moves wake only other live leases with a version hint, never hand data or poll echoes',async t=>{
 const wait=freshClock(t),code=roomCode(),updates=[]
 const sync={publish:(update,readers)=>updates.push({update,readers})}
 const people=tokens.slice(0,3).map(token=>({token,tabId:crypto.randomUUID()}))
 const guests=await Promise.all(people.map(identity))
 async function call(i,action,fields={},status=200){
  const c={...people[i],action,code:action==='create'?undefined:code,...fields}
  const res=await dispatch(db,c,guests[i],Date.now(),code,sync)
  assert.equal(res.status,status,action)
  const view=await res.json()
  if(action==='create'||action==='join')people[i].leaseEpoch=view.leaseEpoch
  return view
 }
 function expect(view,...seats){
  assert.deepEqual(updates.splice(0),[{
   update:{match:view.match,step:view.step,base:view.version-1,version:view.version},
   readers:new Map(seats.map(i=>[guests[i],{tab:people[i].tabId,epoch:people[i].leaseEpoch}]))
  }])
 }
 await call(0,'create',{name:'Host'})
 expect(await call(1,'join',{name:'Guest'}),0)
 expect(await call(2,'join',{name:'Hidden'}),0,1)
 await call(2,'disconnect')
 await call(1,'bot',{},400)
 await call(0,'view')
 assert.deepEqual(updates,[])
 expect(await call(0,'bot'),1)
 expect(await call(0,'quick'),1)
 const game=await call(0,'start')
 expect(game,1)
 const {match,step}=game
 const fast=await call(0,'botSpeed',{match,v:'+',botTier:0,actionSeq:1})
 assert.equal(fast.step,step)
 expect(fast,1)
 await call(0,'botSpeed',{match,v:'+',botTier:0,actionSeq:1})
 await call(0,'arrange',{match,layout:[],actionSeq:2})
 await call(1,'view',{step})
 wait(2600)
 await call(1,'view')
 assert.deepEqual(updates,[])
 expect(await call(0,'draw',{match,step,actionSeq:3}),1)
})

test('A non-team poll advancing a bot cannot start another round of reads',async t=>{
 const wait=freshClock(t),tabId=crypto.randomUUID()
 const host=await api(0,'create',{name:'Host',tabId})
 code=host.code
 const lease={tabId,leaseEpoch:host.leaseEpoch}
 await api(1,'join',{name:'Guest',tabId:crypto.randomUUID()})
 const bot=(await api(0,'bot',lease)).players.find(p=>p.bot)
 await api(0,'first',{...lease,target:bot.id})
 const game=await api(0,'start',lease)
 wait(2600)
 const c={action:'view',token:tokens[0],code,...lease}
 const updates=[]
 const response=await dispatch(db,c,await identity(c),Date.now(),code,{publish:u=>updates.push(u)})
 assert.equal(response.status,200)
 assert((await response.json()).step>game.step)
 assert.deepEqual(updates,[])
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
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 await api(1,'botSpeed',change,400)
 const before=await api(0,'view')
 const pending=state()
 await api(0,'extraPuppies',{step:before.step,v:'on'},400)
 assert.deepEqual(state(),pending)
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

test('Canonical profiles, preferences, room snapshots and results remain independent across expiry and deletion',async t=>{
 const wait=freshClock(t)
 const playerId=tokens[0],credentials={playerId,token:undefined}
 const profile={playerId,nickname:'Rex 🐾',avatarId:8}
 const readProfile=()=>api(0,'profile',credentials)
 assert.equal(await readProfile(),null)
 assert.deepEqual(await api(0,'saveProfile',{...credentials,...profile,rooms:['ABCDEFG'],prefs:{}}),profile)
 assert.equal(await api(1,'profile'),null)
 await api(0,'saveProfile',{...credentials,nickname:'Wrong',avatarId:99},400)
 await api(0,'saveProfile',{...credentials,nickname:'Missing pup'},400)
 await api(0,'profile',{playerId:tokens[1]},400)
 assert.deepEqual(await api(0,'profile'),profile)
 const shared=await api(0,'create',{name:'Old room name',dog:1})
 code=shared.code
 await api(1,'join',{name:'Friend'})
 const guest=state().players[0].guest
 assert.notEqual(guest,playerId)
 sqlite.prepare('INSERT INTO results (guest,match,win,score,draws,blasts,tricks) VALUES(?,?,1,2,3,4,5)').run(guest,crypto.randomUUID())
 const stats=await api(0,'stats',credentials)
 const game=await api(0,'start')
 const before=state()
 const updated={...profile,nickname:'Scout',avatarId:11}
 await api(0,'saveProfile',{...credentials,...updated})
 assert.deepEqual(state(),before)
 const prefs={rules:{attack:'never'},delay:10}
 const changed=await api(0,'preferences',{...credentials,prefs,nickname:'Wrong',avatarId:0,name:'Wrong',dog:0})
 assert.equal(changed.players[0].name,'Old room name')
 assert.equal(changed.players[0].dog,1)
 assert.deepEqual(changed.hand,game.hand)
 assert.deepEqual(state().deck,before.deck)
 assert.equal(state().players[0].prefs.rules.attack,'never')
 assert.deepEqual(await readProfile(),updated)
 await api(0,'pause',{step:changed.step})
 code=(await api(0,'create',{name:'Solo'})).code
 await api(0,'bot')
 assert.equal((await saved(0)).length,2)
 wait(2*hour)
 assert.deepEqual((await saved(0)).map(s=>s.code),[shared.code])
 assert.deepEqual(await readProfile(),updated)
 assert.deepEqual(await api(0,'stats'),stats)
 await api(0,'forget',{code:shared.code})
 assert.deepEqual(await saved(0),[])
 assert.deepEqual(await readProfile(),updated)
 wait(31*day)
 assert.deepEqual(await saved(1),[])
 assert.deepEqual(await readProfile(),updated)
 assert.equal(stats.games,1)
 assert.deepEqual(await api(0,'stats'),stats)
})

test('Stale rejoin and preference writes cannot resurrect a dismissed seat',async t=>{
 freshClock(t)
 const write=db.batch
 let interrupt
 t.mock.method(db,'batch',async ops=>{
  const first=interrupt
  interrupt=undefined
  if(first)await first()
  return write(ops)
 })
 for(const action of ['rejoin','preferences']){
  code=(await api(0,'create',{name:'Host'})).code
  await api(1,'join',{name:'Friend'})
  interrupt=()=>api(1,'leave')
  await api(1,action,{prefs:{rules:{attack:'always'},delay:5}},action==='rejoin'?410:403)
  assert.equal(state().players.length,1)
  assert.deepEqual(await saved(1),[])
  assert.equal(sqlite.prepare('SELECT count(*) n FROM room_dismissals WHERE code=?').get(code).n,1)
 }
})

test('Room TTLs cover solo and shared tables, exact UTC boundaries, and heartbeat renewal',async t=>{
 const wait=freshClock(t)
 for(const play of [false,true])for(const shared of [false,true]){
  code=(await api(0,'create',{name:'Host'})).code
  if(shared)await api(1,'join',{name:'Guest'})
  await api(0,'bot')
  await api(0,'pack',{pack:'bark'})
  if(play)await api(0,'start')
  const duration=play?day:2*hour
  const before=state()
  await api(0,'disconnect')
  if(shared)assert((await api(1,'disconnect')).sleeping)
  wait(duration-1)
  assert((await saved(0)).some(s=>s.code===code&&s.sleeping))
  assert.deepEqual(state(),before)
  const back=await api(0,'view')
  assert.equal(back.code,code)
  assert.deepEqual(state().players,before.players)
  assert.deepEqual(back.packs,before.packs)
  assert.equal(back.palette,before.palette)
  wait(duration-1)
  assert((await saved(0)).some(s=>s.code===code))
  wait(1)
  if(shared)await api(1,'rejoin',{},404)
  assert(!(await saved(0)).some(s=>s.code===code))
 }
})
test('A 10 to 15 second app switch freezes bot decisions, human windows, reveal and automatic pass clocks',async t=>{
 const wait=freshClock(t)
 for(const ms of [10_000,12_000,15_000]){
  code=(await api(0,'create',{name:'Host'})).code
  await api(0,'bot')
  await api(0,'start')
  const r=state(),[host,bot]=r.players
  host.hand=[{k:'nope',id:'response'}]
  r.active=bot.id
  r.queue=[{type:'block',who:bot.id,to:bot.id,k:'skip',seq:['skip'],until:Date.now()+6000,pass:[],eligible:[host.id],auto:{[host.id]:Date.now()+5000}}]
  r.log=[{seq:1,text:'Revealed',revealUntil:Date.now()+2000}]
  sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
  if(ms!==12_000)assert((await api(0,'disconnect')).sleeping)
  wait(ms)
  assert((await saved(0)).find(s=>s.code===code).sleeping)
  const watch=await api(2,'spectate')
  assert(watch.sleeping)
  assert.deepEqual(state(),r)
  const awake=await api(0,'view',{step:r.step})
  assert.equal(awake.active,bot.id)
  assert.equal(awake.prompt.until,Date.now()+6000)
  assert.equal(awake.pending.until,Date.now()+6000)
  assert.equal(state().queue[0].auto[host.id],Date.now()+5000)
  assert.equal(awake.log[0].revealUntil,Date.now()+2000)
  assert.deepEqual(state().deck,r.deck)
  assert.deepEqual(state().players,r.players)
  assert.equal(awake.time,r.time+ms)
  await api(0,'view')
  assert.equal(state().time,r.time+ms)
 }
})
test('A token claim cancels grace once, fences simultaneous tabs and restores the same private hand',async t=>{
 const wait=freshClock(t)
 const a=crypto.randomUUID(),b=crypto.randomUUID()
 const lobby=await api(0,'create',{name:'Host',tabId:a,reclaim:true,nextClientField:true})
 code=lobby.code
 const prior={tabId:a,leaseEpoch:lobby.leaseEpoch}
 const friend=await api(1,'join',{name:'Other',tabId:b,reclaim:true})
 const other={tabId:b,leaseEpoch:friend.leaseEpoch}
 const game=await api(0,'start',prior)
 assert(lobby.resumeToken&&friend.resumeToken&&friend.resumeToken!==lobby.resumeToken)
 assert(!JSON.stringify(await saved(0)).includes(lobby.resumeToken))
 const key={reclaim:true,resumeToken:lobby.resumeToken,resumeEpoch:lobby.leaseEpoch}
 await api(0,'disconnect',{...prior,visibilitySeq:1})
 for(let i=0;i<5;i++){wait(5000);await api(1,'view',other)}
 const next={...key,tabId:crypto.randomUUID(),visibilitySeq:2}
 await api(0,'rejoin',{...next,resumeToken:friend.resumeToken},403)
 assert((await api(0,'rejoin',{tabId:next.tabId},409)).reload)
 await api(0,'rejoin',{tabId:next.tabId,reclaim:true},403)
 await api(2,'rejoin',next,403)
 assert.equal((await api(2,'pups')).seated,false)
 assert.equal((await api(0,'pups')).seated,true)
 const before=state()
 const attempt=async tabId=>handle(new Request('https://game.test/api/game',{method:'POST',
  headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'rejoin',code,playerId:tokens[0],...next,tabId})}),db)
 const ids=[next.tabId,crypto.randomUUID()]
 const race=await Promise.all(ids.map(attempt))
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
 const winner=race.findIndex(r=>r.ok),restored=await race[winner].json()
 const retry=await api(0,'rejoin',{...next,tabId:ids[winner]})
 assert.equal(retry.version,restored.version)
 assert.equal(retry.leaseEpoch,restored.leaseEpoch)
 assert.ok(restored.leaseEpoch>prior.leaseEpoch)
 assert.equal(restored.me,game.me)
 assert.equal(restored.host,game.me)
 assert.deepEqual(restored.hand,game.hand)
 assert.equal(restored.step,game.step)
 assert.deepEqual(state().deck,before.deck)
 assert(!restored.players.find(p=>p.id===game.me).bot)
 const row=()=>JSON.parse(sqlite.prepare('SELECT presence FROM rooms WHERE code=?').get(code).presence)
 assert.equal(row().absent,undefined)
 assert.equal(row().seats[game.me].hidden,false)
 await api(0,'disconnect',{...prior,visibilitySeq:99},409)
 await api(0,'view',prior,409)
 const current={tabId:ids[winner],leaseEpoch:restored.leaseEpoch,visibilitySeq:3}
 wait(6000)
 assert.equal((await api(1,'view',other)).host,game.me)
 await api(0,'leave',current)
 assert.equal(row().seats[game.me],undefined)
 await api(0,'rejoin',{...next,resumeEpoch:current.leaseEpoch},410)
 assert(state().players.find(p=>p.id===game.me).bot)
})
test('Reclaim cancels temporary bot control, but an ended round invalidates every seat token',async t=>{
 freshClock(t)
 const host=await api(0,'create',{name:'Host'})
 code=host.code
 const tabId=crypto.randomUUID()
 const seat=await api(1,'join',{name:'Pup',tabId,reclaim:true})
 await api(0,'start')
 const r=state(),p=r.players.find(x=>x.id===seat.me)
 p.away=true
 const write=()=>sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 write()
 const claim={reclaim:true,resumeEpoch:seat.leaseEpoch,tabId:crypto.randomUUID(),resumeToken:seat.resumeToken}
 await api(1,'rejoin',{...claim,resumeToken:crypto.randomUUID()},410)
 assert(state().players.find(q=>q.id===p.id).away)
 const back=await api(1,'rejoin',claim)
 assert.equal(back.me,p.id)
 assert.deepEqual(back.hand,p.hand)
 assert(!back.players.find(q=>q.id===p.id).away)
 Object.assign(r,state());finishRound(r,host.me)
 write()
 const end=await api(1,'rejoin',{...claim,visibilitySeq:1})
 assert.equal(end.resumeToken,undefined)
 assert(!sqlite.prepare('SELECT presence FROM rooms WHERE code=?').get(code).presence.includes(seat.resumeToken))
})
test('Only the latest tab can issue moves and delayed background messages cannot put the owner to sleep',async t=>{
 freshClock(t)
 const a=crypto.randomUUID(),b=crypto.randomUUID()
 const first=await api(0,'create',{name:'Host',tabId:a})
 code=first.code
 const old={tabId:a,leaseEpoch:first.leaseEpoch}
 await api(0,'bot',old)
 const second=await api(0,'rejoin',{tabId:b,code:'  '+code.toLowerCase()+' '})
 assert.equal(second.code,code)
 assert.equal(second.me,first.me)
 assert(second.leaseEpoch>first.leaseEpoch)
 assert.equal(second.palette,first.palette)
 const before=state()
 for(const cmd of ['view','start','bot','preferences','disconnect','leave','forget']){
  assert((await api(0,cmd,old,409)).superseded)
 }
 await api(0,'start',{},409)
 assert.deepEqual(state(),before)
 const current={tabId:b,leaseEpoch:second.leaseEpoch}
 await api(0,'disconnect',{...current,visibilitySeq:1})
 await api(0,'view',{...current,visibilitySeq:2})
 assert((await api(0,'disconnect',{...current,visibilitySeq:1})).ignored)
 assert(!(await saved(0))[0].sleeping)
 const taken=await api(0,'rejoin',{tabId:a})
 assert(taken.leaseEpoch>second.leaseEpoch)
 await api(0,'start',old,409)
 await api(0,'start',{tabId:a,leaseEpoch:taken.leaseEpoch})
 assert.equal(state().round,1)
})
test('Simultaneous drops keep the crown. One connected successor takes it after continuous host grace',async t=>{
 const wait=freshClock(t)
 const host=await api(0,'create',{name:'Host'})
 code=host.code
 const two=await api(1,'join',{name:'Two'})
 await api(2,'join',{name:'Three'})
 await Promise.all([0,1,2].map(i=>api(i,'disconnect')))
 wait(hour)
 assert.equal((await api(2,'rejoin')).host,host.me)
 wait(10_000)
 assert.equal((await api(0,'rejoin')).host,host.me)
 await api(1,'rejoin')
 await api(0,'disconnect')
 for(let n=1;n<=6;n++){
  wait(5000)
  await api(2,'view')
  const v=await api(1,'view')
  assert.equal(v.host,n<6?host.me:two.me)
  assert.equal(v.players.filter(s=>s.id===v.host).length,1)
 }
 assert.equal((await api(0,'rejoin')).host,two.me)
})
test('A restart restores the latest committed checkpoint, rejects unusable rooms and isolates other saved rooms',async t=>{
 freshClock(t)
 const other=await api(0,'create',{name:'Other'})
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 await api(0,'bot')
 await api(0,'revive')
 await api(0,'start')
 const before=state()
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run('{"players":[',code)
 assert((await saved(0)).some(s=>s.code===code))
 const back=await api(0,'rejoin')
 assert.equal(back.palette,before.palette)
 assert.equal(back.host,before.host)
 assert.deepEqual(state(),before)
 sqlite.prepare('UPDATE rooms SET data=?,checkpoint=? WHERE code=?').run('{"bad":',JSON.stringify({...before,players:null}),code)
 await api(0,'rejoin',{},422)
 assert.equal(sqlite.prepare('SELECT quarantined FROM rooms WHERE code=?').get(code).quarantined,1)
 assert.deepEqual((await saved(0)).map(s=>s.code),[other.code])
 await api(0,'create',{code,name:'Wrong'},400)
 assert.equal(sqlite.prepare('SELECT count(*) n FROM rooms').get().n,2)
})
test('Only a real Twins play creates a saved team, with individual directory entries and private hands',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Partner'})
 const lobby=await api(2,'join',{name:'Rival'})
 const members=lobby.players.slice(0,2).map(p=>p.id)
 const id=crypto.randomUUID()
 await api(0,'pack',{pack:'bark'})
 await api(0,'extraPuppies',{v:'on',step:state().step})
 await api(0,'start',{teams:[{id,members}],active:id,twinsEnabled:true})
 const r=state(),[a,b]=r.players
 assert.equal(r.teams,undefined)
 assert.equal(r.active,a.id)
 const row=()=>sqlite.prepare('SELECT * FROM rooms WHERE code=?').get(code)
 const names=()=>directorySeats(row()).map(s=>s.summary.name)
 assert.deepEqual(names(),['Host','Partner','Rival'])
 for(const p of r.players)r.deck.push(...p.hand.splice(0).map(c=>c.k))
 for(const [p,k] of [[a,'twins'],[a,'skip'],[b,'favor']]){
  const i=r.deck.indexOf(k)
  assert.notEqual(i,-1,k)
  p.hand.push({id:crypto.randomUUID(),k:r.deck.splice(i,1)[0]})
 }
 const data=JSON.stringify(r)
 sqlite.prepare('UPDATE rooms SET data=?,checkpoint=? WHERE code=?').run(data,data,code)
 const merged=await api(0,'play',{step:r.step,slots:[0],target:b.id})
 assert.deepEqual(merged.teams[0].members,members)
 assert.notEqual(merged.teams[0].id,id)
 assert.deepEqual(merged.hand,[a.hand[1],b.hand[0]])
 assert.deepEqual((await api(1,'view')).hand,merged.hand)
 assert.deepEqual(names(),['Host','Partner','Rival'])
 for(const v of [await api(2,'view'),await api(3,'spectate')]){
  for(const c of merged.hand)assert(!JSON.stringify(v).includes(c.id))
 }
 const before=row()
 for(const i of [1,2])await api(i,'draw',{step:merged.step},400)
 assert.deepEqual(row(),before)
})
test('Spectators receive the public turn, chain, discard and pending play, never seat-only data',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(1,'join',{name:'Friend'})
 await api(0,'start')
 const r=state(),[a,b]=r.players
 a.hand=[{k:'nope',id:'private-card'}]
 r.discard=['skip'];r.active=b.id;r.attacked=true;r.debt=2
 r.chain=[{by:a.id,to:b.id,k:'attack',added:2,remaining:2}]
 r.log=[{seq:1,for:a.id,text:'private-log'}]
 r.queue=[{type:'block',who:b.id,to:b.id,k:'skip',seq:['skip'],until:Date.now()+10000,pass:[],eligible:[a.id]}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const watch=await api(2,'spectate')
 assert(watch.spectator)
 assert.deepEqual(watch.chain,r.chain)
 assert.equal(watch.top,'skip')
 assert.equal(watch.pending.who,b.id)
 assert.equal(watch.reactionUntil,r.queue[0].until)
 assert.equal(watch.prompt,null)
 assert.deepEqual(watch.hand,[])
 assert(!/private-card|private-log|guest|leaseEpoch/.test(JSON.stringify(watch)))
 assert(watch.players.every(s=>s.connected))
 assert.deepEqual(await saved(2),[])
 const seat=await api(0,'rejoin')
 assert.equal(seat.prompt.kind,'block')
 assert.equal(seat.hand[0].id,'private-card')
 assert.deepEqual(seat.chain,r.chain)
})
test('Protocol 1 preserves identifier shape, defaults, sparse rules and collection bounds',async()=>{
 const parse=fields=>readCommand(new Request('https://game.test/',{method:'POST',body:JSON.stringify({action:'view',...fields})}))
 const id='01234567-89AB-CDEF-0123-456789ABCDEF'
 const parsed=await parse({tabId:id,resumeToken:id,prefs:{},extra:'ignored'})
 assert.equal(parsed.tabId,id)
 assert.equal(parsed.resumeToken,id)
 assert.deepEqual(parsed.prefs,{rules:{},delay:-1})
 assert(!('extra' in parsed))
 const rules={nope:'never',see:'always'}
 assert.deepEqual((await parse({prefs:{rules}})).prefs,{rules,delay:-1})
 for(const [key,max,value] of [['slots',4,1],['order',8,0],['layout',320,'a']]){
  const list=Array(max).fill(value)
  assert.deepEqual((await parse({[key]:list}))[key],list)
  await assert.rejects(parse({[key]:[...list,value]}),Invalid)
 }
 for(const fields of [{tabId:'bad'},{resumeToken:'bad'},{step:1.1},{step:-1},{step:2**53},
  {actionSeq:0},{botTier:4},{name:'a'.repeat(101)},{prefs:{rules:{nope:'sometimes'}}},{prefs:{delay:0.5}}])
  await assert.rejects(parse(fields),Invalid)
})
test('Chunked commands enforce byte limits with a missing or misleading Content-Length',async()=>{
 const read=(text,length)=>{
  const bytes=Buffer.from(text)
  const body=new ReadableStream({start(controller){
   for(let i=0;i<bytes.length;i+=31)controller.enqueue(bytes.subarray(i,i+31))
   controller.close()
  }})
  return readCommand(new Request('https://game.test/',{method:'POST',body,duplex:'half',
   headers:length==null?{}:{'Content-Length':String(length)}}))
 }
 for(const [action,limit] of [['view',2048],['arrange',16384]]){
  const name='ü'.repeat(100)
  const data=JSON.stringify({action,name})
  const text=data+' '.repeat(limit-Buffer.byteLength(data))
  for(const length of [undefined,1]){
   assert.equal((await read(text,length)).name,name)
   await assert.rejects(read(text+' ',length),Oversize)
  }
 }
 await assert.rejects(read('{"action":"view"}',16385),Oversize)
})
test('Malformed and oversized requests fail without changing durable state',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 const row=()=>sqlite.prepare('SELECT * FROM rooms WHERE code=?').get(code)
 const original=row()
 await api(0,'unknown',{},400)
 await api(0,'bot',{step:'one'},400)
 await api(0,'view',{tabId:[]},400)
 await api(0,'play',{slots:[{}]},400)
 await api(0,'view',{pad:'ü'.repeat(1200)},413)
 await api(0,'arrange',{pad:'x'.repeat(17000)},413)
 assert.deepEqual(row(),original)
})
test('Dismissing one seat while everyone is asleep shifts the clock exactly once per interval',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 const other=await api(1,'join',{name:'Friend'})
 const started=await api(0,'start')
 wait(2000)
 await api(0,'disconnect')
 await api(1,'disconnect')
 wait(hour)
 await api(0,'forget',{code:' '+code.toLowerCase()+' '})
 assert.equal((await saved(1))[0].sleeping,true)
 await api(0,'rejoin',{},410)
 wait(2*hour)
 const back=await api(1,'rejoin')
 assert.equal(back.host,other.me)
 assert.equal(back.time,started.time+3*hour)
 assert.equal(back.time,Date.now()-2000)
 assert(back.players[0].bot)
 assert.equal(back.active,started.active)
})
test('The 48 hour idle ceiling for results resets on a heartbeat, never on a listing or a spectator read',async t=>{
 // Only this historical save predates mandatory room deadlines.
 const current=sqlite
 sqlite=database(schema.room.replace('expires_at INTEGER NOT NULL','expires_at INTEGER'))
 t.after(()=>{sqlite.close();sqlite=current})
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 await api(0,'start')
 const r=state()
 finishRound(r,r.host)
 sqlite.prepare('UPDATE rooms SET data=?,checkpoint=?,expires_at=NULL WHERE code=?').run(JSON.stringify(r),JSON.stringify(r),code)
 wait(2*day-1)
 assert.equal((await api(0,'view')).phase,'end')
 wait(2*day-1)
 assert.equal((await api(1,'spectate')).code,code)
 assert.equal((await saved(0)).length,1)
 wait(1)
 assert.deepEqual(await saved(0),[])
 await api(0,'rejoin',{},404)
 assert.equal(sqlite.prepare('SELECT count(*) n FROM rooms').get().n,0)
})
test('Concurrent claims for one seat produce unique epochs and exactly one writable owner',async t=>{
 freshClock(t)
 const host=await api(0,'create',{name:'Host',tabId:crypto.randomUUID()})
 code=host.code
 const claims=await Promise.all(Array.from({length:6},async()=>{
  const tabId=crypto.randomUUID()
  const v=await api(0,'rejoin',{tabId})
  assert.equal(v.me,host.me)
  return {tabId,leaseEpoch:v.leaseEpoch}
 }))
 const latest=Math.max(...claims.map(k=>k.leaseEpoch))
 assert.equal(new Set(claims.map(k=>k.leaseEpoch)).size,claims.length)
 for(const k of claims)await api(0,'bot',k,k.leaseEpoch===latest?200:409)
 assert.equal(state().players.length,2)
})
test('A well-formed JSON save with a damaged decision falls back before rendering the prompt',async t=>{
 freshClock(t)
 const first=await api(0,'create',{name:'Host',tabId:crypto.randomUUID()})
 code=first.code
 const tabId=crypto.randomUUID(),lease=await api(0,'rejoin',{tabId})
 const keys={tabId,leaseEpoch:lease.leaseEpoch}
 await api(0,'bot',keys)
 const play=await api(0,'start',keys)
 const bad=state()
 bad.queue=[{type:'steal',who:play.me,to:play.players[1].id,ids:['999']}]
 sqlite.prepare('UPDATE rooms SET data=?,presence=? WHERE code=?').run(JSON.stringify(bad),'{',code)
 const back=await api(0,'rejoin',{tabId:crypto.randomUUID()})
 assert.equal(back.code,code)
 assert.equal(back.prompt,null)
 assert.deepEqual(back.hand,play.hand)
 assert.deepEqual(state().queue,[])
 assert(back.leaseEpoch>lease.leaseEpoch)
 await api(0,'draw',{...keys,step:back.step},409)
})

test('Stored preferences migrate on read and an unsupported row cannot replace existing seat rules',async t=>{
 freshClock(t)
 code=(await api(0,'create',{name:'Tester'})).code
 const settings={reactions:{rules:{two:'never'},delay:10},tips:false,motion:true,sorted:true}
 await api(0,'savePreferences',{settings})
 const guest=state().players[0].guest
 const put=sqlite.prepare('UPDATE player_preferences SET settings=? WHERE guest=?')
 assert.equal(JSON.parse(sqlite.prepare('SELECT settings FROM player_preferences WHERE guest=?').get(guest).settings).schemaVersion,1)
 for(const value of [settings,{schemaVersion:0,data:settings},{schemaVersion:1,data:settings}]){
  put.run(JSON.stringify(value),guest)
  assert.deepEqual((await api(0,'getPreferences')).settings,settings)
 }
 await api(0,'rejoin')
 for(const raw of ['{',JSON.stringify({schemaVersion:8,data:settings})]){
  put.run(raw,guest)
  await api(0,'getPreferences',{},422)
  await api(0,'rejoin')
  assert.deepEqual(state().players[0].prefs,settings.reactions)
  assert.equal(sqlite.prepare('SELECT settings FROM player_preferences WHERE guest=?').get(guest).settings,raw)
 }
 sqlite.prepare('DELETE FROM player_preferences WHERE guest=?').run(guest)
})
test('Dedicated preference writes leave profile, room, checkpoint and other guests untouched',async t=>{
 freshClock(t)
 const settings={reactions:{rules:{two:'never',nope:'always',attack:'never'},delay:15},sorted:true,motion:false,tips:false}
 const profile=await api(0,'saveProfile',{nickname:'Remy',avatarId:5})
 code=(await api(0,'create',{name:'Player'})).code
 const row=()=>sqlite.prepare('SELECT * FROM rooms WHERE code=?').get(code)
 const before=row()
 await api(0,'savePreferences',{settings:{...settings,sorted:'true'}},400)
 await api(0,'savePreferences',{settings:{...settings,avatarId:1}},400)
 const result=await api(0,'savePreferences',{settings,nickname:'Wrong',avatarId:0})
 assert.deepEqual(result,{playerId:tokens[0],settings})
 assert.deepEqual(row(),before)
 assert.deepEqual(await api(0,'profile'),profile)
 assert.equal(await api(1,'getPreferences'),null)
 await api(0,'saveProfile',{nickname:'New name',avatarId:0})
 assert.deepEqual(await api(0,'getPreferences'),result)
 await api(0,'rejoin')
 assert.deepEqual(state().players[0].prefs,settings.reactions)
 await api(0,'leave')
 code=(await api(0,'create',{name:'New room'})).code
 assert.deepEqual(state().players[0].prefs,settings.reactions)
 assert.equal(state().players[0].sorted,undefined)
})

test('Concurrent draw, target, Nope and Clone retries acknowledge one move per lease',async t=>{
 freshClock(t)
 const tabs=[crypto.randomUUID(),crypto.randomUUID()]
 const a=await api(0,'create',{name:'A',tabId:tabs[0]});code=a.code
 const b=await api(1,'join',{name:'B',tabId:tabs[1]})
 const keys=[a,b].map((v,i)=>({tabId:tabs[i],leaseEpoch:v.leaseEpoch}))
 const initial=await api(0,'start',keys[0])
 const base=state()
 base.players[0].hand=[{k:'favor',id:'one'},{k:'clone',id:'two'}]
 base.players[1].hand=[{k:'nope',id:'three'},{k:'skip',id:'four'}]
 base.deck=['see','dog4','up']
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(base),code)
 async function race(i,action,actionSeq,view,params={}){
  const command={...keys[i],actionSeq,step:view.step,...params}
  const pair=await Promise.all([api(i,action,command),api(i,action,command)])
  assert.equal(pair.filter(v=>v.duplicate).length,1)
  assert.equal(pair[0].version,pair[1].version)
  assert.equal(pair[0].step,view.step+1)
  assert.deepEqual(pair[0].hand,pair[1].hand)
  return pair[0]
 }
 await api(1,'draw',{...keys[1],actionSeq:1,step:initial.step},400)
 await api(0,'play',{...keys[0],actionSeq:1,step:initial.step,slots:[99]},400)
 await api(0,'play',{...keys[0],actionSeq:1,step:initial.step,slots:[0],target:a.me},400)
 await api(0,'draw',{...keys[0],step:initial.step},400)
 const pick=await race(0,'play',1,initial,{slots:[0]})
 const favor=await race(0,'choose',2,pick,{v:b.me})
 const nope=await race(1,'choose',1,favor,{v:'nope',window:favor.pending.until})
 await api(0,'choose',{...keys[0],actionSeq:3,step:nope.step,v:'nope',window:favor.pending.until},400)
 const clone=await race(0,'choose',3,nope,{v:'nope',window:nope.pending.until})
 assert.equal(clone.top,'clone')
 assert.equal(clone.discard,3)
 const gift=await race(1,'choose',2,clone,{v:'0'})
 const draw=await race(0,'draw',4,gift)
 assert.equal(draw.pile,2)
 assert.equal(draw.players[0].count,2)
 assert.equal(draw.players[1].count,0)
 assert.equal(draw.active,b.me)
 const refreshed=await api(0,'rejoin',{tabId:crypto.randomUUID()})
 assert(refreshed.version>draw.version)
 await api(0,'draw',{...keys[0],actionSeq:4,step:gift.step},409)
 assert.equal(state().deck.length,2)
})
test('A delayed speed tap cannot overwrite a newer decision and can be retried once',async t=>{
 freshClock(t)
 const tabId=crypto.randomUUID()
 const host=await api(0,'create',{name:'Host',tabId})
 code=host.code
 const lease={tabId,leaseEpoch:host.leaseEpoch}
 await api(0,'bot',lease)
 const start=await api(0,'start',lease)
 const r=state()
 r.deck.unshift(r.deck.splice(r.deck.findIndex(k=>k!=='boom'&&k!=='implode'),1)[0])
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 const speed={...lease,match:start.match,v:'+',botTier:0,actionSeq:1}
 const drawn=await api(0,'draw',{...lease,step:start.step,actionSeq:2})
 const late=await api(0,'botSpeed',speed)
 assert(late.duplicate)
 assert.equal(late.botTier??0,0)
 const retry={...speed,actionSeq:3}
 assert.equal((await api(0,'botSpeed',retry)).botTier,1)
 assert((await api(0,'botSpeed',retry)).duplicate)
 assert.equal(state().step,drawn.step)
 assert.equal(state().deck.length,start.pile-1)
 assert.equal(state().botTier,1)
})
test('A host change during a Nope preserves the open response and its original deadline',async t=>{
 const wait=freshClock(t)
 const a=await api(0,'create',{name:'A'});code=a.code
 const b=await api(1,'join',{name:'B'})
 await api(2,'join',{name:'C'})
 await api(0,'reaction',{v:'120'})
 await api(0,'start')
 const r=state()
 r.players[0].hand=[{k:'attack',id:'attack'}]
 r.players[1].hand=[{k:'nope',id:'n'}]
 r.players[2].hand=[{k:'skip',id:'s'}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(shortDeal(r),code)
 const opened=await api(0,'play',{step:r.step,slots:[0]})
 const original=(await api(1,'view')).prompt
 await api(0,'disconnect')
 for(let i=0;i<6;i++){
  wait(5000)
  await Promise.all([api(1,'view'),api(2,'view')])
 }
 const now=await api(1,'view')
 assert.equal(now.host,b.me)
 assert.deepEqual(now.prompt,original)
 assert.equal((await api(0,'rejoin')).host,b.me)
 const done=await api(1,'choose',{step:opened.step,window:original.until,v:'nope'})
 assert.equal(done.prompt,null)
 assert.equal(done.active,a.me)
 assert.equal(done.top,'nope')
})
test('Source limits are shared across guests, independent by category and expire after ten seconds',async t=>{
 const advance=freshClock(t)
 const ip='192.0.2.1',other='192.0.2.2'
 for(const [action,next,independent,limit] of [['socket','join','play',100],['stats','play','join',480]]){
  sqlite.exec('DELETE FROM game_limits')
  assert(await permitted(db,action,undefined,ip,Date.now()))
  // Only the source counter exists. Seed its last slot without a request burst.
  assert(!sqlite.prepare('SELECT subject FROM game_limits').get().subject.includes(ip))
  sqlite.prepare('UPDATE game_limits SET hits=?').run(limit-1)
  assert(await permitted(db,next,'first',ip,Date.now()))
  advance(9999)
  assert.equal(await permitted(db,action,'second',ip,Date.now()),false)
  assert(await permitted(db,independent,'second',ip,Date.now()))
  assert(await permitted(db,action,'second',other,Date.now()))
  advance(1)
  assert(await permitted(db,action,'second',ip,Date.now()))
 }
})
test('Entry and write limits survive changing rooms and reset with the next time bucket',async t=>{
 const wait=freshClock(t)
 const a=await api(0,'create',{name:'A'});code=a.code
 for(let i=1;i<16;i++)await api(0,'rejoin')
 await api(0,'rejoin',{},429)
 await api(0,'create',{name:'Other'},429)
 await api(1,'join',{name:'B'})
 for(let i=0;i<64;i++)await api(0,'meter')
 await api(0,'meter',{},429)
 assert.equal(state().meter,false)
 wait(10000)
 await api(0,'rejoin')
 await api(0,'meter')
 assert.equal(state().meter,true)
})
test('Same-step hand layouts use a newer snapshot version. A damaged hand falls back to checkpoint',async t=>{
 freshClock(t)
 const a=await api(0,'create',{name:'Host'});code=a.code
 await api(0,'bot')
 const v=await api(0,'start')
 const next=await api(0,'arrange',{match:v.match,layout:v.hand.map(c=>c.id).reverse()})
 assert(next.version>v.version)
 assert.equal(next.step,v.step)
 const latest=await api(0,'view',{step:v.step,version:v.version})
 assert.deepEqual(latest.layout,next.layout)
 const broken=state()
 broken.players[1].hand[0].id=broken.players[0].hand[0].id
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(broken),code)
 const after=await api(0,'view')
 assert(after.version>latest.version)
 assert.deepEqual(after.hand,v.hand)
 assert.deepEqual(after.layout,next.layout)
})

test('A disconnect arriving after inferred sleep preserves every second of an open Nope',async t=>{
 const wait=freshClock(t)
 code=(await api(0,'create',{name:'Host'})).code
 await api(0,'bot')
 await api(0,'start')
 const r=state(),[a,b]=r.players
 r.active=b.id
 r.queue=[{type:'block',who:b.id,to:b.id,k:'skip',seq:['skip'],until:Date.now()+6000,
  eligible:[a.id],auto:{[a.id]:Date.now()+5000},pass:[]}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 wait(9000)
 assert((await api(0,'disconnect')).sleeping)
 wait(6000)
 const back=await api(0,'rejoin')
 assert.equal(back.prompt.until-Date.now(),6000)
 assert.equal(back.prompt.passAt-Date.now(),5000)
 assert.equal((await api(0,'view')).time,r.time+15000)
})

test('A stale Start cannot deal a changed roster or allow an old setup edit',async t=>{
 freshClock(t)
 const tabId=crypto.randomUUID()
 const host=await api(0,'create',{name:'Host',tabId})
 code=host.code
 const key={tabId,leaseEpoch:host.leaseEpoch}
 const old=await api(0,'bot',key)
 const live=await api(1,'join',{name:'New'})
 const before=state()
 for(const [action,fields] of [['start',{}],['kick',{target:live.me}],['bot',{}],['first',{target:live.me}],
    ['quick',{}],['reaction',{v:'15'}],['pack',{pack:'bark'}]]){
  const stale=await api(0,action,{...key,...fields,step:old.step,actionSeq:1})
  assert(stale.conflict,action)
  assert.equal(stale.step,live.step)
  assert.deepEqual(state(),before)
 }
 const fresh=await api(0,'start',{...key,step:live.step,actionSeq:2})
 assert.equal(fresh.phase,'play')
 assert.equal(fresh.players.length,3)
 assert((await api(0,'start',{...key,step:live.step,actionSeq:2})).duplicate)
})

for(const action of ['play','blind','bark'])test('A due timeout supersedes '+action+' once and reports the actual outcome',async t=>{
 const wait=freshClock(t)
 const tabId=crypto.randomUUID()
 const host=await api(0,'create',{tabId,name:'Host'})
 code=host.code
 const key={tabId,leaseEpoch:host.leaseEpoch}
 await api(1,'join',{name:'Friend'})
 if(action==='blind')await api(0,'curse',key)
 const start=await api(0,'start',key)
 const r=state(),[a,b]=r.players
 const all=[...r.deck,...a.hand.map(c=>c.k),...b.hand.map(c=>c.k),...r.stash??[]]
 const take=k=>{const i=all.indexOf(k);assert(i>=0);return all.splice(i,1)[0]}
 a.hand=[{k:take('skip'),id:'held'}];b.hand=[]
 if(action==='blind')a.cursed=true
 if(action==='bark'){take('bark');take('bark');a.barking=b.barking=true}
 r.deck=[take('dog4'),...all];delete r.stash
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 for(let i=0;i<23;i++){wait(5000);await api(0,'view',key)}
 wait(5000)
 const move={...key,actionSeq:1,step:start.step,slots:[0]}
 const reply=await api(0,action,move)
 assert.equal(reply.players[0].draws,1)
 assert.equal(reply.outcome,'advanced')
 assert.equal(reply.active,b.id)
 assert.equal(reply.hand[0].id,'held')
 const duplicate=await api(0,action,move)
 assert(duplicate.duplicate)
 assert.equal(duplicate.version,reply.version)
 assert.equal(duplicate.players[0].draws,1)
})

test('A damaged direction restores the checkpoint before rendering and reports only a reason',async t=>{
 freshClock(t)
 const errors=[]
 t.mock.method(console,'error',(...parts)=>errors.push(parts))
 code=(await api(0,'create',{name:'PrivateFixture'})).code
 await api(0,'bot')
 const v=await api(0,'start')
 const before=state(),bad={...before,direction:0}
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(bad),code)
 const restored=await api(0,'view')
 assert.equal(restored.direction,1)
 assert.equal(restored.version,v.version+1)
 assert.deepEqual(before,state())
 assert(errors.some(parts=>parts.join(' ').includes('game.invariant')))
 assert(!JSON.stringify(errors).includes('PrivateFixture'))
 assert(!JSON.stringify(errors).includes(code))
})

test('A rejected candidate preserves both copies, the action number, scores and socket readers',async t=>{
 const events=[]
 freshClock(t)
 t.mock.method(console,'error',line=>events.push(JSON.parse(line)))
 const tabId=crypto.randomUUID()
 const host=await api(0,'create',{name:'Host',tabId,reclaim:true,ordered:true})
 code=host.code
 const key={tabId,leaseEpoch:host.leaseEpoch}
 const guest=await api(1,'join',{name:'Friend',tabId:crypto.randomUUID()})
 const start=await api(0,'start',{...key,step:guest.step,actionSeq:1})
 const r=state(),read=()=>sqlite.prepare('SELECT * FROM rooms WHERE code=?').get(code)
 const slot=r.deck.findIndex(k=>k.startsWith('dog'))
 assert(slot>=0)
 r.deck.unshift(...r.deck.splice(slot,1))
 const data=JSON.stringify(r)
 sqlite.prepare('UPDATE rooms SET data=?,checkpoint=? WHERE code=?').run(data,data,code)
 const before=read(),frames=[]
 const command={...key,action:'draw',code,step:start.step,match:start.match,actionSeq:2}
 // Force the new hand item to collide with another player's private ID.
 const duplicate=t.mock.method(crypto,'randomUUID',()=>r.players[1].hand[0].id)
 const response=await dispatch(db,command,r.players[0].guest,Date.now(),code,{publish:frame=>frames.push(frame)})
 duplicate.mock.restore()
 assert.equal(response.status,500)
 assert.deepEqual(await response.json(),{error:'Could not update the table. Try again.'})
 assert.deepEqual(events,[{event:'game.invariant',reason:'hand_id'}])
 assert.deepEqual(before,read())
 assert.deepEqual(frames,[])
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM results').get().n,0)
 assert.equal((await api(0,'draw',command)).outcome,'applied')
 const bad=state()
 bad.deck.push('dog4')
 const broken=JSON.stringify(bad)
 sqlite.prepare('UPDATE rooms SET data=?,checkpoint=? WHERE code=?').run(broken,broken,code)
 await api(0,'rejoin',{...key,reclaim:true},422)
 assert.equal(read().quarantined,1)
 assert.equal(read().data,broken)
 assert.equal(read().checkpoint,broken)
})

test('An automatic pass wins at its exact deadline, even before the next player polls',async t=>{
 const wait=freshClock(t),tabId=crypto.randomUUID()
 const host=await api(0,'create',{name:'Host',tabId})
 code=host.code
 const key={tabId,leaseEpoch:host.leaseEpoch}
 await api(1,'join',{name:'Other'})
 const {step,match}=await api(0,'start',key)
 const r=state(),[a,b]=r.players,until=Date.now()+10000
 r.active=b.id
 r.queue=[{type:'block',who:b.id,to:b.id,k:'skip',seq:['skip'],until,windowId:step,
  eligible:[a.id],auto:{[a.id]:Date.now()+5000},pass:[]}]
 sqlite.prepare('UPDATE rooms SET data=? WHERE code=?').run(JSON.stringify(r),code)
 wait(5000)
 const pass={...key,step,match,actionSeq:1,v:'pass',windowId:step,window:until}
 const next=await api(0,'choose',pass)
 assert.equal(next.outcome,'advanced')
 assert.equal(next.prompt,null)
 assert.equal((await api(0,'choose',pass)).outcome,'duplicate')
 assert.equal(state().step,next.step)
})
