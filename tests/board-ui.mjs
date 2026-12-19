import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'
import {cards,label,packList,pups,colors,botPaces} from '../game/model.ts'

const {Board}=await tsImport('../app/play.tsx',import.meta.url)
const {Avatar,DeckList}=await tsImport('../app/ui.tsx',import.meta.url)
const render=(component,props)=>renderToStaticMarkup(createElement(component,props))
const human={id:'me',name:'Luna',dog:0,bot:false,dead:true,marks:[],count:0}
const bots=[{...human,id:'a',name:'Scout',dog:1,bot:true,dead:false,count:4},
 {...human,id:'b',name:'Bean',dog:11,bot:true,dead:false,count:6}]
const table={phase:'play',host:'me',me:'me',match:'fixture',active:'a',first:'me',players:[human,...bots],
 packs:packList,revive:true,balanced:true,hand:[],steals:[],log:[],direction:1,debt:1,untimed:true,turn:6,pile:20,discard:3,top:'skip',godFree:true}
const board=props=>render(Board,{r:{...table,...props}})

test('Bot speed shows the four triangle states only while all people are out',()=>{
 for(const [botTier,{name}] of botPaces.entries()){
  const html=board({botTier})
  assert(html.includes('Bot speed: '+name))
  const icon=html.split('class="botSpeed"')[1].split('</svg>')[0]
  assert.equal(icon.match(/<path /g).length,3)
  assert.equal(icon.match(/class="lit"/g)?.length??0,botTier)
 }
 const other={...human,id:'guest',dog:7}
 for(const props of [{pausedAt:100},{players:[human,{...other,dead:false},...bots]},{players:[{...human,dead:false},...bots]}]){
  assert(!board({...props,botTier:3}).includes('class="botSpeed"'))
 }
 const group={me:other.id,players:[human,other,...bots]}
 assert.match(board(group),/class="botSpeed"[^>]* disabled/)
 assert.doesNotMatch(board({...group,revive:false}),/class="botSpeed"[^>]* disabled/)
 assert.match(board({...group,revive:false}),/class="botSpeed"/)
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
