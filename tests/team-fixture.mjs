import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

// Each test file runs in its own Node process. Only this copy of the model
// enables Twins. Fail if the production gate changes or disappears.
const model=new URL('../game/model.ts',import.meta.url).href
const hook=registerHooks({load(url,context,next){
 const loaded=next(url,context)
 if(url!==model)return loaded
 const source=Buffer.from(loaded.source).toString()
 const flag='export const twinsEnabled=false'
 assert.equal(source.split(flag).length,2)
 return {...loaded,source:source.replace(flag,'export const twinsEnabled=true')}
}})
const {twinsEnabled}=await import('../game/model.ts')
hook.deregister()
assert.equal(twinsEnabled,true)
const {apply,createRoom,view,Invalid}=await import('../game/engine.ts')
const {entities,entityFor}=await import('../game/entities.ts')
const {inventory,checkHandIds}=await import('../game/integrity.ts')
const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
const {validView}=await import('../app/transport.ts')

function checkViews(r){
 const owners=entities(r)
 const visible=id=>owners.find(p=>p.id===id)?.activeMember??id
 for(const seat of [...r.players,null]){
  const v={...view(r,seat?.guest??null,r.time),version:1}
  assert(validView(v))
  assert.equal(v.me,seat?.id??'')
  assert.equal(v.active,visible(r.active))
  if(r.teams)assert.deepEqual(v.turnSeats.map(i=>v.players[i].id),owners.map(p=>visible(p.id)))
  assert.equal(v.focus,r.queue[0]?.controller??visible(r.queue[0]?.who??r.active))
  const owner=seat&&entityFor(r,seat)
  assert.deepEqual(v.hand,owner?.cursed?[]:owner?.hand??[])
  if(!seat||r.queue[0]?.type==='target'&&owner.id!==r.queue[0].who)assert.equal(v.prompt,null)
  if(seat&&r.queue[0]?.type==='target'&&owner.id===r.queue[0].who&&seat.id!==v.focus)
   assert.equal(v.prompt.readOnly,true)
  const wire=JSON.stringify(v)
  for(const p of owners)if(p!==owner||p.cursed)for(const card of p.hand)if(card.id)assert(!wire.includes(card.id))
 }
}

function checkRecovery(r,...mutations){
 const checkpoint=serializeRoom(r)
 for(const mutate of mutations){
  const bad=structuredClone(r)
  mutate(bad)
  assert.throws(()=>serializeRoom(bad),/ownership/,String(mutate))
  const {room,recovered}=snapshot({code:r.code,data:JSON.stringify(bad),checkpoint})
  assert(recovered,String(mutate))
  assert.deepEqual(room,JSON.parse(checkpoint))
 }
}

function lobby(n,bots=false){
 let now=0
 const r=createRoom('ABCDEFG','P0',{name:'Pup 0'},++now)
 const act=(i,action,c={})=>{
  now=Math.max(now,r.time)+1
  apply(r,'P'+i,{action,step:r.step,...c},now)
  checkHandIds(r,true) // Match the service's assignment before serialization.
 }
 for(let i=1;i<n;i++){
  if(bots)act(0,'bot')
  else act(i,'join',{name:'Pup '+i})
 }
 act(0,'extraPuppies',{v:'on'})
 return {r,act,show:i=>view(r,'P'+i,now)}
}

// Deal a real round, then redistribute the same physical copies for a
// deterministic scenario. Leave the hazard count and deck version intact.
function game(n,revive=true,bark=false,curse=false){
 const {r,act,show}=lobby(n)
 if(!bark)act(0,'pack',{pack:'bark'}) // No hidden Tower stash in the default fixtures.
 if(!revive)act(0,'revive')
 if(curse)act(0,'curse')
 act(0,'start')
 const before=inventory(r)
 for(const p of r.players)r.deck.push(...p.hand.splice(0).map(c=>c.k))
 const id=i=>r.players[i].id
 const take=k=>{
  const i=r.deck.indexOf(k)
  assert.notEqual(i,-1,k)
  return r.deck.splice(i,1)[0]
 }
 const give=(i,...keys)=>r.players[i].hand.push(...keys.map(k=>({k:take(k),id:crypto.randomUUID()})))
 const reject=fn=>{
  const copy=structuredClone(r)
  assert.throws(fn,Invalid)
  assert.deepEqual(r,copy)
 }
 const reload=()=>{
  assert.deepEqual(inventory(r),before)
  const data=serializeRoom(r)
  const {room,recovered}=snapshot({code:r.code,data})
  assert.equal(recovered,false)
  assert.deepEqual(room,JSON.parse(data))
  Object.assign(r,room)
  checkViews(r)
 }
 return {r,act,show,give,take,reject,id,reload,
  play:(i,slots=[0],target)=>act(i,'play',{slots,target}),
  choose:(i,v)=>act(i,'choose',{v})}
}

// Even and odd seats form two opposing entities. Seed the extra places after
// a real pair merger so both physical Plus Plus cards remain available.
function opponents(size=2,revive=true,curse=false){
 const g=game(10,revive,true,curse),{r,give,play,id,take}=g
 r.deck.push(...r.stash.splice(0))
 const owner=i=>entityFor(r,r.players[i])
 if(size>1)for(const i of [1,0]){
  r.active=id(i)
  give(i,'twins')
  play(i,[0],id(i+2))
  for(let j=2;j<size;j++){
   owner(i).members.push(id(i+2*j))
   take('boom')
   r.retiredBoom++
  }
 }
 r.active=owner(0).id
 const deal=(i,...cards)=>{
  owner(i).hand.push(...cards.map(k=>({k:k==='god'?k:take(k),id:crypto.randomUUID()})))
  checkHandIds(r,true)
 }
 return {...g,owner,deal}
}

export {game,lobby,opponents,checkViews,checkRecovery}
