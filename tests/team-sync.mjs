import assert from 'node:assert/strict'
import {test} from 'node:test'
import {game,checkRecovery} from './team-fixture.mjs'

const {view}=await import('../game/engine.ts')
const {setTeamAvailability}=await import('../game/entities.ts')
const {validDraft}=await import('../game/draft.ts')

// Two separate teams and at least one solo opponent. Seed larger memberships
// directly so synchronizing them does not depend on expanded stack play.
function table(size,first,second=[]){
 const g=game(Math.max(6,size+3),true,true),{r,give,id,take,play}=g
 r.deck.push(...r.stash.splice(0))
 for(const i of [size,0]){
  give(i,'twins',...(i?second:first))
  r.active=id(i)
  play(i,[0],id(i+1))
 }
 for(let i=2;i<size;i++){
  r.teams[1].members.push(id(i))
  take('boom')
  r.retiredBoom++
 }
 return g
}

function privatePrompt({r,show,id},controller,kind){
 const owner=r.teams.find(t=>t.members.includes(id(controller)))
 const current=show(controller).prompt
 assert.equal(current.kind,kind)
 assert.equal(current.readOnly,undefined)
 for(const [i,p] of r.players.entries()){
  if(i===controller)continue
  if(owner.members.includes(p.id))assert.deepEqual(show(i).prompt,{...current,readOnly:true})
  else assert.equal(show(i).prompt,null)
 }
 assert.equal(view(r,null,r.time).prompt,null)
 return current
}

// Private previews and layouts leave gameplay progress and the physical pile alone.
const progress=r=>JSON.stringify([r.step,r.time,r.teamTurnAt,r.turn,r.debt,r.log,r.serial,r.cues,r.deck])
function edit({r,id,act},i,action,fields){
 const team=r.teams.find(t=>t.members.includes(id(i)))
 const others=r.players.filter(p=>!team.members.includes(p.id)).map(p=>p.guest)
 const outside=()=>JSON.stringify([...others,null].map(guest=>view(r,guest,r.time)))
 const before=outside()
 act(i,action,{match:r.match,...fields})
 assert.equal(outside(),before)
}
const preview=(g,i,revision,fields)=>edit(g,i,'preview',{revision,...fields})

test('Competing shared orders use card IDs, isolate unrelated hands and survive hydration at every team size',()=>{
 for(const size of [2,3,4,5]){
  const g=table(size,['zombie','skip','skip'],['see']),{r,act,show,reject,reload}=g
  const {layout,layoutVersion,match}=show(0),other=show(size),before=progress(r)
  const cards=show(0).hand.map(c=>c.id)
  assert.deepEqual(layout,cards)
  assert.equal(show(size+2).layoutVersion,undefined)
  assert.equal(view(r,null,r.time).layoutVersion,undefined)
  const arrange=(i,order,version=layoutVersion)=>edit(g,i,'arrange',{layout:order,layoutVersion:version})
  const order=[cards[2],cards[1],cards[0]]
  arrange(size-1,order)
  reject(()=>arrange(0,[cards[1],cards[0],cards[2]]))
  reject(()=>arrange(0,[cards[0],cards[0],cards[1]],layoutVersion+1))
  reject(()=>arrange(0,[cards[0],cards[1],other.hand[0].id],layoutVersion+1))
  reject(()=>act(0,'arrange',{match,layout:cards}))
  reload()
  for(let i=0;i<size;i++){
   assert.deepEqual(show(i).layout,order)
   assert.equal(show(i).layoutVersion,layoutVersion+1)
   assert.deepEqual(show(i).hand.map(c=>c.id),cards)
  }
  assert.deepEqual(show(size).layout,other.layout)
  assert.equal(show(size).layoutVersion,other.layoutVersion)
  arrange(0,[],layoutVersion+1)
  assert.deepEqual(show(size-1).layout,cards)
  assert.equal(progress(r),before)
 }
})

test('Standard and boosted Future cards mirror private reveals. Only Share sends the result to the next team',()=>{
 for(const k of ['see','see5','alter','alter5','alterNow','share'])for(const boosted of [false,true]){
  const size=boosted?3:2,g=table(size,boosted?['plusPlus',k]:[k])
  const {r,act,show,play,reject,reload}=g
  const controller=k==='alterNow'?1:0,watcher=1-controller
  if(k==='alterNow'){
   const hand=show(controller).hand
   act(controller,'alterNow',{match:r.match,cardId:hand.at(-1).id,plusId:boosted?hand[0].id:undefined})
  }else play(0,boosted?[0,1]:[0])
  const cards=r.deck.slice(0,(k.endsWith('5')?5:3)+Number(boosted))
  if(k.startsWith('see')){
   assert.deepEqual(privatePrompt(g,0,'peek').cards,cards)
   reject(()=>act(1,'choose',{v:'ok'}))
   act(0,'choose',{v:'ok'})
   assert.equal(show(1).prompt,null)
  }else{
   const initial=cards.map((_,i)=>i),order=initial.toReversed(),before=progress(r)
   const m=privatePrompt(g,controller,'order')
   assert.deepEqual(m.cards,cards)
   assert.deepEqual(m.draft,{revision:0,order:initial})
   reject(()=>preview(g,watcher,0,{order}))
   reject(()=>preview(g,controller,0,{order:initial.map(()=>0)}))
   preview(g,controller,0,{order})
   assert.equal(progress(r),before)
   reload()
   assert.deepEqual(privatePrompt(g,controller,'order').draft,{revision:1,order})
   reject(()=>preview(g,controller,0,{order:initial}))
   const confirm=(i,revision)=>act(i,'choose',{v:'',order,revision})
   reject(()=>confirm(watcher,1))
   reject(()=>confirm(controller,0))
   reject(()=>confirm(controller,undefined))
   reject(()=>act(controller,'choose',{order:initial,revision:1,v:''}))
   confirm(controller,1)
   const final=order.map(i=>cards[i])
   assert.deepEqual(r.deck.slice(0,cards.length),final)
   if(k==='share'){
    assert.deepEqual(privatePrompt(g,size,'peek').cards,final)
    act(size,'choose',{v:'ok'})
   }
   reject(()=>confirm(controller,1))
  }
  reload()
 }
})

test('Eight-card arrangements survive a controller handoff without granting the returning player control',()=>{
 const g=table(5,[]),{r,show,id,reload,act,reject}=g
 r.queue=[{type:'order',who:r.active,controller:id(0),k:'alter5',seq:r.deck.slice(0,8)}]
 const order=[7,2,0,4,5,6,3,1],before=progress(r)
 reject(()=>preview(g,0,0,{order,step:r.step-1}))
 reject(()=>preview(g,0,0,{order,match:'previous'}))
 preview(g,0,0,{order})
 checkRecovery(r,bad=>{bad.queue[0].draft.order[0]=2},bad=>{bad.queue[0].draft.revision=-1},
  bad=>{bad.queue[0].seq[0]=bad.deck[0]==='skip'?'see':'skip'})
 assert(setTeamAvailability(r,p=>p.id===id(4)||!r.teams[1].members.includes(p.id)))
 reload()
 assert(!setTeamAvailability(r,()=>true))
 assert.deepEqual(privatePrompt(g,4,'order').draft,{revision:1,order})
 reject(()=>act(0,'choose',{order,revision:1,v:''}))
 assert.equal(progress(r),before)
 act(4,'choose',{order,revision:1,v:''})
 assert.equal(show(0).prompt,null)
 reload()
})

test('Reinsertion drafts follow the authorized team through takeover and controller transfer',()=>{
 for(const takeover of [false,true]){
  const g=table(3,['zombie'],takeover?['takeOver']:[]),{r,id,take,act,choose,show,reject,reload}=g
  r.deck.unshift(take('boom'))
  act(0,'draw')
  choose(0,show(0).prompt.options.find(o=>o.card==='zombie').v)
  if(takeover)choose(3,'takeOver')
  const owner=takeover?3:0,next=owner+1,before=progress(r)
  const initial=privatePrompt(g,owner,'insert').draft
  assert.deepEqual(initial,{revision:0,v:'0'})
  const v='2'
  reject(()=>preview(g,next,0,{v}))
  if(takeover)reject(()=>preview(g,0,0,{v}))
  reject(()=>preview(g,owner,0,{v:String(r.deck.length+1)}))
  preview(g,owner,0,{v})
  assert.deepEqual(privatePrompt(g,owner,'insert').draft,{revision:1,v})
  checkRecovery(r,bad=>{bad.queue[0].draft.v=String(bad.deck.length+1)})
  assert(setTeamAvailability(r,p=>p.id!==id(owner)))
  reload()
  assert(!setTeamAvailability(r,()=>true))
  assert.deepEqual(privatePrompt(g,next,'insert').draft,{revision:1,v})
  reject(()=>act(owner,'choose',{v,revision:1}))
  preview(g,next,1,{v:'1'})
  reject(()=>act(next,'choose',{v,revision:1}))
  reject(()=>act(next,'choose',{v,revision:2}))
  assert.equal(progress(r),before)
  const pile=r.deck.slice()
  pile.splice(1,0,'boom')
  act(next,'choose',{v:'1',revision:2})
  assert.deepEqual(r.deck,pile)
  reject(()=>act(next,'choose',{v:'1',revision:2}))
  reload()
 }
})

test('Boosted Favor keeps partial choices private and bound to physical slots during a teammate reorder',()=>{
 const g=table(2,['plusPlus','favor'],['see','skip','attack']),{r,id,show,play,act,reload,reject}=g
 play(0,[0,1],id(2))
 const m=privatePrompt(g,2,'give'),before=progress(r)
 assert.equal(m.select,2)
 assert.deepEqual(m.draft,{revision:0,v:''})
 reject(()=>preview(g,2,0,{v:'1,1'}))
 preview(g,2,0,{v:'1'})
 checkRecovery(r,bad=>{bad.queue[0].draft.v='0,0'})
 const {match,layout,layoutVersion}=show(3)
 act(3,'arrange',{match,layout:layout.toReversed(),layoutVersion})
 reload()
 assert.deepEqual(privatePrompt(g,2,'give').draft,{revision:1,v:'1'})
 preview(g,2,1,{v:'1,0'})
 reject(()=>act(3,'choose',{v:'1,0',revision:2}))
 assert.equal(progress(r),before)
 act(2,'choose',{v:'1,0',revision:2})
 assert.deepEqual(show(0).hand.map(c=>c.k),['skip','see'])
 assert.deepEqual(show(3).hand.map(c=>c.k),['attack'])
 reload()
})

test('A four-card recovery draft respects available copies and rejects excess or unknown choices',()=>{
 const options=[{v:'skip',quantity:2},{v:'see'},{v:'attack'},{v:'favor'}]
 const valid=(v,select=4)=>validDraft({kind:'recover',select,options},{revision:1,v},20)
 assert(valid('skip,skip,see,attack'))
 assert(!valid('skip,skip,skip,attack'))
 assert(!valid('skip,skip,see,attack,favor'))
 assert(!valid('skip,skip,see,attack,favor',5))
 assert(!valid('skip,skip,see,invalid'))
})
