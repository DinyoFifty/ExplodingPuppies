import {game} from './team-fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {resolve} from 'node:path'
import {build} from 'vite'
import {Miniflare} from 'miniflare'
import {releaseId} from '../scripts/release.mjs'

const {expandTeamView}=await import('../app/transport.ts')
const {identity}=await import('../game/service.ts')
const origin='https://dinyofifty.github.io',base='https://worker.test/api/game'

// Compile an isolated enabled Worker in memory. The production source and
// Wrangler bundle remain disabled and are checked by the other suites.
async function worker(){
 const flag='export const twinsEnabled=false'
 const output=await build({configFile:false,logLevel:'silent',ssr:{target:'webworker',noExternal:true},
  build:{ssr:'worker/cloudflare.ts',write:false,minify:false,rolldownOptions:{external:['cloudflare:workers']}},
  plugins:[{name:'test-team-room',enforce:'pre',
   resolveId(id){if(id.endsWith('scripts/worker-tag.js'))return '\0tag'},
   load(id){if(id==='\0tag')return 'export const tag='+JSON.stringify(releaseId())},
   transform(source,id){
    if(!id.endsWith('/game/model.ts'))return
    assert.equal(source.split(flag).length,2)
    return source.replace(flag,'export const twinsEnabled=true')
   }
  }]
 })
 const harness=`
 import handler,{GameRoom,PlayerDirectory} from './cloudflare.js'
 export {PlayerDirectory}
 export class TestRoom extends GameRoom{
  async seed({room,presence}){
   const now=Date.now(),expires=now+86400000
   room.time=room.teamTurnAt=now
   for(const peer of Object.values(presence.seats))peer.at=now
   const data=JSON.stringify(room)
   this.database().sql.exec('INSERT INTO rooms(code,stamp,data,checkpoint,touched,expires_at,presence) VALUES(?,?,?,?,?,?,?)',
    room.code,'initial',data,data,now,expires,JSON.stringify(presence))
   await this.ctx.storage.setAlarm(expires)
  }
 }
 export default {async fetch(req,env,ctx){
  if(new URL(req.url).pathname!=='/seed')return handler.fetch(req,env,ctx)
  const value=await req.json()
  await env.ROOMS.getByName(value.room.code).seed(value)
  return new Response('ok')
 }}`
 return new Miniflare({modules:[
  {type:'ESModule',path:resolve('tests/harness.js'),contents:harness},
  {type:'ESModule',path:resolve('tests/cloudflare.js'),contents:output.output[0].code}
 ],cf:false,compatibilityDate:'2026-05-15',durableObjects:{
  ROOMS:{className:'TestRoom',useSQLite:true},DIRECTORY:{className:'PlayerDirectory',useSQLite:true}
 }})
}

test('Private team frames reach only subscribed teammates on the current seat lease',async t=>{
 const mf=await worker()
 t.after(()=>mf.dispose())
 const {r,id,give,play,take,act}=game(6)
 give(0,'twins','see')
 give(3,'favor')
 give(1,'twins','skip')
 give(4,'now')
 play(0,[0],id(3))
 r.deck.unshift(take('dog4'))
 act(0,'draw')
 play(1,[0],id(4))
 r.queue=[{type:'order',who:r.active,controller:id(1),k:'alter',seq:r.deck.slice(0,3)}]
 const {code,match,step}=r,people=[],presence={next:r.players.length,seats:{}}
 for(const [i,p] of r.players.entries()){
  const actor={code,playerId:crypto.randomUUID(),tabId:crypto.randomUUID(),leaseEpoch:i+1}
  people.push(actor)
  p.guest=await identity(actor)
  presence.seats[p.id]={tab:actor.tabId,epoch:actor.leaseEpoch,hidden:false,seq:0}
 }
 const seed=await mf.dispatchFetch('https://worker.test/seed',{method:'POST',body:JSON.stringify({room:r,presence})})
 assert.equal(seed.status,200)
 const write=async(i,action,fields)=>{
  const response=await mf.dispatchFetch(base+'?protocol=1',{method:'POST',headers:{origin,'Content-Type':'application/json'},
   body:JSON.stringify({...people[i],action,match,step,...fields})})
  assert.equal(response.status,200,action)
  return response.json()
 }
 const open=async(i,options={},status=200)=>{
  const response=await mf.dispatchFetch(base+'/socket?protocol=1&room='+code,{headers:{origin,Upgrade:'websocket'}})
  assert.equal(response.status,101)
  const ws=response.webSocket,frames=[]
  ws.accept()
  // The next ordinary reply also acts as a barrier for preceding pushes.
  let reply
  ws.addEventListener('message',event=>{
   const message=JSON.parse(event.data)
   if(message.sync)frames.push(message.sync)
   else reply(message)
  })
  const read=()=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Missing socket snapshot')),5000)
   reply=msg=>{clearTimeout(timer);resolve(msg)}
   ws.send(JSON.stringify({...people[i],action:'view',sync:true,...options}))
  })
  assert.equal((await read()).status,status)
  return {frames,read}
 }
 const writer=await open(1),member=await open(4),rival=await open(0),solo=await open(2)
 const legacy=await open(4,{sync:false}),watch=await open(4,{action:'spectate'})
 const stale=await open(4,{leaseEpoch:99},409)
 const readers=[writer,member,rival,solo,legacy,watch,stale]
 const barrier=()=>Promise.all(readers.map(reader=>reader.read()))
 const edit=await write(1,'preview',{revision:0,order:[2,0,1],actionSeq:1})
 const update=v=>({match,step:v.step,base:v.version-1,version:v.version})
 await barrier()
 assert.deepEqual(member.frames.pop(),{...update(edit),draft:{revision:1,order:[2,0,1]}})
 const team=r.teams[1],layout=team.layout.slice().reverse()
 const arranged=await write(4,'arrange',{layoutVersion:team.layoutVersion,layout,actionSeq:1})
 const [current,,,,fallback,publicView]=await barrier()
 const layoutSlots=layout.map(id=>team.hand.findIndex(c=>c.id===id))
 assert.deepEqual(writer.frames.pop(),{...update(arranged),layoutSlots,layoutVersion:team.layoutVersion+1})
 assert.deepEqual(current.data.layoutSlots,layoutSlots)
 assert.equal(current.data.layout,undefined)
 assert.deepEqual(expandTeamView(current.data).layout,layout)
 assert.deepEqual(fallback.data.layout,layout)
 assert.equal(publicView.data.layoutSlots,undefined)
 for(const reader of readers)assert.deepEqual(reader.frames,[])
 const done=await write(1,'choose',{revision:1,order:[2,0,1],actionSeq:2})
 await barrier()
 for(const reader of [member,rival,solo])assert.deepEqual(reader.frames,[update(done)])
 for(const reader of [writer,legacy,watch,stale])assert.deepEqual(reader.frames,[])
})
