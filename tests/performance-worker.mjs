// Measure round trips outside workerd with a monotonic host clock. Only the
// local test wrapper bypasses directory admission for high-frequency traffic.
import assert from 'node:assert/strict'
import {createRoom,apply} from '../game/engine.ts'
import {seeded} from './simulation-tools.mjs'
import {localRoom,switches} from './room-inspector.mjs'

const variants={...(process.argv[2]?{baseline:{file:process.argv[2],bindings:{}}}:{}),off:{bindings:{}},on:{bindings:switches}}
const rooms=Object.fromEntries(Object.entries(variants).map(([key,opts])=>[key,localRoom(opts)]))
const labels=['action','unchanged','rejected']
const report={runtime:process.version,unit:'ms',repetitions:5,results:{}}
const quantile=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]
const round=n=>Number(n.toFixed(4))
const samples=()=>Object.fromEntries(labels.map(k=>[k,[]]))
const all={},runs={},outcomes={}
const bytes=v=>Buffer.byteLength(JSON.stringify(v))
async function batch(key,count,warm){
 const room=rooms[key],timing=samples(),sizes={}
 let tier=0
 for(let i=0;i<count;i++){
  const start=performance.now()
  const move=await room.call('botSpeed',{v:String(tier),match:fixture.match})
  const a=performance.now()
  const poll=await room.call('view',{step:move.step,version:move.version,botTier:move.botTier})
  const b=performance.now()
  const bad=await room.call('draw',{step:0},'host',400)
  const end=performance.now()
  tier=(tier+1)%4
  assert.equal(move.botTier,tier)
  assert.equal(poll.same,true)
  assert(bad.error)
  timing.action.push(a-start)
  timing.unchanged.push(b-a)
  timing.rejected.push(end-b)
  if(!i)Object.assign(sizes,{action:bytes(move),unchanged:bytes(poll),rejected:bytes(bad)})
 }
 if(warm)return
 for(const label of labels){
  all[key][label].push(...timing[label])
  runs[key][label].push(quantile(timing[label],.95))
 }
 outcomes[key]=sizes
}
const fixture=await seeded(237,()=>{
 const now=Date.now(),r=createRoom('ABCDEFG','host',{name:'Test'},now)
 for(let i=1;i<5;i++)apply(r,'host',{action:'bot'},now)
 apply(r,'host',{action:'start'},now)
 return r
})
try{
 const keys=Object.keys(rooms)
 for(const key of keys){
  all[key]=samples();runs[key]=samples()
  await rooms[key].seed(fixture)
  await batch(key,100,true)
 }
 for(let i=0;i<5;i++){
  for(const key of keys)await batch(key,200,false)
  keys.push(keys.shift())
 }
 for(const [key,room] of Object.entries(rooms)){
  const {row,bytes:eventBytes,databaseBytes,ring}=await room.inspect()
  if(key==='on')assert.equal(ring.events.length,64)
  else assert.equal(eventBytes,0)
  assert.deepEqual(outcomes[key],outcomes.off)
  const result=report.results[key]={payloadBytes:outcomes[key],roomBytes:row.bytes,eventBytes,databaseBytes}
  for(const label of labels){
   const xs=all[key][label]
   result[label]={samples:xs.length,p50:round(quantile(xs,.5)),p95:round(quantile(xs,.95)),
    p99:round(quantile(xs,.99)),max:round(Math.max(...xs)),medianP95:round(quantile(runs[key][label],.5)),
    runP95:runs[key][label].map(round)}
  }
 }
 for(const label of labels){
  const {off,on}=report.results
  on[label].addedMs=round(on[label].medianP95-off[label].medianP95)
  if(on[label].medianP95>1.15*off[label].medianP95+5)process.exitCode=1
 }
 console.log(JSON.stringify(report,null,2))
}finally{await Promise.all(Object.values(rooms).map(room=>room.close()))}
