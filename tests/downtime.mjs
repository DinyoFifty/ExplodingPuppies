// Run with node tests/downtime.mjs [rounds per table size]. The elapsed
// clock in a simulation is artificial. Measure turn changes, never minutes.
import assert from 'node:assert/strict'
import {botPaces} from '../game/model.ts'
import {createRoom,apply,tick} from '../game/engine.ts'
const rounds=Number(process.argv[2]??600)
assert(Number.isSafeInteger(rounds)&&rounds>0)
function percentile(list,q){
 return list.slice().sort((a,b)=>a-b)[Math.floor(list.length*q)]??0
}
for(const seats of [3,5,8,10]){
 const waits=[],length=[]
 let revived=0,acted=0
 for(let t=0;t<rounds;t++){
  const r=createRoom('ABCDEFG','host',{name:'Tester'},0)
  for(let i=1;i<seats;i++)apply(r,'host',{action:'bot'},0)
  apply(r,'host',{action:'start'},0)
  r.players[0].bot=true
  const out=new Map()
  for(let i=0;r.phase==='play'&&i<1500;i++){
   tick(r,r.time+botPaces[0].move)
   for(const p of r.players){
    const w=out.get(p.id)
    if(w&&(!p.dead||r.phase==='end')){
     waits.push(r.turn-w.turn)
     if(!p.dead)revived++
     if(p.played>w.played)acted++
     out.delete(p.id)
    }
    if(!w&&p.dead&&r.phase==='play')out.set(p.id,{turn:r.turn,played:p.played})
   }
  }
  assert.equal(r.phase,'end')
  assert.equal(out.size,0)
  length.push(r.turn)
 }
 console.log(JSON.stringify({seats,rounds,medianGame:percentile(length,.5),waits:waits.length,revived,
  outUntilEnd:waits.length-revived,acted,medianWait:percentile(waits,.5),p90Wait:percentile(waits,.9)}))
}
