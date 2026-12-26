import assert from 'node:assert/strict'
import {test} from 'node:test'
import {act,createElement} from 'react'
import {createRoot} from 'react-dom/client'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'
import {editOrder,finishOrder,moveSlot,orderStatus} from '../app/hand-order.ts'
import {packList} from '../game/model.ts'
import {bindHandDrag} from '../app/hand-drag.ts'

const {Board}=await tsImport('../app/play.tsx',import.meta.url)
const {useHandOrder}=await tsImport('../app/use-hand-order.ts',import.meta.url)
const hand=[{id:'a',k:'defuse'},{id:'b',k:'skip'},{id:'c',k:'attack'}]
const dealt=hand.map(c=>c.id)
const moved=moveSlot(dealt,0,2)
const sortedIds=['c','a','b']

function board(layout,layoutVersion,sorted){
 const player={id:'me',name:'Pup',dog:0,bot:false,dead:false,marks:[],count:3}
 const r={phase:'play',host:'me',me:'me',match:'round',active:'other',first:'me',
  players:[player,{...player,id:'other',dog:1,name:'Teammate'}],packs:packList,revive:true,
  balanced:true,hand,legal:hand.map(()=>false),steals:[],log:[],direction:1,debt:1,untimed:true,
  turn:6,pile:20,discard:3,top:'skip',godFree:true,layout,layoutVersion}
 const html=renderToStaticMarkup(createElement(Board,{r,sorted}))
 return {ids:[...html.matchAll(/data-card-id="(\w+)"/g)].map(m=>m[1]),html}
}

test('Teammates see the same order off turn regardless of personal sort preferences, including revision zero',()=>{
 for(const sorted of [false,true]){
  const {ids,html}=board(moved,0,sorted)
  assert.deepEqual(ids,moved)
  assert.match(html,/Sort hand/)
  assert.match(html,/Reset order/)
  const reset=board(dealt,1,sorted)
  assert.deepEqual(reset.ids,dealt)
  assert.doesNotMatch(reset.html,/Reset order/)
 }
 assert.deepEqual(board(moved,undefined,true).ids,sortedIds)
 assert.deepEqual(board(moved,undefined,false).ids,moved)
})

test('Rapid drags wait for the exact acknowledged order and never overwrite a different teammate edit',()=>{
 const first=editOrder(moved,0,undefined,dealt)
 assert.equal(orderStatus(first,0,dealt),'ready')
 const second=editOrder(moveSlot(moved,1,0),0,first,dealt)
 assert.equal(orderStatus(second,0,dealt),'waiting')
 const next=finishOrder(first,second,true)
 assert.equal(orderStatus(next,1,moved),'ready')
 assert.equal(next.layoutVersion,1)
 assert.equal(orderStatus(next,1,sortedIds),undefined)
 assert.equal(orderStatus(next,2,moved),undefined)
 assert.equal(orderStatus(next,1,[...moved,'d']),undefined)
 assert.equal(finishOrder(first,second,false),undefined)
 assert.equal(finishOrder(first,first,true),undefined)
})

test('A pending solo layout cannot enter a team or roll back a newer shared order',()=>{
 const solo=editOrder(moved,undefined,undefined,dealt)
 assert.equal(orderStatus(solo,0,dealt),undefined)
 const reset=editOrder([],3,solo,dealt)
 assert.equal(orderStatus(reset,undefined,undefined),undefined)
 assert.equal(orderStatus(reset,3,moved),'ready')
 const follow=editOrder(sortedIds,3,reset,dealt)
 assert.equal(orderStatus(follow,4,dealt),'ready')
 assert.equal(orderStatus(follow,4,moved),undefined)
 const independent=editOrder(moved,4,reset,dealt)
 assert.deepEqual(finishOrder(reset,independent,false),independent)
 assert.equal(orderStatus(independent,4,sortedIds),'ready')
})

test('A same-tab rejoin releases the shared hand before an old request returns',async t=>{
 // Mount just the hook. No hand tiles, geometry or animation frames are needed.
 const noop=()=>{},window={HTMLIFrameElement:class{}}
 const doc={defaultView:window,addEventListener:noop}
 const env={window,IS_REACT_ACT_ENVIRONMENT:true,requestAnimationFrame:()=>1,cancelAnimationFrame:noop}
 for(const [key,value] of Object.entries(env)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key)
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})
  globalThis[key]=value
 }
 const root=createRoot({nodeType:1,tagName:'DIV',ownerDocument:doc,addEventListener:noop,removeEventListener:noop})
 const r={hand,players:[],match:'round',me:'me',step:7,leaseEpoch:1,layout:dealt,layoutVersion:0}
 const requests=[]
 let editor
 const send=cmd=>new Promise(resolve=>requests.push({cmd,resolve}))
 function Hand({session}){
  editor=useHandOrder(r,false,noop,send,false,false,false,noop,session)
  return null
 }
 const render=session=>act(async()=>root.render(createElement(Hand,{session})))
 const move=i=>act(async()=>editor.onKey({altKey:true,key:'ArrowRight',preventDefault:noop,target:{closest:()=>({})}},i))
 try{
  await render(0)
  await move(0)
  await render(0)
  assert.deepEqual(editor.indices,[1,0,2])
  await render(1)
  assert.deepEqual(editor.indices,[0,1,2])
  await move(1)
  assert.equal(requests.length,2)
  assert.deepEqual(requests[1].cmd.layout,['a','c','b'])
  assert.equal(requests[1].cmd.layoutVersion,0)
  await act(async()=>requests[0].resolve(undefined))
  assert.deepEqual(editor.indices,[0,2,1])
  assert.equal(requests.length,2)
  r.layout=requests[1].cmd.layout
  r.layoutVersion++
  await render(2)
  await act(async()=>requests[1].resolve(undefined))
  assert.deepEqual(editor.indices,[0,2,1])
 }finally{await act(async()=>root.unmount())}
})

function dragHarness(t){
 let now=0,frame,scrolled=0,reads=0
 t.mock.method(performance,'now',()=>now)
 class Tile extends EventTarget{
  isConnected=true
  classes=new Set()
  classList={toggle(){},add:c=>this.classes.add(c),remove:(...names)=>names.forEach(c=>this.classes.delete(c))}
  dataset={}
  style={removeProperty(){}}
  children=[]
  offsetLeft=0
  offsetWidth=80
  offsetHeight=120
  offsetTop=60
  closest(q){return q==='.inhand'?this:null}
  querySelector(q){return q==='.face'?this:null}
  setAttribute(){}
  appendChild(){}
  remove(){}
  getBoundingClientRect(){reads++;return {left:0,top:0,width:360,height:3000,bottom:3000}}
 }
 const win=Object.assign(new EventTarget(),{setTimeout,clearTimeout,matchMedia:()=>({matches:false}),scrollBy:(_,y)=>{scrolled+=y}})
 const env={innerHeight:844,Element:Tile,document:Object.assign(new EventTarget(),{createElement:()=>new Tile()}),
  window:win,requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=undefined}}
 for(const [key,value] of Object.entries(env)){
  const original=Object.getOwnPropertyDescriptor(globalThis,key)
  t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key]})
  globalThis[key]=value
 }
 const render=ms=>{now+=ms;const paint=frame;frame=undefined;paint?.(now)}
 return {Tile,win,render,get reads(){return reads},get scrolled(){return scrolled},get frame(){return frame},reset(){reads=scrolled=0}}
}

test('Touch reorder lifts at 180 ms, while taps and early swipes remain native',t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const {Tile}=dragHarness(t)
 const rack=new Tile(),other=new Tile(),moves=[]
 other.offsetLeft=100
 rack.querySelectorAll=()=>[rack,other]
 const drag=bindHandDrag(rack,(...move)=>moves.push(move),()=>{},()=>{})
 function touch(kind,x=40,y=120){
  const finger={identifier:1,clientX:x,clientY:y}
  return rack.dispatchEvent(Object.assign(new Event('touch'+kind,{cancelable:true}),
   {touches:kind==='end'?[]:[finger],changedTouches:[finger]}))
 }
 try{
  touch('start')
  t.mock.timers.tick(120)
  assert(touch('end'))
  touch('start')
  t.mock.timers.tick(100)
  assert(touch('move',40,132))
  t.mock.timers.tick(180)
  assert(touch('end'))
  assert.equal(rack.dataset.arranging,undefined)
  touch('start')
  t.mock.timers.tick(179)
  assert.equal(rack.dataset.arranging,undefined)
  t.mock.timers.tick(1)
  assert(rack.classes.has('handFloat'))
  assert.equal(touch('move',140),false)
  assert.equal(touch('end',140),false)
  assert.deepEqual(moves,[[0,1]])
 }finally{drag.dispose()}
})

test('A new swipe releases a held card even if the previous touchend was lost',t=>{
 const {Tile,win}=dragHarness(t)
 const rack=new Tile(),other=new Tile()
 rack.querySelectorAll=()=>[rack,other]
 let hold
 win.setTimeout=fn=>{hold=fn;return 1}
 const drag=bindHandDrag(rack,()=>assert.fail('Interrupted drag committed'),()=>{},()=>{})
 const touch=(type,y)=>rack.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{
  touches:[{identifier:0,clientX:40,clientY:y}]
 }))
 try{
  touch('touchstart',140)
  hold()
  assert.equal(touch('touchmove',125),false)
  touch('touchstart',140)
  assert.equal(touch('touchmove',90),true)
  assert.equal(rack.dataset.arranging,undefined)
  assert(!rack.classes.has('handFloat'))
 }finally{drag.dispose()}
})

test('A held card sleeps while stationary and scrolls the same distance across refresh rates',t=>{
 const harness=dragHarness(t)
 const {Tile,win,render}=harness
 for(const hz of [60,90,120]){
  const rack=new Tile(),other=new Tile()
  other.offsetLeft=100
  rack.querySelectorAll=()=>[rack,other]
  const drag=bindHandDrag(rack,()=>assert.fail('Canceled drag committed'),()=>{},()=>{})
  const move=y=>win.dispatchEvent(Object.assign(new Event('pointermove'),{pointerId:1,buttons:1,clientX:50,clientY:y}))
  rack.dispatchEvent(Object.assign(new Event('pointerdown'),{pointerType:'mouse',button:0,pointerId:1,isPrimary:true,clientX:50,clientY:110}))
  move(300)
  render(16)
  harness.reset()
  for(let i=0;i<hz;i++)render(1000/hz)
  assert.equal(harness.reads,0)
  move(820);move(840)
  for(let i=0;i<hz;i++)render(1000/hz)
  assert.equal(harness.reads,hz)
  assert.equal(harness.scrolled,840)
  render(1000)
  assert(harness.scrolled<=869)
  drag.dispose()
  assert.equal(harness.frame,undefined)
 }
})

test('A drag leans with movement, commits immediately, then lands only in the expected slot',t=>{
 const {Tile,win,render}=dragHarness(t)
 for(const mode of ['normal','reduced','off','replaced','outside']){
  const rack=new Tile(),other=new Tile(),moves=[]
  other.offsetLeft=100
  const face=new Tile()
  face.cloneNode=()=>assert.fail('A drag must not clone the movie')
  rack.children=[face]
  win.matchMedia=()=>({matches:mode==='reduced'})
  rack.appendChild=()=>assert.fail('A drag must reuse the live card')
  rack.querySelectorAll=()=>[rack,other]
  rack.querySelector=q=>q==='.face'?face:null
  face.getBoundingClientRect=()=>({left:100,top:60,width:80})
  face.animate=(keys,opts)=>({keys,opts})
  rack.animate=()=>({})
  const drag=bindHandDrag(rack,(...move)=>moves.push(move),()=>{},()=>{},()=>mode!=='off')
  const pointer=(name,x)=>(name==='pointerdown'?rack:win).dispatchEvent(Object.assign(new Event(name),
   {pointerType:'mouse',button:0,buttons:1,pointerId:1,isPrimary:true,clientX:x,clientY:110}))
  pointer('pointerdown',50)
  pointer('pointermove',220)
  assert(face.classes.has('handFloat'))
  assert.equal(face.style.width,'80px')
  const decorated=mode!=='off'&&mode!=='reduced'
  assert.match(face.style.transform,decorated?/rotate\(5deg\)/:/rotate\(0deg\)/)
  pointer('pointermove',140)
  render(16)
  assert.match(face.style.transform,decorated?/rotate\(-5deg\)/:/rotate\(0deg\)/)
  pointer('pointerup',mode==='outside'?600:140)
  assert(!face.classes.has('handFloat'))
  assert.deepEqual(moves,mode==='outside'?[]:[[0,1]])
  const animations=drag.land(mode==='replaced'?[rack,other]:[other,rack])
  if(mode==='normal'){
   assert.match(animations[1].keys[0].transform,/translate3d\(-10px,-68px,0\) rotate\(-5deg\)/)
   assert(animations[1].opts.duration<=160)
  }else assert.deepEqual(animations,[])
  assert.deepEqual(drag.land([other,rack]),[])
  drag.dispose()
 }
})
