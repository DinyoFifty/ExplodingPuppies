import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inventory} from '../game/integrity.ts'
import {hazardBalance} from '../game/twins.ts'
import {createRoom,apply,view,Invalid,tick} from '../game/engine.ts'
import {cards,plusEffects,enhancedCard,botPaces,counts,tableCounts,packList,match,label,extraPreview,extraIds,extraCards,capacity,reactionTypes} from '../game/model.ts'

const {move,response}=botPaces[0]
const keys=Object.keys(cards)
const actions=['twins','reverse2','flip4','hipBat','archaeology','attack','self','haunt','skip','super','now','favor','see','see5','alter','alter5','alterNow','share','personal','tower','potluck','take','heck','dig','feed','grave','arm','reverse','bottom','swap','garbage','mark']
const deadOnly=['haunt','feed','grave']
const hand=(...ks)=>ks.map(k=>({k}))
function specialTable(){
 const fixture=table()
 fixture.r.combos=true
 return fixture
}
function table(revive=true){
 let t=1000
 const r=createRoom('ABCDEFG','P0',{name:'Host'},++t)
 for(let i=1;i<4;i++)apply(r,'P'+i,{action:'join',name:'Pup '+i},++t)
 r.revive=revive
 apply(r,'P0',{action:'start'},++t)
 const p=r.players
 for(const q of p)q.hand=hand('skip')
 r.deck=['attack','boom','see','swap','implode','dog4','bottom']
 const s=i=>view(r,'P'+i,t)
 const act=(i,action,c={})=>apply(r,'P'+i,{action,step:r.step,...c},++t)
 const choose=(i,v)=>act(i,'choose',{v})
 const play=(i,slots=[0],v,target)=>act(i,'play',{slots,v,target})
 const reject=fn=>{const before=structuredClone(r);assert.throws(fn,Invalid);assert.deepEqual(r,before)}
 return {r,p,s,act,play,choose,reject}
}
test('Extra Puppies inventory ranges and rules match new deals at every table size',()=>{
 const rows=file=>readFileSync(file,'utf8').split(/\r?\n/).filter(line=>line.startsWith('|'))
  .map(line=>line.split('|').slice(1,-1).map(cell=>cell.trim()))
 const entries=rows('docs/cards.md')
 const rules=rows('docs/rules.md')
 const seats=Array.from({length:capacity()-1},(_,i)=>i+2)
 const lobby={phase:'lobby',packs:packList,revive:true,extraPuppies:{enabled:true,excluded:[]}}
 const deals=seats.map(n=>tableCounts(lobby,n))
 assert.deepEqual(rules.find(([name])=>name==='Card'),['Card',...seats.map(String)])
 for(const id of extraIds){
  const quantities=deals.map(pool=>pool[id]??0)
  const low=Math.min(...quantities),high=Math.max(...quantities)
  const entry=entries.find(row=>row[2]==='`'+id+'`')
  assert.equal(entry?.[4],low===high?String(low):low+' to '+high,id+' inventory')
  const name=extraCards[id].name
  assert.deepEqual(rules.find(row=>row[0]===name),[name,...quantities.map(String)],id+' rules')
 }
})
test('Extra Puppies scales new deals and keeps the original pools for version 12 and 13 saves',()=>{
 assert.deepEqual(extraIds,['reverse2','takeOver','archaeology','flip4','hipBat','plusPlus','twins'])
 for(const id of extraIds){
  assert(Object.hasOwn(cards,id))
  assert.equal(reactionTypes.includes(id),id!=='plusPlus')
 }
 for(let n=2;n<=10;n++)for(const revive of [false,true]){
  const r=createRoom('ABCDEFG','P0',{name:'Host'},0)
  for(let i=1;i<n;i++)apply(r,'P0',{action:'bot'},i)
  r.revive=revive
  r.curse=revive
  r.combos=true
  const expected=counts(packList,n,false,revive,false,r.curse)
  assert(extraPreview(r.extraPuppies,n).every(row=>row.quantity===0))
  apply(r,'P0',{action:'extraPuppies',v:'on',step:r.step},15)
  const saved=extraPreview(r.extraPuppies,n,13)
  assert.deepEqual(saved.map(row=>row.quantity),[
   n<4?1:n<6?2:n<9?3:4,1,n<5?1:n<8?2:3,n<4?1:n<6?2:n<9?3:4,
   n<4?1:n<7?2:3,n<6?1:2,n<3?0:n<6?1:n<9?2:3])
  assert.deepEqual(tableCounts({...r,phase:'play',deckVersion:11,balanced:true},n),expected)
  for(const row of saved)if(row.id!=='twins')expected[row.id]=row.quantity
  assert.deepEqual(tableCounts({...r,phase:'play',deckVersion:12,balanced:true},n),expected)
  if(n>2)expected.twins=saved.find(row=>row.id==='twins').quantity
  assert.deepEqual(tableCounts({...r,phase:'play',deckVersion:13,balanced:true},n),expected)
  const rows=extraPreview(r.extraPuppies,n)
  assert(rows.every(row=>!row.preview))
  assert.deepEqual(rows.map(row=>row.quantity),[
   n<6?1:2,1,n<8?1:2,n<6?1:2,n<7?1:2,n<6?1:2,n<3?0:n<6?1:n<9?2:3])
  for(const row of rows)if(row.quantity)expected[row.id]=row.quantity
  expected.attack=[2,2,2,2,2,3,4,4,5][n-2]
  expected.see=[1,2,2,3,3,3,4,4,5][n-2]
  assert.deepEqual(tableCounts(r,n),expected)
  apply(r,'P0',{action:'start'},16)
  assert.equal(r.deckVersion,14)
  assert.deepEqual(tableCounts(r,n),expected)
  assert.deepEqual(inventory(r),Object.fromEntries(Object.entries(expected).filter(([,q])=>q>0)))
  for(const id of extraIds)assert.equal(r.choices.includes(id),id!=='twins'||n>2)
  assert.deepEqual(tableCounts(view(r,'P0',17),n),expected)
 }
})
test('Only Reverse 2x and Flip 4 offset their own base cards, including at small tables',()=>{
 for(const [n,full,packs,attack,see] of [
  [2,false,packList,2,1],[3,false,['zombie'],2,2],[3,true,packList,3,3],
  [4,false,packList,2,2],[10,false,packList,5,5]
 ]){
  const base=counts(packs,n,full)
  const pool=extraPuppies=>tableCounts({phase:'lobby',deckVersion:13,packs,full,revive:true,extraPuppies},n)
  assert.deepEqual(pool({enabled:false,excluded:[]}),base)
  assert.deepEqual(pool({enabled:true,excluded:extraIds}),base)
  for(const excluded of [[],['reverse2'],['flip4'],['reverse2','flip4']]){
   const active=pool({enabled:true,excluded})
   assert.equal(active.attack,excluded.includes('reverse2')?base.attack:attack)
   assert.equal(active.see,excluded.includes('flip4')?base.see:see)
  }
 }
})
test('Each card in every player count and expansion mix respects Zombie settings',()=>{
 for(let n=2;n<=10;n++)for(const full of [true,false])for(let mask=0;mask<16;mask++){
  const packs=packList.filter((_,i)=>!i||mask&(1<<(i-1)))
  const rest=counts(packs,n,full,true)
  for(const k of deadOnly)delete rest[k]
  assert.deepEqual(counts(packs,n,full,false),rest)
  assert.equal(rest.zombie,full&&n<4?5:n)
  assert.equal(rest.nope,full&&n<4?5:n===4?5:n)
  for(const k of Object.keys(rest))assert(k in cards)
 }
 assert.deepEqual(keys.filter(k=>k.startsWith('dog')).map(k=>label(k,true)),['Pup-Kin','Franken Dog','Electro Dog','Vampire Dog'])
})
test('Pup-Kin keeps dog4 in saved hands, prompts and private history',()=>{
 const {r,p,act,play,s}=table()
 r.deck=['dog4','see']
 act(0,'draw')
 assert.equal(s(0).hand.at(-1).k,'dog4')
 assert(s(0).log.some(e=>e.text==='You drew Pup-Kin.'))
 const old='Dog-O-Lantern'
 r.log.unshift({seq:++r.serial,text:'You drew '+old+'.',key:'dog4',for:p[0].id})
 assert.equal(s(0).log[0].text,'You drew Pup-Kin.')
 assert(!s(1).log.some(e=>e.text==='You drew Pup-Kin.'))
 p[1].hand=hand('dog4','dog4','dog4')
 play(1,[0,1,2],undefined,p[0].id)
 assert(s(1).prompt.options.some(o=>o.label==='Pup-Kin'))
 assert(s(0).log.some(e=>e.text.includes('(Pup-Kin + Pup-Kin + Pup-Kin)')))
})
test('Regular elimination clears the hand once, returns special cards and conserves inventory',()=>{
 for(const hazard of ['up','boom'])for(const revive of [false,true]){
  const {r,p,s,act}=table(revive)
  p[0].hand=hand('dog4','streak','boom','skip',...(hazard==='up'?['god','zombie']:[]))
  p[0].hand[0].mark=true
  p[0].hand[0].id='marked'
  p[0].layout=['marked']
  r.deck=[hazard,'see']
  const before=inventory(r),held=structuredClone(p[0].hand)
  act(0,'draw')
  assert.equal(p[0].cause,hazard)
  assert.deepEqual(p[0].hand,revive?held:[])
  assert.deepEqual(r.discard,revive?[]:['dog4','streak','skip',...(hazard==='up'?['zombie']:[])])
  assert.equal(s(1).players[0].count,revive?held.length:0)
  assert.deepEqual(s(1).players[0].marks,revive?['dog4']:[])
  assert.equal(s(1).godFree,!revive||hazard!=='up')
  assert.equal(r.deck.filter(k=>k==='boom').length,revive?0:1)
  assert.deepEqual(inventory(r),before)
 }
})
test('Every card as an action and as the target of Clone or God Dog',()=>{
 for(const k of keys)for(const mode of ['direct','clone','god'])for(const alive of [true,false]){
  const {r,p,s,play,reject}=table()
  if(k==='archaeology')r.discard.push('skip')
  if(extraIds.includes(k))r.choices.push(k)
  if(k==='twins'&&alive)r.deck.push('boom')
  p[0].hand=hand(mode==='direct'?k:mode)
  if(mode==='clone')r.discard.push(k)
  p[3].dead=!alive
  const allowed=(actions.includes(k)||k==='bark')&&(!['bark','tower','twins'].includes(k)||mode==='direct')&&!(alive&&deadOnly.includes(k))&&!(k==='arm'&&mode==='god')
  if(mode==='direct'&&k==='god'){assert(s(0).legal[0]);reject(()=>play(0,[0],'nope'));continue}
  const offered=mode==='god'?s(0).choices.includes(k):s(0).legal[0]
  assert.equal(offered,allowed,mode+' as '+k)
  const run=()=>play(0,[0],mode==='god'?k:undefined,p[k==='feed'?3:1].id)
  if(!allowed)reject(run)
  else {run();assert.equal(p[0].played,1);assert(!p[0].hand.some(c=>c.k===mode))}
 }
})
test('All card types on another player’s turn, while dead, and with revivals off',()=>{
 for(const k of keys)for(const revive of [true,false])for(const isDead of [true,false]){
  const {r,p,s,play,reject}=table(revive)
  p[1].hand=hand(k)
  p[1].dead=isDead
  p[3].dead=true
  r.discard=['now']
  const allowed=(revive||!isDead)&&(k==='now'||k==='alterNow'||(revive&&k==='feed'))
  assert.equal(s(1).legal[0],allowed,k+' revive='+revive+' dead='+isDead)
  if(allowed){play(1);assert.equal(r.active,p[0].id)}
  else reject(()=>play(1))
 }
})
test('Each noppable action, pair and triple is individually canceled, then restored by a second Nope',()=>{
 for(const k of [...actions,'pair','triple'])for(const cancel of [true,false]){
  const {r,p,s,play,choose}=specialTable()
  if(k==='archaeology')r.discard.push('skip')
  if(k==='twins')r.choices.push(k)
  const ks=k==='pair'?['dog4','feral']:k==='triple'?['dog7','dog7','clone']:[k]
  p[3].dead=true
  p[0].hand=hand(...ks,'nope')
  p[1].hand=hand('nope','skip')
  const deck=r.deck.slice()
  play(0,ks.map((_,i)=>i),undefined,p[k==='feed'?3:1].id)
  assert.equal(s(1).prompt.kind,'block',k)
  choose(1,'nope')
  assert.equal(s(0).prompt.kind,'block',k)
  choose(0,cancel?'pass':'nope')
  if(cancel){
   assert.deepEqual(r.deck,deck)
   assert.equal(r.active,p[0].id)
   assert.equal(r.debt,1)
   assert.deepEqual(p[0].hand,hand('nope'))
   assert.equal(r.queue.length,0)
  }else {
   assert(!p[0].hand.some(c=>c.k==='nope'))
   assert(!r.log.some(l=>l.text.includes('was canceled')))
   if(k==='twins')assert.deepEqual(r.teams[0].members,[p[0].id,p[1].id])
  }
 }
})
test('Armageddon on top after a duel locks Clone. A pair from hand steals and always leaves Clone on top',()=>{
 for(const slots of [[0,1],[1,0]]){
  const {p,r,s,play,choose,reject}=specialTable()
  p[0].hand=hand('arm')
  p[1].hand=hand('clone','arm')
  play(0);choose(0,p[2].id);choose(0,'me');choose(2,'keep')
  assert(p[2].dead)
  assert.equal(r.active,p[1].id)
  assert.equal(s(1).top,'arm')
  assert.equal(s(1).godFree,false)
  assert.deepEqual(s(1).legal,[false,false])
  reject(()=>play(1))
  play(1,slots)
  assert.equal(s(1).prompt.title,'Two of a Kind')
  assert.deepEqual(r.discard,['arm'])
  choose(1,p[3].id)
  assert.equal(s(1).prompt.kind,'steal')
  assert.deepEqual(r.discard.slice(-2),['arm','clone'])
  assert(!s(1).godFree)
 }
})
test('Clone can copy a save or counter-Nope only in the proper window',()=>{
 const {p,r,s,play,act,choose}=table()
 p[0].hand=hand('clone','attack')
 p[1].hand=hand('clone','nope')
 p[2].hand=hand('clone')
 p[3].hand=hand('clone')
 p[3].dead=true
 play(0,[1]);choose(1,'nope')
 assert.equal(s(0).prompt.options[0].label,'Clone Nope')
 assert(!s(2).prompt&&!s(3).prompt)
 choose(0,'nope')
 assert.equal(r.debt,2)
 assert.equal(s(1).top,'clone')
 r.discard=['zombie'];r.deck=['boom','skip']
 act(1,'draw')
 assert.equal(s(1).prompt.options[0].v,'0-zombie')
 choose(1,'0-zombie');assert.equal(s(1).prompt.kind,'revive')
})
test('Matching dog sets with Feral Dog, Clone or God Dog. Named steals keep their actual identity',()=>{
 for(const k of ['dog4','dog5','dog6','dog7'])for(const other of ['feral','clone','god',k]){
  for(const triple of [false,true]){
   const {p,s,play,choose}=specialTable()
   p[0].hand=hand(k,other,k)
   p[1].hand=hand('streak')
   p[3].dead=true
   play(0,triple?[0,1,2]:[0,1])
   assert(!s(0).prompt.options.some(o=>o.v===p[3].id))
   choose(0,p[1].id)
   if(triple)choose(0,s(0).prompt.options.find(o=>o.card==='streak').v)
   else choose(0,'0')
   assert(p[0].hand.some(c=>c.k==='streak'))
  }
 }
 for(const a of keys)for(const b of keys){
  assert.equal(match([a,b],true),match([b,a],true))
  if(a==='feral'&&!['god','clone','feral'].includes(b))assert.equal(match([a,b],true),b.startsWith('dog'))
 }
})
test('Future variants respect short piles, stay private and expose only valid orderings',()=>{
 for(const k of ['see','see5','alter','alter5'])for(const n of [1,2,3,4,5,6]){
  const {p,r,s,play,choose,act}=table()
  r.deck.length=n
  const deck=r.deck.slice()
  p[0].hand=hand(k);play(0)
  const part=deck.slice(0,k.endsWith('5')?5:3)
  assert.deepEqual(s(0).prompt.cards,part);assert(!s(1).prompt)
  if(k.startsWith('alter')){
   act(0,'choose',{order:part.map((_,i)=>i).reverse()})
   assert.deepEqual(r.deck,[...part.reverse(),...deck.slice(part.length)])
  }else {choose(0,'ok');assert.deepEqual(r.deck,deck)}
 }
})
test('A bad reorder or secret insertion leaves the pending choice intact',()=>{
 const {r,p,play,act,choose,reject}=table()
 p[0].hand=hand('alter','zombie')
 r.deck=['boom','see','dog4']
 play(0);reject(()=>act(0,'choose',{order:[2,2,1]}))
 act(0,'choose',{order:[0,1,2]})
 act(0,'draw');choose(0,'0-zombie')
 reject(()=>choose(0,'-1'));reject(()=>choose(0,'3'))
 choose(0,'2');assert.deepEqual(r.deck,['see','dog4','boom'])
})
test('All attacks stack, accept a chosen target, skip the dead and use the correct artwork',()=>{
 const {p,r,play,choose}=table()
 p[3].dead=true
 p[0].hand=hand('self','attack')
 p[1].hand=hand('haunt')
 p[2].hand=hand('reverse','super')
 play(0);choose(0,p[0].id)
 assert.equal(r.debt,2);assert.equal(r.log[0].key,'self')
 play(0);assert.equal(r.debt,4);assert.equal(r.active,p[1].id)
 play(1);assert.equal(r.debt,7);assert.equal(r.log[0].key,'haunt')
 play(2);assert.equal(r.debt,6)
 play(2);assert.equal(r.active,p[1].id)
 p[0].dead=true;p[1].hand=hand('haunt')
 play(1);assert.equal(r.debt,6)
})
test('Top and bottom swaps, bottom draws, single card Dig Deeper, and face-up hazards',()=>{
 const {r,p,play,s,act}=table()
 r.deck=['up','skip','attack']
 p[0].hand=hand('swap','bottom','streak','zombie')
 assert(s(0).up)
 play(0);assert.deepEqual(r.deck,['attack','skip','up']);assert(!s(0).up)
 play(0);assert(p[0].dead);assert.equal(r.active,p[1].id)
 r.deck=['boom'];p[1].hand=hand('dig','defuse')
 play(1);assert.deepEqual(r.deck,['boom']);assert.equal(r.active,p[1].id)
 act(1,'draw');assert.equal(s(1).prompt.options[0].v,'0-defuse')
})
test('Feed the Dead and Grave Robber collect one card per eligible player, even when someone has no cards',()=>{
 const {p,r,s,play,choose}=table()
 p[3].dead=true;p[3].hand=hand('feed')
 p[0].hand=hand('grave','skip');p[2].hand=[]
 play(3);choose(3,p[3].id)
 choose(0,'1');choose(1,'0')
 assert.equal(p[3].hand.length,2);assert.equal(r.active,p[0].id)
 const n=r.deck.length
 play(0);assert.equal(s(3).prompt.kind,'give')
 choose(3,'0');assert.equal(r.deck.length,n+1)
 assert.equal(p[3].hand.length,1)
})
test('Feed the Dead excludes hidden bombs with Curse on or off, including copies and stale choices',()=>{
 for(const curse of [false,true])for(const card of ['feed','clone','god']){
  const {r,p,s,play,choose,reject}=table()
  r.curse=curse
  if(card==='clone')r.discard=['feed']
  p[0].hand=hand(card);p[1].hand=hand('streak','boom','skip')
  p[2].hand=[];p[3].dead=true;p[3].hand=[]
  const deck=r.deck.slice()
  play(0,[0],card==='god'?'feed':undefined,p[3].id)
  assert.deepEqual(s(1).prompt.options.map(o=>[o.v,o.card]),[['0','streak'],['2','skip']])
  reject(()=>choose(1,'1'))
  choose(1,'2')
  assert.deepEqual(p[1].hand,hand('streak','boom'))
  assert.deepEqual(p[3].hand,hand('skip'))
  assert.deepEqual(r.deck,deck)
  assert.equal(r.queue.length,0)
 }
})
test('Feed the Dead never picks the bomb for a bot, a timed-out player or a blind donor',()=>{
 for(const mode of ['bot','timeout','blind']){
  const {r,p,s,play,choose}=table()
  const blind=mode==='blind'
  r.curse=blind;p[0].cursed=blind;p[0].bot=mode==='bot'
  p[0].hand=blind?hand('boom','streak'):hand('boom','streak','skip')
  p[1].hand=[];p[2].hand=[];p[3].dead=true;p[3].hand=hand('feed')
  const deck=r.deck.slice()
  play(3,[0],undefined,p[3].id)
  if(blind){
   choose(0,'pass')
   assert.deepEqual(s(0).prompt.options.map(o=>o.v),['blind'])
   assert(!JSON.stringify(s(0).prompt).includes('streak'))
   choose(0,'blind')
   assert.equal(p[0].cause,'boom')
  }else assert(tick(r,r.time+121000))
  assert.deepEqual(p[3].hand,hand(blind?'streak':'skip'))
  assert.deepEqual(r.deck,deck)
  assert.equal(r.queue.length,0)
 }
})
test('Grave Robber keeps the last threats available across donors, saved prompts and revival reserves',()=>{
 // Reduced Stage 7 positions. A Devil death still needs a threat on revival.
 for(const [seeds,cause,pile] of [
  ['1627, 37338','boom',['boom']],
  ['5091','devil',['boom','boom','arm']],
  ['37420, 102536',null,['boom','boom']]
 ]){
  const {r,p,play,choose,s,reject}=table()
  p[0].hand=hand('grave')
  p[1].dead=true;p[1].cause='boom';p[1].hand=hand('streak','boom','skip')
  if(cause){p[2].dead=true;p[2].cause=cause}
  r.deck=pile
  assert(hazardBalance(r),seeds)
  play(0)
  r.queue=structuredClone(r.queue)
  assert.deepEqual(s(1).prompt.options.map(o=>o.v),['1','2'],seeds)
  reject(()=>choose(1,'0'))
  const before=inventory(r)
  choose(1,'2')
  if(cause)choose(2,'0')
  assert.deepEqual(p[1].hand,hand('streak','boom'))
  assert.deepEqual(inventory(r),before)
  assert(hazardBalance(r),seeds)
  assert.equal(r.queue.length,0)
 }
})
test('Grave Robber can return both protected cards together but cannot strand the bomb with a boost',()=>{
 for(const mode of ['manual','bot','timeout','blind']){
  const {r,p,play,choose,s,reject}=extrasTable()
  p[0].hand=hand('plusPlus','grave')
  p[1].dead=true;p[1].cause='boom';p[1].hand=hand('streak','boom','skip')
  p[1].bot=mode==='bot'
  r.curse=p[1].cursed=mode==='blind'
  r.deck=['boom','boom']
  play(0,[0,1])
  if(mode==='blind')choose(1,'pass')
  const before=inventory(r)
  if(mode==='manual'){
   assert.equal(s(1).prompt.select,2)
   reject(()=>choose(1,'0,2'))
   choose(1,'1,0')
   assert.deepEqual(p[1].hand,hand('skip'))
  }else if(mode==='blind'){
   assert.deepEqual(s(1).prompt.options.map(o=>o.v),['blind'])
   assert(!JSON.stringify(s(1).prompt).includes('streak'))
   choose(1,'blind')
  }else assert(tick(r,r.time+121000))
  assert.equal(p[1].hand.length,1)
  assert.equal(r.queue.length,0)
  assert.deepEqual(inventory(r),before)
  assert(hazardBalance(r))
 }
})
test('Grave Robber has a valid blind contribution even with only Streaking and its bomb',()=>{
 const {p,r,play,choose,s}=table()
 p[0].hand=hand('grave')
 p[1].dead=true;p[1].cause='boom';p[1].hand=hand('streak','boom')
 r.curse=p[1].cursed=true
 r.deck=['boom','boom']
 play(0);choose(1,'pass')
 assert.deepEqual(s(1).prompt.options.map(o=>o.v),['blind'])
 choose(1,'blind')
 assert.deepEqual(p[1].hand,hand('streak'))
 assert(hazardBalance(r))
})
test('Revival checks the bomb still in the dead player’s hand regardless of the Curse setting',()=>{
 for(const curse of [false,true])for(const gift of ['streak','boom','skip']){
  const {r,p,act,play,choose,s}=table()
  r.curse=curse
  p[0].hand=hand('streak','boom','skip','zombie')
  p[1].hand=hand('grave','zombie')
  // Leave enough hazards to make all three contributions legal.
  r.deck=['boom','boom','boom','up','see']
  act(0,'draw');choose(0,'die')
  assert(p[0].dead)
  play(1)
  choose(0,s(0).prompt.options.find(o=>o.card===gift).v)
  assert.equal(p[0].hand.some(c=>c.k==='boom'),gift!=='boom')
  assert.equal(r.deck.length,5)
  // Put the second draw first again after Grave Robber shuffled the pile.
  r.deck.unshift(r.deck.splice(r.deck.indexOf('boom'),1)[0])
  act(1,'draw');choose(1,'0-zombie');choose(1,p[0].id)
  assert.equal(p[0].dead,gift==='streak','Resolve the hidden bomb before any placements or other actions')
  choose(1,'0');choose(1,'0')
  assert.equal(r.queue.length,0)
  assert.equal(p[0].dead,gift==='streak')
  assert.equal(p[0].deaths,gift==='streak'?2:1)
  assert.equal(p[0].hand.some(c=>c.k==='boom'),gift==='skip')
  assert(p[0].hand.some(c=>c.k==='zombie'))
 }
})
test('Garbage Collection and Potluck take cards only from living seats in every mode',()=>{
 for(const revive of [false,true])for(const curse of [false,true])for(const k of ['garbage','potluck']){
  const {r,p,play,choose,s,reject}=table(revive)
  r.curse=curse
  p[0].hand=hand(k,'boom','streak')
  p[3].dead=true;p[3].hand=hand('dog7')
  r.deck=['dog4','see']
  play(0);choose(0,'0');choose(1,'0');choose(2,'0')
  assert.equal(s(3).prompt,null);assert.equal(r.queue.length,0)
  reject(()=>choose(3,'0'))
  assert.deepEqual(p[3].hand,hand('dog7'))
  assert.equal(r.deck.length,5)
  assert(!p[0].dead&&r.deck.includes('boom'))
 }
})
test('An old saved Garbage Collection skips a pending dead donor without a timeout or a stale choice',()=>{
 const {r,p,s,choose,reject}=table()
 p[2].dead=true;p[2].hand=hand('dog5')
 r.untimed=true
 r.queue=[{type:'give',k:'garbage',who:p[2].id},{type:'give',k:'garbage',who:p[3].id},{type:'mix',who:p[0].id}]
 assert.equal(s(2).prompt,null)
 reject(()=>choose(2,'0'))
 assert(tick(r,r.time+1))
 assert.equal(s(3).prompt.kind,'give');choose(3,'0')
 assert.deepEqual(p[2].hand,hand('dog5'))
 assert.equal(r.queue.length,0)
})
test('A protected marked bomb stays marked through a second bomb, death and revival, until stolen',()=>{
 const {r,p,act,play,choose,s}=table()
 p[0].hand=hand('mark','skip','zombie','dog5','dog5')
 p[1].hand=hand('boom')
 play(0,[0],undefined,p[1].id)
 p[1].hand.push({k:'streak'})
 r.deck=['boom','boom','dog6','see']
 play(0);act(1,'draw')
 assert(p[1].dead)
 assert.deepEqual(s(2).players[1].marks,['boom'])
 p[2].hand=hand('zombie')
 act(2,'draw');choose(2,'0-zombie');choose(2,p[1].id)
 choose(2,'2');choose(2,'2')
 assert.deepEqual(s(2).players[1].marks,['boom'])
 act(3,'draw')
 play(0,[1,2],undefined,p[1].id)
 choose(0,s(0).prompt.options.find(o=>o.card==='boom').v)
 assert.deepEqual(s(2).players[1].marks,[])
 assert.equal(s(0).prompt.kind,'danger')
})
test('Mark reveals a card only while its owner holds it. A pair can take the identified card.',()=>{
 const {p,play,choose,s}=table()
 p[0].hand=hand('mark','dog5','dog5')
 p[1].hand=hand('zombie')
 play(0);choose(0,p[1].id);assert.deepEqual(s(2).players[1].marks,['zombie'])
 play(0,[0,1]);choose(0,p[1].id)
 assert.equal(s(0).prompt.options[0].card,'zombie')
 assert(!s(2).prompt)
 choose(0,'0');assert.deepEqual(p[0].hand,hand('zombie'))
 assert.deepEqual(s(2).players[1].marks,[])
 assert.equal(s(0).steals[0].card,'zombie')
 assert.deepEqual(s(1).steals,s(0).steals)
 assert.deepEqual(s(2).steals,[])
})
test('A blocked pair or triple sends no result. A countered Nope grants just one private result',()=>{
 for(const slots of [[0,1],[0,1,2]])for(const restore of [false,true]){
  const {p,play,choose,s}=table()
  p[0].hand=hand(...slots.map(()=>'dog6'),...(restore?['nope']:[]))
  p[1].hand=hand('dog7')
  p[2].hand=hand('nope')
  play(0,slots,undefined,p[1].id)
  choose(2,'nope')
  for(const i of [0,1,2])assert.deepEqual(s(i).steals,[])
  if(!restore){assert.deepEqual(p[1].hand,hand('dog7'));continue}
  choose(0,'nope')
  assert.deepEqual(s(1).steals,[])
  choose(0,slots.length===2?'0':s(0).prompt.options.find(o=>o.card==='dog7').v)
  assert.equal(s(0).steals.length,1)
  assert.equal(s(0).steals[0].card,'dog7')
  assert.deepEqual(s(1).steals,s(0).steals)
  assert(!JSON.stringify(s(2)).includes('dog7'))
 }
})
test('A combo that triggers an immediate explosion still identifies the card to both players',()=>{
 for(const card of ['streak','boom']){
  const {p,play,choose,s}=specialTable()
  p[0].hand=hand('dog5','clone','zombie')
  p[1].hand=hand('streak','boom','zombie')
  play(0,[0,1],undefined,p[1].id)
  choose(0,card==='boom'?'1':'0')
  assert.equal(s(card==='boom'?0:1).prompt.kind,'danger')
  assert.equal(s(0).steals[0].card,card)
  assert.deepEqual(s(1).steals,s(0).steals)
  assert.deepEqual(s(2).steals,[])
  assert.equal(s(2).cues.at(-1).k,undefined)
 }
})
test('Only the two seats see the removed Tower card. No combo alert is sent for Favor',()=>{
 for(const keys of [['favor'],['dog4','feral'],['dog4','dog4','clone']]){
  const {r,p,play,s}=specialTable()
  p[0].hand=hand(...keys)
  p[1].tower=2;r.stash=['dog7','dog5']
  play(0,keys.map((_,i)=>i),undefined,p[1].id)
  const k=p[0].hand[0].k
  assert.deepEqual(p[1].hand,hand('skip'))
  assert.equal(p[1].tower,1)
  for(const i of [0,1]){
   assert(!JSON.stringify(s(i)).includes(r.stash[0]))
   if(keys.length===1)assert.deepEqual(s(i).steals,[])
   else {
    assert.equal(s(i).steals[0].result,'tower')
    assert.equal(s(i).steals[0].card,k)
    assert.equal(s(i).steals[0].kind,keys.length===2?'two':'three')
   }
  }
  assert(!JSON.stringify(s(2)).includes(k))
 }
})
test('One secret draw stays in hand while a second bomb needs its own save',()=>{
 for(const revive of [false,true]){
  const {r,p,s,act,choose}=table(revive)
  p[0].hand=hand('streak','zombie')
  r.debt=2;r.attacked=true
  r.deck=['boom','boom','dog7']
  act(0,'draw')
  assert.deepEqual(p[0].hand,hand('streak','zombie','boom'))
  assert.equal(s(0).prompt,null)
  assert.equal(s(1).players[0].count,3)
  assert(!s(1).log.some(e=>e.key==='boom'||e.text.includes('Exploding Puppy')))
  assert(!s(1).cues.some(e=>e.k==='boom'))
  act(0,'draw')
  assert.deepEqual(s(0).prompt.cards,['boom'])
  choose(0,'1-zombie');choose(0,'1')
  assert.deepEqual(p[0].hand,hand('streak','boom'))
  assert.deepEqual(r.deck,['dog7','boom'])
  assert.equal(r.active,p[1].id)
 }
})
test('Favor, pairs and triples set off the bomb for the recipient or the player losing Streaking',()=>{
 for(const revive of [false,true])for(const n of [1,2,3])for(const card of ['streak','boom']){
  const {r,p,s,play,choose}=table(revive)
  p[0].hand=hand(...(n===1?['favor']:Array(n).fill('dog4')),'zombie')
  p[1].hand=hand('streak','boom','zombie')
  play(0,Array.from({length:n},(_,i)=>i),undefined,p[1].id)
  const v=n===3?s(0).prompt.options.find(o=>o.card===card).v:card==='streak'?'0':'1'
  choose(n===1?1:0,v)
  const hit=card==='streak'?1:0
  assert.deepEqual(s(hit).prompt.cards,['boom'])
  assert.equal(s(1-hit).prompt,null)
  assert(!p.some(q=>q.hand.some(c=>c.k==='boom')))
  assert(p[1-hit].hand.some(c=>c.k==='streak'))
  choose(hit,'die')
  assert.equal(p[hit].cause,'boom')
  assert(!p[1-hit].dead)
  assert(!r.discard.includes('boom'))
 }
})
test('A bomb passed from a hand explodes even if the receiver has a free Streaking Puppy',()=>{
 const {p,s,play,choose}=table()
 // An older saved hand can be out of balance. A transfer is never a safe draw.
 p[0].hand=hand('favor','streak','zombie')
 p[1].hand=hand('boom')
 play(0,[0],undefined,p[1].id);choose(1,'0')
 assert.deepEqual(s(0).prompt.cards,['boom'])
 assert.deepEqual(p[0].hand,hand('streak','zombie'))
})
test('Giving up Streaking to Potluck or Garbage Collection interrupts donations for a save',()=>{
 for(const k of ['potluck','garbage']){
  const {p,r,s,play,choose}=table(false)
  p[0].hand=hand(k,'streak','boom','zombie')
  r.deck=['dog6']
  play(0);choose(0,'0')
  assert.deepEqual(s(0).prompt.cards,['boom'])
  assert.equal(s(1).prompt,null)
  choose(0,'0-zombie');choose(0,'0')
  for(const i of [1,2,3])choose(i,'0')
  assert.deepEqual(r.deck.slice().sort(),['boom','dog6','skip','skip','skip','streak'])
  assert(!p[0].dead)
  assert.equal(r.queue.length,0)
 }
})
test('A stolen bomb requiring a Zombie save ends its recipient’s turn once and stays out of the discard pile',()=>{
 const {p,r,play,choose,s}=table()
 p[0].hand=hand('favor','zombie')
 p[1].hand=hand('streak','boom')
 r.deck=['skip']
 play(0);choose(0,p[1].id);choose(1,'1')
 assert.equal(s(0).prompt.kind,'danger')
 choose(0,'0-zombie');choose(0,'1')
 assert.equal(r.active,p[1].id);assert.equal(r.turn,2)
 assert.deepEqual(r.deck,['skip','boom'])
 assert(!r.discard.includes('boom'))
})
test('God Dog offers only the room’s save and can’t bypass a required revival',()=>{
 for(const revive of [false,true])for(const dead of [false,true]){
  const {r,p,act,choose,s,reject}=table(revive)
  if(dead){p[3].dead=true;p[3].cause='boom'}
  p[0].hand=hand('god');r.deck=['boom','see']
  act(0,'draw')
  assert.deepEqual(s(0).prompt.options.map(o=>o.label),[revive?'God Dog as Zombie Defuse':'God Dog as Defuse','Let me explode'])
  reject(()=>choose(0,'0-defuse'))
  choose(0,'0-zombie')
  if(revive&&dead){assert.equal(s(0).prompt.kind,'revive');choose(0,p[3].id);choose(0,'1')}
  choose(0,'0')
  assert.equal(p[3].dead,dead&&!revive)
  assert(!r.discard.includes('god')&&s(0).godFree)
  assert.equal(r.deck.filter(k=>k==='boom').length,revive&&dead?2:1)
 }
})
test('Shuffle NOW waits through Nopes and a private peek, then opens its own Nope window',()=>{
 const {r,p,s,play,choose,act,reject}=table()
 p[0].hand=hand('see')
 p[1].hand=[{k:'now',id:'held'}]
 p[2].hand=hand('nope')
 const request={cardId:'held',match:r.match,step:r.step}
 play(0)
 const {step,time}=r,original=structuredClone(s(2)),deck=r.deck.slice()
 act(1,'shuffleNow',request)
 act(1,'shuffleNow',request)
 assert.equal(r.shuffles.length,1)
 assert.equal(s(1).queuedShuffle,'held')
 assert.deepEqual(s(2),{...original,now:s(2).now})
 assert(!JSON.stringify(s(2)).includes('held'))
 assert.equal(r.time,time);assert.equal(r.step,step)
 reject(()=>act(2,'cancelShuffle',request))
 choose(2,'pass')
 assert.equal(s(0).prompt.kind,'peek')
 assert.deepEqual(s(0).prompt.cards,deck.slice(0,3))
 assert.equal(p[1].played,0)
 choose(0,'ok')
 assert.equal(s(2).pending.name,'Shuffle NOW')
 assert.equal(s(2).pending.who,p[1].id)
 assert.equal(s(1).queuedShuffle,undefined)
 assert.equal(p[1].played,1)
 choose(2,'nope')
 assert.deepEqual(r.deck,deck)
 assert.equal(r.active,p[0].id)
 assert.equal(r.queue.length,0)
 reject(()=>act(1,'shuffleNow',request))
})
test('A queued shuffle can be canceled or lost without spending a different copy',()=>{
 for(const mode of ['cancel','give','leave','keep']){
  const {r,p,s,play,choose,act}=table()
  p[0].hand=hand('favor')
  p[1].hand=[{k:'skip',id:'skip'},{k:'now',id:'first'},{k:'now',id:'second'}]
  play(0,[0],undefined,p[1].id)
  const req={match:r.match,cardId:'first'}
  const before=s(1).prompt
  act(1,'shuffleNow',req)
  assert.deepEqual(s(1).prompt,before)
  if(mode==='cancel')act(1,'cancelShuffle',req)
  if(mode==='leave'){
   act(1,'leave')
   assert.throws(()=>act(1,'rejoin'),Invalid)
   assert(p[1].bot)
   assert.equal(r.shuffles.length,0)
   assert.deepEqual(p[1].hand.map(c=>c.id),['skip','first','second'])
   assert.equal(p[1].played,0)
   continue
  }
  choose(1,mode==='give'?'1':'0')
  assert.equal(s(1).queuedShuffle,undefined)
  assert.equal(p[1].played,Number(mode==='keep'))
  assert.deepEqual(r.discard,mode==='keep'?['favor','now']:['favor'])
  assert.equal(p[1].hand.at(-1).id,'second')
 }
})
test('Only a real Shuffle NOW in the same hand and match can cross steps. Death follows room rules',()=>{
 for(const revive of [true,false]){
  const {r,p,act,reject}=table(revive)
  p[1].hand=['god','clone','skip','now'].map(k=>({k,id:k}))
  const req={cardId:'now',step:r.step-1,match:r.match}
  for(const cardId of ['god','clone','skip','',undefined])reject(()=>act(1,'shuffleNow',{...req,cardId}))
  reject(()=>act(2,'shuffleNow',req))
  reject(()=>act(1,'shuffleNow',{...req,match:'old'}))
  reject(()=>act(1,'play',{...req,slots:[3]}))
  p[1].dead=true
  if(revive){act(1,'shuffleNow',req);assert.deepEqual(r.discard,['now'])}
  else reject(()=>act(1,'shuffleNow',req))
 }
})
test('Only unanswered watchers keep their private choice through successive Clairvoyance plays',()=>{
 const {p,r,act,choose,s,reject}=table()
 p[0].hand=hand('zombie','nope')
 p[1].hand=hand('watch');p[2].hand=hand('watch');p[3].hand=hand('watch','nope')
 r.deck=['boom','see']
 act(0,'draw');choose(0,'0-zombie')
 const original=s(3).prompt
 choose(1,'watch')
 assert.equal(s(0).pending.who,p[1].id)
 assert.equal(s(0).pausedWatch,undefined)
 assert.equal(s(1).pausedWatch,undefined)
 assert.equal(view(r,null,2000).pausedWatch,undefined)
 assert.equal(s(2).prompt,null)
 assert.deepEqual(s(2).pausedWatch.options,original.options)
 assert.equal(s(3).prompt.kind,'block')
 assert.equal(s(3).pausedWatch.title,original.title)
 reject(()=>choose(3,'watch'))
 choose(3,'nope')
 assert.equal(s(3).pausedWatch.kind,'watch')
 choose(0,'pass')
 assert.equal(s(3).prompt.kind,'watch')
 assert.equal(s(3).pausedWatch,undefined)
 choose(2,'watch')
 assert.equal(s(3).pausedWatch.kind,'watch')
 assert.equal(s(1).pausedWatch,undefined)
 choose(0,'pass')
 reject(()=>act(3,'choose',{v:'watch',window:original.until}))
 choose(3,'watch')
 assert.equal(s(3).pausedWatch,undefined)
 choose(0,'pass');choose(0,'0')
 for(const i of [1,2,3])assert.equal(s(i).log.some(e=>e.placement?.watch),i!==1)
 for(const i of [0,1,2,3])assert.deepEqual(s(i).watchedBooms,i>1?[0]:undefined)
 assert.equal(view(r,null,r.time).watchedBooms,undefined)
})
function watchedPile(slot=0,revive=true){
 const game=extrasTable(revive),{r,p,act,choose,s}=game
 r.deck=['boom','dog4','dog5','up','see','skip','attack']
 p[0].hand=hand('zombie')
 p[1].hand=hand('watch')
 act(0,'draw');choose(0,'0-zombie');choose(1,'watch')
 assert.equal(s(1).watchedBooms,undefined)
 choose(0,String(slot))
 assert.deepEqual(s(1).watchedBooms,[slot])
 assert.equal(s(0).watchedBooms,undefined)
 assert.equal(s(2).watchedBooms,undefined)
 assert.equal(view(r,null,r.time).watchedBooms,undefined)
 return game
}
test('Clairvoyance follows both ends, each Potluck contribution and normal draws without turning a card up',()=>{
 for(const revive of [false,true]){
  const {r,p,s,play,choose,act}=watchedPile(0,revive)
  p[1].hand=hand('swap','swap','potluck','plusPlus','skip','dog6')
  assert.deepEqual(s(1).revealed,[{at:3,k:'up'}])
  assert.equal(s(1).risk,s(2).risk)
  play(1)
  assert.deepEqual(s(1).watchedBooms,[6])
  play(1)
  assert.deepEqual(s(1).watchedBooms,[0])
  play(1,[0,1])
  choose(1,'0,1')
  assert.deepEqual(s(1).watchedBooms,[2])
  choose(2,'0');choose(3,'0')
  assert.deepEqual(s(1).watchedBooms,[4])
  assert.equal(r.deck[4],'boom')
  act(1,'draw')
  assert.deepEqual(s(1).watchedBooms,[3])
  assert.equal(s(1).log.find(e=>e.placement).placement.slot,1)
  assert.deepEqual(s(1).revealed,[{at:6,k:'up'}])
  assert.equal(s(3).watchedBooms,undefined)
 }
})
test('Drawing a watched copy removes only that marker. An unseen reinsertion clears the rest',()=>{
 for(const action of ['draw','bottom','dig']){
  const slot=action==='bottom'?6:action==='dig'?1:0
  const {r,p,act,play,choose,s}=watchedPile(slot)
  p[1].hand=hand(...(action==='draw'?[]:[action]),'streak')
  if(action==='draw')act(1,'draw')
  else{play(1);if(action==='dig')choose(1,'second')}
  assert.equal(r.watchedBooms,undefined)
  assert.equal(s(1).watchedBooms,undefined)
  assert(p[1].hand.some(c=>c.k==='boom'))
 }
 const {r,p,s,act,choose}=watchedPile(5)
 r.deck[0]='boom';p[1].hand=hand('skip');p[2].hand=hand('zombie')
 act(1,'play',{slots:[0]});act(2,'draw')
 assert.deepEqual(s(1).watchedBooms,[4])
 choose(2,'0-zombie');choose(2,'1')
 assert.equal(s(1).watchedBooms,undefined)
})
test('Clairvoyance drops only positions in the resolved range of a Future reorder or Flip',()=>{
 for(const [k,base] of [['alter',3],['alter5',5],['alterNow',3],['share',3],['flip4',4]]){
  for(const boost of [0,1]){
   const n=base+boost
   const {r,p,s,play,act}=watchedPile(n-1)
   r.deck[n]='boom'
   r.deck.push('skip','see','boom')
   r.watchedBooms[p[1].id].push(n,9)
   r.watchedBooms[p[2].id]=[n-1]
   r.watchedBooms[p[3].id]=[9]
   p[1].hand=boost?hand('plusPlus',k):hand(k)
   play(1,boost?[0,1]:[0])
   if(k!=='flip4'){
    assert.equal(s(1).prompt.cards.length,n)
    assert.deepEqual(s(1).watchedBooms,[n-1,n,9])
    const order=Array.from({length:n},(_,i)=>i)
    // Even an unchanged private order cannot certify a position to a watcher.
    act(1,'choose',{order:boost?order:order.reverse()})
   }else assert(s(0).revealed.some(x=>x.k==='boom'&&x.at===0))
   assert.deepEqual(s(1).watchedBooms,[n,9],k)
   assert.equal(s(2).watchedBooms,undefined)
   assert.deepEqual(s(3).watchedBooms,[9])
   assert.equal(s(0).watchedBooms,undefined)
   assert.equal(view(r,null,r.time).watchedBooms,undefined)
   assert.equal(s(1).log.find(e=>e.placement).placement.slot,n)
   assert.deepEqual(s(1).revealed,view(r,null,r.time).revealed,k)
  }
 }
})
test('Flip 4 replaces the private #2 marker with a public face-up puppy at #3',()=>{
 const {r,p,play,s}=watchedPile(1)
 p[1].hand=hand('flip4')
 play(1)
 for(const v of [s(1),s(2),view(r,null,r.time)]){
  assert.equal(v.watchedBooms,undefined)
  assert.deepEqual(v.revealed.filter(x=>x.k==='boom'),[{at:2,k:'boom'}])
 }
})
test('Noped partial reorders keep Clairvoyance, even when the watched card is in range',()=>{
 for(const k of ['alter5','flip4']){
  const {p,play,choose,s}=watchedPile(1)
  p[1].hand=hand(k)
  p[2].hand=hand('nope')
  play(1)
  choose(2,'nope')
  assert.deepEqual(s(1).watchedBooms,[1])
 }
})
test('Resolved shuffles, secret insertions and Raising Heck clear all Clairvoyance positions',()=>{
 for(const k of ['now','garbage','grave','archaeology','heck']){
  const {r,p,play,choose,s}=watchedPile(6)
  p[1].hand=hand(k)
  if(k==='grave')p[3].dead=true
  play(1)
  if(k==='garbage'){choose(2,'0');choose(3,'0')}
  else if(k==='grave')choose(3,'0')
  else if(k==='archaeology')choose(1,'zombie')
  else if(k==='heck')choose(1,'top')
  assert.equal(r.watchedBooms,undefined,k)
  assert.equal(s(1).watchedBooms,undefined,k)
  assert(s(1).log.some(e=>e.placement?.watch),k)
  assert.deepEqual(s(1).revealed,view(r,null,r.time).revealed,k)
 }
 const {p,s,play,choose}=watchedPile(1)
 p[1].hand=hand('see','now')
 play(1);choose(1,'ok')
 assert.deepEqual(s(1).watchedBooms,[1])
 p[2].hand=hand('nope')
 play(1);choose(2,'nope')
 assert.deepEqual(s(1).watchedBooms,[1])
})
test('Dead players can cancel Clairvoyance, but the explosion and save cannot be Noped',()=>{
 const {p,r,act,choose,s}=table()
 p[0].hand=hand('zombie');p[1].hand=hand('watch')
 p[3].dead=true;p[3].cause='boom';p[3].hand=hand('nope')
 r.deck=['boom','see']
 act(0,'draw');assert(!s(3).prompt)
 choose(0,'0-zombie');choose(1,'watch');choose(3,'nope')
 choose(0,p[3].id);choose(0,'0');choose(0,'1')
 assert(!s(1).log.some(m=>m.text.startsWith('Placement')))
})
test('Discarding a bomb or its protection in a combo explodes once before anyone can Nope the steal',()=>{
 for(const slot of [0,1]){
  const {p,r,play,choose,s}=specialTable()
  p[0].hand=hand('streak','boom','clone','zombie')
  p[1].hand=hand('nope')
  r.deck=['skip']
  play(0,[slot,2],undefined,p[2].id)
  assert.deepEqual(s(0).prompt.cards,['boom'])
  assert(!s(1).prompt)
  choose(0,s(0).prompt.options.find(o=>o.card==='zombie').v)
  choose(0,'0');choose(1,'nope')
  assert.deepEqual(p[0].hand,slot?hand('streak'):[])
  assert.deepEqual(r.deck,['boom','skip'])
  assert(!r.discard.includes('boom'))
  assert.equal(r.active,p[1].id)
 }
})

test('Without a matching discard, any tap order plays the dogs and Clone together with Clone on top',()=>{
 for(const dog of ['dog4','dog5','dog6','dog7'])for(const slots of [[0,1],[1,0],[0,1,2],[1,2,0],[0,2,1],[2,0,1],[1,0,2],[2,1,0]]){
  const {p,r,s,play,choose}=specialTable()
  p[0].hand=hand('clone',dog,dog,'clone')
  p[1].hand=hand('nope','see')
  r.discard=['clone']
  play(0,slots,undefined,p[1].id)
  const stack=slots.length===2?[dog,'clone']:[dog,dog,'clone']
  assert.deepEqual(r.discard,['clone',...stack])
  assert.deepEqual(s(2).pending.cards,stack)
  assert.equal(s(2).pending.target,p[1].id)
  assert.equal(s(1).prompt.kind,'block')
  assert.deepEqual(s(1).log[0].key,'clone')
  assert(!s(0).prompt)
  choose(1,'pass')
  assert.equal(s(0).prompt.kind,slots.length===2?'steal':'request')
  choose(0,slots.length===2?'1':s(0).prompt.options.find(o=>o.card==='see').v)
  assert(p[0].hand.some(c=>c.k==='see'))
  assert.equal(s(0).legal[p[0].hand.findIndex(c=>c.k==='clone')],false)
 }
})
test('A fresh Dog pair works with combos off. Clone cannot use a mismatched triple, a double Clone or the discard alone',()=>{
 const {p,r,s,play,reject}=specialTable()
 p[0].hand=hand('clone','dog5','dog7','clone','dog5','skip')
 r.discard=['dog5'];p[3].dead=true
 assert.equal(s(0).legal[0],false)
 for(const slots of [[0],[0,3],[0,1,3],[1,0,2],[1,2,0],[0,0],[1,2,5]])reject(()=>play(0,slots,undefined,p[1].id))
 for(const who of [p[0],p[3]])reject(()=>play(0,[0,1],undefined,who.id))
 for(const i of [1,3]){
  p[i].hand=hand('clone','dog5')
  reject(()=>play(i,[0,1],undefined,p[0].id))
 }
 r.combos=false
 reject(()=>play(0,[0,1,4],undefined,p[1].id))
 reject(()=>play(0,[0,5],undefined,p[1].id))
 reject(()=>play(0,[0,1],undefined,p[1].id))
 play(0,[1,4],undefined,p[1].id)
 assert.equal(s(0).prompt.kind,'steal')
})
test('Feral Dog and God Dog keep a named dog beneath Clone. God Dog cannot stand in for a restricted card',()=>{
 for(const wild of ['feral','god']){
  const {p,r,s,play}=specialTable()
  p[0].hand=hand('dog4','clone',wild)
  play(0,[0,1,2],undefined,p[1].id)
  assert.deepEqual(r.discard.slice(-2),['dog4','clone'])
  assert(s(0).godFree)
  assert.equal(s(0).prompt.kind,'request')
 }
 for(const k of ['boom','streak','nope','up','implode','devil'])assert(!match([k,'god','clone'],true))
 assert(!match(['clone','god'],true))
})
test('A player with a real Nope and a usable Clone can pick either or pass. Neither can be used twice',()=>{
 for(const v of ['clone','nope','pass']){
  const {p,r,s,play,choose,reject}=table()
  p[0].hand=hand('see','nope','clone')
  p[1].hand=hand('nope');p[2].hand=hand('clone')
  play(0);choose(1,'nope')
  assert.deepEqual(s(0).prompt.options.map(x=>x.v),['nope','clone','pass'])
  assert.equal(s(2).prompt,null)
  choose(0,v)
  assert.equal(r.discard.at(-1),v==='clone'?'clone':'nope')
  assert.deepEqual(p[0].hand,hand(...['nope','clone'].filter(k=>k!==v)))
  assert.equal(s(0).prompt?.kind,v==='pass'?undefined:'peek')
  reject(()=>choose(0,v))
 }
})
test('Copied save acts as a plain Defuse in regular mode and cannot stop an implosion',()=>{
 for(const top of ['up','boom']){
  const {p,r,s,act,choose}=table(false)
  r.discard=['zombie'];p[0].hand=hand('clone');r.deck=[top,'skip']
  p[3].dead=true
  act(0,'draw')
  if(top==='up'){assert(p[0].dead);continue}
  assert.equal(s(0).prompt.options[0].label,'Clone as Defuse')
  choose(0,'0-zombie')
  assert.equal(s(0).prompt.kind,'insert')
  choose(0,'1');assert(p[3].dead)
  assert.equal(s(1).top,'clone')
 }
})
test('A living player can copy Clairvoyance on their own turn when a rival saves. Other players cannot',()=>{
 const {p,r,s,play,choose}=table()
 p[0].hand=hand('favor','clone');p[1].hand=hand('streak','boom','zombie')
 p[2].hand=hand('watch');p[3].hand=hand('clone')
 play(0,[0],undefined,p[1].id);choose(1,'0');choose(1,'0-zombie')
 assert(!s(0).prompt);choose(2,'watch')
 assert.equal(s(0).prompt.options[0].label,'Clone Clairvoyance')
 assert(!s(3).prompt);choose(0,'watch')
 assert.equal(s(1).top,'clone');choose(1,'0')
 for(const i of [0,1,2,3])assert.deepEqual(s(i).watchedBooms,i===0||i===2?[0]:undefined)
 for(const i of [0,1,2,3])assert.equal(s(i).log.some(x=>x.text.startsWith('Placement')),i!==3)
 assert.equal(r.active,p[0].id)
})
test('The announced target stays locked and visible through a Nope chain, even if the target spends their last card',()=>{
 const {p,r,s,play,choose,reject}=table()
 p[0].hand=hand('clone','nope');p[1].hand=hand('nope');r.discard=['favor']
 reject(()=>play(0,[0],undefined,'invalid'))
 play(0,[0],undefined,p[1].id)
 assert.equal(s(2).pending.target,p[1].id)
 assert.equal(s(2).pending.name,'Clone as Favor')
 choose(1,'nope')
 assert.equal(s(2).pending.target,p[1].id)
 assert.equal(s(2).pending.n,1)
 choose(0,'nope')
 assert(!r.queue.length)
 assert.match(s(0).log[0].text,/no cards left/)
 assert.deepEqual(p[2].hand,hand('skip'))
})
test('Personal Nope settings stay private. Always can only pass without a Nope. Never keeps the Nope',()=>{
 const {p,r,s,act,play,choose,reject}=table()
 act(1,'preferences',{prefs:{rules:{see:'never'},delay:0}})
 act(2,'preferences',{prefs:{rules:{see:'always'},delay:5}})
 p[0].hand=hand('see');p[1].hand=hand('nope')
 play(0)
 assert(!s(1).prompt)
 assert(!JSON.stringify(s(0)).includes('prefs'))
 assert.deepEqual(s(2).prompt.options.map(x=>x.v),['pass'])
 reject(()=>choose(2,'nope'))
 const at=s(2).prompt.passAt
 assert.equal(at,r.time+5000)
 assert(!tick(r,at-1));assert(tick(r,at))
 assert.equal(s(0).prompt.kind,'peek')
 assert.deepEqual(p[1].hand,hand('nope'))
})
test('Pair, triple, counter and action preferences are independent, including copied moves',()=>{
 for(const kind of ['two','three','attack','nope']){
  const {p,r,s,act,play,choose}=specialTable()
  p[0].hand=hand('clone','dog4','dog4','nope')
  p[1].hand=hand('nope','skip')
  r.discard=['attack']
  act(kind==='nope'?0:1,'preferences',{prefs:{rules:{[kind]:'never'},delay:0}})
  play(0,kind==='two'?[1,0]:kind==='three'?[0,1,2]:[0],undefined,p[1].id)
  if(kind==='nope'){
   choose(1,'nope')
   assert(!s(0).prompt&&!r.queue.length)
   assert.equal(p[0].hand.at(-1).k,'nope')
   assert.equal(r.debt,1)
  }else{
   assert(!s(1).prompt)
   assert.equal(p[1].hand[0].k,'nope')
   if(kind==='attack')assert.equal(r.debt,2)
   else assert.equal(s(0).prompt.kind,kind==='two'?'steal':'request')
  }
 }
})
test('Untimed turns still close Nope windows. Human turns wait and bots keep playing',()=>{
 const {p,r,s,play}=table()
 r.untimed=true
 p[0].hand=hand('see');p[1].hand=hand('nope')
 assert.equal(tick(r,r.time+180000),false)
 play(0)
 assert.equal(s(1).prompt.kind,'block')
 assert(tick(r,s(1).prompt.until+1))
 assert.equal(s(0).prompt.kind,'peek')
 assert.equal(tick(r,r.time+180000),false)
 p[0].away=true
 assert(tick(r,r.time+180000))
 assert.equal(s(1).pending,undefined)
})
test('A bot can spend one Clone on a pair or triple and declares its target to all players before the Nope',()=>{
 for(const count of [2,3]){
  const {p,r,s}=specialTable()
  p[0].bot=true
  p[0].hand=hand(...(count===2?['clone','dog7']:['clone','dog7','dog7']))
  p[1].hand=hand('nope')
  assert(tick(r,r.time+3000))
  assert.equal(s(1).pending.cards.length,count)
  assert(s(1).pending.target)
  assert.deepEqual(r.discard.slice(-2),['dog7','clone'])
 }
})
test('Defuse and Zombie Defuse cannot pay for a pair or triple in either mode, in any tap order',()=>{
 for(const revive of [false,true])for(const save of ['zombie','defuse']){
  const {r,p,play,reject,s}=table(revive)
  for(const other of keys)for(const combos of [true,false]){
   for(const pair of [[save,other],[other,save]])assert(!match(pair,combos))
   for(const third of keys){
    for(const triple of [[save,other,third],[other,save,third],[other,third,save]])assert(!match(triple,combos))
   }
  }
  p[0].hand=hand(save,'clone',save,'god',save)
  for(const combos of [true,false]){
   r.combos=combos
   for(const slots of [[0,1],[1,0],[0,2],[2,3],[0,1,2],[0,2,1],[1,0,2],[1,3,0],[2,3,4],[0,2,4]]){
    reject(()=>play(0,slots,undefined,p[1].id))
   }
   assert.equal(s(0).legal[0],false)
   assert.equal(p[0].hand.length,5)
   assert.equal(r.discard.length,0)
  }
 }
})
test('A save in hand remains separate from a legal Clone of a discarded save',()=>{
 for(const revive of [true,false])for(const useClone of [true,false]){
  const {r,p,s,act,choose}=table(revive)
  const name=revive?'Zombie Defuse':'Defuse'
  r.discard=['zombie'];r.deck=['boom','skip'];p[0].hand=hand('zombie','clone')
  p[3].dead=true;p[3].cause='boom'
  act(0,'draw')
  assert.deepEqual(s(0).prompt.options.map(x=>x.label),[name,'Clone as '+name,'Let me explode'])
  choose(0,useClone?'1-zombie':'0-zombie')
  assert.equal(p[0].saves,1)
  assert.deepEqual(p[0].hand,hand(useClone?'zombie':'clone'))
  if(revive){assert.equal(s(0).prompt.kind,'revive');choose(0,p[3].id);choose(0,'0')}
  assert.equal(s(0).prompt.kind,'insert')
  choose(0,'0')
  assert.equal(p[3].dead,!revive)
  assert.equal(r.active,p[1].id)
 }
})

test('paused Nope windows preserve each remaining deadline, including automatic passes',()=>{
 const {r,p,act,play,s,reject}=table()
 p[0].hand=hand('see')
 p[1].hand=hand('nope')
 p[2].prefs={rules:{see:'always'},delay:5}
 play(0)
 const now=r.time, old=s(1).prompt.until, auto=s(2).prompt.passAt
 const before=structuredClone(r.deck)
 const step=r.step
 apply(r,'P0',{action:'pause',step},now+1200)
 assert.equal(s(1).prompt,null)
 reject(()=>act(1,'choose',{v:'nope',window:old}))
 const later=now+86400000
 assert.equal(tick(r,later),false)
 apply(r,'P0',{action:'resume',step:r.step},later)
 assert.equal(s(1).prompt.until-later,old-now-1200)
 assert.equal(s(2).prompt.passAt-later,auto-now-1200)
 assert.deepEqual(r.deck,before)
 assert.throws(()=>apply(r,'P1',{action:'choose',step,window:old,v:'nope'},later+1),Invalid)
 assert(tick(r,later+3900))
 assert.equal(s(2).prompt,null)
 apply(r,'P1',{action:'choose',step:r.step,window:s(1).prompt.until,v:'pass'},later+4000)
 assert.deepEqual(s(0).prompt.cards,before.slice(0,3))
 assert.equal(s(1).prompt,null)
})
test('a paused private Defuse and a bot turn cannot autoplay until resumed',()=>{
 const {r,p,act,s}=table()
 p[0].hand=hand('zombie')
 r.deck.unshift('boom')
 act(0,'draw')
 const prompt=s(0).prompt
 assert.equal(prompt.kind,'danger')
 act(0,'pause')
 assert.equal(tick(r,8e8),false)
 apply(r,'P0',{action:'resume',step:r.step},8e8)
 assert.equal(s(0).prompt.kind,'danger')
 assert.equal(s(1).prompt,null)
 assert.equal(s(0).prompt.until-8e8,119999)
 p[0].bot=true
 r.host=p[1].id
 apply(r,'P1',{action:'pause',step:r.step},8e8+200)
 assert.equal(tick(r,9e8),false)
 apply(r,'P1',{action:'resume',step:r.step},9e8)
 assert.equal(tick(r,r.time+move-1),false)
 assert.equal(tick(r,r.time+move),true)
})

test('Barking pack scales by table size and Full deck. Quick mode protects the pair and stash',()=>{
 const base=packList.filter(k=>k!=='bark')
 for(let n=2;n<=10;n++)for(const full of [false,true]){
  const c=counts(packList,n,full),group=full&&n<4?5:n
  const copies=group<4?1:group<=6?2:group<=8?3:4
  assert.deepEqual([c.bark,c.tower||0,c.potluck||0,c.personal,c.share,c.alter,c.alterNow],
   [2,+(group>=4),group<3?0:group<7?1:2,copies,group===8?4:copies,copies,Math.max(1,copies-1)])
  const without=counts(base,n,full)
  for(const k of ['bark','potluck','tower','personal','share','alterNow'])assert(!without[k])
  assert.equal(without.alter,Math.max(1,Math.round(4*(n<=3&&full?1:n/5))))
  const r=createRoom('ABCDEFG','P0',{name:'Host'},0)
  for(let i=1;i<n;i++)apply(r,'P0',{action:'bot'},i)
  r.full=full;r.quick=true
  apply(r,'P0',{action:'start'},20)
  const inPlay=[...r.players.flatMap(p=>p.hand.map(c=>c.k)),...r.deck]
  for(const k of ['bark','streak','tower'])assert.equal(inPlay.filter(x=>x===k).length,c[k]||0)
  assert.equal(r.stash?.length||0,group>=4?6:0)
  assert(!r.stash?.some(k=>['bark','streak','tower','boom','implode'].includes(k)))
  assert(!('stash' in view(r,'P0',20)))
 }
})
test('A single Bark waits outside the hand. Finding its twin lets the same player choose a rival',()=>{
 for(const revive of [false,true]){
  const {r,p,s,play,act,choose,reject}=table(revive)
  p[0].hand=hand('bark')
  p[1].hand=hand('nope')
  p[2].hand=hand('zombie')
  r.deck=['bark','see']
  r.debt=2;r.attacked=true
  play(0)
  assert(p[0].barking&&!s(0).canBark)
  assert.equal(s(1).players[0].count,0)
  assert(!r.discard.length&&!r.queue.length)
  reject(()=>act(0,'bark'))
  act(0,'draw')
  assert.equal(r.debt,1)
  play(0,[0],undefined,p[2].id)
  assert(!p[0].barking&&!s(1).prompt&&!s(0).pending)
  assert.deepEqual(s(2).prompt.cards,['bark'])
  choose(2,'0-zombie')
  assert.deepEqual(r.deck,['see'])
  assert.deepEqual(r.discard,['zombie'])
  assert.equal(r.active,p[0].id)
  assert.equal(r.turn,2)
  assert.equal(r.debt,1)
  act(0,'draw')
  assert.deepEqual(r.discard,['zombie','bark','bark'])
 }
})
test('Playing both Barks together never becomes a steal, even with special combos enabled',()=>{
 for(const combos of [true,false]){
  const {r,p,s,play,choose,reject}=table(false)
  r.combos=combos
  p[0].hand=hand('bark','attack','bark')
  p[1].hand=hand('nope')
  p[2].hand=[]
  p[3].dead=true
  reject(()=>play(0,[0,2],undefined,p[3].id))
  reject(()=>play(0,[0,1],undefined,p[1].id))
  play(0,[2,0],undefined,p[2].id)
  assert(p[2].dead)
  assert.equal(r.active,p[0].id)
  assert.deepEqual(p[0].hand,hand('attack'))
  assert(!s(1).prompt&&!r.discard.length)
  assert.deepEqual(s(0).steals,[])
  play(0);choose(1,'pass')
  assert.deepEqual(r.discard,['attack','bark','bark'])
  assert.equal(r.debt,2)
 }
})
test('A last-turn Bark pair reaches discard exactly once, even if the game ends before a draw',()=>{
 for(const save of [true,false]){
  const {p,r,s,play,choose,act}=table(false)
  p[0].hand=hand('bark')
  p[1].hand=save?hand('bark','zombie'):hand('bark')
  p[2].dead=p[3].dead=true
  r.deck=['boom']
  play(0)
  if(save){choose(1,'0-zombie');assert(!r.discard.includes('bark'));act(0,'draw')}
  assert.equal(r.phase,'end')
  assert.equal(r.winner,p[save?1:0].id)
  assert.deepEqual(s(0).history.slice(0,2),['bark','bark'])
  assert.equal(r.discard.filter(k=>k==='bark').length,2)
  assert(!r.barkSpent)
 }
})
test('A cursed Bark target who flips a lethal hidden bomb leaves the pair for end-of-turn discard',()=>{
 for(const revive of [false,true]){
  const {p,r,s,play,choose,act}=cursedGame(revive)
  r.active=p[1].id
  p[1].hand=hand('bark')
  p[0].hand=hand('bark','boom','streak')
  play(1)
  assert.deepEqual(s(0).prompt.cards,['bark'])
  const rand=crypto.getRandomValues
  try{
   crypto.getRandomValues=a=>{a[0]=0;return a}
   choose(0,'blind')
  }finally{crypto.getRandomValues=rand}
  assert.deepEqual(s(0).prompt.cards,['boom'])
  choose(0,'die')
  assert.equal(p[0].cause,'boom')
  assert.deepEqual(p[0].hand,revive?hand('streak'):[])
  assert(!s(1).players[0].barkVictim)
  assert(!r.discard.includes('bark'))
  act(1,'draw')
  assert.deepEqual(r.discard,revive?['bark','bark']:['streak','bark','bark'])
 }
})
test('A Zombie Defuse against a Bark returns only the revived player’s hazard',()=>{
 const {p,r,s,play,choose,act}=table()
 p[0].hand=hand('bark');p[1].hand=hand('bark','zombie')
 p[2].dead=true;p[2].cause='up';p[3].hand=hand('nope')
 r.deck=['see','skip']
 play(0);choose(1,'0-zombie')
 assert.equal(s(1).prompt.kind,'revive')
 choose(1,p[2].id)
 assert.deepEqual(s(1).prompt.cards,['up'])
 choose(1,'2')
 assert.deepEqual(r.deck,['see','skip','up'])
 assert(!p[2].dead&&!r.queue.length)
 assert.equal(r.active,p[0].id)
 act(0,'draw')
 assert.deepEqual(r.discard,['zombie','bark','bark'])
})
test('A Bark bypasses Nope. Saving the other holder keeps the deck and turn intact until the draw',()=>{
 const {r,p,play,s,choose,act}=table()
 p[0].hand=hand('bark','skip');p[1].hand=hand('bark','zombie');p[2].hand=hand('nope')
 const before=r.deck.slice()
 play(0)
 assert.equal(s(1).prompt.kind,'danger')
 assert.equal(s(2).prompt,null)
 choose(1,'0-zombie')
 assert.deepEqual(r.deck,before)
 assert.equal(r.active,p[0].id)
 assert.deepEqual(r.discard,['zombie'])
 assert.equal(r.queue.length,0)
 act(0,'draw')
 assert.deepEqual(r.discard,['zombie','bark','bark'])
 assert.equal(r.active,p[1].id)
})
test('Holding both puppies picks a living rival. Reviving the victim hides both puppies and the original hazard',()=>{
 const {r,p,s,play,act,choose,reject}=table()
 p[0].hand=hand('bark','bark','zombie')
 r.deck=['boom','skip']
 reject(()=>play(0,[0],undefined,p[0].id))
 play(0)
 assert.equal(s(0).prompt.kind,'target')
 choose(0,p[2].id)
 assert(p[2].dead&&s(0).players[2].barkVictim)
 assert.deepEqual(p[0].hand,hand('zombie'))
 act(0,'draw');choose(0,'0-zombie');choose(0,p[2].id)
 for(const n of [1,2]){
  assert.equal(s(0).prompt.title,'Hide Barking Puppy '+n+' of 2')
  choose(0,'0')
 }
 choose(0,'2')
 assert.deepEqual(r.deck,['bark','bark','boom','skip'])
 assert.equal(r.turn,2)
 assert(!p[2].dead&&!s(0).players[2].barkVictim)
})
test('A dead player keeps a hidden Barking Puppy and can use it against the face-up one after revival',()=>{
 const {r,p,play,act,choose,s}=table()
 p[0].hand=hand('bark')
 p[1].hand=hand('bark','zombie')
 r.deck=['boom','boom','see']
 act(0,'draw');play(1)
 assert.deepEqual(p[0].hand,hand('bark'))
 assert(!s(0).legal[0]&&!s(1).players[0].barking&&p[1].barking)
 act(1,'draw');choose(1,'0-zombie');choose(1,p[0].id)
 choose(1,'1');choose(1,'2')
 play(2);play(3)
 assert(s(0).legal[0])
 play(0)
 assert(p[1].dead&&s(0).players[1].barkVictim)
 assert(!p[1].barking)
})
test('A face-up puppy survives death and can meet the second face-up puppy after revival',()=>{
 const {r,p,act,play,s,choose,reject}=table()
 p[0].hand=hand('bark')
 play(0)
 assert(p[0].barking)
 r.deck=['boom','boom','attack','skip']
 act(0,'draw')
 assert(p[0].dead&&p[0].barking)
 p[1].hand=hand('bark','zombie');play(1)
 assert(p[1].barking&&!s(1).canBark)
 act(1,'draw');choose(1,'0-zombie');choose(1,p[0].id)
 choose(1,'2');choose(1,'2')
 reject(()=>act(0,'bark'))
 act(2,'draw');act(3,'draw')
 assert(s(0).canBark)
 act(0,'bark')
 assert(p[1].dead&&!p[1].barking&&!p[0].barking)
})
test('Tower persists through revival and redirects six steals. The seventh uses the hand',()=>{
 const {r,p,play,act,choose,s}=table()
 p[0].hand=hand('tower','dog5')
 r.deck=['boom','boom','skip'];p[1].hand=hand('zombie')
 play(0)
 assert.equal(p[0].tower,6)
 act(0,'draw');act(1,'draw');choose(1,'0-zombie');choose(1,p[0].id)
 choose(1,'0');choose(1,'0')
 assert.equal(p[0].tower,6)
 assert(!p[0].dead)
 const received=[]
 const stash=r.stash.slice()
 for(let i=0;i<6;i++){
  const keys=[['favor'],['dog4','dog4'],['dog4','dog4','dog4']][i%3]
  p[2].hand=hand(...keys)
  play(2,keys.map((_,j)=>j),undefined,p[0].id)
  assert.equal(r.queue.length,0)
  assert.equal(s(3).players[0].tower,5-i)
  assert(!('stash' in s(3)))
  assert.deepEqual(p[0].hand,hand('dog5'))
  assert.equal(p[2].hand.length,1)
  received.push(p[2].hand[0].k)
 }
 assert.deepEqual(received.sort(),stash.sort())
 p[2].hand=hand('favor');play(2,[0],undefined,p[0].id)
 assert.equal(s(0).prompt.kind,'give')
 choose(0,'0')
 assert.deepEqual(p[2].hand,hand('dog5'))
})
test('Personal Attack counts the current turn and can stack onto owed turns or pass them on',()=>{
 const {r,p,play}=table()
 p[0].hand=hand('personal','attack');p[1].hand=hand('personal','skip')
 play(0);assert.equal(r.debt,3)
 assert.equal(r.active,p[0].id)
 play(0);assert.equal(r.debt,5)
 assert.equal(r.active,p[1].id)
 play(1);assert.equal(r.debt,8)
 play(1);assert.equal(r.debt,7)
})
test('Share the Future privately shows the final order to the next seat in the current direction',()=>{
 for(const revive of [true,false]){
  const {r,p,play,act,s,choose}=table(revive)
  r.direction=-1;p[3].dead=true;p[0].hand=hand('share')
  play(0)
  assert.equal(s(0).prompt.kind,'order')
  act(0,'choose',{order:[2,0,1]})
  const other=revive?3:2
  assert.deepEqual(s(other).prompt.cards,['see','attack','boom'])
  for(const i of [0,1,revive?2:3])assert.equal(s(i).prompt,null)
  choose(other,'ok')
  assert.equal(r.active,p[0].id)
  assert.deepEqual(r.deck.slice(0,3),['see','attack','boom'])
 }
})
test('Potluck skips dead players and God Dog, stacking in play order with the last donation on top',()=>{
 const {r,p,s,play,choose,reject}=table()
 r.direction=-1;p[0].hand=hand('potluck','dog4');p[3].hand=hand('god','attack');p[2].dead=true
 const before=r.deck.slice()
 play(0);choose(0,'0')
 assert.deepEqual(s(3).prompt.options.map(o=>o.v),['1'])
 reject(()=>choose(3,'0'))
 choose(3,'1');choose(1,'0')
 assert.deepEqual(r.deck,['skip','attack','dog4',...before])
 assert.equal(r.active,p[0].id)
 assert.deepEqual(p[3].hand,hand('god'))
})
test('Alter the Future NOW queues behind a private look and preserves the active seat',()=>{
 const {r,p,s,act,play,choose,reject}=table()
 p[0].hand=hand('see');p[1].dead=true;p[1].hand=[{id:'a',k:'alterNow'}]
 play(0)
 const request={match:r.match,cardId:'a',step:1}
 reject(()=>act(1,'shuffleNow',request))
 act(1,'alterNow',request)
 assert.equal(s(1).queuedShuffle,'a')
 assert.equal(s(0).queuedShuffle,undefined)
 assert.equal(s(0).prompt.kind,'peek')
 choose(0,'ok')
 assert.equal(s(1).prompt.kind,'order')
 act(1,'choose',{order:[1,0,2]})
 assert.deepEqual(r.deck.slice(0,3),['boom','attack','see'])
 assert.equal(r.active,p[0].id)
 assert.equal(s(1).queuedShuffle,undefined)
})

test('Version 10 five-pack balance shifts existing slots, including live attacks for three seats',()=>{
 const total=c=>Object.values(c).reduce((a,b)=>a+b,0)
 for(let n=2;n<=10;n++)for(const full of [true,false])for(const revive of [true,false]){
   const c=counts(packList,n,full,revive,false,false,10), old=counts(packList,n,full,revive,true)
   const at=full&&n<4?5:n
   assert.equal(c.heck,[0,0,1,1,2,2,2,3,3,4,4][at])
   assert.equal(c.take,[0,0,1,1,2,2,3,3,3,4,4][at])
   assert.equal(c.bottom+c.heck,old.bottom)
   assert.equal(c.mark+c.dig+c.take,old.mark+old.dig)
   assert.equal(c.super+c.skip,old.super+old.skip)
   assert.equal(c.haunt||0,revive&&n>2?n===3?1:2:0)
   assert(c.attack>=2)
   assert.equal(c.attack,counts(packList,n,full,!revive,false,false,10).attack)
   assert.equal(c.nope,old.nope)
   assert.equal(c.zombie,old.zombie)
   if(revive&&(!full||n>2))assert.equal(total(c),total(old))
   for(let mask=0;mask<16;mask++){
     const packs=packList.filter((_,i)=>!i||mask&(1<<(i-1)))
     const pool=counts(packs,n,full,revive)
     assert.equal(!!pool.heck,packs.includes('good'))
     assert.equal(!!pool.take,packs.includes('bark'))
     assert(Object.values(pool).every(x=>Number.isInteger(x)&&x>0))
     if(n===2)assert(!pool.haunt&&!pool.grave&&!pool.feed)
   }
 }
})
test('Raising Heck privately previews the bottom and a move costs one turn, even on the last card',()=>{
 for(const bottom of ['boom','up','implode','skip'])for(const other of [[],['dog4','dog6']]){
  const {r,p,play,choose,reject,s}=table()
  r.deck=[...other,bottom];r.debt=2;r.attacked=true;p[0].hand=hand('heck','zombie')
  if(bottom==='boom')r.exposed=[other.length]
  play(0)
  assert.deepEqual(s(0).prompt.cards,[bottom])
  assert.equal(s(1).prompt,null)
  assert.deepEqual(r.deck,[...other,bottom])
  reject(()=>choose(0,'second'))
  choose(0,'top')
  assert.deepEqual(r.deck,[bottom,...other])
  assert.equal(s(1).up,bottom==='up')
  if(bottom==='boom')assert.deepEqual(s(1).revealed,[{at:0,k:'boom'}])
  assert.deepEqual(p[0].hand,hand('zombie'))
  assert.equal(p[0].draws,0);assert.equal(r.debt,1);assert.equal(r.active,p[0].id)
  assert(!s(1).log.some(l=>l.key===bottom))
 }
})
test('Drawing through Raising Heck handles ordinary cards, both implosion states and bombs normally',()=>{
 for(const k of ['dog4','implode','up','boom']){
  const {r,p,play,choose,s}=table()
  r.deck=['dog6',k];p[0].hand=hand('heck','zombie')
  play(0);choose(0,'keep')
  if(k==='boom'){assert.equal(s(0).prompt.kind,'danger');choose(0,'0-zombie')}
  if(k==='implode'||k==='boom'){assert.equal(s(0).prompt.kind,'insert');choose(0,'1')}
  if(k==='dog4')assert.deepEqual(p[0].hand,hand('zombie',k))
  if(k==='implode')assert.equal(r.deck[1],'up')
  assert.equal(p[0].dead,k==='up')
  assert.equal(p[0].draws,1);assert.equal(r.turn,2);assert.equal(r.active,p[1].id)
 }
})
test('I’ll Take That names one live rival before Nope. Passing, canceling and countering preserve the right discard',()=>{
 for(const counters of [0,1,2]){
  const {p,r,play,choose,s,reject}=table()
  p[0].hand=hand('take','nope');p[1].hand=hand('nope');p[2].dead=true;p[3].hand=[]
  reject(()=>play(0,[0],undefined,p[0].id))
  reject(()=>play(0,[0],undefined,p[2].id))
  play(0)
  assert.deepEqual(s(0).prompt.options.map(o=>o.v),[p[1].id,p[3].id])
  choose(0,p[3].id)
  assert.equal(s(1).pending.target,p[3].id);assert(!p[3].claim)
  choose(1,counters?'nope':'pass')
  if(counters)choose(0,counters===2?'nope':'pass')
  assert.equal(!!p[3].claim,counters!==1)
  assert.deepEqual(r.discard,[[],['take','nope'],['nope','nope']][counters])
  assert.equal(r.active,p[0].id)
 }
})
test('A claim survives a Skip, cannot stack on a rival, and privately redirects only the first draw',()=>{
 const {p,r,s,act,play,reject}=table()
 p[0].hand=hand('take','take','attack')
 p[1].tower=6
 play(0,[0],undefined,p[1].id)
 assert.equal(s(3).players[1].claim.by,p[0].id)
 reject(()=>play(0,[0],undefined,p[1].id))
 play(0,[1]);play(1)
 assert.equal(r.debt,1)
 assert(p[1].claim)
 act(1,'draw')
 assert.equal(r.active,p[2].id)
 assert.equal(p[1].tower,6)
 assert(!p[1].claim)
 assert.equal(p[1].draws,1);assert.equal(p[0].draws,0)
 assert.deepEqual(p[0].hand,hand('take','attack'))
 assert.deepEqual(p[1].hand,[])
 assert.equal(r.discard.at(-1),'take')
 assert(s(1).log.some(l=>l.text.startsWith('You passed Attack')))
 assert(s(0).log.some(l=>l.text.startsWith('You received Attack')))
 assert(!s(2).log.some(l=>l.text.startsWith('You passed')||l.text.startsWith('You received')))
})
test('Claims redirect bottom, second and kept draws once and never collect a card moved to the top',()=>{
 for(const k of ['bottom','dig','heck','put']){
  const {r,p,act,play,choose,s}=table()
  p[0].hand=hand('take','attack');p[1].hand=hand(k==='put'?'heck':k)
  r.deck=['dog4','dog5','dog6']
  play(0,[0],undefined,p[1].id);play(0);play(1)
  if(k==='dig')choose(1,'second')
  if(k==='put'||k==='heck'){
   assert.equal(s(1).prompt.options[0].label,'Give to Host')
   choose(1,k==='put'?'top':'keep')
  }
  assert.equal(r.debt,1)
  if(k==='put'){
   assert(p[1].claim);assert.deepEqual(p[0].hand,[])
   assert.equal(r.deck[0],'dog6');act(1,'draw')
  }
  assert.deepEqual(p[0].hand,hand(k==='dig'?'dog5':'dog6'))
  assert(!p[1].claim)
  if(k!=='put'){act(1,'draw');assert.deepEqual(p[1].hand,hand('dog4'))}
 }
})
test('Intercepted hazards affect the recipient. A save or revival finishes the drawing player’s turn exactly once',()=>{
 for(const k of ['boom','up','implode','hidden']){
  const {r,p,play,act,choose,s}=table()
  p[0].hand=hand('take','skip','zombie',...(k==='hidden'?['streak']:[]))
  p[3].dead=true;p[3].cause='bark'
  r.deck=[k==='hidden'?'boom':k,'dog4']
  play(0,[0],undefined,p[1].id);play(0);act(1,'draw')
  assert(!p[1].dead);assert.equal(p[1].draws,1);assert(!p[1].claim)
  if(k==='boom'){
   assert.equal(s(0).prompt.kind,'danger')
   assert.match(s(0).prompt.desc,/intercepted the draw from Pup 1/)
   assert.equal(s(1).prompt,null)
   choose(0,'0-zombie');choose(0,p[3].id);choose(0,'0');choose(0,'0');choose(0,'0')
   assert(!p[3].dead)
   assert.deepEqual(r.deck,['boom','bark','bark','dog4'])
  }
  if(k==='up')assert(p[0].dead)
  if(k==='implode'){assert.equal(s(0).prompt.kind,'insert');assert.match(s(0).prompt.desc,/intercepted the draw from Pup 1/);choose(0,'1');assert.equal(r.deck[1],'up')}
  if(k==='hidden')assert.deepEqual(p[0].hand,hand('zombie','streak','boom'))
  assert.equal(r.turn,3);assert.equal(r.active,p[2].id)
 }
})
test('Claims never cascade. A death removes every pending claim involving the eliminated seat',()=>{
 const {r,p,play,act}=table()
 p[0].hand=hand('take','take','skip')
 p[1].hand=hand('take','take')
 r.deck=['dog4','up','dog7']
 play(0,[0],undefined,p[1].id);play(0,[0],undefined,p[3].id);play(0)
 play(1,[0],undefined,p[0].id);play(1,[0],undefined,p[2].id)
 act(1,'draw')
 assert.deepEqual(p[0].hand,hand('dog4'))
 assert(p[0].claim&&p[3].claim)
 act(2,'draw')
 assert(p[1].dead&&!p[0].claim&&!p[2].claim&&p[3].claim)
 act(3,'draw')
 assert.deepEqual(p[0].hand,hand('dog4','dog7'))
 assert.equal(r.discard.filter(k=>k==='take').length,4)
})
test('Clone and God Dog intercept with the right physical cards. Pairs stay ordinary steals',()=>{
 for(const k of ['clone','god']){
  const {r,p,s,act,play}=specialTable()
  p[0].hand=hand(k,'skip');r.discard=['take']
  play(0,[0],k==='god'?'take':undefined,p[1].id)
  assert.equal(s(0).godFree,true)
  assert.deepEqual(r.discard,['take'])
  play(0);act(1,'draw')
  assert.deepEqual(r.discard,k==='god'?['take','skip']:['take','skip','clone'])
 }
 const {p,play,s}=specialTable()
 p[0].hand=hand('take','take')
 play(0,[0,1],undefined,p[1].id)
 assert(!p[1].claim);assert.equal(s(0).prompt.kind,'steal')
})

test('Attack breakdown follows uncapped personal and passed debt. Skip pays one and Super Skip clears it',()=>{
 const {r,p,play,s}=table()
 p[0].hand=hand(...Array(7).fill('personal'),'attack')
 p[1].hand=hand('skip','self')
 p[2].hand=hand('super')
 for(let i=0;i<8;i++)play(0)
 assert.equal(s(1).debt,23)
 assert.deepEqual(s(1).chain.map(l=>l.added),[3,3,3,3,3,3,3,2])
 play(1)
 assert.equal(r.chain[0].remaining,2)
 play(1,[0],undefined,p[2].id)
 assert.equal(r.debt,24)
 assert.equal(r.study.peak,24)
 assert.equal(r.chain.reduce((n,l)=>n+l.remaining,0),24)
 play(2)
 assert.equal(r.chain,undefined)
 assert(!r.attacked)
 assert.equal(r.debt,1)
})
test('Canceled attacks never enter the chain and a pre-upgrade balance can still be passed',()=>{
 const {r,p,play,choose}=table()
 r.attacked=true;r.debt=6
 p[0].hand=hand('attack','attack')
 p[1].hand=hand('nope')
 play(0);choose(1,'nope')
 assert.equal(r.chain,undefined)
 play(0)
 assert.deepEqual(r.chain.map(l=>l.added),[6,2])
})
test('A private peek changes a bot decision. Hidden transfers and private studies never leak into views',()=>{
 const {r,p,s,play,act}=table()
 p[0].bot=true;p[0].hand=hand('see','attack')
 r.deck=['boom','tower','dog6','dog7']
 play(0);tick(r,r.time+move)
 assert.equal(r.known[p[0].id][0],'boom')
 assert.equal(r.known[p[1].id],undefined)
 assert.equal(s(1).known,undefined);assert.equal(s(1).study,undefined)
 assert.equal(s(1).prompt,null)
 tick(r,r.time+move)
 assert.equal(r.active,p[1].id);assert.equal(r.debt,2)
 assert.equal(r.deck[0],'boom')
 p[1].hand=hand('dig')
 play(1);act(1,'choose',{v:'second'})
 assert.equal(r.known[p[0].id][1],'dog6')
 assert.equal(s(2).cues.at(-1).k,undefined)
 assert.equal(s(2).cues.at(-1).to,p[1].id)
})
test('Bots remember a shared order, track swaps, and forget private reorders and shuffles',()=>{
 const {p,r,act,play,s}=table()
 p[0].bot=true;p[1].bot=true
 p[0].hand=hand('share','swap','now')
 p[1].hand=hand('alterNow')
 r.deck=['boom','attack','see','dog6']
 play(0);tick(r,r.time+move)
 assert.deepEqual(r.deck,['attack','boom','see','dog6'])
 tick(r,r.time+move)
 assert.deepEqual(r.known[p[1].id],r.known[p[0].id])
 assert(!s(3).known)
 play(0)
 assert.equal(r.known[p[1].id][3],'attack')
 play(1);act(1,'choose',{v:'ok',order:[1,2,0]})
 assert.deepEqual(r.known[p[0].id],{3:'attack'})
 assert.equal(r.known[p[1].id][0],'boom')
 play(0)
 assert(!r.known)
})
test('A bot conserves Nope on unrelated plays and defends itself against a targeted attack',()=>{
 const {r,p,play,choose}=table()
 p[0].hand=hand('see','self');p[1].bot=true;p[1].hand=hand('nope')
 play(0);tick(r,r.time+response);assert.equal(p[1].hand.length,1)
 choose(0,'ok')
 play(0,[0],undefined,p[1].id)
 tick(r,r.time+response)
 assert.equal(p[1].hand.length,0);assert.equal(r.debt,1);assert.equal(r.active,p[0].id)
})
test('Bot copies a legal save before using its own and revives the longest waiting player',()=>{
 const {r,p,act}=table()
 p[0].bot=true;p[0].hand=hand('god','zombie','clone')
 r.deck=['boom','skip','skip','skip','skip'];r.discard=['zombie'];r.turn=10
 p[1].dead=p[2].dead=true;p[1].outTurn=8;p[2].outTurn=3
 p[1].cause=p[2].cause='boom'
 act(0,'draw');tick(r,r.time+move)
 assert.deepEqual(p[0].hand,hand('god','zombie'))
 tick(r,r.time+move)
 assert(p[1].dead&&!p[2].dead)
 assert.equal(p[2].outTurn,undefined)
 assert.equal(r.cues.at(-1).kind,'revive')
})
test('Time out counts unrevived players and dead plays but skips a host pause and the last elimination',()=>{
 const {r,p,act}=table()
 r.deck=['up','up','up','up'];p[0].hand=hand('nope')
 act(0,'draw')
 const at=r.time
 const go=(i,action,ms,more={})=>apply(r,'P'+i,{action,step:r.step,...more},at+ms)
 go(0,'pause',500)
 go(0,'resume',100500)
 go(1,'play',102000,{slots:[0]})
 go(0,'choose',103000,{v:'nope'})
 go(1,'draw',104000)
 go(2,'draw',108000)
 assert.equal(r.phase,'end')
 assert.deepEqual(r.study.waits,{ms:12000,longest:8000,count:2,revived:0,active:1,plays:1,turns:3})
})
test('Reviving a player ends one wait. A second elimination starts another',()=>{
 const {p,r,act,choose}=table()
 p[1].hand=hand('zombie');r.deck=['boom','boom','skip','skip']
 act(0,'draw');act(1,'draw');choose(1,'0-zombie');choose(1,p[0].id)
 assert.equal(r.study.waits.revived,1)
 assert.equal(r.study.waits.count,1)
 assert(!r.study.out[p[0].id])
 choose(1,'0');choose(1,'0')
 r.active=p[0].id;act(0,'draw')
 assert(r.study.out[p[0].id])
})
test('Secret bomb placement invalidates guesses. Only a successful watcher and the placer retain it',()=>{
 const {r,p,s,act,choose}=table()
 p[0].bot=true;p[0].hand=hand('zombie')
 p[1].bot=true;p[1].hand=hand('watch')
 p[2].bot=true;p[2].hand=hand('skip')
 r.deck=['boom','skip','dog6','see']
 r.known={[p[2].id]:{2:'dog6'}}
 act(0,'draw');choose(0,'0-zombie');choose(1,'watch');choose(0,'1')
 assert.deepEqual(r.known[p[0].id],{1:'boom'})
 assert.deepEqual(r.known[p[1].id],{1:'boom'})
 assert.equal(r.known[p[2].id],undefined)
 assert(!s(3).log.find(l=>l.text.includes('Placement')))
 assert(!s(3).known)
})
test('An eliminated bot can play Feed the Dead on itself without preempting a human decision',()=>{
 const {r,p,play}=table()
 p[1].bot=true;p[2].bot=true;p[2].dead=true;p[2].hand=hand('feed')
 assert(!tick(r,r.time+move))
 play(0)
 assert.equal(r.active,p[1].id)
 assert(!tick(r,r.time+move-1))
 assert(tick(r,r.time+move))
 assert.equal(r.queue[0].type,'give')
 assert.equal(r.queue[0].to,p[2].id)
 assert.equal(r.active,p[1].id)
})

// Curse uses real actions through the same server boundary as normal cards.
function cursedGame(revive=true){
 const game=table(revive)
 game.r.curse=true;game.r.choices.push('curse')
 game.p[0].cursed=true
 return game
}
test('Host alone can add the independent curse. It preserves every existing count and survives the quick cut',()=>{
 for(let n=2;n<=10;n++)for(const full of [true,false])for(const revive of [true,false]){
  const r=createRoom('ABCDEFG','P0',{name:'Host'},0)
  apply(r,'P1',{action:'join',name:'Guest'},0)
  assert.equal(r.curse,false)
  assert.throws(()=>apply(r,'P1',{action:'curse'},0),Invalid)
  for(let i=2;i<n;i++)apply(r,'P0',{action:'bot'},0)
  r.quick=true;r.full=full;r.revive=revive
  if(!full)r.packs=['zombie']
  const base=counts(r.packs,n,full,revive)
  assert(!base.curse)
  const expected=n>5?2:1
  assert.deepEqual(counts(r.packs,n,full,revive,false,true),{...base,curse:expected})
  apply(r,'P0',{action:'curse'},1)
  apply(r,'P0',{action:'start'},2)
  const all=[...r.deck,...r.players.flatMap(p=>p.hand.map(c=>c.k))]
  assert.equal(all.filter(k=>k==='curse').length,expected)
  assert(!r.stash?.includes('curse'))
  assert.throws(()=>apply(r,'P0',{action:'curse',step:r.step},3),Invalid)
 }
})
test('Curse declares a target before Nope and cannot be stacked, self-targeted or aimed at a dead seat',()=>{
 const {r,p,s,play,choose,reject}=table()
 r.curse=true
 p[0].hand=hand('curse','curse','curse');p[1].hand=hand('nope','skip')
 p[3].dead=true
 for(const i of [0,3])reject(()=>play(0,[0],undefined,p[i].id))
 play(0,[0],undefined,p[1].id)
 assert.equal(s(1).pending.target,p[1].id)
 choose(1,'nope');assert(!p[1].cursed)
 play(0,[0],undefined,p[1].id)
 assert(p[1].cursed)
 reject(()=>play(0,[0],undefined,p[1].id))
 assert.equal(s(1).players[1].count,1)
})
test('Curse removes queued actions, hand IDs, marks and God Dog choices. Old slots and card IDs cannot bypass it',()=>{
 const {r,p,act,play,s,reject,choose}=table()
 r.curse=true
 p[0].hand=hand('curse')
 p[1].hand=[{k:'now',id:'known-card'},{k:'dog5',mark:true},{k:'god'}]
 p[2].hand=hand('nope')
 play(0,[0],undefined,p[1].id)
 act(1,'shuffleNow',{match:r.match,cardId:'known-card'})
 choose(2,'pass')
 const v=s(1)
 assert(v.players[1].cursed)
 assert(!JSON.stringify(v).includes('known-card'))
 for(const a of [v.choices,v.legal,v.hand,v.players[1].marks])assert.deepEqual(a,[])
 assert(!v.players[1].god)
 assert(s(2).players[1].god)
 assert.deepEqual(s(2).players[1].marks,['dog5'])
 assert(!r.shuffles?.length)
 reject(()=>act(1,'shuffleNow',{match:r.match,cardId:'known-card'}))
 reject(()=>play(1,[0]))
 reject(()=>play(1,[0,1]))
})
test('A cursed player can try Nope without giving away whether they have one',()=>{
 for(const k of ['nope','skip','god']){
  const {r,p,s,play,choose,reject}=cursedGame()
  r.active=p[1].id;p[1].hand=hand('attack')
  p[0].hand=hand(k)
  play(1)
  assert.deepEqual(s(0).prompt.options.map(o=>[o.v,o.card]),[['blind',undefined],['pass',undefined]])
  reject(()=>choose(0,'nope'))
  choose(0,'blind')
  assert.equal(r.attacked,k!=='nope')
  assert.equal(p[0].hand.length,0)
  assert(!r.discard.includes('god'))
  assert(p[0].cursed)
 }
})
test('Blind Clone copies the visible legal action and loses an illegal copy. A blind skip never restores sight',()=>{
 for(const k of ['attack','skip','clone','dog4','zombie']){
  const {r,p,act}=cursedGame()
  p[0].hand=hand('clone');r.discard=[k]
  act(0,'blind')
  assert.equal(r.active,p[k==='skip'||k==='attack'?1:0].id)
  assert.equal(r.debt,k==='attack'?2:1)
  assert.equal(r.discard.at(-1),'clone')
  assert(p[0].cursed)
  assert.equal(p[0].hand.length,0)
 }
})
test('God Dog chooses a legal effect when flipped. On a blind explosion it acts as the current mode’s save',()=>{
 const {r,p,s,act,choose,reject}=cursedGame()
 p[0].hand=hand('god')
 act(0,'blind')
 const m=s(0).prompt
 assert.equal(m.kind,'wild')
 assert(m.options.some(o=>o.v==='curse'));assert(!m.options.some(o=>o.v==='nope'))
 reject(()=>choose(0,'nope'))
 choose(0,'self');choose(0,p[1].id)
 assert.equal(r.debt,2);assert(p[0].cursed);assert(s(1).godFree)
 for(const revive of [false,true]){
  const g=cursedGame(revive)
  g.r.deck=['boom','skip'];g.p[0].hand=hand('god');g.p[2].dead=true
  g.act(0,'draw');g.choose(0,'blind')
  assert(!g.p[0].cursed)
  assert.equal(g.p[0].saves,1)
  assert.equal(g.s(0).prompt.kind,revive?'revive':'insert')
  assert(!g.r.discard.includes('god'))
 }
})
test('Blind Armageddon stays a duel. Winning God Dog does not lift the curse. Devil Dog needs a blind save',()=>{
 for(const wins of [true,false]){
  const {r,p,s,act,choose}=cursedGame()
  p[0].hand=hand('arm');p[1].hand=hand('zombie')
  act(0,'blind');choose(0,p[1].id);choose(0,'me')
  if(!wins)p[0].hand=hand('zombie')
  choose(1,wins?'keep':'swap')
  if(wins){
   assert(p[0].cursed&&s(1).players[0].god)
   assert.equal(s(0).hand.length,0)
   choose(1,'0-zombie')
  }else{
   assert.equal(s(0).prompt.cards[0],'devil')
   choose(0,'blind');assert(!p[0].cursed)
  }
  assert.equal(r.active,p[1].id)
  assert(!r.deck.includes('devil'))
 }
})
test('A failed save burns its card without effect. A second blind bomb requires two separate saves',()=>{
 const {r,p,s,act,choose,reject}=cursedGame()
 r.deck=['boom','see'];p[0].hand=hand('attack')
 act(0,'draw')
 assert.deepEqual(s(0).prompt.options.map(o=>o.v),['blind','die'])
 reject(()=>choose(0,'0-zombie'))
 choose(0,'blind')
 assert(!r.attacked&&p[0].dead&&p[0].cursed)
 const g=cursedGame()
 g.r.deck=['boom','see']
 // Slot zero flips the protected bomb first, then the two saves.
 g.p[0].hand=hand('boom','zombie','zombie','streak')
 g.act(0,'draw')
 const rand=crypto.getRandomValues
 try{
  crypto.getRandomValues=a=>{a[0]=0;return a}
  g.choose(0,'blind')
  assert.equal(g.r.queue.filter(j=>j.type==='danger').length,2)
  assert.deepEqual(g.p[0].hand,hand('zombie','zombie','streak'))
  g.choose(0,'blind')
  assert.equal(g.p[0].saves,1);assert(g.p[0].cursed)
  g.choose(0,'0')
  g.choose(0,'blind')
  assert(!g.p[0].cursed)
  g.choose(0,'0')
 }finally{crypto.getRandomValues=rand}
 assert.equal(g.p[0].saves,2)
 assert.equal(g.r.deck.filter(k=>k==='boom').length,2)
 assert.equal(g.r.active,g.p[1].id)
})
test('A safe draw, a protected bomb and a first Imploding Puppy restore sight. A face-up one kills instantly',()=>{
 for(const k of ['skip','boom','implode','up']){
  const {p,r,s,act,choose}=cursedGame()
  p[0].hand=hand('streak','zombie');r.deck=[k,'dog6']
  act(0,'draw')
  if(k==='implode'){
   assert(p[0].cursed)
   choose(0,'1');assert.equal(r.deck[1],'up')
  }
  assert.equal(p[0].dead,k==='up')
  assert.equal(!!p[0].cursed,k==='up')
  assert.equal(s(0).hand.length,k==='up'?0:k==='implode'?2:3)
 }
})
test('Death and revival preserve the curse. Buried face-up hazard and the next safe draw work normally',()=>{
 const {p,r,act,choose,s}=cursedGame()
 r.deck=['up','boom','see','skip']
 p[0].hand=hand('dog6');p[1].hand=hand('zombie')
 act(0,'draw');assert(p[0].dead&&p[0].cursed)
 act(1,'draw');choose(1,'0-zombie')
 assert.equal(s(0).prompt.kind,'watch')
 choose(0,'pass');choose(1,p[0].id)
 assert(!p[0].dead&&p[0].cursed);assert(!s(0).hand.length)
 choose(1,'2');choose(1,'3')
 assert(r.deck.includes('up'))
 r.active=p[0].id
 act(0,'draw')
 assert(!p[0].cursed&&s(0).hand.length===2)
})
test('After dying cursed, saving against a Bark does not replace the required draw after revival',()=>{
 const {r,p,act,play,choose,s}=cursedGame()
 r.deck=['up','boom','skip']
 p[0].hand=hand('zombie');p[1].hand=hand('zombie');p[2].hand=hand('bark','bark','skip')
 act(0,'draw')
 assert(p[0].dead&&p[0].cursed&&p[0].hand.length===1)
 act(1,'draw');choose(1,'0-zombie');choose(0,'pass');choose(1,p[0].id)
 assert.deepEqual(s(1).prompt.cards,['up'])
 choose(1,'1');choose(1,'2')
 assert.deepEqual(r.deck,['skip','up','boom'])
 assert(!p[0].dead&&p[0].cursed)
 play(2,[0],undefined,p[0].id);choose(0,'blind')
 assert.equal(p[0].saves,1)
 assert(p[0].cursed)
 play(2);play(3);act(0,'draw')
 assert(!p[0].cursed)
 assert.deepEqual(s(0).hand,hand('skip'))
})
test('Dead blind plays work only with legal NOW cards. Feed and Grave Robber never reveal a hidden card',()=>{
 for(const k of ['now','dog6']){
  const {r,p,act}=cursedGame();p[0].dead=true;p[0].hand=hand(k);r.active=p[1].id
  act(0,'blind');assert.equal(p[0].hand.length,0)
  assert.equal(r.log[0].text.includes('shuffled'),k==='now')
  assert(p[0].cursed)
 }
 const {r,p,play,s,choose,reject}=cursedGame()
 p[0].dead=true;p[0].hand=hand('skip');r.active=p[1].id;p[1].hand=hand('feed','grave')
 p[2].hand=hand('dog6');p[3].hand=[]
 play(1,[0],undefined,p[0].id);choose(0,'pass');choose(2,'0')
 assert(!JSON.stringify(s(0)).includes('dog6'))
 assert.equal(p[0].hand.length,2)
 play(1);choose(0,'pass')
 assert.deepEqual(s(0).prompt.options.map(o=>o.v),['blind'])
 reject(()=>choose(0,'0'));choose(0,'blind')
 assert.equal(p[0].hand.length,1)
 assert(!s(0).log.some(l=>l.text.includes('contributed')))
})
test('I’ll Take That clears the drawer only. The recipient learns the card privately and remains cursed',()=>{
 const {r,p,s,act}=cursedGame()
 p[1].cursed=true;p[0].claim={by:p[1].id,card:'take'}
 r.deck=['dog5','skip'];act(0,'draw')
 assert(!p[0].cursed&&p[1].cursed)
 assert(!s(1).hand.length)
 assert(s(1).log.find(l=>l.text.includes('Franken Dog')))
 assert(!s(2).log.find(l=>l.text.includes('Franken Dog')))
})
test('A face-up Barking Puppy stays visible. Resolving its twin uses a blind save and clears the curse',()=>{
 const {r,p,s,play,choose}=cursedGame()
 r.active=p[1].id;p[0].barking=true;p[0].hand=hand('zombie')
 p[1].hand=hand('bark')
 assert(s(1).players[0].barking)
 play(1);assert.deepEqual(s(0).prompt.cards,['bark'])
 choose(0,'blind');assert(!p[0].cursed)
 assert(!p[0].barking&&r.barkSpent)
})
test('Blind Potluck and Garbage Collection hide the available choices and show the contribution only to its owner',()=>{
 for(const k of ['potluck','garbage']){
  const {r,p,s,play,choose}=cursedGame()
  r.active=p[1].id
  p[1].hand=hand(k);p[0].hand=hand('dog6','god');p[2].hand=p[3].hand=[]
  play(1);choose(0,'pass')
  assert.deepEqual(s(0).prompt.options.map(o=>o.v),['blind'])
  choose(0,'blind')
  assert.deepEqual(p[0].hand,hand('god'))
  assert(s(0).log.some(l=>l.text.includes('Electro Dog')))
  assert(!s(1).log.some(l=>l.text.includes('Electro Dog')))
  assert(!r.deck.includes('god'))
 }
})
test('After a mark the cursed owner sees no card identity even in history. Opponents still see the mark',()=>{
 const {p,r,s,play,choose}=cursedGame()
 p[0].hand=hand('dog5');p[1].hand=hand('mark');r.active=p[1].id
 play(1,[0],undefined,p[0].id);choose(0,'pass')
 assert(!JSON.stringify(s(0)).includes('dog5'))
 assert(!JSON.stringify(s(0)).includes('Franken Dog'))
 assert.deepEqual(s(1).players[0].marks,['dog5'])
 assert(s(1).log.some(l=>l.key==='dog5'))
})

test('Ten seats shift two Super Skips to regular Skips, without changing existing rounds or the rest of the deck',()=>{
 for(let n=2;n<=10;n++)for(let mask=0;mask<16;mask++)for(const revive of [true,false])for(const curse of [true,false]){
  const packs=packList.filter((_,i)=>!i||mask&(1<<(i-1)))
  const old=counts(packs,n,false,revive,false,curse,9)
  const fresh=counts(packs,n,false,revive,false,curse,10)
  const changed=n===10&&packs.includes('streak')
  assert.deepEqual(fresh,changed?{...old,skip:7,super:5}:old)
  const prior={phase:'play',packs,full:false,revive,balanced:true,curse}
  assert.deepEqual(tableCounts(prior,n),old)
  assert.deepEqual(tableCounts({...prior,deckVersion:10},n),fresh)
  assert.deepEqual(tableCounts({...prior,phase:'lobby'},n),counts(packs,n,false,revive,false,curse))
 }
})
test('A new ten-player deal contains seven Skips and five Super Skips across hands, pile and Tower',()=>{
 const r=createRoom('ABCDEFG','P0',{name:'Host'},0)
 for(let i=1;i<10;i++)apply(r,'P0',{action:'bot'},i)
 const before=tableCounts(r,10)
 apply(r,'P0',{action:'start'},11)
 const cards=[...r.deck,...r.players.flatMap(p=>p.hand.map(c=>c.k)),...r.stash]
 assert.equal(cards.length,201)
 assert.equal(cards.filter(k=>k==='skip').length,7)
 assert.equal(cards.filter(k=>k==='super').length,5)
 assert.deepEqual(tableCounts(view(r,'P0',11),10),before)
})

test('Feed NOW queues for living or dead seats off turn and declares the recipient before Nope',()=>{
 for(const isDead of [false,true]){
  const {p,r,s,act,play,choose,reject}=table()
  p[0].hand=hand('see','skip')
  p[1].hand=[{k:'feed',id:'gift'}]
  p[1].dead=isDead
  p[3].dead=true
  const recipient=isDead?p[1]:p[3]
  const req={cardId:'gift',match:r.match,target:recipient.id,step:r.step}
  play(0)
  assert.equal(s(0).prompt.kind,'peek')
  const {step,time}=r
  reject(()=>act(1,'feedNow',{...req,target:p[0].id}))
  reject(()=>act(1,'feedNow',{...req,match:'old'}))
  act(1,'feedNow',req)
  act(1,'feedNow',req)
  assert.equal(r.shuffles.length,1)
  assert.equal(s(1).queuedShuffle,'gift')
  assert.deepEqual([r.step,r.time],[step,time])
  p[2].hand=hand('nope','skip')
  choose(0,'ok')
  assert.equal(s(2).pending.target,recipient.id)
  assert.equal(s(2).pending.name,'Feed the Dead NOW')
  choose(2,'pass')
  choose(0,'0')
  choose(2,'1')
  assert.equal(s(1).queuedShuffle,undefined)
  assert.equal(r.active,p[0].id)
  assert.equal(r.turn,1)
  assert.deepEqual(recipient.hand,hand(...(isDead?[]:['skip']),'skip','skip'))
  assert.equal(r.queue.length,0)
 }
})
test('A queued Feed cannot retarget a revived player or spend a replacement card',()=>{
 const {p,r,s,act,choose,reject}=table()
 p[0].hand=hand('zombie')
 p[1].hand=[{k:'feed',id:'gift'}]
 r.deck=['boom','see']
 const req={cardId:'gift',match:r.match,target:p[2].id}
 reject(()=>act(1,'feedNow',req))
 p[2].dead=p[3].dead=true
 p[2].cause=p[3].cause='boom'
 act(0,'draw')
 act(1,'feedNow',req)
 choose(0,'0-zombie')
 choose(0,p[2].id)
 choose(0,'0') // The revived player's bomb is placed before the saved draw.
 choose(0,'0')
 assert(!p[2].dead&&p[3].dead)
 assert.equal(s(1).queuedShuffle,undefined)
 assert.equal(p[1].hand[0].id,'gift')
 assert.equal(r.queue.length,0)
})
test('Physical Clone never gets off-turn or dead NOW privileges, including through the queue',()=>{
 for(const [k,action] of [['now','shuffleNow'],['alterNow','alterNow'],['feed','feedNow'],['watch','watch']]){
  const {p,r,s,act,play,reject}=table()
  p[3].dead=true
  r.discard=[k]
  for(const i of [1,3]){
   p[i].hand=[{k:'clone',id:'copy'+i}]
   assert.equal(s(i).legal[0],false)
   reject(()=>play(i,[0],undefined,p[3].id))
   reject(()=>act(i,action,{match:r.match,cardId:'copy'+i,target:p[3].id}))
  }
  p[0].hand=hand('clone')
  assert.equal(s(0).legal[0],k!=='watch')
  if(k!=='watch'){
   play(0,[0],undefined,p[3].id)
   assert.deepEqual(r.discard,[k,'clone'])
  }
 }
})
test('Clone-first chains another player’s dog pair or triple into a new steal. Dog-first still finishes with Clone',()=>{
 for(const size of [2,3])for(const count of [2,3])for(const reverse of [true,false]){
  const {p,r,play,choose,act,s,reject}=specialTable()
  p[0].hand=hand(...Array(size).fill('dog5'))
  p[1].hand=hand('clone',...Array(count-1).fill('dog5'))
  p[2].hand=hand('skip','zombie')
  play(0,p[0].hand.map((_,i)=>i),undefined,p[3].id)
  choose(0,size===2?'0':s(0).prompt.options.find(o=>o.card==='skip').v)
  act(0,'draw')
  assert.equal(r.active,p[1].id)
  assert.equal(s(1).top,'dog5')
  reject(()=>play(1,[0],undefined,p[2].id))
  const slots=p[1].hand.map((_,i)=>i)
  const stack=p[1].hand.map(c=>c.k)
  if(!reverse){slots.reverse();stack.reverse()}
  p[3].hand=hand('nope')
  play(1,slots,undefined,p[2].id)
  assert.deepEqual(s(3).pending.cards,stack)
  assert.deepEqual(r.discard,[...Array(size).fill('dog5'),...stack])
  choose(3,'pass')
  assert.equal(s(1).prompt.kind,count===2?'steal':'request')
  choose(1,count===2?'1':s(1).prompt.options.find(o=>o.card==='zombie').v)
  assert.deepEqual(p[1].hand,hand('zombie'))
  assert.equal(s(1).top,reverse?'dog5':'clone')
  assert.equal(p[1].played,count)
 }
})
test('God Dog intercepting an explosion revives the chosen player after Clairvoyance without ending the wrong turn',()=>{
 const {r,p,act,s,choose,reject}=table()
 p[0].claim={by:p[1].id,card:'take'}
 p[1].hand=hand('god')
 p[2].hand=hand('watch')
 p[2].dead=p[3].dead=true
 p[2].cause='boom';p[3].cause='up'
 r.deck=['boom','skip']
 act(0,'draw')
 choose(1,'0-zombie')
 assert.equal(s(2).prompt.kind,'watch')
 choose(2,'watch')
 assert.equal(s(1).prompt.kind,'revive')
 reject(()=>choose(1,p[0].id))
 choose(1,p[3].id)
 assert(!p[3].dead&&p[2].dead)
 choose(1,'1')
 choose(1,'0')
 assert.deepEqual(r.deck,['boom','skip','up'])
 assert.equal(s(2).log.filter(l=>l.text.startsWith('Placement:')).length,2)
 assert.equal(r.active,p[1].id)
 assert.equal(r.turn,2)
 assert.equal(s(1).godFree,true)
 assert(!r.discard.includes('god'))
})
test('Noping a queued Shuffle leaves the newly confirmed Alter NOW order intact',()=>{
 const {r,p,act,s,choose,reject}=table()
 p[1].hand=[{k:'alterNow',id:'alter'}]
 p[2].hand=[{k:'now',id:'shuffle'}]
 p[3].hand=hand('nope')
 act(1,'alterNow',{match:r.match,cardId:'alter'})
 choose(3,'pass')
 const {step,time}=r
 const before=s(1).prompt
 act(2,'shuffleNow',{match:r.match,cardId:'shuffle'})
 assert.deepEqual(s(1).prompt,before)
 assert.equal(r.time,time)
 assert.equal(s(2).queuedShuffle,'shuffle')
 reject(()=>act(0,'draw'))
 act(1,'choose',{step,order:[2,0,1]})
 assert.equal(s(3).pending.name,'Shuffle NOW')
 assert.equal(s(1).prompt,null)
 choose(3,'nope')
 assert.deepEqual(r.deck.slice(0,3),['see','attack','boom'])
 assert(!r.cues.some(c=>c.kind==='shuffle'))
 assert.equal(r.active,p[0].id)
})

test('V11 deals every enabled mix with enough cards and preserves the V10 breakdown for saved games',()=>{
 const total=c=>Object.values(c).reduce((a,b)=>a+b,0)
 for(let mask=0;mask<16;mask++)for(const revive of [true,false])for(const curse of [true,false]){
  const packs=packList.filter((_,i)=>!i||mask&(1<<(i-1)))
  const lobby={phase:'lobby',packs,revive,curse,full:false}
  const at=n=>tableCounts(lobby,n)
  assert.deepEqual(Object.keys(at(4)).sort(),Object.keys(at(5)).sort())
  let pile=0
  for(let n=2;n<=10;n++){
   const c=at(n),draw=total(c)-n*8-(c.tower?6:0)
   assert(draw>pile&&draw>c.boom+(c.implode??0))
   pile=draw
   assert.equal(c.zombie,n)
   assert.equal(c.nope,n===4?5:n)
   assert.equal(c.bark??0,packs.includes('bark')?2:0)
   for(const k of ['dog4','dog5','dog6','dog7'])assert.equal((c[k]??0)%4,0)
   assert.deepEqual(tableCounts({...lobby,phase:'play',balanced:true,deckVersion:10},n),counts(packs,n,false,revive,false,curse,10))
  }
 }
 const saved={phase:'play',packs:packList,revive:true,balanced:true,deckVersion:10,curse:true}
 assert.equal(total(tableCounts(saved,4)),102)
 assert.equal(total(tableCounts({...saved,phase:'lobby'},4)),85)
})

test('The host can change bot speed throughout play and keep it across revival',()=>{
 const {r,p,act,s,reject}=table()
 assert.equal(r.meter,false)
 p[2].bot=p[3].bot=true
 r.active=p[2].id
 const speed=(who,tier,match=r.match)=>act(who,'botSpeed',{v:String(tier),match})
 const decision=r.step
 speed(0,0)
 assert.equal(s(0).botTier,1)
 assert.equal(r.step,decision)
 reject(()=>speed(1,1))
 p[0].dead=true
 speed(0,1);speed(0,2);speed(0,3)
 p[1].dead=true
 reject(()=>speed(1,0))
 reject(()=>speed(0,0,'stale'))
 const start=r.time
 for(const tier of [0,1,2,3]){
  speed(0,tier)
  assert.equal(s(1).botTier,(tier+1)%4)
  const step=r.step
  speed(0,tier)
  assert.equal(r.step,step)
  assert.equal(r.time,start)
 }
 r.revive=false
 speed(1,0)
 r.revive=true
 speed(0,1);speed(0,2)
 r.queue=[{type:'revive',who:p[2].id}]
 act(2,'choose',{v:p[0].id})
 assert(!p[0].dead)
 assert.equal(s(0).botTier,3)
 speed(0,3)
 assert.equal(s(0).botTier,0)
})

test('Three speeds protect move and response delays, including both old middle values',()=>{
 assert.deepEqual(botPaces.map(p=>[p.move,p.response,p.poll]),[
  [2100,950,680],[1400,640,470],[1400,640,470],[100,80,120]
 ])
 for(const [tier,pace] of botPaces.entries()){
  const {r,p,act}=table()
  p[0].dead=true
  for(const q of p.slice(1)){q.bot=true;q.hand=[]}
  r.active=p[1].id
  for(let i=0;i<tier;i++)act(0,'botSpeed',{match:r.match,v:String(i)})
  assert(!tick(r,r.time+pace.move-1))
  assert(tick(r,r.time+pace.move))
  assert.equal(p[1].draws,1)
 }
})

test('Clairvoyance gives a dead watcher a full private reveal, then restores the chosen bot pace',()=>{
 for(const tier of botPaces.keys()){
  const {r,p,act,s,choose}=table()
  r.botTier=tier;r.host=p[2].id
  p[0].bot=p[1].bot=true
  p[0].hand=hand('zombie')
  p[1].hand=[]
  p[2].dead=p[3].dead=true
  p[2].hand=hand('watch')
  p[3].cause='bark'
  r.deck=['boom','skip','dog4']
  act(0,'draw');choose(0,'0-zombie')
  assert.equal(s(2).prompt.kind,'watch')
  assert(!tick(r,r.time+response-1))
  choose(2,'watch');choose(0,p[3].id)
  choose(0,'2');choose(0,'0');choose(0,'3')
  const results=s(2).log.filter(x=>x.placement)
  assert.deepEqual(results.map(x=>[x.key,x.placement.slot,x.placement.total,x.placement.watch]),
    [['boom',4,5,true],['bark',1,4,true],['bark',3,3,true]])
  assert.match(results[0].text,/#4 of 5 from the top/)
  assert.deepEqual(s(2).watchedBooms,[3])
  assert(!s(3).log.some(x=>x.placement||x.text.includes('from the top')))
  const end=results[0].revealUntil
  assert(end-r.time>=3000)
  act(2,'botSpeed',{match:r.match,v:String(tier)})
  assert.equal(s(2).log.find(x=>x.placement).revealUntil,end)
  assert(!tick(r,end-1))
  assert(tick(r,end))
  assert.equal(r.botTier,(tier+1)%4)
 }
})

for(const [tier,pace] of botPaces.entries())test(pace.name+' keeps its move pace with held NOW cards and protects human Nope and Clairvoyance responses',()=>{
 for(const k of ['now','alterNow','feed']){
  const {r,p}=table()
  r.botTier=tier
  p[0].bot=true;p[0].hand=[]
  p[1].dead=true;p[1].hand=hand(k)
  assert(!tick(r,r.time+pace.move-1))
  assert(tick(r,r.time+pace.move))
 }
 for(const [type,k] of [['watch','watch'],['block','nope']]){
  const {r,p,s}=table()
  r.botTier=tier
  p[0].bot=p[1].bot=true
  p[1].hand=hand(k);p[2].hand=hand(k)
  p[2].dead=true
  const until=r.time+10000
  r.queue=[{type,who:p[0].id,to:p[0].id,pass:[],seen:[],k:'skip',until,seq:['skip']}]
  assert(!tick(r,r.time+response-1))
  assert.equal(s(2).prompt.until,until)
  assert(tick(r,r.time+response))
 }
})

test('Changing speed does not dismiss or shorten Future, Favor, target, defuse or insertion choices',()=>{
 for(const key of ['see','alter','share','favor','boom','implode','two','three']){
  const {r,p,act,play,s,choose}=table()
  p[1].bot=true
  if(key==='boom'||key==='implode'){
    p[0].hand=hand('defuse')
    r.deck.unshift(key);act(0,'draw')
  }else if(key==='two'||key==='three'){
    p[0].hand=hand('dog4','dog4','dog4')
    play(0,key==='two'?[0,1]:[0,1,2])
  }else if(key==='favor'){
    p[1].bot=false;p[0].hand=hand('favor')
    play(0,[0],undefined,p[1].id)
  }else{
    p[0].hand=hand(key);play(0)
  }
  const who=key==='favor'?1:0
  const before=s(who).prompt
  assert(before)
  for(const tier of botPaces.keys()){
   act(0,'botSpeed',{match:r.match,v:String(tier)})
   assert.deepEqual(s(who).prompt,before)
   assert(!tick(r,before.until-1))
  }
  if(key==='implode'){
   choose(0,'1')
   assert(s(0).log[0].placement)
   assert(!s(1).log.some(e=>e.placement))
   assert(!tick(r,r.time+2999))
  }
 }
})

test('When playable never offers a second Clone over a Clone counter, even after a real Nope',()=>{
 const {p,s,play,choose,r}=table()
 p[0].hand=hand('see','clone','clone')
 p[1].hand=hand('nope','clone')
 p[2].hand=hand('nope')
 play(0)
 assert.equal(s(0).prompt,null)
 choose(1,'nope')
 assert.equal(s(0).top,'nope')
 assert.equal(s(0).prompt.options[0].card,'clone')
 choose(0,'nope')
 assert.equal(s(0).top,'clone')
 assert.equal(s(1).prompt,null)
 assert.deepEqual(s(0).history.slice(0,3),['clone','nope','see'])
 assert.equal(r.discard.at(-1),'clone')
 choose(2,'nope')
 assert.equal(s(0).prompt.options[0].card,'clone')
})

test('Attacks pay exactly one debt per draw or Skip, then clear on elimination',()=>{
 const {p,r,play,act}=table(false)
 p[0].hand=hand('attack');p[1].hand=hand('attack');p[2].hand=hand('skip')
 r.deck=['see','boom']
 play(0);play(1)
 const debt=n=>{
  assert.equal(r.debt,n)
  assert.equal(r.chain.reduce((sum,link)=>sum+link.remaining,0),n)
 }
 debt(4)
 act(2,'draw');debt(3)
 play(2);debt(2)
 act(2,'draw')
 assert(p[2].dead)
 assert.equal(r.active,p[3].id)
 assert.equal(r.debt,1)
 assert.equal(r.attacked,false)
 assert.equal(r.chain,undefined)
})
test('Empty pile refills atomically or ends a tie. Short Alter choices preserve every face',()=>{
 for(const n of [0,1,2]){
  const {p,r,s,play,act,reject}=table()
  r.deck=['see','skip'].slice(0,n)
  p[0].hand=hand('alter')
  if(!n){
   reject(()=>play(0))
   r.discard=['dog4','dog5']
   act(0,'draw')
   assert.deepEqual([...r.deck,p[0].hand.at(-1).k].sort(),['dog4','dog5'])
   assert.equal(s(0).discard,0)
   continue
  }
  play(0)
  const cards=s(0).prompt.cards
  assert.equal(cards.length,n)
  reject(()=>act(0,'choose',{order:[0,1,2]}))
  act(0,'choose',{order:cards.map((_,i)=>i).reverse()})
  assert.deepEqual(r.deck,cards.slice().reverse())
 }
 const {r,act}=table()
 r.deck=[];r.discard=[]
 act(0,'draw')
 assert.equal(r.phase,'end');assert.equal(r.winner,'');assert(!r.queue.length)
})
test('Stale Favor and steal decisions cannot target eliminated players in untimed games',()=>{
 for(const type of ['request','steal','give']){
  const {p,r,s,choose,reject}=table()
  r.untimed=true;p[1].dead=true
  r.queue=[{type,who:p[0].id,to:p[1].id,k:'favor',ids:['0']}]
  assert.equal(s(0).prompt,null)
  reject(()=>choose(0,'0'))
  assert(tick(r,r.time+5))
  assert.equal(r.queue.length,0)
  assert.deepEqual(p[1].hand,hand('skip'))
 }
})
test('Overdue bots take one legal fallback and never time out an untimed human',()=>{
 const {p,r}=table()
 r.untimed=true
 p[0].bot=true;p[0].hand=hand('attack')
 r.deck=['see','skip'];r.attacked=true;r.debt=2
 assert(tick(r,r.time+6500))
 assert.equal(p[0].draws,1)
 assert.equal(r.debt,1)
 assert.equal(r.active,p[0].id)
 assert(tick(r,r.time+6500))
 assert.equal(r.active,p[1].id)
 assert(!tick(r,r.time+999999))
})

test('Default tables allow matching Dog pairs and triples, including Feral Dog, without Clone',()=>{
 for(const set of [['dog4','dog4'],['dog4','feral'],['dog4','dog4','dog4'],['dog4','feral','dog4']]){
  const {p,s,play}=table()
  assert.equal(s(0).combos,false)
  p[0].hand=hand(...set)
  play(0,set.map((_,i)=>i),undefined,p[1].id)
  assert.equal(s(0).prompt.kind,set.length===2?'steal':'request')
 }
})
test('Special combos gates action sets and Clone in either order without spending rejected cards',()=>{
 for(const set of [['potluck','clone'],['clone','potluck'],['skip','skip'],['skip','skip','skip'],['dog4','clone'],['clone','dog4','dog4'],['skip','skip','clone']]){
  const {r,p,s,play,reject}=table()
  p[0].hand=hand(...set)
  const attempt=()=>play(0,set.map((_,i)=>i),undefined,p[1].id)
  reject(attempt)
  r.combos=true
  attempt()
  assert.equal(s(0).prompt.kind,set.length===2?'steal':'request')
 }
})

test('Stepper respects the current round, owner, displayed level and both stops',()=>{
 const {r,act,reject}=table()
 const {step,time,match}=r
 const change=(botTier,v,who=0)=>act(who,'botSpeed',{v,botTier,match})
 reject(()=>change(0,'+',1))
 reject(()=>act(0,'botSpeed',{match:'old',v:'+',botTier:0}))
 for(const [from,v,to] of [[0,'-',0],[0,'+',1],[1,'+',3],[3,'+',3],[3,'-',1],[1,'-',0]]){
  change(from,v)
  assert.equal(r.botTier,to)
  if(from!==to)reject(()=>change(from,v))
  assert.equal(r.step,step)
  assert.equal(r.time,time)
 }
 for(const [v,expected] of [['+',3],['-',0]]){
  r.botTier=2
  change(2,v)
  assert.equal(r.botTier,expected)
 }
})

function extrasTable(revive=true){
 const game=table(revive),{r}=game
 r.extraPuppies={enabled:true,excluded:[]}
 r.choices.push(...extraIds)
 return game
}
test('Extra Puppies respects every individual switch, small full decks and the quick cut',()=>{
 for(const n of [2,3,6,10])for(const id of extraIds){
  const r=createRoom('ABCDEFG','host',{name:'Host'},0)
  const act=(action,c={})=>apply(r,'host',{action,step:r.step,...c},1)
  for(let i=1;i<n;i++)act('bot')
  act('full');act('quick')
  act('extraPuppies',{v:'on'});act('extraPuppies',{target:'all',v:'off'})
  if(id!=='twins'||n>2)act('extraPuppies',{target:id,v:'on'})
  const qty=extraPreview(r.extraPuppies,n).find(row=>row.id===id).quantity
  act('start')
  const actual=inventory(r)
  for(const key of extraIds){
   const total=id===key?qty:0
   assert.equal(actual[key]??0,total)
   assert.equal(r.choices.includes(key),!!total)
   assert(!r.stash?.includes(key))
  }
 }
})
test('Reverse 2x passes existing debt with two or more living players and reverses only on resolution',()=>{
 for(const two of [true,false])for(const mode of ['reverse2','clone','plusPlus']){
  const {p,r,play,s,choose}=extrasTable()
  if(two)p[2].dead=p[3].dead=true
  p[0].hand=mode==='plusPlus'?hand('reverse2',mode):hand(mode)
  p[1].hand=hand('nope')
  if(mode==='clone')r.discard=['reverse2']
  r.debt=4;r.attacked=true;r.chain=[{to:p[0].id,added:4,remaining:4}]
  const slots=mode==='plusPlus'?[0,1]:[0]
  play(0,slots)
  assert.equal(s(1).pending.target,p[two?1:3].id)
  assert.equal(r.direction,1)
  choose(1,'pass')
  assert.equal(r.direction,-1)
  assert.equal(r.active,p[two?1:3].id)
  assert.equal(r.debt,mode==='plusPlus'?7:6)
  assert.equal(r.chain.reduce((n,l)=>n+l.remaining,0),r.debt)
 }
})
test('A single private takeover survives a reconnect, preserves debt, and can be Noped',()=>{
 for(const revive of [false,true])for(const cancel of [false,true]){
  const {r,p,act,choose,s,reject}=extrasTable(revive)
  p[0].hand=hand(revive?'zombie':'defuse','nope')
  p[1].hand=hand('takeOver')
  p[2].hand=hand('takeOver')
  if(revive){p[3].dead=true;p[3].cause='boom';p[3].hand=hand('watch')}
  r.deck.unshift('boom');r.debt=3;r.attacked=true
  const start=inventory(r)
  act(0,'draw');choose(0,revive?'0-zombie':'0-defuse')
  if(revive){
   choose(3,'watch');choose(0,'pass');choose(0,p[3].id)
   assert.equal(s(0).prompt.kind,'insert')
   choose(0,'1')
   assert(!p[3].dead)
  }
  const window=s(1).prompt.until,step=r.step
  assert.equal(s(2).prompt.kind,'claim')
  reject(()=>choose(0,'0'))
  choose(1,'takeOver')
  reject(()=>act(2,'choose',{step,window,v:'takeOver'}))
  assert.equal(p[2].hand.length,1)
  assert.equal(s(0).prompt.kind,'block')
  choose(0,cancel?'nope':'pass')
  const controller=cancel?0:1
  assert.equal(s(controller).prompt.kind,'insert')
  reject(()=>choose(1-controller,'2'))
  act(controller,'rejoin')
  const at=r.step
  choose(controller,'2')
  reject(()=>act(controller,'choose',{step:at,v:'2'}))
  assert.equal(r.deck[2],'boom')
  assert.equal(r.active,p[0].id);assert.equal(r.debt,2)
  assert.equal(p[0].saves,1)
  for(const who of [0,1,2,3,null]){
   const log=who==null?view(r,null,0).log:s(who).log
   assert.equal(log.some(x=>x.placement?.slot===3),who===controller||cancel&&revive&&who===3)
   if(who!==null)assert.deepEqual(s(who).watchedBooms,cancel&&revive&&who===3?[1,2]:undefined)
  }
  assert.deepEqual(inventory(r),start)
 }
})
test('A Clone can copy the takeover exposed immediately before a save, only in the save window',()=>{
 const {p,r,act,play,choose,s,reject}=extrasTable(false)
 r.deck=['boom','skip'];r.discard=['takeOver']
 p[0].hand=hand('defuse');p[1].hand=hand('clone')
 reject(()=>play(1))
 act(0,'draw');choose(0,'0-defuse')
 assert.equal(s(1).prompt.options[0].v,'clone')
 choose(1,'clone');choose(1,'1')
 assert.deepEqual(r.deck,['skip','boom'])
 assert.equal(r.active,p[1].id)
 reject(()=>choose(1,'clone'))
})
test('Archaeology filters by physical copy, recovers saves without revealing depth and never spends attack turns',()=>{
 const {r,p,s,play,choose,reject}=extrasTable()
 p[0].hand=hand('archaeology','plusPlus','clone')
 r.deck=['attack','dog4','bottom','mark']
 r.discard=['boom','implode','up','streak','god','devil','archaeology','clone','defuse','zombie','zombie']
 r.archaeologyClones=[7]
 r.debt=5;r.attacked=true
 const start=inventory(r)
 play(0,[0,1])
 assert.deepEqual(s(0).prompt.options.map(o=>[o.card,o.quantity]),[['defuse',1],['zombie',2]])
 assert.equal(s(1).prompt,null)
 reject(()=>choose(0,'defuse,defuse'));reject(()=>choose(0,'clone,zombie'));reject(()=>choose(0,'zombie'))
 choose(0,'zombie,zombie')
 assert.equal(r.deck.filter(k=>k==='zombie').length,2)
 assert.deepEqual(r.deck.filter(k=>k!=='zombie'),['attack','dog4','bottom','mark'])
 assert.equal(r.debt,5);assert.equal(r.turn,1)
 assert.equal(s(1).log.filter(n=>n.key==='zombie'&&!n.placement&&!n.text.includes('#')).length,2)
 assert.deepEqual(inventory(r),start)
 play(0)
 assert.equal(s(0).prompt.select,1)
 assert(!s(0).prompt.options.some(o=>o.card==='clone'||o.card==='archaeology'))
 choose(0,'defuse')
 assert.equal(r.archaeologyClones.length,2)
 assert.deepEqual(inventory(r),start)
})
test('An empty draw pile accepts one eligible discard. A stale selection cannot remove a second copy',()=>{
 const {r,p,play,choose,s,reject}=extrasTable()
 r.deck=[];r.discard=['archaeology','up','boom']
 p[0].hand=hand('plusPlus','archaeology')
 reject(()=>play(0,[0,1]))
 r.discard.push('skip','skip')
 play(0,[0,1])
 r.discard.splice(4,1)
 reject(()=>choose(0,'skip,skip'))
 assert.equal(s(0).prompt.select,1)
 choose(0,'skip')
 assert.deepEqual(r.deck,['skip'])
 assert.equal(r.phase,'play')
})
test('Flip 4 turns the stack over, makes the former fourth card the next draw and preserves attack debt',()=>{
 const {r,p,play,act,s}=extrasTable()
 p[0].hand=hand('flip4')
 r.deck=['attack','nope','dig','now','boom','see']
 r.debt=2;r.attacked=true;r.chain=[{to:p[0].id,remaining:2,added:2}]
 const start=inventory(r)
 play(0)
 assert.deepEqual(r.deck,['now','dig','nope','attack','boom','see'])
 const shown=['now','dig','nope','attack'].map((k,at)=>({at,k}))
 for(const i of [0,1,2,3])assert.deepEqual(s(i).revealed,shown)
 assert.deepEqual(view(r,null,0).revealed,shown)
 assert.equal(r.debt,2)
 assert.equal(r.active,p[0].id)
 act(0,'draw')
 assert.equal(p[0].hand[0].k,'now')
 assert.equal(r.debt,1)
 assert.deepEqual(inventory(r),start)
})
test('Flip 5 reverses mixed orientations and known positions, and a second Flip 5 restores the stack',()=>{
 const {r,p,play,s}=extrasTable()
 p[0].hand=hand('flip4','plusPlus','flip4','plusPlus')
 const deck=['attack','up','nope','dig','now','skip','see']
 r.deck=deck.slice();r.exposed=[0,3,5]
 const who=p[1].id
 r.known={[who]:{1:'up',4:'now',6:'see'}}
 const shown=s(1).revealed
 play(0,[0,1])
 assert.deepEqual(r.deck,['now','dig','nope','implode','attack','skip','see'])
 assert.deepEqual(s(1).revealed,[{at:0,k:'now'},{at:2,k:'nope'},{at:5,k:'skip'}])
 assert.deepEqual(r.known,{[who]:{0:'now',3:'implode',6:'see'}})
 play(0,[1,0])
 assert.deepEqual(r.deck,deck)
 assert.deepEqual(s(1).revealed,shown)
 assert.deepEqual(r.known,{[who]:{1:'up',4:'now',6:'see'}})
})
test('An armed top Imploding Puppy moves to fourth or fifth, disarms and requires reinsertion on the next draw',()=>{
 for(const n of [4,5]){
  const {r,p,play,s,act,choose}=extrasTable()
  p[0].hand=hand('flip4','plusPlus')
  r.deck=['up','attack','nope','dig','now','skip']
  assert(s(0).up)
  play(0,n===4?[0]:[0,1])
  assert.equal(r.deck[n-1],'implode')
  assert(!s(0).up)
  assert.deepEqual(s(1).revealed.map(o=>o.at),Array.from({length:n-1},(_,i)=>i))
  for(let i=0;i<n-1;i++)act(i%p.length,'draw')
  const who=(n-1)%p.length
  assert.equal(r.deck[0],'implode')
  assert(!s(who).up)
  act(who,'draw')
  assert(!p[who].dead)
  assert.equal(s(who).prompt.kind,'insert')
  assert.deepEqual(s(who).prompt.cards,['up'])
  choose(who,'0')
  assert(s(0).up)
  const next=n%p.length
  act(next,'draw')
  assert(p[next].dead)
 }
})
test('Nope cancels both the reversal and the orientation change for either stack size',()=>{
 for(const boost of [false,true]){
  const {r,p,play,choose,s}=extrasTable()
  p[0].hand=hand('flip4','plusPlus');p[1].hand=hand('nope')
  r.exposed=[1,3]
  const deck=r.deck.slice(),shown=s(1).revealed
  play(0,boost?[0,1]:[0])
  assert.equal(s(1).prompt.kind,'block')
  assert.deepEqual(r.deck,deck);assert.deepEqual(s(1).revealed,shown)
  choose(1,'nope')
  assert.deepEqual(r.deck,deck);assert.deepEqual(s(1).revealed,shown)
  assert(!r.queue.length)
 }
})
test('A face-up Imploding Puppy stays public through swaps and shuffles with or without Flip 4',()=>{
 for(const setup of [table,extrasTable]){
  const {r,p,s,act,choose,play}=setup()
  r.deck=['implode','skip','boom','see']
  p[1].hand=hand('swap','now')
  const checkPosition=at=>{
   for(const v of [s(0),s(1),view(r,null,r.time)]){
    assert.deepEqual(v.revealed??[],at<0?[]:[{at,k:'up'}])
    assert.equal(v.up,at===0)
   }
  }
  checkPosition(-1)
  act(0,'draw')
  checkPosition(-1)
  choose(0,'3')
  checkPosition(3)
  play(1)
  checkPosition(0)
  play(1)
  assert(r.deck.includes('up'))
  checkPosition(r.deck.indexOf('up'))
 }
})
test('Flip 4 follows individual duplicates, shuffles, swaps, short piles and independent Clone flips',()=>{
 const {r,p,play,act,s}=extrasTable()
 p[0].hand=hand('flip4','alter5','swap','now')
 r.deck=['boom','skip','implode','see','skip','attack']
 const start=inventory(r)
 play(0)
 assert.equal(s(0).risk,'0%')
 assert.deepEqual(s(0).revealed.map(o=>o.k),['see','up','skip','boom'])
 assert.deepEqual(view(r,null,0).revealed,s(1).revealed)
 assert(!p[0].dead&&r.turn===1&&!r.queue.length)
 play(0);act(0,'choose',{order:[4,2,3,1,0]})
 assert.deepEqual(s(1).revealed.map(o=>o.at),[1,2,3,4])
 play(0);play(0)
 assert.deepEqual(s(1).revealed.map(o=>o.k).sort(),['boom','see','skip','up'])
 assert.deepEqual(inventory(r),start)
 const short=extrasTable()
 short.r.deck=['implode','boom'];short.p[0].hand=hand('flip4','clone')
 short.play(0)
 assert.deepEqual(short.r.deck,['boom','up'])
 assert.equal(short.s(0).risk,'100%')
 assert(!short.p[0].dead)
 short.play(0)
 assert.deepEqual(short.r.deck,['implode','boom'])
 assert.deepEqual(short.s(0).revealed,[])
 short.act(0,'draw');assert.equal(short.s(0).prompt.cards[0],'up')
 short.choose(0,'0');short.act(1,'draw');assert(short.p[1].dead)
 assert.equal(s(0).prompt,null)
})
test('Hip Bat stacks duration, counts one discard per continuous sequence, and gates NOW and ordinary plays',()=>{
 const {p,r,s,play,choose,reject,act}=extrasTable()
 p[0].hand=hand('hipBat','clone','hipBat','attack')
 p[1].hand=hand('super','skip','self','alterNow','dog6')
 p[1].hand[3].id='now'
 p[2].hand=[]
 play(0,[0],undefined,p[1].id);play(0,[0],undefined,p[1].id)
 play(0,[0],undefined,p[2].id)
 assert.deepEqual(p.map(q=>q.hipBat),[undefined,6,3,undefined])
 play(0)
 assert.equal(s(1).prompt.kind,'batDiscard')
 reject(()=>act(1,'draw'));reject(()=>play(1));reject(()=>play(1,[1]))
 reject(()=>act(1,'alterNow',{cardId:'now',match:r.match}))
 reject(()=>choose(1,'nope'))
 choose(1,'4')
 assert.equal(p[1].hipBat,5)
 assert.equal(r.debt,2)
 play(1,[1]);assert.equal(r.debt,1)
 play(1,[1],undefined,p[1].id)
 assert.equal(r.debt,3);assert.equal(s(1).prompt,null)
 play(1)
 assert.equal(r.active,p[2].id)
 assert.equal(p[2].hipBat,2);assert.equal(s(2).prompt,null)
 assert.equal(p[1].hipBat,5)
})
test('Hip Bat discards do not play effects, losing Streaking can kill, revival does not bring the bat back',()=>{
 const {r,p,act,s,play,choose}=extrasTable()
 p[0].hand=hand('hipBat','skip')
 p[1].hand=hand('streak','boom')
 p[2].hand=hand('zombie')
 r.deck=['boom','skip']
 const start=inventory(r)
 play(0,[0],undefined,p[1].id);play(0);choose(1,'0')
 assert(p[1].dead);assert(!p[1].hipBat);assert.equal(r.active,p[2].id)
 act(2,'draw');choose(2,'0-zombie');choose(2,p[1].id)
 assert(!p[1].dead);assert(!s(1).players[1].hipBat)
 choose(2,'0');choose(2,'1')
 assert.deepEqual(inventory(r),start)
 p[3].hand=hand('skip');p[0].hand=hand('attack');p[0].hipBat=1
 play(3);choose(0,'0')
 assert(!p[0].hipBat);assert.equal(r.active,p[0].id);assert.equal(r.debt,1)
})
test('Plus Plus has a closed allowlist. Neither tap order can cause a partial or duplicate play',()=>{
 const eligible=['twins','attack','self','personal','haunt','reverse2','skip','see','see5','alter','alter5','share','alterNow','favor','mark','take','grave','garbage','feed','potluck','archaeology','hipBat','flip4']
 assert.deepEqual(Object.keys(plusEffects).sort(),eligible.sort())
 for(const k of keys){
  assert.equal(enhancedCard(['plusPlus',k]),eligible.includes(k)?k:undefined)
  assert.equal(enhancedCard([k,'plusPlus']),eligible.includes(k)?k:undefined)
  const {p,r,s,play,reject,choose}=extrasTable()
  r.combos=true;p[3].dead=k!=='twins';r.discard=['skip']
  if(k==='twins')r.deck.push('boom')
  p[0].hand=hand(k,'plusPlus',k);p[1].hand=hand('nope','dog4')
  reject(()=>play(0,[1]));reject(()=>play(0,[1,1]));reject(()=>play(0,[0,1,2]))
  const target=['self','mark','favor','take','hipBat','twins'].includes(k)?p[1].id:k==='feed'?p[3].id:undefined
  const commit=()=>play(0,[0,1],undefined,target)
  const pair=k==='plusPlus'||k==='clone'
  if(!eligible.includes(k)&&!pair){reject(commit);continue}
  if(target)reject(()=>play(0,[1,0],undefined,'nonexistent'))
  const before=inventory(r)
  commit()
  if(pair){
   assert.equal(r.queue[0].v,'two')
   assert.deepEqual(inventory(r),before)
   choose(0,p[1].id)
   assert(!r.queue[0].enhanced)
  }
  if(k==='twins'){
   assert.equal(p[0].played,0)
   assert.deepEqual(inventory(r),before)
   choose(0,p[2].id)
  }
  assert.deepEqual(s(1).pending.cards,['plusPlus',k])
  assert.equal(p[0].played,2)
  assert.deepEqual(r.discard.slice(-2),['plusPlus',k])
  reject(commit);choose(1,'nope')
  if(k==='clone')choose(0,'pass') // The second Clone can counter the exposed Nope.
  assert.equal(r.active,p[0].id);assert.equal(r.direction,1);assert.equal(r.debt,1)
  assert.equal(r.queue.length,0)
  assert.deepEqual(inventory(r),before)
 }
})
test('Boosting does not leak into Clone, extra skips never carry, and each dead pup adds four',()=>{
 const {r,p,play,choose,s}=extrasTable()
 p[0].hand=hand('plusPlus','flip4','clone','plusPlus','hipBat','plusPlus','haunt')
 p[2].dead=p[3].dead=true
 play(0,[0,1]);assert.deepEqual(s(1).revealed.map(o=>o.k),['up','swap','see','boom','attack'])
 play(0);assert.deepEqual(s(1).revealed,[{at:4,k:'attack'}])
 assert.deepEqual(r.deck,['boom','see','swap','implode','attack','dog4','bottom'])
 play(0,[0,1],undefined,p[1].id);assert.equal(p[1].hipBat,4)
 play(0,[0,1]);assert.equal(r.debt,8)
 choose(1,'0');assert.equal(p[1].hipBat,3)
 for(const n of [1,2,4]){
  const g=extrasTable()
  g.p[0].hand=hand('skip','plusPlus')
  g.r.debt=n;g.r.attacked=true;g.r.chain=[{to:g.p[0].id,remaining:n,added:n}]
  g.play(0,[1,0])
  assert.equal(g.r.active,g.p[n>2?0:1].id)
  assert.equal(g.r.debt,Math.max(1,n-2))
  assert.equal(g.r.turn,1+Math.min(n,2))
 }
})
test('Plus Plus enhances every Future, caps short piles, and shares only with the next seat',()=>{
 for(const k of ['see','see5','alter','alter5','alterNow','share'])for(const n of [1,3,6]){
  const {p,r,play,s,act}=extrasTable()
  r.deck.length=n;p[0].hand=hand(k,'plusPlus')
  const count=Math.min(n,k.endsWith('5')?6:4)
  play(0,[0,1])
  const seen=r.deck.slice(0,count)
  assert.deepEqual(s(0).prompt.cards,seen);assert.equal(s(1).prompt,null)
  if(k.startsWith('see'))act(0,'choose',{v:'ok'})
  else{
   act(0,'choose',{order:seen.map((_,i)=>i).reverse()})
   assert.deepEqual(r.deck.slice(0,count),seen.reverse())
   if(k==='share'){assert.deepEqual(s(1).prompt.cards,seen);assert.equal(s(2).prompt,null)}
  }
  assert.equal(r.turn,1)
 }
})
test('Enhanced Favor takes a single validated pair and handles protected bombs or a one-card hand',()=>{
 for(const gifts of [['streak','boom'],['boom','streak'],['dog4'],['skip','attack']]){
  const {r,p,s,play,choose,reject}=extrasTable()
  p[0].hand=hand('favor','plusPlus','defuse')
  p[1].hand=hand(...gifts)
  const before=inventory(r)
  play(0,[1,0],undefined,p[1].id)
  if(gifts.length===2){
   assert.equal(s(1).prompt.select,2)
   reject(()=>choose(1,'0'));reject(()=>choose(1,'0,0'))
   choose(1,'0,1')
  }else choose(1,'0')
  assert.equal(p[1].hand.length,0)
  if(gifts.includes('boom')){
   assert.equal(s(0).prompt.kind,'danger')
   assert(!p[1].dead)
  }else assert.equal(p[0].hand.length,gifts.length+1)
  assert.deepEqual(inventory(r),before)
 }
})
test('Enhanced Mark picks distinct cards and enhanced collections use zero, one or two contributions',()=>{
 const g=extrasTable()
 g.p[0].hand=hand('mark','plusPlus')
 g.p[1].hand=hand('skip','skip','skip')
 g.play(0,[1,0],undefined,g.p[1].id)
 assert.equal(g.s(0).players[1].marks.length,2)
 for(const k of ['grave','potluck','garbage','feed']){
  const {r,p,s,play,choose}=extrasTable()
  p[0].hand=hand(k,'plusPlus')
  p[1].hand=hand('dog5','skip','attack')
  p[2].hand=hand('see');p[3].hand=[]
  if(k==='grave')p[1].dead=p[2].dead=p[3].dead=true
  if(k==='feed')p[3].dead=true
  const before=inventory(r)
  play(0,[0,1],undefined,k==='feed'?p[3].id:undefined)
  assert.equal(s(1).prompt.select,2)
  choose(1,'2,1');choose(2,'0')
  assert.deepEqual(p[1].hand,hand('dog5'));assert.deepEqual(p[2].hand,[])
  if(k==='potluck')assert.deepEqual(r.deck.slice(0,3),['see','skip','attack'])
  if(k==='feed')assert.deepEqual(p[3].hand,hand('attack','skip','see'))
  assert.equal(r.queue.length,0)
  assert.deepEqual(inventory(r),before)
 }
})
test('A queued enhanced NOW request binds both identities and never downgrades to a single play',()=>{
 for(const stolen of [false,true]){
  const {p,r,act,s,play,choose,reject}=extrasTable()
  p[0].hand=hand('see')
  p[1].hand=[{k:'alterNow',id:'alter'},{k:'plusPlus',id:'plus'},{k:'now',id:'shuffle'}]
  const pair={match:r.match,cardId:'alter',plusId:'plus'}
  play(0)
  reject(()=>act(1,'shuffleNow',{...pair,cardId:'shuffle'}))
  reject(()=>act(1,'alterNow',{...pair,plusId:'unknown'}))
  act(1,'alterNow',pair);act(1,'alterNow',pair)
  assert.equal(r.shuffles.length,1)
  if(stolen)p[2].hand.push(p[1].hand.splice(1,1)[0])
  choose(0,'ok')
  if(stolen){assert(!s(1).prompt);assert.equal(p[1].hand[0].k,'alterNow')}
  else{
   assert.equal(s(1).prompt.cards.length,4)
   assert.deepEqual(r.discard,['see','plusPlus','alterNow'])
   act(1,'choose',{order:[0,1,2,3]})
  }
  assert.equal(r.active,p[0].id);assert.equal(r.shuffles.length,0)
 }
})
test('Enhanced interception waits for actual draws, expires after two or owner death, and is never duplicated',()=>{
 for(const dies of [true,false]){
  const {r,p,s,play,act}=extrasTable()
  p[0].hand=hand('take','plusPlus','attack')
  p[1].hand=hand('skip')
  r.deck=['see','skip','attack','dog7']
  const before=inventory(r)
  play(0,[0,1],undefined,p[1].id)
  assert.equal(s(1).top,'take');play(0);play(1)
  assert.equal(p[1].claim.remaining,2)
  act(1,'draw')
  assert.equal(p[1].claim.remaining,1);assert.equal(p[0].hand[0].k,'see')
  play(2);play(3)
  if(dies){r.deck[0]='up';act(0,'draw');assert(p[0].dead);assert(!p[1].claim)}
  else{
   act(0,'draw');act(1,'draw');assert(!p[1].claim)
   assert.equal(p[0].hand.at(-1).k,'attack');assert.deepEqual(inventory(r),before)
  }
 }
})

test('Two solo Clones can answer the same takeover window across another Pass',()=>{
 const {r,p,act,choose,s,reject}=extrasTable(false)
 r.discard=['takeOver'];r.deck=['boom','skip']
 p[0].hand=hand('defuse');p[1].hand=hand('clone');p[2].hand=hand('clone')
 act(0,'draw');choose(0,'0-defuse')
 const {step,prompt}=s(2)
 const choice={step,window:prompt.until,windowId:prompt.windowId,v:'clone'}
 choose(1,'pass')
 reject(()=>act(2,'choose',{...choice,window:prompt.until-1}))
 act(2,'choose',choice)
 assert.equal(s(2).prompt.kind,'insert')
 assert.equal(p[1].hand.length,1)
 reject(()=>act(1,'choose',choice))
 choose(2,'1')
 assert.deepEqual(r.deck,['skip','boom'])
})
