import {createRoom,apply,tick,view} from '../game/engine.ts'
import {inventory,assertInventory,checkHandIds} from '../game/integrity.ts'
import {entities} from '../game/entities.ts'
import {hazardBalance} from '../game/twins.ts'
import {snapshot,validateGameState} from '../game/lifecycle.ts'
import {counts,packList} from '../game/model.ts'
import assert from 'node:assert/strict'
import {seeded} from './simulation-tools.mjs'
function sum(v){return Object.values(v).reduce((x,y)=>x+y,0)}
for(let n=2;n<=10;n++){
 const c=counts(packList,n)
 console.log(n,c.nope,c.feral,c.dog4+(c.dog5||0)+(c.dog6||0)+(c.dog7||0)||8,sum(c))
 assert.equal(c.nope,[0,0,2,3,5,5,6,7,8,9,10][n])
}
const extras=process.argv.includes('--extras')
const curse=process.argv.includes('--curse')
const checkSaves=process.argv.includes('--snapshots')
const option=(name,fallback)=>process.argv.includes(name)?Number(process.argv[process.argv.indexOf(name)+1]):fallback
const first=option('--seed',0),limit=option('--games',704)
assert(Number.isSafeInteger(first)&&first>=0&&Number.isSafeInteger(limit)&&limit>0&&first+limit<=0xffffffff)
let moves=0,rounds=0,teamGames=0,multipleTeams=0
const matrix=[]
for(let z=0;z<2;z++)for(let n=2;n<=10;n++)for(let config=0;config<(n<=3?64:32);config++)matrix.push({n,z,config})
for(let seed=first;seed<first+limit;seed++)await seeded(seed,()=>{
 const {n,z,config}=matrix[seed%matrix.length]
 let r=createRoom('SHHHHHH','secret',{name:'Test',dog:0},0)
 validateGameState(r)
 const act=(action,more={})=>{
  apply(r,'secret',{action,...more},0)
  validateGameState(r)
 }
 for(let j=1;j<n;j++)act('bot')
 for(let i=1;i<packList.length;i++)if(config&(1<<i-1))act('pack',{pack:packList[i]})
 if(!z)act('revive')
 if(config&16)act('quick')
 if(config&32)act('full')
 if(curse)act('curse')
 if(extras)act('extraPuppies',{v:'on',step:r.step})
 act('start')
 const baseline=inventory(r)
 assert.equal(baseline.twins??0,!extras||n<3?0:n<6?1:n<9?2:3)
 const pool=counts(r.packs,n,r.full,!!z,false,curse,undefined,r.extraPuppies)
 if(curse)assert.equal([...r.players.flatMap(p=>p.hand.map(c=>c.k)),...r.deck].filter(k=>k==='curse').length,n<=5?1:2)
 assert(r.players.every(p=>p.hand.length===8&&p.hand.some(c=>c.k==='zombie')))
 assert.equal(r.deck.filter(k=>k==='boom').length,pool.boom)
 if(!r.quick)assert.equal(r.deck.length+n*8+(r.stash?.length||0),sum(pool))
 if(!z)for(const k of ['feed','haunt','grave'])assert(!r.choices.includes(k))
 const v=view(r,'secret',0)
 assert(!JSON.stringify(v).includes('secret"'))
 assert(!v.deck&&!v.players.some(q=>q.hand))
 r.players[0].bot=true
 let i=0,now=0
 try{
 for(;r.phase==='play'&&i<1500;i++){
   now+=2500
   tick(r,now)
   checkHandIds(r,true)
   assertInventory(r,baseline)
   const seats=entities(r)
   assert.equal(seats.length+(r.retiredBoom??0),n)
   assert(hazardBalance(r),'Insufficient lethal hazards')
   for(const team of r.teams??[]){
     assert(team.members.includes(team.activeMember))
     assert(team.hand.filter(c=>c.k==='twins').every(c=>c.id&&(!team.layout.length||team.layout.includes(c.id))))
   }
   if(r.attacked)assert.equal(r.chain.reduce((n,l)=>n+l.remaining,0),r.debt)
   // Drive the host with AI but validate the same human host a room stores.
   const candidate={...r,players:[{...r.players[0],bot:false},...r.players.slice(1)]}
   if(!checkSaves)validateGameState(candidate)
   else{
     const data=JSON.stringify(candidate)
     const {room}=snapshot({code:r.code,data})
     assert(room,'A valid match could not be restored')
     assert.equal(room.step,r.step)
     assert.equal(room.palette,r.palette)
     assert.equal(JSON.stringify(room),data,'Snapshot changed the game')
     r=room
     r.players[0].bot=true
   }
   assert(seats.some(p=>!p.dead))
   if(r.phase==='play')assert(seats.some(p=>!p.dead&&p.id===r.active))
   assert(!r.deck.includes(undefined))
   if(pool.streak)for(const p of seats)if(!p.dead){
     const hidden=p.hand.filter(c=>c.k==='boom').length
     assert(hidden===0||hidden===1&&p.hand.some(c=>c.k==='streak'),'A living player has an unprotected bomb')
   }
   if(pool.bark){
     // Follow both physical cards through the decision, turn end and revival.
     let barks=2*Number(!!r.barkSpent)
     for(const k of r.deck)if(k==='bark')barks++
     for(const k of r.discard)if(k==='bark')barks++
     for(const p of seats){
       for(const c of p.hand)if(c.k==='bark')barks++
       if(p.barking)barks++
       if(p.extraBarking)barks++
       if(r.revive&&p.cause==='bark')barks+=2
     }
     for(const j of r.queue)if(j.k==='bark'){
       if(j.type==='danger')barks+=2
       if(j.type==='insert')barks++
     }
     assert.equal(barks,2,'Barking Puppy lost or counted twice')
   }
   for(const target of seats)for(const claim of [target.claim,...target.inheritedClaims??[]])if(claim){
     assert(!target.dead)
     assert(seats.some(p=>!p.dead&&p!==target&&p.id===claim.by))
   }
 }
 assert.equal(r.phase,'end')
 assert.deepEqual(entities(r).filter(q=>!q.dead).map(q=>q.id),[r.winner])
 if(r.teams?.length)teamGames++
 if(r.teams?.length>1)multipleTeams++
 }catch(e){console.error({seed,n,z,config,i,extras,curse,turn:r.turn,teams:r.teams?.map(t=>t.members.length),pending:r.queue.map(j=>j.type)});throw e}
 rounds++;moves+=i
})
console.log(rounds,'finished games',moves,'updates')
if(extras)console.log(teamGames,'games with Twins teams,',multipleTeams,'with multiple teams')
