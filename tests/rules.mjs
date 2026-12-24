import {createRoom,apply,view,tick} from '../game/engine.ts'
import {counts,match,packList,label} from '../game/model.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
let t=10000
const hand=(...ks)=>ks.map(k=>({k}))
function table(n=3,revive=true){
 const r=createRoom('ABCDEFG','P0',{name:'Ally'},++t)
 for(let i=1;i<n;i++)apply(r,'P'+i,{action:'join',name:'Pup '+i},++t)
 r.revive=revive
 apply(r,'P0',{action:'start'},++t)
 for(const p of r.players)p.hand=hand('skip')
 r.deck=['attack','boom','see','swap','implode','dog4','bottom']
 const s=i=>view(r,'P'+i,t)
 const act=(i,action='choose',c={})=>apply(r,'P'+i,{action,step:r.step,...c},++t)
 const choose=(i,v)=>act(i,'choose',{v})
 const play=(i,slots=[0],v)=>act(i,'play',{slots,v})
 return {r,s,act,play,choose,p:r.players}
}
test('exact Zombie subset totals and Nope counts, no cut cards',()=>{
 for(let n=2;n<=10;n++){
  const a=counts(['zombie'],n),b=counts(packList,n,false,false)
  if(n<=5)assert.equal(Object.values(a).reduce((x,y)=>x+y,0)-a.boom,n===2?24:n===3?36:n===4?47:57)
  assert.equal(a.nope,n===4?5:n);assert.equal(b.nope,a.nope)
  for(const k of ['curse','bomb','grave','haunt','feed','bury','reveal','defuse'])assert.equal(b[k],undefined)
 }
 const full=counts(packList,5)
 assert.equal(full.arm,3);assert.equal(full.feral,4);assert.equal(full.mark,2);assert.equal(full.zombie,5)
 assert.equal(full.implode+full.boom,5)
 assert.equal(label('zombie',false),'Defuse')
})
test('public views hide other hands, deck, sessions and insertion secrets',()=>{
 const {r,s}=table()
 for(const x of [s(0),s(1),s(2)]){
  assert(!('deck' in x));assert(!('queue' in x));assert(!x.players.some(q=>'hand' in q||'guest' in q))
 }
 assert.throws(()=>view(r,'stranger',t))
})
test('all blockable actions and combos wait for every eligible response, including simultaneous passes',()=>{
 for(const k of ['attack','self','haunt','favor','see','see5','alter','alter5','alterNow','share','personal','tower','potluck','skip','super','reverse','bottom','take','heck','dig','arm','mark','swap','now','garbage','grave','feed','pair','triple']){
  const {p,s,act,r}=table(4)
  p[3].dead=true;p[3].cause='boom'
  p[0].hand=hand(...(k==='pair'?['dog4','feral']:k==='triple'?['dog4','dog4','dog4']:[k]))
  p[1].hand=hand('nope');p[2].hand=hand('nope')
  act(0,'play',{slots:p[0].hand.map((_,i)=>i),target:p[k==='feed'?3:1].id})
  assert.equal(s(1).prompt.kind,'block',k);assert.equal(s(2).prompt.kind,'block')
  assert.equal(s(0).prompt,null);assert.equal(r.active,p[0].id)
  const old={step:r.step,window:s(1).prompt.until,v:'pass'}
  act(1,'choose',old);assert.equal(s(1).prompt,null);assert.equal(s(0).prompt,null)
  act(2,'choose',old)
  assert.equal(p[1].hand[0].k,'nope');assert.equal(p[2].hand[0].k,'nope')
  if(k==='see')assert.deepEqual(s(0).prompt.cards,['attack','boom','see'])
 }
})
test('a Nope negates, a second restores, expired passes do not spend a card',()=>{
 const {p,r,s,play,choose}=table()
 p[0].hand=hand('see','nope');p[1].hand=hand('nope')
 play(0)
 assert.equal(s(1).prompt.desc,'Ally played '+label('see',true)+'.')
 choose(1,'nope');assert.equal(s(0).prompt.kind,'block')
 assert.equal(s(0).prompt.desc,'Ally played '+label('see',true)+'. It’s currently blocked.')
 choose(0,'nope');assert.equal(s(0).prompt.kind,'peek');assert.equal(s(2).prompt,null)
 choose(0,'ok')
 p[0].hand=hand('attack');p[2].hand=hand('nope')
 play(0);choose(2,'nope');assert.equal(r.active,p[0].id);assert.equal(r.debt,1)
 p[0].hand=hand('skip');p[2].hand=hand('nope')
 play(0);tick(r,t+r.reaction*1000+20);assert.equal(r.active,p[1].id);assert.equal(p[2].hand.length,1)
})
test('stacking adds only owed turns, reversing clears one, super skip clears all',()=>{
 const {p,r,play}=table()
 p[0].hand=hand('attack');p[1].hand=hand('skip','attack');p[2].hand=hand('reverse','super')
 play(0);assert.equal(r.debt,2);play(1);assert.equal(r.debt,1);play(1);assert.equal(r.debt,3)
 play(2);assert.equal(r.direction,-1);assert.equal(r.debt,2);play(2);assert.equal(r.active,p[1].id)
})
test('first implosion is placed face up, then bypasses all defenses',()=>{
 const {p,r,act,choose,s}=table()
 r.deck=['implode','see'];p[1].hand=hand('streak','zombie','nope')
 act(0,'draw');choose(0,'0');assert(s(1).up);act(1,'draw');assert(p[1].dead);assert.equal(p[1].hand.length,3)
})
test('one hidden explosion, losing Streaking to Favor requires an immediate save',()=>{
 const {r,p,play,act,choose,s}=table()
 p[0].hand=hand('streak','zombie');p[1].hand=hand('favor');r.deck=['boom','attack','skip']
 act(0,'draw');assert.equal(p[0].hand.length,3);play(1);choose(1,p[0].id);choose(0,'0')
 assert.equal(s(0).prompt.kind,'danger');choose(0,'0-zombie');choose(0,'2')
 assert.equal(r.deck[2],'boom');assert.equal(r.active,p[1].id);assert(!s(1).log.some(m=>m.text.includes('Placement')))
})
test('revival returns two hazards privately, Clairvoyance shows placements',()=>{
 const {r,p,act,choose,s}=table()
 p[0].hand=hand('zombie');p[2].dead=true;p[2].cause='boom';p[2].hand=hand('watch')
 r.deck=['boom','see','swap'];act(0,'draw');choose(0,'0-zombie');choose(2,'watch');choose(0,p[2].id)
 choose(0,'2');choose(0,'0')
 assert.deepEqual(r.deck,['boom','see','swap','boom']);assert(!p[2].dead)
 assert.deepEqual(s(2).watchedBooms,[0,3])
 assert.equal(s(1).watchedBooms,undefined)
 assert.equal(s(0).watchedBooms,undefined)
 assert.equal(s(2).log.filter(x=>x.text.includes('Placement')).length,2);assert(!s(1).log.some(x=>x.text.includes('Placement')))
 p[1].hand=hand('streak')
 act(1,'draw')
 assert.deepEqual(s(2).watchedBooms,[2])
})
test('no revival mode never offers revival, saves as a Defuse',()=>{
 const {p,r,act,choose,s}=table(3,false)
 p[2].dead=true;p[2].cause='boom';p[2].hand=hand('nope','now');p[0].hand=hand('zombie');r.deck=['boom','dog5']
 act(0,'draw');assert.equal(s(0).prompt.options[0].label,'Defuse');choose(0,'0-zombie')
 assert.equal(s(0).prompt.kind,'insert');choose(0,'0')
 assert(p[2].dead);assert(!s(2).legal.some(Boolean));act(1,'draw');assert.equal(r.winner,p[0].id)
})
test('duel choice is secret, God Dog copies an action, Devil Dog never enters pile',()=>{
 const {p,r,play,choose,s}=table(4)
 p[0].hand=hand('arm','zombie');play(0);choose(0,p[1].id);choose(0,'me')
 assert(!JSON.stringify(s(1).prompt).includes(p[0].id))
 choose(1,'swap');choose(0,'0-zombie');assert.equal(r.deck.length,7);assert.equal(r.active,p[1].id)
 assert(!s(1).choices.includes('nope'));play(1,[1],'attack');assert(s(1).godFree);assert.equal(r.debt,2)
})
test('Alter the Future applies a private permutation, Dig Deeper preserves the first card',()=>{
 const {p,r,play,act,choose,s}=table()
 p[0].hand=hand('alter','dig');play(0);assert.equal(s(1).prompt,null)
 act(0,'choose',{order:[1,2,0]});play(0);choose(0,'second')
 assert.equal(p[0].hand[0].k,'see');assert.equal(r.deck[0],'boom')
})
test('only matching dogs accept Feral Dog, Clone and wildcard limits apply',()=>{
 assert(match(['dog4','feral'],true));assert(!match(['see','feral'],true))
 assert(match(['see','see','clone'],true));assert(!match(['nope','god'],true))
 assert(!match(['attack','attack'],false));assert(!match(['clone','clone'],true))
})

test('Only a host may apply a complete preset to a current lobby in one move',async()=>{
 const {presetFor}=await import('../game/model.ts')
 const r=createRoom('ABCDEFG','P0',{name:'Luna'},++t)
 apply(r,'P1',{action:'join',name:'Max'},++t)
 const first=r.first,step=r.step
 const preset={...presetFor(r),packs:['zombie'],quick:true,extraPuppies:{enabled:true,excluded:['flip4']},reaction:6}
 const use=(actor,setup=preset,at=step)=>apply(r,actor,{action:'preset',preset:setup,step:at},++t)
 const before=structuredClone(r)
 assert.throws(()=>use('P1'),/host/)
 assert.throws(()=>use('P0',preset,step-1),/changed/)
 for(const bad of [{packs:[]},{packs:['zombie','zombie']},{reaction:0},{quick:1},{extraPuppies:{enabled:true,excluded:['fake']}}])
  assert.throws(()=>use('P0',{...preset,...bad}),/Invalid/)
 assert.deepEqual(r,before)
 use('P0',{...preset,host:'other',first:'other',round:99})
 assert.equal(r.step,step+1)
 assert.equal(r.first,first)
 assert.equal(r.host,first)
 assert.deepEqual(presetFor(view(r,'P1',t)),preset)
 apply(r,'P0',{action:'start'},++t)
 assert(!r.choices.includes('twins'))
 assert.throws(()=>use('P0',preset,r.step))
})

test('Elimination lines are public and independent of the eliminated hand',()=>{
 const {p,r,act,s}=table()
 p[0].hand=hand('nope','see')
 r.deck=['up','dog4']
 act(0,'draw')
 const line=s(1).log.find(e=>e.key==='up').text
 assert.match(line,/Ally imploded! It was face up/)
 assert.equal(view(r,null,t).log.find(e=>e.key==='up').text,line)
 assert.doesNotMatch(line,/Nope|Future/)
})

test('Lucky Dog counts survived draws from the hidden pool and ignores face-up hazards',()=>{
 for(const exposed of [[],[1]]){
  const {r,p,act}=table(2,false)
  r.deck=['dog4','boom','dog5','dog6']
  r.exposed=exposed
  act(0,'draw')
  assert.equal(r.study.marks[p[0].id].lucky,exposed.length?undefined:1)
 }
})
test('Awards count a real Nope and attack, hide live counters and reset on a rematch',()=>{
 const {r,p,play,choose,s,act}=table(2,false)
 p[0].hand=hand('attack')
 p[1].hand=hand('nope')
 play(0)
 choose(1,s(1).prompt.options.find(o=>o.card==='nope').v)
 assert.equal(s(0).awards,undefined)
 assert.equal(view(r,null,t).study,undefined)
 r.deck=['up','skip']
 act(0,'draw')
 const list=s(1).awards
 assert.deepEqual(list,view(r,null,t).awards)
 for(const [kind,index] of [['attacks',0],['nopes',1],['firstOut',0]])
  assert.deepEqual(list.find(a=>a.kind===kind),{kind,ids:[p[index].id],score:1})
 assert(!list.some(a=>a.kind==='lucky'))
 act(0,'lobby')
 act(0,'start')
 assert.equal(r.study.marks[p[0].id].attacks,undefined)
})

test('Session scores accumulate once per completed round and stay out of active snapshots',()=>{
 const {r,p,act,s}=table(2,false)
 for(let i=1;i<=2;i++){
  assert.equal(s(0).players[0].session,undefined)
  p[0].hand=hand('skip')
  p[1].hand=[] // A random Nope in the rematch would open a reaction window.
  act(0,'play',{slots:[0]})
  r.deck=['up','dog5']
  act(1,'draw')
  assert.equal(r.phase,'end')
  assert.deepEqual(s(0).players[0].session,{rounds:i,played:i,saves:0})
  act(0,'lobby')
  assert.equal(s(0).players[0].wins,i)
  if(i===1)act(0,'start')
 }
})
