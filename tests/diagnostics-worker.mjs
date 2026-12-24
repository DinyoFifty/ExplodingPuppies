import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {localRoom,switches} from './room-inspector.mjs'

test('Local inspection, redaction, no public reader, cold ordinal, erasure and purge',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ep-diagnostics-'))
 let room=localRoom({dir})
 t.after(async()=>{await room.close();rmSync(dir,{recursive:true,force:true})})
 const token=crypto.randomUUID(),tabId=crypto.randomUUID()
 const host=await room.call('create',{name:'HiddenMarker',tabId,token,reclaim:true,ordered:true})
 const key={tabId,leaseEpoch:host.leaseEpoch}
 const guest=await room.call('join',{name:'PrivateMarker'},'guest')
 const start=await room.call('start',{...key,step:guest.step,actionSeq:1})
 const draw={...key,actionSeq:2,step:start.step,match:start.match}
 await room.call('draw',{step:start.step},'guest',400)
 await room.call('draw',{step:start.step},'guest',400)
 await room.call('draw',{...draw,step:start.step-1})
 const applied=await room.call('draw',draw)
 const duplicate=await room.call('draw',draw)
 assert(duplicate.duplicate)
 const {ring,metrics,row}=await room.inspect()
 assert.deepEqual(ring.events.map(e=>e.reason),['ok','ok','ok','turn','conflict','ok','duplicate'])
 assert.equal(ring.dropped,1)
 assert.equal(ring.events[3].actor,2)
 assert.equal(ring.events.at(-1).revision,applied.version)
 assert.equal(metrics.values.roomBytes.last,row.bytes)
 assert.equal(metrics.values.actionMs.count,8)
 for(const secret of [token,tabId,host.resumeToken,host.me,start.match,host.code,'HiddenMarker','PrivateMarker',...start.hand.map(c=>c.id)]){
  assert(!JSON.stringify({ring,metrics}).includes(secret))
 }
 for(const reply of [start,applied,duplicate])for(const field of ['metrics','ring','events','diagnostics'])assert(!Object.hasOwn(reply,field))
 for(const path of ['/diagnostics','/api/game/diagnostics','/debug']){
  assert.equal((await room.mf.dispatchFetch('https://worker.test'+path)).status,404)
 }
 await room.close()
 room=localRoom({dir})
 await room.call('disconnect',key)
 const restarted=await room.inspect()
 assert.equal(restarted.ring.events.at(-1).sequence,ring.events.length+1)
 await room.close()
 room=localRoom({dir,bindings:{}})
 await room.fixture('erase')
 assert.equal((await room.inspect()).table,0)
 await room.fixture('purge')
 const gone=await room.inspect()
 assert.equal(gone.table,0)
 assert.equal(gone.alarm,null)
 assert(!gone.row)
})
test('Independent opt-in switches, drain, quiet polls and rematch cleanup',async()=>{
 for(const bindings of [{},{...switches,GAME_DRAIN:'1'},{...switches,TELEMETRY_ENABLED:'0'},
  {...switches,ROOM_METRICS:'0'},{...switches,ROOM_DIAGNOSTICS:'0'},switches]){
  const room=localRoom({bindings})
  try{
   const enabled=bindings.TELEMETRY_ENABLED==='1'&&bindings.GAME_DRAIN!=='1'
   await room.call('create',{name:'Test'})
   await room.call('join',{name:'Guest'},'guest')
   const play=await room.call('start')
   const before=await room.inspect()
   assert.equal(!!before.table,enabled&&bindings.ROOM_DIAGNOSTICS==='1')
   assert.equal(!!before.metrics,enabled&&bindings.ROOM_METRICS==='1')
   const poll=await room.call('view',{step:play.step,version:play.version})
   assert(poll.same)
   const after=await room.inspect()
   assert.equal(before.row.version,after.row.version)
   assert.equal(before.bytes,after.bytes)
   await room.fixture('end')
   await room.call('lobby')
   assert.equal((await room.inspect()).table,0)
  }finally{await room.close()}
 }
})
test('Recorder exceptions leave a committed move and alarm intact',async t=>{
 const room=localRoom()
 t.after(()=>room.close())
 const lobby=await room.call('create',{name:'Host'})
 const before=await room.inspect()
 await room.fixture('fault')
 const added=await room.call('bot')
 assert.equal(added.players.length,2)
 assert.equal(added.version,lobby.version+1)
 const after=await room.inspect()
 assert.equal(after.ring.dropped,1)
 assert.equal(after.ring.events.length,1)
 assert.equal(after.row.version,added.version)
 assert.equal(after.alarm,before.alarm)
})
test('Real WebSocket frame size and active reader count include only the wire envelope',async t=>{
 const room=localRoom()
 t.after(()=>room.close())
 const p={playerId:crypto.randomUUID(),tabId:crypto.randomUUID(),name:'Test'}
 const origin='https://dinyofifty.github.io',base='https://worker.test/api/game'
 const start=await room.mf.dispatchFetch(base+'?protocol=1',{method:'POST',headers:{origin,'Content-Type':'application/json'},
  body:JSON.stringify({...p,action:'create'})})
 const {code,leaseEpoch}=await start.json()
 const {webSocket:ws}=await room.mf.dispatchFetch(base+'/socket?room='+code+'&protocol=1',{headers:{origin,Upgrade:'websocket'}})
 ws.accept()
 const frame=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No snapshot')),5000)
  ws.addEventListener('message',e=>{clearTimeout(timer);resolve(e.data)},{once:true})
  ws.send(JSON.stringify({...p,code,leaseEpoch,action:'view'}))
 })
 const {metrics,ring}=await room.inspect(code)
 assert.equal(metrics.values.frameBytes.last,Buffer.byteLength(frame))
 assert.equal(metrics.values.sockets.last,1)
 assert.equal(ring.events.at(-1).transport,'socket')
 assert(ring.events.at(-1).flags.includes('rebind'))
 ws.close()
})
