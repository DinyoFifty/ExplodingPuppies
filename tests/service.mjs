import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {handle} from '../game/service.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const sqlite=new DatabaseSync(':memory:')
sqlite.exec(readFileSync('./drizzle/0000_nosy_beast.sql','utf8'))
const db={
 prepare(sql){const q=sqlite.prepare(sql);return {bind(...args){return {first:async()=>q.get(...args), run:()=>({meta:q.run(...args)})}}}},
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
