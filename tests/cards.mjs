import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRoom,apply,view,Invalid,tick} from '../game/engine.ts'
import {cards,counts,packList,match,label} from '../game/model.ts'

const keys=Object.keys(cards)
const actions=['attack','self','haunt','skip','super','now','favor','see','see5','alter','alter5','alterNow','share','personal','tower','potluck','take','heck','dig','feed','grave','arm','reverse','bottom','swap','garbage','mark']
const deadOnly=['haunt','feed','grave']
const hand=(...ks)=>ks.map(k=>({k}))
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
test('Each card in every player count and expansion mix respects Zombie settings',()=>{
 for(let n=2;n<=10;n++)for(const full of [true,false])for(let mask=0;mask<16;mask++){
  const packs=packList.filter((_,i)=>!i||mask&(1<<(i-1)))
  const {haunt,feed,grave,...rest}=counts(packs,n,full,true)
  assert.deepEqual(counts(packs,n,full,false),rest)
  assert.equal(rest.zombie,full&&n<4?5:n===4?5:n)
  assert.equal(rest.nope,full&&n<4?5:n===4?5:n)
  for(const k of Object.keys(rest))assert(k in cards)
 }
 assert.deepEqual(keys.filter(k=>k.startsWith('dog')).map(k=>label(k,true)),['Dog-O-Lantern','De-Dog-Ipated','Electrodog','Vampire Dog'])
})
test('Every card as an action and as the target of Clone or God Dog',()=>{
 for(const k of keys)for(const mode of ['direct','clone','god'])for(const alive of [true,false]){
  const {r,p,s,play,reject}=table()
  p[0].hand=hand(mode==='direct'?k:mode)
  if(mode==='clone')r.discard=[k]
  p[3].dead=!alive
  const allowed=(actions.includes(k)||k==='bark')&&(!(k==='bark'||k==='tower')||mode==='direct')&&!(alive&&deadOnly.includes(k))&&!(k==='arm'&&mode==='god')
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
  const {r,p,s,play,choose}=table()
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
  }
 }
})
test('Armageddon on top after a duel locks Clone. A pair from hand steals and always leaves Clone on top',()=>{
 for(const slots of [[0,1],[1,0]]){
  const {p,r,s,play,choose,reject}=table()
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
   const {p,s,play,choose}=table()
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
test('Garbage Collection returns a hidden bomb and skips eliminated players when Zombies are disabled',()=>{
 for(const revive of [false,true]){
  const {r,p,play,choose,s}=table(revive)
  p[0].hand=hand('garbage','boom','streak')
  p[3].dead=true
  r.deck=['dog4','see']
  play(0);choose(0,'0');choose(1,'0');choose(2,'0')
  if(revive)choose(3,'0')
  assert.equal(s(3).prompt,null);assert.equal(r.queue.length,0)
  assert.equal(r.deck.length,revive?6:5)
  assert(!p[0].dead&&r.deck.includes('boom'))
 }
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
  if(mode==='leave'){act(1,'leave');act(1,'rejoin')}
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
test('A bomb spent in a special combo still explodes once, even if the combo gets Noped',()=>{
 const {p,r,play,choose,s}=table()
 p[0].hand=hand('streak','boom','clone','zombie')
 p[1].hand=hand('nope')
 r.deck=['skip']
 play(0,[1,2],undefined,p[2].id);assert.equal(s(0).prompt.kind,'danger')
 choose(0,'1-zombie');choose(0,'0');choose(1,'nope')
 assert.deepEqual(r.deck,['boom','skip'])
 assert(!r.discard.includes('boom'))
 assert.equal(r.active,p[1].id)
})

test('Every order of one or two matching dogs plus Clone plays as one move, with Clone on top',()=>{
 for(const dog of ['dog4','dog5','dog6','dog7'])for(const slots of [[0,1],[1,0],[0,1,2],[1,2,0],[0,2,1],[2,0,1],[1,0,2],[2,1,0]]){
  const {p,r,s,play,choose}=table()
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
test('A fresh pair works with combos off. Clone cannot complete a mismatched triple, a double Clone or a previous discard',()=>{
 const {p,r,s,play,reject}=table()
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
 play(0,[0,1],undefined,p[1].id)
 assert.equal(s(0).prompt.kind,'steal')
})
test('Feral Dog and God Dog keep a named dog beneath Clone. God Dog cannot stand in for a restricted card',()=>{
 for(const wild of ['feral','god']){
  const {p,r,s,play}=table()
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
  const {p,r,s,act,play,choose}=table()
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
  const {p,r,s}=table()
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
 assert.equal(tick(r,9e8+500),false)
 assert.equal(tick(r,9e8+1000),true)
})

test('Barking pack scales by table size and Full deck. Quick mode protects the pair and stash',()=>{
 const base=packList.filter(k=>k!=='bark')
 for(let n=2;n<=10;n++)for(const full of [false,true]){
  const c=counts(packList,n,full),group=full&&n<4?5:n
  const copies=group<4?1:group<=5?2:group<=8?3:4
  assert.deepEqual([c.bark,c.tower||0,c.potluck||0,c.personal,c.share,c.alter,c.alterNow],
   [2,+(group>=4),group<3?0:group<6?1:2,copies,copies,copies,Math.max(1,copies-1)])
  const without=counts(base,n,full)
  for(const k of ['bark','potluck','tower','personal','share','alterNow'])assert(!without[k])
  assert.equal(without.alter,Math.max(1,Math.round(4*(n<=3&&!full?n/5:n<=5?1:n/5))))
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

test('Five-pack balance shifts existing slots, including live attacks for three seats',()=>{
 const total=c=>Object.values(c).reduce((a,b)=>a+b,0)
 for(let n=2;n<=10;n++)for(const full of [true,false])for(const revive of [true,false]){
   const c=counts(packList,n,full,revive), old=counts(packList,n,full,revive,true)
   const at=full&&n<4?5:n
   assert.equal(c.heck,[0,0,1,1,2,2,2,3,3,4,4][at])
   assert.equal(c.take,[0,0,1,1,2,2,3,3,3,4,4][at])
   assert.equal(c.bottom+c.heck,old.bottom)
   assert.equal(c.mark+c.dig+c.take,old.mark+old.dig)
   assert.equal(c.super+c.skip,old.super+old.skip)
   assert.equal(c.haunt||0,revive&&n>2?n===3?1:2:0)
   assert(c.attack>=2)
   assert.equal(c.attack,counts(packList,n,full,!revive).attack)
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
  play(0)
  assert.deepEqual(s(0).prompt.cards,[bottom])
  assert.equal(s(1).prompt,null)
  assert.deepEqual(r.deck,[...other,bottom])
  reject(()=>choose(0,'second'))
  choose(0,'top')
  assert.deepEqual(r.deck,[bottom,...other])
  assert.equal(s(1).up,bottom==='up')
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
  const {r,p,s,act,play}=table()
  p[0].hand=hand(k,'skip');r.discard=['take']
  play(0,[0],k==='god'?'take':undefined,p[1].id)
  assert.equal(s(0).godFree,true)
  assert.deepEqual(r.discard,['take'])
  play(0);act(1,'draw')
  assert.deepEqual(r.discard,k==='god'?['take','skip']:['take','skip','clone'])
 }
 const {p,play,s}=table()
 p[0].hand=hand('take','take')
 play(0,[0,1],undefined,p[1].id)
 assert(!p[1].claim);assert.equal(s(0).prompt.kind,'steal')
})
