// Loaded by Miniflare only. The production Worker has no inspector route,
// RPC method or binding. All commands and identities here are synthetic.
import {Miniflare} from 'miniflare'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const harness=`
import handler,{GameRoom,PlayerDirectory} from './cloudflare.js'
export {PlayerDirectory}
export class LocalRoom extends GameRoom{
 async inspect(){
  const {sql}=this.ctx.storage
  const table=sql.exec("SELECT 1 FROM sqlite_master WHERE name='room_events'").toArray().length
  const row=this.database().sql.exec('SELECT length(CAST(data AS BLOB)) AS bytes,version FROM rooms').toArray()[0]
  return {ring:this.events?.inspect(sql),metrics:this.metrics&&{...this.metrics},row,table,
   bytes:table?sql.exec('SELECT sum(length(CAST(data AS BLOB))) AS n FROM room_events').one().n:0,
   databaseBytes:sql.databaseSize,alarm:await this.ctx.storage.getAlarm()}
 }
 async fixture(op,sample){
  const sql=this.database().sql
  if(op==='seed'){
   const data=JSON.stringify(sample),now=Date.now(),expires=now+86400000
   sql.exec('INSERT OR REPLACE INTO rooms(code,stamp,data,checkpoint,touched,expires_at) VALUES(?,?,?,?,?,?)',
    sample.code,'initial',data,data,now,expires)
   await this.ctx.storage.setAlarm(expires)
  }
  if(op==='fault')this.events.record=()=>{throw Error('recorder fixture')}
  if(op==='end'){
   const r=JSON.parse(sql.exec('SELECT data FROM rooms').one().data)
   Object.assign(r,{phase:'end',active:'',winner:r.players[0].id,debt:0})
   for(const p of r.players.slice(1)){p.dead=true;p.cause='devil'}
   const data=JSON.stringify(r)
   sql.exec('UPDATE rooms SET data=?, checkpoint=?',data,data)
  }
  if(op==='purge'){sql.exec('UPDATE rooms SET expires_at=1');await this.alarm()}
  if(op==='erase')await this.erase(this.ctx.id.name,'guest')
 }
}
export default {async fetch(req,env,ctx){
 if(new URL(req.url).hostname!=='fixture.invalid')return handler.fetch(req,env,ctx)
 const {code,command,guest,op,sample}=await req.json()
 const stub=env.ROOMS.getByName(code)
 if(op==='inspect')return Response.json(await stub.inspect())
 if(op){await stub.fixture(op,sample);return new Response('ok')}
 return stub.command(code,command,guest)
}}`
export const switches={TELEMETRY_ENABLED:'1',ROOM_DIAGNOSTICS:'1',ROOM_METRICS:'1'}
export function localRoom({bindings=switches,dir,file='work/worker-bundle/cloudflare.js'}={}){
 const mf=new Miniflare({modules:[
  {type:'ESModule',path:resolve('tests/inspector.js'),contents:harness},
  {type:'ESModule',path:resolve('tests/cloudflare.js'),contents:readFileSync(file,'utf8')}
 ],cf:false,compatibilityDate:'2026-05-15',durableObjects:{
  ROOMS:{className:'LocalRoom',useSQLite:true},DIRECTORY:{className:'PlayerDirectory',useSQLite:true}
 },durableObjectsPersist:dir,bindings})
 const send=(body)=>mf.dispatchFetch('https://fixture.invalid/',{method:'POST',body:JSON.stringify(body)})
 return {mf,close:()=>mf.dispose(),
  seed:async sample=>assert.equal((await send({code:sample.code,op:'seed',sample})).status,200),
  inspect:async(code='ABCDEFG')=>(await send({code,op:'inspect'})).json(),
  fixture:async(op,code='ABCDEFG')=>assert.equal((await send({code,op})).status,200),
  async call(action,fields={},guest='host',status=200,code='ABCDEFG'){
   const command={action,...fields,code:action==='create'?undefined:code}
   const res=await send({code,command,guest})
   assert.equal(res.status,status,action+' returned '+res.status)
   return res.json()
  }
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const room=localRoom()
 try{
  await room.call('create',{name:'Host'})
  await room.call('join',{name:'Guest'},'guest')
  const start=await room.call('start')
  await room.call('draw',{step:start.step},'guest',400)
  await room.call('draw',{step:start.step})
  console.log(JSON.stringify(await room.inspect(),null,2))
 }finally{await room.close()}
}
