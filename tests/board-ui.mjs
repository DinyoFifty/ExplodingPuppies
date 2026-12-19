import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'
import {cards,label,packList,pups,colors,botPaces} from '../game/model.ts'

const {Board,Reveals}=await tsImport('../app/play.tsx',import.meta.url)
const {Avatar,DeckList}=await tsImport('../app/ui.tsx',import.meta.url)
const render=(component,props)=>renderToStaticMarkup(createElement(component,props))
const human={id:'me',name:'Luna',dog:0,bot:false,dead:true,marks:[],count:0}
const bots=[{...human,id:'a',name:'Scout',dog:1,bot:true,dead:false,count:4},
 {...human,id:'b',name:'Bean',dog:11,bot:true,dead:false,count:6}]
const table={phase:'play',host:'me',me:'me',match:'fixture',active:'a',first:'me',players:[human,...bots],
 packs:packList,revive:true,balanced:true,hand:[],steals:[],log:[],direction:1,debt:1,untimed:true,turn:6,pile:20,discard:3,top:'skip',godFree:true}
const board=props=>render(Board,{r:{...table,...props}})

test('Host sees all four bot speed states while alive, out or waiting for a revival',()=>{
 const alive={...human,dead:false}
 const guest={...alive,id:'guest',dog:7}
 for(const players of [[alive,...bots],[alive,guest,...bots],[human,guest,...bots],[human,...bots],[alive,guest]]){
  for(const [botTier,{name}] of botPaces.entries()){
   const html=board({players,active:players.at(-1).id,botTier})
   const next=botPaces[(botTier+1)%botPaces.length].name.toLowerCase()
   assert(html.includes('Bot speed: '+name+'. Tap for '+next+' speed.'))
   const icon=html.split('class="botSpeed"')[1].split('</svg>')[0]
   assert(!icon.includes('disabled'))
   assert.equal(icon.match(/<path /g).length,3)
   assert.equal(icon.match(/class="lit"/g)?.length??0,botTier)
  }
 }
 const own=board({players:[alive,...bots],active:alive.id,revive:false})
 assert.match(own,/Draw &amp; end turn/)
 assert.match(own,/class="botSpeed"/)
 assert(!board({pausedAt:100}).includes('class="botSpeed"'))
 assert(!board({me:guest.id,players:[alive,guest,...bots]}).includes('class="botSpeed"'))
 const group={me:guest.id,players:[human,{...guest,dead:true},...bots]}
 assert.match(board(group),/class="botSpeed"[^>]* disabled/)
 assert.doesNotMatch(board({...group,revive:false}),/class="botSpeed"[^>]* disabled/)
 assert.match(board({...group,revive:false}),/class="botSpeed"/)
})
test('The host can still respond to a Nope window at every speed',()=>{
 const until=Date.now()+10000
 const pending={who:'a',name:'Skip',cards:['skip'],n:0,until}
 const prompt={kind:'block',until,options:[{v:'nope',label:'Play a Nope',card:'nope'},{v:'pass',label:'Pass'}]}
 for(const botTier of botPaces.keys()){
  const html=board({players:[{...human,dead:false},...bots],botTier,pending,prompt,now:until-10000,receivedAt:Date.now()})
  assert.match(html,/class="botSpeed"/)
  assert.match(html,/Play a Nope/)
  assert.match(html,/>Pass</)
  assert.match(html,/class="timebar"/)
 }
})
test('Three of a kind filters stale options by the active packs and rule switches',()=>{
 const options=Object.keys(cards).map((card,i)=>({card,label:label(card,true),v:String(i)}))
 const prompt={kind:'request',title:'Ask Scout',desc:'Choose a card.',options}
 const available=(packs,more={})=>board({packs,players:[{...human,dead:false},...bots],prompt,...more}).split('class="options ')[1]
 const base=available(['zombie'])
 assert.match(base,/aria-label="Nope"/)
 for(const [pack,keys] of Object.entries({bark:['bark','take','alterNow'],good:['god','heck','arm'],implode:['reverse','implode'],streak:['streak','mark']})){
  const enabled=available(['zombie',pack])
  for(const k of keys){
   const attr='aria-label="'+label(k,true)+'"'
   assert(!base.includes(attr))
   assert(enabled.includes(attr))
  }
 }
 const plain=available(packList,{revive:false})
 for(const k of ['feed','grave','haunt','curse','devil','tower'])assert(!plain.includes('aria-label="'+label(k,true)+'"'))
 assert(available(packList,{curse:true}).includes('aria-label="Curse of the Dog Butt"'))
})
test('All breed labels and sprite positions are unique',()=>{
 assert.equal(colors.length,pups.length)
 assert.equal(new Set(pups).size,12)
 const positions=pups.map((breed,dog)=>{
  const html=render(Avatar,{dog})
  assert(html.includes('aria-label="'+breed+'"'))
  return html.match(/background-position:([^"]+)/)[1]
 })
 assert.equal(new Set(positions).size,12)
})
test('Deck breakdown shows pre-deal totals, eight-card hands and Tower reserve',()=>{
 const totals=[45,63,85,103,123,143,163,183,203]
 totals.forEach((total,i)=>{
  const n=i+2
  const html=render(DeckList,{r:{...table,phase:'lobby',players:Array(n),curse:true}})
  assert(html.includes(n+' players · '+total+' cards · '+(total-8*n-(n>=4?6:0))+' in the draw pile'))
 })
})

test('Multiple placements stay readable together at every speed without replaying expired log entries',()=>{
 const placement={slot:3,total:16,watch:true}
 const log=[{seq:4,key:'boom',placement,revealUntil:4000},
   {seq:3,key:'up',placement:{...placement,slot:1,total:15},revealUntil:3900},
   {seq:2,key:'up',text:'Public summary',revealUntil:3900},
   {seq:1,key:'bark',text:'Old result',revealUntil:999}]
 for(const botTier of botPaces.keys()){
   const html=render(Reveals,{r:{...table,botTier,log,now:1000}})
   assert.match(html,/Clairvoyance NOW/)
   assert.match(html,/#3 of 16 from the top/)
   assert.match(html,/#1 of 15 from the top/)
   assert.doesNotMatch(html,/Public summary|Old result/)
 }
})
