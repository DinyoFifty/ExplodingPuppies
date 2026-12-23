import assert from 'node:assert/strict'
import {test} from 'node:test'
import {checkRecovery,game,opponents} from './team-fixture.mjs'

const {plusEffects}=await import('../game/model.ts')
const {tick,view}=await import('../game/engine.ts')
const pp='plusPlus',god='god',max=[pp,pp,god]
const sources=[[pp],[god],[pp,pp],[pp,god],max]
const attacks=['attack','self','reverse2','haunt','personal','skip']
const future=['see','see5','alter','alter5','share','alterNow']
const collections=['grave','garbage','potluck','feed']
const targeted=['mark','take','hipBat','favor']
const effects=[...attacks,...future,...collections,...targeted,'archaeology','flip4']
const slots=n=>Array.from({length:n},(_,i)=>i)
const faces=p=>p.hand.map(c=>c.k)

function mat({r,show},free=true){
 for(const i of [0,1,2,3,4])assert.equal(show(i).godFree,free)
 assert.equal(view(r,null,r.time).godFree,free)
 assert(!r.deck.includes(god)&&!r.discard.includes(god))
 assert.equal([...r.players,...r.teams].flatMap(p=>faces(p)).filter(k=>k===god).length,free?0:1)
}
function stack(k,mods){
 const g=opponents(),{r,deal,act,id,owner,take}=g
 deal(0,k,...mods)
 const played=r.players[0].played
 const commit=target=>{
  act(0,'play',{slots:slots(1+mods.length).reverse(),boost:mods.includes(god)||undefined,target:target==null?undefined:id(target)})
  assert.equal(r.players[0].played,played+mods.length+1)
  assert.deepEqual(r.discard.slice(-1-mods.filter(x=>x===pp).length),[...mods.filter(x=>x===pp),k])
  mat(g)
 }
 const dead=i=>Object.assign(owner(i),{dead:true,cause:take('boom')})
 return {...g,commit,dead}
}

test('The scaling suite covers every compatible base other than the separately tested Twins',()=>{
 assert.deepEqual([...effects,'twins'].sort(),Object.keys(plusEffects).sort())
})

test('Grave Robber rechecks a saved team draft before confirmation or timeout',()=>{
 for(const timeout of [false,true]){
  const {r,deal,dead,owner,commit,act,show,reload,reject}=stack('grave',[pp])
  deal(1,'streak','boom','skip')
  dead(1)
  commit()
  const preview=(v,revision)=>act(1,'preview',{match:r.match,v,revision})
  preview('0,2',0)
  reload()
  assert.equal(show(3).prompt.draft.v,'0,2')
  assert.equal(show(0).prompt,null)
  reject(()=>act(1,'choose',{v:'0,2',revision:1}))
  if(timeout)assert(tick(r,r.time+121000))
  else{
   preview('0,1',1)
   act(1,'choose',{v:'0,1',revision:2})
  }
  assert.deepEqual(faces(owner(1)),['skip'])
  assert.equal(r.queue.length,0)
  reload()
 }
})

test('Plus Plus pairs steal once from the shared hand, survive reloads and open one team Nope window',()=>{
 for(const other of [pp,'clone'])for(const order of [[0,1],[1,0]])for(const nope of [false,true]){
  const {r,deal,owner,play,show,choose,reload,reject}=opponents()
  deal(0,pp,other)
  deal(1,'nope','skip')
  const discard=r.discard.slice(),turn=r.turn,played=r.players[0].played
  reject(()=>play(0,order))
  r.combos=true
  play(0,order)
  assert.deepEqual(show(0).prompt.options.map(o=>o.v),[owner(1).id])
  assert.deepEqual(r.discard,discard)
  checkRecovery(r,
   bad=>{bad.combos=false},
   bad=>{bad.queue[0].ids=['0','0']},
   bad=>{bad.queue[0].seq=other===pp?['twins','twins']:['twins','clone']})
  reload()
  choose(0,owner(1).id)
  assert.deepEqual(show(3).pending.cards,[pp,other])
  assert.equal(r.players[0].played,played+2)
  assert.deepEqual(r.queue.map(j=>j.type),['block'])
  checkRecovery(r,
   bad=>{bad.queue[0].discardAt=0},
   bad=>{bad.queue[0].enhanced=true},
   bad=>{bad.queue[0].seq=[pp,'god']})
  reload()
  choose(3,nope?'nope':'pass')
  if(!nope){
   assert.equal(show(0).prompt.kind,'steal')
   assert.equal(show(0).prompt.options.length,2)
   assert.equal(show(1).prompt,null)
   reject(()=>choose(2,'1'))
   reload()
   choose(0,'1')
  }
  for(const i of [0,2])assert.deepEqual(faces(show(i)),nope?[]:['skip'])
  for(const i of [1,3])assert.deepEqual(faces(show(i)),nope?['skip']:['nope'])
  assert.deepEqual(r.discard,[...discard,pp,other,...nope?['nope']:[]])
  assert.equal(r.turn,turn)
  assert.equal(r.active,owner(0).id)
  assert.equal(r.queue.length,0)
  reload()
 }
})

test('A Plus Plus steal cannot become a boost, a triple, a copied modifier or a version 12 play',()=>{
 const {r,deal,id,play,act,choose,reject,reload}=opponents(1)
 deal(0,pp,pp,'clone',god,'attack')
 deal(1,'see')
 r.combos=true
 r.deckVersion=12
 for(const pair of [[0,1],[0,2]])reject(()=>play(0,pair,id(1)))
 r.deckVersion=13
 for(const ids of [[0,0],[0,3],[0,1,2],[0,1,3],[0,2,4]])reject(()=>play(0,ids,id(1)))
 for(const pair of [[0,1],[2,0]]){
  reject(()=>act(0,'play',{slots:pair,boost:true,target:id(1)}))
  reject(()=>act(0,'play',{slots:pair,v:'attack',target:id(1)}))
 }
 play(0,[0,1],id(1))
 choose(0,'0')
 assert.equal(r.discard.at(-1),pp)
 reject(()=>play(0,[0])) // Clone cannot copy the exposed Plus Plus.
 reload()
})

test('A saved Twins and Clone declaration cannot advertise Plus Plus and Clone instead',()=>{
 const {r,give,play}=game(6)
 r.combos=true
 give(0,'twins','clone')
 give(1,'skip')
 play(0,[0,1])
 checkRecovery(r,bad=>{bad.queue[0].seq=[pp,'clone']})
})

test('Bots use either Plus Plus steal pair only with Special combos enabled',()=>{
 for(const other of [pp,'clone'])for(const special of [false,true]){
  const {r,give,take,id,reload}=game(6)
  r.combos=special
  r.players[1].bot=true
  r.active=id(1)
  give(1,other,pp)
  give(0,'see')
  r.deck.unshift(take('skip'))
  assert(tick(r,r.time+2500))
  if(special){
   assert.equal(r.queue[0].type,'steal')
   assert(tick(r,r.time+2500))
   assert.deepEqual(faces(r.players[1]),['see'])
   assert.deepEqual(r.discard,[pp,other])
  }else assert.deepEqual(faces(r.players[1]),[other,pp,'skip'])
  reload()
 }
})

test('A declaration survives hydration, spends one stack on commitment and opens one Nope window',()=>{
 for(const mods of sources){
  const g=stack('favor',mods),{r,deal,act,show,choose,owner,reject,reload}=g
  deal(1,'nope','skip')
  const discard=r.discard.slice()
  act(0,'play',{slots:slots(mods.length+1),boost:mods.includes(god)||undefined})
  reload()
  assert.deepEqual(show(0).prompt.options.map(o=>o.v),[owner(1).id])
  reject(()=>choose(0,owner(4).id))
  assert.deepEqual(r.discard,discard)
  assert.deepEqual(faces(owner(0)),['favor',...mods])
  mat(g,!mods.includes(god))
  choose(0,owner(1).id)
  reload()
  mat(g)
  assert.deepEqual(show(3).pending.cards,[...mods,'favor'])
  assert.deepEqual(r.queue.map(j=>j.type),['block'])
  choose(3,'nope')
  assert.deepEqual(r.discard,[...discard,...mods.filter(k=>k===pp),'favor','nope'])
  assert.deepEqual(faces(owner(0)),[])
  assert.deepEqual(faces(owner(1)),['skip'])
  assert.equal(r.queue.length,0)
  mat(g)
  reload()
 }
})

test('A countered Nope that empties the target hand cannot refund the boost or duplicate God Dog',()=>{
 const g=stack('favor',max),{r,deal,commit,choose,owner,reload}=g
 deal(0,'nope');deal(1,'nope')
 commit(1)
 choose(3,'nope')
 mat(g)
 reload()
 choose(2,'nope')
 assert.deepEqual(r.discard.slice(-5),[pp,pp,'favor','nope','nope'])
 assert.equal(r.queue.length,0)
 assert.equal(owner(0).hand.length+owner(1).hand.length,0)
 mat(g)
 reload()
})

test('Illegal boosts retain the exact hand, God Dog, pile and turn before commitment',()=>{
 const g=stack('attack',max),{r,deal,id,act,reject}=g
 deal(0,'super','mark')
 const play=(slots,fields={})=>act(0,'play',{slots,boost:true,...fields})
 for(const ids of [[0,1,1],[0,3,3],[1,2,3],[1,3,4],[0,1,3,5],[0,1,2,3,4],[0,1,3,99]])
  reject(()=>play(ids))
 reject(()=>play([0,1,3],{v:'attack'}))
 reject(()=>play([0,1,2,3],{target:id(1)}))
 reject(()=>play([5,1,2,3],{target:id(1)})) // No cards to mark.
 r.deckVersion=12
 for(const ids of [[0,3],[0,1,3],[0,1,2]])reject(()=>play(ids))
 r.deckVersion=13
 r.choices=r.choices.filter(k=>k!==pp)
 reject(()=>play([0,3]))
 mat(g,false)
})

test('Hydration keeps old one-boost actions and rejects changed or downgraded physical stacks',()=>{
 for(const mods of [[pp],[pp,pp],max]){
  const {r,commit,deal,choose,reload}=stack('attack',mods)
  deal(1,'nope')
  commit()
  if(mods.length===1)delete r.queue[0].boosts
  else checkRecovery(r,
   bad=>{bad.deckVersion=12},
   bad=>{bad.queue[0].boosts=1},
   bad=>{delete bad.queue[0].boosts;delete bad.queue[0].enhanced})
  reload()
  choose(1,'pass')
  assert.equal(r.debt,2+mods.length)
  reload()
 }
})

test('A noncontroller can play a boosted NOW directly, never a normal attack or another member’s confirmation',()=>{
 for(const mods of sources){
  const g=opponents(),{r,deal,act,show,owner,reject,reload}=g
  deal(1,'alterNow',...mods,'attack')
  const order=slots(3+mods.length)
  const input={slots:slots(mods.length+1),boost:mods.includes(god)||undefined}
  reject(()=>act(3,'play',{...input,slots:input.slots.map(i=>i+1)}))
  act(3,'play',input)
  mat(g)
  assert.equal(show(1).prompt.readOnly,true)
  reject(()=>act(1,'choose',{order}))
  reload()
  act(3,'choose',{order})
  assert.equal(r.active,owner(0).id)
  assert.deepEqual(faces(owner(1)),['attack'])
  reload()
 }
})

test('Queued Alter NOW and Feed the Dead preserve every physical reservation until resolution',()=>{
 for(const k of ['alterNow','feed'])for(const mods of sources){
  const g=opponents(),{r,deal,owner,id,act,show,play,choose,take,reload}=g
  const action=k==='feed'?'feedNow':k
  const gifts=['skip','dog4','dog5','dog6']
  deal(0,'see',...gifts)
  deal(1,k,...mods)
  if(k==='feed')Object.assign(owner(4),{dead:true,cause:take('boom')})
  play(0)
  const [cardId,...plusIds]=show(3).hand.map(c=>c.id)
  const ids=mods.length===1&&mods[0]===pp?{plusId:plusIds[0]}:{plusIds}
  const input={match:r.match,cardId,...ids,target:k==='feed'?id(4):undefined}
  act(3,action,input);act(3,action,input)
  assert.equal(r.shuffles.length,1)
  assert.equal(show(3).queuedShuffle,cardId)
  assert.equal(show(1).queuedShuffle,undefined)
  mat(g,!mods.includes(god))
  reload()
  choose(0,'ok')
  assert.equal(r.shuffles.length,0)
  assert.equal(owner(1).hand.length,0)
  mat(g)
  reload()
  if(k==='alterNow'){
   assert.equal(show(3).prompt.cards.length,3+mods.length)
   assert.equal(show(1).prompt.readOnly,true)
   act(3,'choose',{order:slots(3+mods.length)})
  }else{
   assert.equal(show(0).prompt.select,1+mods.length)
   choose(0,slots(1+mods.length).join(','))
   assert.deepEqual(faces(owner(4)),gifts.slice(0,1+mods.length))
  }
  assert.equal(r.active,owner(0).id)
  reload()
 }
})

test('Queued stacks reject duplicate or foreign IDs and never shrink when a modifier changes hands',()=>{
 for(const slot of [1,2,3]){
  const g=opponents(),{r,deal,id,owner,act,play,show,reject,choose,reload}=g
  deal(0,'favor','attack')
  deal(1,'alterNow',...max,'alterNow')
  play(0,[0],id(1))
  const [cardId,a,b,c,other]=show(1).hand.map(x=>x.id)
  const queue=(i,plusIds,base=cardId)=>act(i,'alterNow',{match:r.match,cardId:base,plusIds})
  for(const ids of [[a,a],[c,c],[cardId],[other],[show(0).hand[0].id],['missing']])
   reject(()=>queue(3,ids))
  queue(3,[a,b,c])
  for(const ids of [[a],[b],[c]])reject(()=>queue(1,ids,other))
  reload()
  choose(1,String(slot))
  assert.equal(r.shuffles.length,0)
  assert.equal(r.queue.length,0)
  assert.deepEqual(faces(owner(0)),['attack',max[slot-1]])
  assert.deepEqual(faces(owner(1)),['alterNow',...max.toSpliced(slot-1,1),'alterNow'])
  mat(g,false)
  reload()
 }
})

for(const mods of sources){
 const name=mods.join(' + '),n=mods.length,count=n+1
 test(name+' scales debt and Skip once per entity, including a dead team',()=>{
  for(const k of attacks){
   const {r,commit,dead,owner,reload}=stack(k,mods)
   const debt=6
   r.attacked=true
   r.debt=debt
   r.chain=[{to:r.active,remaining:debt,added:debt}]
   if(k==='haunt'){dead(1);dead(5)}
   commit(k==='self'?1:undefined)
   const added=k==='haunt'?2*(3+n):k==='skip'?-count:k==='personal'?3+n:2+n
   assert.equal(r.debt,debt+added,k)
   const next={attack:1,self:1,reverse2:9,personal:0,haunt:4,skip:0}
   assert.equal(r.active,owner(next[k]).id,k)
   assert.equal(r.direction,k==='reverse2'?-1:1)
   assert.equal(r.queue.length,0)
   reload()
  }
 })

 test(name+' scales private Future prompts and shares only the confirmed order with the next team',()=>{
  for(const k of future){
   const {r,commit,show,choose,act,reload}=stack(k,mods)
   const pile=r.deck.slice(),cards=pile.slice(0,(k.endsWith('5')?5:3)+n)
   commit()
   reload()
   for(const i of [0,2])assert.deepEqual(show(i).prompt.cards,cards,k)
   for(const i of [1,3,4])assert.equal(show(i).prompt,null)
   if(k.startsWith('see'))choose(0,'ok')
   else{
    const order=slots(cards.length).reverse()
    act(0,'preview',{order,match:r.match,revision:0})
    assert.deepEqual(r.deck,pile)
    assert.deepEqual(show(2).prompt.draft.order,order)
    assert.equal(show(1).prompt,null)
    reload()
    act(0,'choose',{order,revision:1})
    pile.splice(0,cards.length,...cards.toReversed())
    if(k==='share'){
     for(const i of [1,3])assert.deepEqual(show(i).prompt.cards,cards.toReversed())
     for(const i of [0,2,4])assert.equal(show(i).prompt,null)
     choose(1,'ok')
    }
   }
   assert.deepEqual(r.deck,pile)
   assert.equal(r.turn,1)
   reload()
  }
 })

 test(name+' scales Mark, interception, Hip Bat and Favor across two independent teams',()=>{
  for(const k of targeted){
   const {r,commit,owner,show,deal,take,act,choose,reject,reload}=stack(k,mods)
   const hand=['dog4','dog5','dog6','dog7','skip']
   deal(1,...hand)
   commit(1)
   reload()
   if(k==='mark'){
    assert.equal(owner(1).hand.filter(c=>c.mark).length,count)
    assert.equal(show(4).players[1].marks.length,count)
   }else if(k==='hipBat'){
    assert.equal(owner(1).hipBat,3+n)
    r.deck.unshift(take('dog4'))
    act(0,'draw')
    assert.equal(show(1).prompt.kind,'batDiscard')
    choose(1,'0')
    assert.equal(owner(1).hipBat,2+n)
    assert.equal(r.queue.length,0)
   }else if(k==='take'){
    r.deck.unshift(...hand.map(take))
    deal(0,'attack')
    // Give the victim enough consecutive turns for every claimed draw.
    r.attacked=true;r.debt=3
    r.chain=[{to:r.active,remaining:3,added:3}]
    act(0,'play',{slots:[0]})
    for(let i=0;i<count;i++){
     assert.equal(owner(1).claim.remaining,count-i)
     act(1,'draw')
     assert.deepEqual(faces(owner(0)),hand.slice(0,i+1))
    }
    assert(!owner(1).claim)
    assert.deepEqual(faces(owner(1)),hand)
   }else{
    assert.equal(show(1).prompt.select,count)
    assert.equal(show(3).prompt.readOnly,true)
    assert.equal(show(0).prompt,null)
    const ids=slots(count).reverse()
    reject(()=>choose(1,ids.slice(1).join(',')))
    reject(()=>choose(1,ids.map(()=>0).join(',')))
    choose(1,ids.join(','))
    assert.deepEqual(faces(owner(0)),hand.slice(0,count).reverse())
    assert.deepEqual(faces(owner(1)),hand.slice(count))
   }
   reload()
  }
 })

 test(name+' scales donations per eligible entity and caps each payment separately',()=>{
  for(const k of collections){
   const {r,deal,dead,owner,commit,choose,show,reload}=stack(k,mods)
   const hand=['dog4','dog5','dog6','dog7','skip']
   deal(1,...hand);deal(4,'attack')
   if(k==='grave'){dead(1);dead(4)}
   if(k==='feed')dead(5)
   const length=r.deck.length
   commit(k==='feed'?5:undefined)
   assert.equal(show(1).prompt.select,count,k)
   assert.equal(show(3).prompt.readOnly,true)
   reload()
   choose(1,slots(count).join(','))
   choose(4,'0')
   const given=[...hand.slice(0,count),'attack']
   assert.deepEqual(faces(owner(1)),hand.slice(count))
   assert.equal(owner(4).hand.length,0)
   if(k==='feed')assert.deepEqual(faces(owner(5)),given)
   else assert.equal(r.deck.length,length+given.length)
   if(k==='potluck')assert.deepEqual(r.deck.slice(0,given.length),given.toReversed())
   assert.equal(r.queue.length,0)
   reload()
  }
 })

 test(name+' reverses and flips one stack, and recovers only eligible older discards',()=>{
  const flip=stack('flip4',mods),{r,take,show}=flip
  const top=['dog4','implode','dog6','dog7','skip','see','attack','swap']
  r.deck.unshift(...top.map(take))
  r.exposed=[0]
  flip.commit()
  const length=4+n
  top[1]='up'
  top.splice(0,length,...top.slice(0,length).reverse())
  assert.deepEqual(r.deck.slice(0,top.length),top)
  assert.deepEqual(show(3).revealed,top.slice(0,length-1).map((k,at)=>({k,at})))
  flip.reload()
  const g=stack('archaeology',mods),cards=['skip','skip','see','attack']
  g.r.discard.push(...cards.map(g.take))
  const prior=g.r.deck.length
  g.commit()
  g.reload()
  const prompt=g.show(0).prompt
  assert.equal(prompt.select,count)
  assert.deepEqual(prompt.options.map(o=>o.card).sort(),['attack','see','skip'])
  g.reject(()=>g.choose(0,[pp,...cards.slice(1,count)].join(',')))
  g.choose(0,cards.slice(0,count).join(','))
  assert.equal(g.r.deck.length,prior+count)
  assert.equal(g.r.discard.filter(k=>k===pp).length,mods.filter(k=>k===pp).length)
  g.reload()
 })
}
