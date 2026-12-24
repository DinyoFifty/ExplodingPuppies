import assert from 'node:assert/strict'
import {test} from 'node:test'
import {RoomTrace,pack,unpack} from '../game/diagnostics.ts'
import {EventRing,clearEvents} from '../worker/diagnostics.ts'
import {RoomMetrics,limits} from '../worker/metrics.ts'
import {dispatch} from '../game/service.ts'
import {database,adapter,storage} from './service-fixture.mjs'

function fixture(t){
 const conn=database()
 t.after(()=>conn.close())
 return storage(conn)
}
test('A thousand writes retain exactly 64 bounded events in order across cold starts',t=>{
 const sql=fixture(t)
 let ring=new EventRing()
 for(let i=1;i<=1000;i++){
  if(i%71===0)ring=new EventRing()
  const trace=new RoomTrace('draw','http')
  trace.after=[i,1,2,0]
  ring.record(sql,trace,i*1000,i-1,i,'applied')
 }
 const {events}=ring.inspect(sql)
 assert.deepEqual(events.map(e=>e.sequence),Array.from({length:64},(_,i)=>937+i))
 assert.equal(events[63].revision,1000)
 assert(sql.exec('SELECT max(length(CAST(data AS BLOB))) AS n FROM room_events').one().n<=256)
 clearEvents(sql)
 assert.deepEqual(ring.inspect(sql).events,[])
})
test('Only finite ordinals and allowlisted labels survive, including very large counters',()=>{
 const marker='secret-token-guest-private-123'
 const n=Number.MAX_SAFE_INTEGER
 const trace=new RoomTrace(marker,'http')
 trace.begin({players:[{guest:marker,name:marker,hand:[marker]}],queue:[{private:marker}],step:n,turn:n,phase:'play',code:marker},marker)
 trace.reason=marker
 const data=pack(trace,n,n,n,n,'rejected')
 assert(Buffer.byteLength(data)<=256)
 assert.equal(unpack(data).actor,1)
 assert.equal(unpack(data).action,'unknown')
 assert(!JSON.stringify(unpack(data)).includes(marker))
})
test('No poll writes, suppressed rejection storms and isolated storage failures',t=>{
 const sql=fixture(t),ring=new EventRing(),trace=new RoomTrace('view','socket')
 ring.record(sql,trace,0,1,1,'observed')
 assert.equal(sql.exec("SELECT count(*) AS n FROM sqlite_master WHERE name='room_events'").one().n,0)
 trace.reason='conflict'
 for(const ms of [0,1,29999,30000])ring.record(sql,trace,ms,1,1,'rejected')
 assert.equal(ring.inspect(sql).events.length,2)
 ring.record({exec(){throw Error('fixture')}},trace,65000,1,1,'rejected')
 assert.equal(ring.dropped,3)
})
test('A losing conditional write cannot produce a committed event',async t=>{
 const sqlite=database(),db=adapter(()=>sqlite)
 t.after(()=>sqlite.close())
 const guest='synthetic',code='ABCDEFG'
 const created=await dispatch(db,{action:'create',name:'Host'},guest,1,code)
 assert.equal(created.status,200)
 const trace=new RoomTrace('bot','http')
 db.batch=async()=>[{meta:{changes:0}}]
 const reply=await dispatch(db,{action:'bot',code},guest,2,code,undefined,trace)
 assert.equal(reply.status,409)
 assert.equal(trace.finish(reply.status),'rejected')
 assert.equal(trace.retries,10)
 assert.equal(trace.after,undefined)
 assert.equal(sqlite.prepare('SELECT version FROM rooms').get().version,1)
})
test('Warn only above each limit and at most once per minute per metric',t=>{
 const logs=[]
 t.mock.method(console,'warn',line=>logs.push(JSON.parse(line)))
 const m=new RoomMetrics()
 for(const [key,limit] of Object.entries(limits)){
  m.observe(key,limit,0)
  m.observe(key,limit+1,1)
  m.observe(key,limit+2,60000)
  m.observe(key,limit+2,60001)
  assert.equal(m.values[key].exceeded,3)
  assert.equal(logs.filter(x=>x.metric===key).length,2)
 }
 assert(logs.every(x=>x.value>x.limit))
 const other=new RoomMetrics()
 other.frame('☃🐶',3)
 assert.equal(other.values.broadcastBytes.last,21)
 assert.equal(other.values.frameBytes.last,7)
 other.sockets([{readyState:1},{readyState:2}])
 assert.equal(other.values.sockets.last,1)
})
