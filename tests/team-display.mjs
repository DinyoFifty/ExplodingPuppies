import {game,opponents} from './team-fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'

const {view}=await import('../game/engine.ts')
const {matches,partnerFlags}=await import('../app/stack.ts')
const {Board,TeamRoster,Winner,Spectator,HistoryPanel,ReactionTray}=await tsImport('../app/play.tsx',import.meta.url)
const render=(component,r)=>renderToStaticMarkup(createElement(component,{r:{...r,receivedAt:Date.now()}}))
const count=(html,part)=>html.split(part).length-1
const strip=html=>html.split('class="tableplayers"')[1].split('class="turnSlot"')[0]
const text=html=>html.replace(/<[^>]*>/g,'')

test('Shared highlights agree with selecting each physical card first, including queued and special plays',()=>{
 const {r,deal,show,owner}=opponents(5)
 deal(0,'plusPlus','plusPlus','god','clone','dog4','dog4','attack','attack','skip','zombie','feed','alterNow','nope')
 owner(1).dead=true
 for(const combos of [false,true]){
  r.combos=combos
  for(const v of [show(0),show(2),{...show(2),queuedShuffle:owner(0).hand[10].id}]){
   assert.deepEqual(partnerFlags(v),v.hand.map((_,i)=>matches(v,[i]).length>0))
  }
 }
})

test('Two through five teammates share one chip per team, one clock and one hand, keeping host and controller distinct',()=>{
 for(const size of [2,3,4,5]){
  const {r,owner,id,deal,show}=opponents(size)
  const team=owner(0)
  deal(0,'attack','skip','favor')
  team.activeMember=id(2)
  team.rotationIndex=1
  r.debt=3
  r.untimed=false
  const host=render(Board,show(0)),control=render(Board,show(2)),chips=strip(host)
  assert.equal(count(chips,'playerchip '),12-2*size)
  assert.equal(count(chips,'teamChip '),2)
  assert.equal(count(chips,'class="teammate"'),2*size)
  assert.equal(count(chips,'aria-label="Controller"'),2)
  assert.equal(count(chips,'aria-label="Host"'),1)
  assert(chips.split('data-spot="'+id(0)+'"')[1].split('class="teammate"')[0].includes('aria-label="Host"'))
  assert(chips.split('data-spot="'+id(2)+'"')[1].split('class="teammate"')[0].includes('aria-label="Controller"'))
  assert.equal(count(host,'class="clock '),1)
  assert.equal(count(host,'data-card-id='),3)
  assert.match(text(host),/Watching Pup 2 · Next /)
  assert.match(text(host),/Shared hand 3/)
  assert.match(text(control),/You control · Next /)
  assert.match(text(control),/3 turns left/)
  assert.match(host,/data-spot="pile" disabled/)
  assert.doesNotMatch(control,/data-spot="pile" disabled/)
  assert.equal(strip(control).split('class="teammate"')[1].includes('Pup 0'),true)
 }
})

test('Three independent teams have separate indicators, names, shared protection, effects and claims',()=>{
 const {r,play,give,id,show}=game(10)
 for(const i of [0,1,2]){
  give(i,'twins')
  r.active=id(i)
  play(i,[0],id(i+3))
 }
 const [a,b]=r.teams
 a.protection.push('skip','skip','attack')
 a.hipBat=5
 b.claim={by:a.id,card:'take',remaining:4}
 const chips=strip(render(Board,show(1)))
 assert.equal(count(chips,'teamChip '),3)
 assert.equal(new Set([...chips.matchAll(/--team:(#[a-f0-9]+)/g)].map(m=>m[1])).size,3)
 const roster=text(render(TeamRoster,show(1)))
 assert.equal(count(roster,'Tower of Power · 3 left'),1)
 assert.equal(count(roster,'Hip Bat · 5 sequences left'),1)
 assert.equal(count(roster,'Next 4 draws go to Team A'),1)
 assert.match(text(render(Board,show(1))),/Next 4 draws → Team A/)
 const spectator=render(Spectator,view(r,null,r.time))
 assert.equal(count(spectator,'class="teamRoster"'),7)
 assert(!spectator.includes('data-card-id='))
 assert.equal(count(spectator,'aria-label="Host"'),1)
})

test('A team prompt separates the assigned decision from watching, reaction and public target controls',()=>{
 const {r,show,deal,owner,id}=opponents(3)
 deal(1,'skip','attack')
 const shared={...show(0),focus:id(2),prompt:{kind:'order',title:'Alter',desc:'Reorder',cards:['attack','skip'],options:[],until:r.time+3000}}
 const watch=render(Board,{...shared,prompt:{...shared.prompt,readOnly:true}})
 assert.match(text(watch),/Watching Pup 2 decide/)
 assert.doesNotMatch(watch,/Confirm order/)
 assert.match(text(render(Board,{...shared,me:id(2)})),/You decide for your team/)
 const target={kind:'target',title:'Favor',desc:'Choose a rival',options:[{v:owner(1).id,label:'Pup 1',dog:1}]}
 assert.match(text(render(Board,{...shared,prompt:target})),/Team A · Pup 1With Pup 3 · Pup 52 cards/)
 const prompt={kind:'block',title:'Nope?',desc:'A move',until:123,options:[{label:'Pass',v:'pass'}]}
 assert.match(render(ReactionTray,{...shared,prompt}),/First team response counts/)
 const next=show(0)
 next.players[2].connected=false
 assert.match(text(render(Board,next)),/You control · Next Pup 4/)
})

test('An Ultra teammate sees a preview bar and the planned order without a decision clock or controls',()=>{
 const {r,show,deal,play}=opponents(2)
 deal(0,'see')
 play(0)
 r.players[0].bot=true
 r.botTier=3
 const v=show(2)
 const decision=prompt=>render(Board,{...v,prompt,untimed:false}).split('class="decision"')[1]
 const peek=decision(v.prompt)
 assert.match(peek,/class="timebar"/)
 assert.doesNotMatch(peek,/class="clock|Got it/)
 assert.equal(count(peek,'class="orderline"'),3)
 const order=decision({...v.prompt,kind:'order',options:[],cards:['attack','skip'],draft:{revision:0,order:[1,0]}})
 assert.match(text(order),/1Skip2Attack/)
 assert.doesNotMatch(order,/Move card|Confirm order/)
 const normal=decision({...v.prompt,previewUntil:undefined})
 assert.match(normal,/class="clock/)
 assert.doesNotMatch(normal,/class="timebar"/)
})

test('A watched Ultra bot has no placeholder placement, but a saved position stays visible',()=>{
 const {r,show,deal,take,act,choose}=opponents(2)
 deal(0,'zombie')
 r.deck.unshift(take('boom'))
 act(0,'draw')
 choose(0,show(0).prompt.options.find(o=>o.card==='zombie').v)
 assert.equal(show(0).prompt.kind,'insert')
 assert.match(render(Board,show(0)),/type="range"/)
 r.players[0].bot=true
 r.botTier=3
 const v=show(2),html=render(Board,v)
 assert.match(html,/class="timebar"/)
 assert.doesNotMatch(html,/Position 1 of|type="range"|Place card/)
 const saved=render(Board,{...v,prompt:{...v.prompt,draft:{revision:1,v:'3'}}})
 assert.match(text(saved),/Position 4 of/)
 assert.doesNotMatch(saved,/Place card/)
})

test('A takeover watcher sees the interceptor, never controls the claim or confuses the saver with the controller',()=>{
 const {show,id}=opponents(3)
 const prompt={kind:'claim',title:'Take over?',desc:'Pup 1 used a save.',until:3000,
  options:[{v:'takeOver',label:'Take over',card:'takeOver'},{v:'pass',label:'Pass'}]}
 const watch={...show(2),focus:id(1),prompt:{...prompt,readOnly:true}}
 const board=render(Board,watch),tray=render(ReactionTray,watch)
 for(const html of [board,tray]){
  assert.match(text(html),/Watching Pup 0 decide/)
  assert.doesNotMatch(text(html),/Watching Pup 1 decide|First team response/)
 }
 assert.equal(count(board,'disabled="" class="option '),2)
 assert(!tray.includes('data-cue="pass"'))
 const controls=render(ReactionTray,{...show(0),focus:id(1),prompt})
 assert(controls.includes('data-cue="pass"'))
 assert.doesNotMatch(text(controls),/First team response/)
})

test('Team wins and placement credit each member while private history names the individual actor',()=>{
 const {r,show,id,owner}=opponents(2)
 const seat=show(2)
 const steal={kind:'two',seq:1,turn:2,card:'skip',by:id(0),from:id(1),mine:true,result:'hand'}
 assert.match(text(render(HistoryPanel,{...seat,steals:[steal]})),/Pup 0 took Skip from Pup 1/)
 assert.match(text(render(HistoryPanel,{...show(3),steals:[{...steal,mine:false}]})),/Pup 0 took your team’s Skip/)
 r.phase='end'
 r.winner=owner(0).id
 owner(0).placement=1
 owner(1).placement=2
 const winner=render(Winner,show(2))
 assert.match(text(winner),/Your team wins!/)
 assert.equal(count(winner,'#1 · Team B'),2)
 assert.equal(count(winner,'#2 · Team A'),2)
 assert(!winner.includes('Back to lobby'))
 assert(render(Winner,show(0)).includes('Back to lobby'))
 assert.match(text(render(Winner,show(1))),/Team B wins!/)
 assert.match(text(render(Spectator,view(r,null,r.time))),/Team B won/)
})

test('Each visible turn has one current marker even on a Twins handoff or in Ultrafast',()=>{
 const {r,owner,show}=opponents(3)
 const team=owner(0)
 r.active=team.id
 for(const [index,player] of team.members.entries()){
  team.rotationIndex=index
  team.activeMember=player
  for(const botTier of [0,3]){
   const view={...show(0),botTier}
   const chips=strip(render(Board,view))
   assert.equal(count(chips,'class="turnMarker"'),1)
   assert.equal(count(chips,'aria-current="true"'),1)
   assert.equal(chips.includes('data-instant="true"'),botTier===3)
   assert(chips.split('data-spot="'+player+'"')[1].split('class="teammate"')[0].includes('aria-label="Controller"'))
  }
 }
})
