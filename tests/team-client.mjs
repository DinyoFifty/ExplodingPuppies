import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game} from './team-fixture.mjs'
import {tsImport} from 'tsx/esm/api'
const {RoomSocket,validView,teamUpdate,expandTeamView}=await import('../app/transport.ts')
const {soundChange}=await tsImport('../app/effects.tsx',import.meta.url)
const {readCommand}=await import('../game/protocol.ts')

test('Shared private updates require matching snapshot versions and cannot replay public effects',()=>{
 const {show,r,give,play,id}=game(4)
 give(0,'twins','alter','skip','attack')
 play(0,[0],id(1))
 play(0)
 const old={...show(1),version:7}
 const base={match:r.match,step:r.step,base:7,version:8}
 const layout=old.layout.toReversed(),layoutVersion=old.layoutVersion+1
 const v=teamUpdate(old,{...base,layout,layoutVersion})
 assert.equal(validView(v),true)
 const slots={...base,layoutSlots:[1,0],layoutVersion}
 assert.deepEqual(teamUpdate(old,slots),v)
 assert.equal(teamUpdate(v,slots),undefined)
 const packed={...v,layout:undefined,layoutSlots:[1,0]}
 assert.deepEqual(expandTeamView(packed),v)
 assert.equal(expandTeamView(v),v)
 for(const layoutSlots of [[1],[0,0],[-1,1],[0,2],[0,'1'],null]){
  assert.equal(teamUpdate(old,{...slots,layoutSlots}),undefined)
  assert.throws(()=>expandTeamView({...packed,layoutSlots}))
 }
 assert.equal(teamUpdate(old,{...slots,layout}),undefined)
 assert.throws(()=>expandTeamView({...packed,layout}))
 const draft={revision:1,order:[2,1,0]}
 const delta={...base,base:8,version:9,draft}
 const next=teamUpdate(v,delta)
 assert.equal(validView(next),true)
 assert.deepEqual(next.prompt.draft,draft)
 assert.deepEqual(v.prompt.draft.order,[0,1,2])
 assert.equal(next.cues,old.cues)
 assert.equal(next.log,old.log)
 assert.equal(teamUpdate(next,delta),undefined)
 assert.equal(teamUpdate(old,delta),undefined)
 assert.equal(teamUpdate({...show(2),version:8},delta),undefined)
 assert.equal(teamUpdate({...show(0),version:8},delta),undefined)
 for(const patch of [{step:0},{match:'old'},{version:10},{draft:{revision:1,order:[0,0,2]}},{draft:{...draft,revision:3}}])
  assert.equal(teamUpdate(v,{...delta,...patch}),undefined)
 for(const ids of [[layout[0],layout[0]],['unknown',layout[1]],[]]){
  assert.equal(teamUpdate(old,{...base,layout:ids,layoutVersion}),undefined)
  assert.equal(validView({...old,layout:ids}),false)
 }
 globalThis.document={hidden:false}
 const audio={chime:assert.fail,effect:assert.fail}
 try{soundChange(audio,old,v);soundChange(audio,v,next)}finally{delete globalThis.document}
})

test('Push frames cannot consume a socket poll and only the enabled protocol accepts eight positions',async()=>{
 const parse=order=>readCommand(new Request('http://local/',{method:'POST',body:JSON.stringify({
  action:'preview',revision:2,order})}))
 const order=Array.from({length:8},(_,i)=>i)
 assert.deepEqual((await parse(order)).order,order)
 await assert.rejects(parse([...order,8]))
 const sockets=[]
 const Native=globalThis.WebSocket
 globalThis.location={protocol:'https:',host:'test.local'}
 globalThis.WebSocket=class{readyState=1;constructor(){sockets.push(this)}send(){}close(){}}
 const channel=new RoomSocket()
 const received=[]
 channel.onSync=u=>received.push(u)
 try{
  const read=channel.read('view'),[socket]=sockets
  socket.onmessage({data:JSON.stringify({protocol:'1',build:crypto.randomUUID(),sync:{version:4}})})
  socket.onmessage({data:JSON.stringify({status:200,data:{version:3}})})
  assert.deepEqual(received,[{version:4}])
  assert.equal((await read).data.version,3)
 }finally{channel.stop();globalThis.WebSocket=Native;delete globalThis.location}
})
