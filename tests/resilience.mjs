import {test} from 'node:test'
import assert from 'node:assert/strict'
import {GameAudio} from '../app/audio.ts'
import {diagnostics,RoomSocket,validView} from '../app/transport.ts'
import {guardClicks,stopRepeat} from '../app/input.ts'
import {preserveRoomScroll} from '../app/room-scroll.ts'

function env(){
 globalThis.document=Object.assign(new EventTarget(),{hidden:false})
 globalThis.window=new EventTarget()
 return async type=>{window.dispatchEvent(new Event(type));await Promise.resolve()}
}
test('A temporary capture resize preserves room scroll and yields to a new gesture',async t=>{
 const fire=env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 globalThis.ResizeObserver=class{observe(){} disconnect(){}}
 t.after(()=>{delete globalThis.getComputedStyle;delete globalThis.ResizeObserver})
 const board=Object.assign(new EventTarget(),{clientWidth:393,clientHeight:659,scrollHeight:868,scrollTop:209})
 const dispose=preserveRoomScroll(board)
 // Some engines report the clamped scroll before dispatching resize.
 board.clientHeight=1010
 board.scrollTop=0
 board.dispatchEvent(new Event('scroll'))
 await fire('resize')
 board.clientHeight=740
 await fire('resize')
 assert.equal(board.scrollTop,128)
 board.clientHeight=659
 await fire('resize')
 assert.equal(board.scrollTop,209)
 await fire('touchmove')
 board.scrollTop=0
 board.dispatchEvent(new Event('scroll'))
 await fire('resize')
 assert.equal(board.scrollTop,0)
 board.scrollTop=130
 board.dispatchEvent(new Event('scroll'))
 await fire('pagehide')
 board.scrollTop=0
 board.clientWidth=844
 await fire('orientationchange')
 await fire('pageshow')
 assert.equal(board.scrollTop,130)
 dispose()
 board.scrollTop=0
 await fire('resize')
 assert.equal(board.scrollTop,0)
})
test('Gesture recovery retries blocked audio, recovers on visibility, and drops scheduled notes on mute and exit',async()=>{
 const gesture=env()
 let calls=0,closed=0,playing=0,nodes=0
 window.AudioContext=class{
  currentTime=1
  state='suspended'
  async resume(){
   calls++
   if(calls===1)throw Error('blocked')
   this.state='running'
  }
  createGain(){
   return {connect(){},disconnect(){nodes--},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}
  }
  createOscillator(){
   nodes+=2
   return {frequency:{},connect(){},disconnect(){nodes--},start(){playing++},stop(at){if(!at)playing--}}
  }
  async close(){closed++}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 audio.chime([123])
 assert.equal(calls,0)
 await gesture('pointerdown')
 assert.equal(calls,1)
 audio.chime([123])
 assert.equal(playing,0)
 await gesture('touchstart')
 await gesture('pointerdown')
 assert.equal(calls,2)
 audio.chime([330,440,550],true)
 audio.chime([330,440,550],true)
 assert.equal(playing,2)
 audio.cancel()
 assert.equal(playing,0)
 assert.equal(nodes,0)
 audio.chime([200,300,400])
 document.hidden=true
 document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(nodes,0)
 document.hidden=false
 document.dispatchEvent(new Event('visibilitychange'))
 await gesture('pointerdown')
 await gesture('touchstart')
 assert.equal(calls,3)
 audio.toggle(false)
 await gesture('keydown')
 assert.equal(calls,3)
 audio.toggle(true)
 assert.equal(calls,4)
 audio.exit()
 assert.equal(closed,2)
 await gesture('keydown')
 audio.chime([100])
 unmount()
 assert.equal(nodes,0)
 assert.equal(closed,3)
 document.dispatchEvent(new Event('visibilitychange'))
 await gesture('pointerdown')
 assert.equal(calls,5)
})
test('HTML audio fallback uses a local WAV and quietly retries a denied play',async()=>{
 const gesture=env()
 let plays=0
 const elements=[]
 globalThis.Audio=class{
  constructor(src){
   assert.match(src,/^data:audio\/wav;base64,/)
   assert.equal(atob(src.split(',')[1]).slice(36,40),'data')
   elements.push(this)
  }
  async play(){plays++;if(plays===1)throw Error('blocked');this.paused=false}
  pause(){this.paused=true}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 await gesture('touchstart')
 await gesture('pointerdown')
 assert.equal(plays,2)
 assert.equal(elements[0].muted,false)
 audio.setVolume(0)
 audio.chime([123])
 assert.equal(plays,2)
 audio.setVolume(.25)
 audio.chime([123])
 assert.equal(plays,3)
 assert.equal(elements[0].volume,.25)
 unmount()
 assert.equal(elements[0].paused,true)
})
test('A cue during the first gesture waits for unlock and cannot cross a page hide',async()=>{
 const gesture=env()
 let resume,starts=0
 window.AudioContext=class{
  state='suspended'
  currentTime=0
  resume(){return new Promise(done=>{resume=()=>{this.state='running';done()}})}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}
  createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){starts++},stop(){}}}
  async close(){}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 await gesture('touchend')
 audio.chime([400])
 assert.equal(starts,0)
 resume();await Promise.resolve()
 assert.equal(starts,1)
 audio.setVolume(0)
 audio.chime([300])
 assert.equal(starts,1)
 audio.exit()
 audio.setVolume(.5)
 await gesture('touchend')
 audio.chime([500])
 await gesture('pagehide')
 resume();await Promise.resolve()
 assert.equal(starts,1)
 unmount()
})
test('Stopping a socket settles the pending read, detaches listeners and closes it exactly once',async()=>{
 globalThis.location={protocol:'https:',host:'test.local'}
 let closed=0
 const sockets=[]
 globalThis.WebSocket=class{
  readyState=1
  constructor(){sockets.push(this)}
  send(){}
  close(){closed++}
 }
 const channel=new RoomSocket()
 const pending=channel.read('view')
 const [ws]=sockets
 assert.equal(typeof ws.onmessage,'function')
 channel.stop()
 channel.stop()
 assert.equal(await pending,undefined)
 assert.equal(closed,1)
 for(const k of ['onopen','onmessage','onclose','onerror'])assert.equal(ws[k],null)
 const ctl=new AbortController()
 const stale=channel.read('old',4500,ctl.signal)
 const late=sockets[1].onmessage
 ctl.abort()
 const fresh=channel.read('new')
 assert.equal(await stale,undefined)
 late({data:JSON.stringify({status:200,data:{version:1}})})
 sockets[2].onmessage({data:JSON.stringify({status:200,data:{version:2}})})
 assert.equal((await fresh).data.version,2)
 channel.stop()
 assert.equal(closed,3)
})
test('Repeat guards stop held keys and double clicks, leaving other buttons available',()=>{
 const guard=guardClicks()
 const button={},other={}
 const event=(el,key,repeat=true)=>({target:{closest:()=>el},key,repeat,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}})
 for(const key of [' ','Enter']){
  const e=event(button,key)
  stopRepeat(e)
  assert(e.prevented&&e.stopped)
  const first=event(button,key,false)
  stopRepeat(first)
  assert(!first.prevented)
 }
 const one=event(button),two=event(button),three=event(other)
 guard(one);guard(two);guard(three)
 assert(!one.prevented&&two.prevented&&two.stopped&&!three.prevented)
})
test('A diagnostic loop cannot emit more than once per category in 30 seconds',()=>{
 const output=[],report=diagnostics(k=>output.push(k))
 for(let i=0;i<30000;i++)report('transport',i)
 report('art',1);report('transport',30000)
 assert.deepEqual(output,['transport','art','transport'])
})

test('Room reads reject malformed cards, counters, logs and placement bounds',async()=>{
 const {createRoom,view,apply}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','a',{name:'Test'},123)
 const get=()=>({...view(r,'a',123),version:1})
 assert(validView(get()))
 apply(r,'a',{action:'bot'},123)
 apply(r,'a',{action:'start'},123)
 const v=get()
 assert(validView(v))
 assert(validView({...view(r,null,123),version:1}))
 for(const delta of [{pile:-1},{discard:NaN},{debt:Infinity},{botTier:4},{cues:[null]},{log:[{}]},
  {hand:[{k:'constructor'}]},{players:[{...v.players[0],count:-2}]},
  {prompt:{kind:'insert',title:'Place',desc:'',options:[],until:-1}}]){
  assert.equal(validView({...v,...delta}),false)
 }
})
test('Snapshot order, lease and room guards survive reconnects and bound incoming logs',async()=>{
 const {acceptSnapshot,boundedView}=await import('../app/transport.ts')
 const v={me:'a',code:'ABCDEFG',version:10,step:4,leaseEpoch:30}
 assert(acceptSnapshot(null,v,true))
 for(const delta of [{version:9},{step:3},{version:undefined},{version:NaN},{leaseEpoch:29},{leaseEpoch:31},{code:'STUVWXY'},{me:'b'}]){
  assert(!acceptSnapshot(v,{...v,...delta}))
 }
 assert(!acceptSnapshot(v,{...v,version:9},true))
 assert(acceptSnapshot(v,{...v,version:11,leaseEpoch:31},true))
 const list=Array.from({length:1000},(_,i)=>i)
 const clipped=boundedView({...v,log:list,steals:list,cues:list,history:list})
 assert.equal(clipped.log.length,55)
 assert.equal(clipped.steals.length,128)
 assert.equal(clipped.history.length,40)
 assert.deepEqual(clipped.cues,list.slice(-8))
})
test('Room schema upgrades retain the original roster and reject unsupported saves and oversized queues',async()=>{
 const {snapshot}=await import('../game/lifecycle.ts')
 const {createRoom}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','a',{name:'Test'},123)
 delete r.schemaVersion;delete r.palette
 const load=(body,checkpoint=null)=>snapshot({code:r.code,data:JSON.stringify(body),checkpoint})
 const migrated=load(r).room
 assert.equal(migrated.schemaVersion,1)
 assert.deepEqual(migrated.players,r.players)
 assert(migrated.palette)
 assert.equal(load({...r,schemaVersion:99}).room,undefined)
 assert(load({...r,schemaVersion:99},JSON.stringify(migrated)).recovered)
 assert.equal(load({...r,queue:Array(65).fill({type:'end',who:r.host})}).room,undefined)
})
test('A capped attack history keeps all unpaid turns and rejects duplicate card IDs',async()=>{
 const {boundEvents,checkHandIds}=await import('../game/integrity.ts')
 const r={log:Array(120),queue:[],cues:Array(50),steals:Array(500),players:[{hand:[{id:'dup'}]},{hand:[{id:'dup'}]}],
  chain:Array.from({length:100},()=>({to:'a',added:3,remaining:2}))}
 assert.throws(()=>checkHandIds(r),/duplicate/)
 boundEvents(r)
 assert.equal(r.chain.length,64)
 assert.equal(r.chain.reduce((sum,l)=>sum+l.remaining,0),200)
 assert.deepEqual([r.log.length,r.cues.length,r.steals.length],[55,8,128])
})

test('Landing and lobby panels start opaque before room data arrives',async()=>{
 const {readFileSync}=await import('node:fs')
 const html=readFileSync('index.html','utf8')
 const css=readFileSync('app/globals.css','utf8')
 assert.match(html,/<meta name="color-scheme" content="only light">/)
 assert.match(css,/:root\s*\{[^}]*--paper:\s*#fff3d6\b/)
 assert.match(css,/\.paper\s*\{[^}]*background:\s*var\(--paper\)/)
 // The pop animation starts at 22% opacity. It belongs on the artwork only.
 for(const [,body] of css.matchAll(/\.(?:entry|paper|roster|rules)\s*\{([^}]*)\}/g))
  assert.doesNotMatch(body,/(?:^|;)\s*(?:animation(?:-name)?|opacity|filter)\s*:/)
})

test('Pages service worker cleans up legacy caches without serving old CSS',async()=>{
 const {cleanupScript}=await import('../worker/cache.ts')
 const {runInNewContext}=await import('node:vm')
 const handlers={},deleted=[]
 runInNewContext(cleanupScript('current'),{
  self:{addEventListener:(event,fn)=>{handlers[event]=fn},clients:{claim:async()=>{},matchAll:async()=>[]}},
  caches:{keys:async()=>['ep-v1','exploding-puppies:css','other-app'],delete:async key=>deleted.push(key)}
 })
 assert.equal(handlers.fetch,undefined)
 let activation
 handlers.activate({waitUntil:task=>{activation=task}})
 await activation
 assert.deepEqual(deleted,['ep-v1','exploding-puppies:css'])
})
