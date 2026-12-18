import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {handle} from '../game/service.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync('./drizzle/0000_nosy_beast.sql','utf8'))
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
 wait(1101)
 const result=await api(0,'shuffleNow',{match:game.match,cardId,step:game.step-1})
 assert.equal(result.active,r.active)
 assert.equal(result.players[1].draws,0)
 assert.equal(result.top,'now')
 assert.equal(result.hand.length,1)
 assert.equal(result.hand[0].id,before.hand[1].id)
 assert.equal(result.log[0].text,'The draw pile was shuffled.')
 wait(1099);assert.equal((await api(0,'view')).players[1].draws,0)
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
 wait(1101)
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
  wait(1101)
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
