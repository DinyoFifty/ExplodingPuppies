import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {tsImport} from 'tsx/esm/api'
import {editOrder,finishOrder,moveSlot,orderStatus} from '../app/hand-order.ts'
import {packList} from '../game/model.ts'

const {Board}=await tsImport('../app/play.tsx',import.meta.url)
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
