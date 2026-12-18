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
 assert.equal(r.pile,109)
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
