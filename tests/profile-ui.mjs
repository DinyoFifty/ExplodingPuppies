import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'

const {Reviews,reviewSwipe}=await tsImport('../app/reviews.tsx',import.meta.url)
const {Landing,StatsPanel,pupSwipe,Header,Modal}=await tsImport('../app/ui.tsx',import.meta.url)
const render=(component,props)=>renderToStaticMarkup(createElement(component,props))
test('The first portrait shows the Corgi without waiting for the sprite and respects saved pups',()=>{
 const entry=dog0=>render(Landing,{saved:[],name0:'',dog0,initial:''})
 assert.match(entry(0),/class="pup corgi" role="img" aria-label="Corgi"><\/span>/)
 const saved=entry(1)
 assert.match(saved,/class="pup"[^>]*aria-label="Husky"/)
 assert.doesNotMatch(saved,/class="pup corgi"/)
})
test('Only a deliberate horizontal swipe cycles the portrait, in the same order as the arrows',()=>{
 assert.equal(pupSwipe(-54,12),1)
 assert.equal(pupSwipe(28,-2),-1)
 for(const [x,y] of [[0,0],[-27,0],[12,58],[40,-40],[-42,28]])assert.equal(pupSwipe(x,y),0)
})
test('The home emblem stays on Pick your pup and is absent from Join room',()=>{
 const entry=initial=>render(Landing,{saved:[],name0:'',dog0:1,initial})
 assert.match(entry(''),/class="logoArt".*Pick your pup/s)
 assert.match(entry(''),/<img src="\/puppies\.webp"/)
 assert.match(entry(''),/alt="Puppy Panic"/)
 const html=readFileSync('index.html','utf8')
 assert.match(html,/<title>Puppy Panic<\/title>/)
 assert.match(html,/href="\/puppies-small\.webp" as="image" media="\(max-width:735px\)"/)
 assert.match(html,/href="\/puppies\.webp" as="image" media="\(min-width:736px\)"/)
 assert.doesNotMatch(html,/href="\/dogs\.webp/)
 const join=entry('TESTAAA')
 assert.match(join,/Join room/)
 assert.doesNotMatch(join,/logoArt|logoFallback|puppies\.webp|Puppy Panic/i)
})
test('Stats distinguish unavailable, saved and current totals without truncating large numbers',()=>{
 const s={games:140,wins:70,saves:88,tricks:24867,draws:100002,deaths:70}
 const saved=render(StatsPanel,{s,fail:true})
 assert.match(saved,/role="status"[^>]*>[^<]*Showing saved totals/)
 for(const v of [s.tricks,s.draws,'50%'])assert(saved.includes('>'+v+'</b>'))
 assert.doesNotMatch(render(StatsPanel,{s,fail:false}),/Showing saved totals/)
 assert.match(render(StatsPanel,{s:null,fail:true}),/Stats are unavailable/)
 assert.match(render(StatsPanel,{s:null,fail:false}),/Getting your stats/)
})
test('Only a deliberate horizontal swipe selects a Round stats view',()=>{
 assert.equal(reviewSwipe(-44,5),'trends')
 assert.equal(reviewSwipe(70,-22),'round')
 for(const [dx,dy] of [[0,0],[43,1],[-43,0],[-55,40],[20,-120],[100,100]]){
  assert.equal(reviewSwipe(dx,dy),null)
 }
})
test('Only the four navigation icons opt into motion and reading titles are opt-in',()=>{
 const home=render(Header,{room:null,sound:true})
 assert.deepEqual(Array.from(home.matchAll(/data-nav-icon="([^"]+)"/g),m=>m[1]),['help','trophy','sound','settings'])
 assert.match(render(Modal,{title:'How to play',collapseTitle:true}),/data-reading="true"/)
 assert.doesNotMatch(render(Modal,{title:'Delete My Data'}),/data-reading/)
})
test('All six multiplayer reports appear at Eastern finish times and fill 30% progress',()=>{
 const tz=process.env.TZ
 try{
  process.env.TZ='America/New_York'
  const history=[60,46,40,33,24,11].map(m=>({finished:Date.parse('2026-12-18T07:00:00-05:00')+m*60000,
   match:String(m),people:3,size:3,revive:true,ms:50000,turns:10,waits:{count:0},held:[],pool:[],ratings:[]}))
  history.push({...history[0],people:1,match:'practice'})
  const props={history,list:history}
  const trends=render(Reviews,props)
  assert.match(trends,/aria-label="Round stats view" data-trends="true"/)
  assert.doesNotMatch(trends,/aria-label="Completed round"/)
  assert.match(trends,/6 \/ 20 games/)
  assert.match(trends,/width:30%/)
  const rounds=render(Reviews,{...props,match:'11'})
  for(const game of history)assert(rounds.includes(new Date(game.finished).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})))
  assert(rounds.includes('America/New_York'))
 }finally{if(tz)process.env.TZ=tz;else delete process.env.TZ}
})
test('Each saved room has a separate remove control and only one submit button creates a room',()=>{
 const saved=[{code:'ABCDEFG',phase:'lobby',dog:0,total:2},{code:'HJKLMNP',phase:'play',dog:9,total:3}]
 const html=render(Landing,{saved,name0:'Luna',dog0:9,initial:''})
 for(const s of saved)assert(html.includes('Remove room '+s.code))
 assert.equal(html.match(/type="submit"/g).length,1)
 assert(html.includes('value="Luna"'))
 assert(html.includes('Terrier'))
})
test('The initial server render never flashes the default form before identity hydration',async()=>{
 const {default:Home}=await tsImport('../app/page.tsx',import.meta.url)
 const initial=render(Home,{})
 // The dotted surface must be a sibling, so the fixed controls cannot clip it.
 assert.match(initial,/class="scene bright".*class="dots".*<\/div><main class="home/s)
 assert.match(initial,/Shuffling/)
 assert.doesNotMatch(initial,/Enter your name|Corgi|Return to lobby|My stats/)
})

test('A starred pup supersedes the last pick without making either button submit the form',t=>{
 globalThis.localStorage={getItem:k=>({'ep.guest':'test','ep.favoritePup.test':'0'})[k]}
 t.after(()=>{delete globalThis.localStorage})
 const html=render(Landing,{saved:[],name0:'Luna',dog0:1,initial:''})
 assert.match(html,/aria-label="Favorite pup" aria-pressed="true"/)
 assert.match(html,/fill="var\(--gold\)"/)
 assert.doesNotMatch(html,/pinInk|pinSpark/)
 assert.match(html,/>Corgi<.*aria-label="Random pup"/s)
 assert.equal(html.match(/type="submit"/g).length,1)
})

test('Saved rooms count down from directory timestamps and tolerate old entries',t=>{
 t.mock.method(Date,'now',()=>10000)
 const room={code:'ABCDEFG',phase:'lobby',dog:0,total:2}
 const home=s=>render(Landing,{saved:[s],name0:'',dog0:1,initial:''})
 assert.match(home({...room,expiresAt:10000+61*60000}),/Expires in 1h 1m/)
 assert.doesNotMatch(home(room),/Expires in/)
 assert.match(home({...room,expiresAt:10001+120*60000}),/Expires in 2h</)
 assert.match(home({...room,expiresAt:9999}),/May have expired/)
})

test('Achievements reflect existing lifetime stats, tier boundaries and completed tracks',()=>{
 const s={games:10,wins:1,saves:101,tricks:99,draws:0,deaths:0}
 const html=render(StatsPanel,{s,fail:false})
 assert.match(html,/Lifetime achievements · 8\/24/)
 assert.match(html,/Rounds completed · 10 \/ 50/)
 assert.match(html,/Close call.*Complete.*Successful saves · 101/s)
 assert.equal(render(StatsPanel,{s}),html)
})
