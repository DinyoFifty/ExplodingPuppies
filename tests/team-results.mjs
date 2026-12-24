import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {tsImport} from 'tsx/esm/api'
import {game,opponents} from './team-fixture.mjs'

const {dispatch}=await import('../game/service.ts')
const {expiresAt,serializeRoom,touch}=await import('../game/lifecycle.ts')
const {startStudy,measure,report}=await import('../game/rounds.ts')
const {ObjectDatabase,schema}=await tsImport('../worker/sqlite.ts',import.meta.url)

// A real room transaction writes every individual result alongside its final
// checkpoint. Every command starts from SQLite, including reconnects.
function table(t,r){
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 const db=new ObjectDatabase({
  transactionSync(run){
   sql.exec('BEGIN')
   try{const value=run();sql.exec('COMMIT');return value}
   catch(error){sql.exec('ROLLBACK');throw error}
  },
  sql:{exec(text,...args){
   if(text===schema.room)return sql.exec(text)
   const rows=sql.prepare(text).all(...args)
   return {one:()=>rows[0],toArray:()=>rows}
  }}
 },'room')
 let now=r.time
 const presence={next:0,seats:{}}
 const leases=r.players.map(p=>{
  const tabId=crypto.randomUUID()
  touch(r,presence,p,{action:'join',tabId,reclaim:true},now)
  return {tabId,leaseEpoch:presence.seats[p.id].epoch}
 })
 const data=serializeRoom(r)
 sql.prepare('INSERT INTO rooms(code,stamp,data,checkpoint,touched,expires_at,presence) VALUES(?,?,?,?,?,?,?)')
  .run(r.code,'initial',data,data,now,expiresAt('play',now),JSON.stringify(presence))
 const saved=()=>JSON.parse(sql.prepare('SELECT data FROM rooms').get().data)
 const send=async(i,action,fields={},status=200)=>{
  const c={code:r.code,step:saved().step,action,...leases[i],...fields}
  const response=await dispatch(db,c,r.players[i].guest,++now,r.code)
  const body=await response.json()
  assert.equal(response.status,status,action+' '+(body.error??''))
  return body
 }
 return {sql,saved,send}
}

for(const size of [2,3,4,5])test('A '+size+'-member win survives the inactive host reconnecting and returning everyone to the lobby',async t=>{
 const {r,id,act,give,choose,take}=game(size+1)
 const mods=[[],['plusPlus'],['plusPlus','god'],['plusPlus','plusPlus','god']][size-2]
 give(0,'twins',...mods.filter(k=>k!=='god'))
 if(mods.includes('god'))r.players[0].hand.push({k:'god',id:crypto.randomUUID()})
 give(0,'skip');give(1,'attack');give(size,'see')
 startStudy(r,r.time)
 measure(r,r.time)
 act(0,'play',{slots:Array.from({length:size-1},(_,i)=>i),teamSize:size,boost:mods.includes('god')||undefined})
 for(let i=1;i<size;i++)choose(0,id(i))
 r.deck.unshift(take('boom'))
 const {sql,send,saved}=table(t,r)
 await send(0,'play',{slots:[0],actionSeq:1})
 await send(0,'disconnect')
 const back=await send(0,'rejoin',{reclaim:true})
 assert.equal(back.host,id(0))
 assert.equal(back.teams[0].activeMember,id(1))
 const draw={actionSeq:1}
 const end=await send(size,'draw',draw)
 assert.equal(end.phase,'end')
 assert.equal(end.winner,id(1))
 assert((await send(size,'draw',draw)).duplicate)
 assert.equal(sql.prepare('SELECT count(*) AS n FROM results').get().n,size+1)
 for(let i=0;i<=size;i++){
  const win=i!==size,place=win?1:2
  const stats=await send(i,'stats')
  assert.equal(stats.games,1)
  assert.equal(stats.wins,Number(win))
  assert.equal(stats.deaths,Number(!win))
  assert.equal(stats.tricks,i===0?size:0)
  assert.deepEqual(end.players[i].session,{rounds:1,played:i===0?size:0,saves:0})
  assert.equal(end.players[i].wins,Number(win))
  assert.equal(end.players[i].placement,place)
  for(const record of [stats.history[0],stats.recent[0],await send(i,'report',{match:r.match})]){
   assert.equal(record.won,win)
   assert.equal(record.placement,place)
  }
  const {played,held}=stats.recent[0]
  assert.deepEqual(played,i===0?[...new Set([...mods,'twins','skip'])]:[])
  assert.equal(held.includes('attack'),win)
  assert.equal(held.includes('see'),!win)
  assert.equal(held.includes('twins'),i===0)
 }
 await send(1,'lobby',{},400)
 const lobby=await send(0,'lobby')
 assert.equal(lobby.phase,'lobby')
 assert.equal(lobby.teams,undefined)
 assert.deepEqual(lobby.players.map(p=>p.session),end.players.map(p=>p.session))
 assert.deepEqual(lobby.extraPuppies,r.extraPuppies)
 const profile=p=>[p.id,p.name,p.dog]
 assert.deepEqual(lobby.players.map(profile),r.players.map(profile))
 assert(lobby.players.every(p=>p.placement==null&&!p.dead&&!p.count))
 assert(!saved().teams&&!saved().study)
 const next=await send(0,'start')
 assert.notEqual(next.match,r.match)
 assert(next.players.every(p=>!p.placement&&!p.played))
 assert.equal((await send(1,'stats')).history[0].placement,1)
})

test('Two five-member teams share standings while card usage, cues, draws and cached totals stay personal',async t=>{
 const {finishRound,mergeStats,readStats}=await import('../app/guest-stats.ts')
 const cache=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)
 }})
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
 const {r,id,deal,take}=opponents(5)
 deal(0,'attack','skip','dog4')
 deal(1,'nope','dog5')
 r.deck.unshift(take('dog6'),take('dog7'),take('boom'))
 const {send,saved}=table(t,r)
 await send(0,'draw',{actionSeq:1})
 await send(1,'draw',{actionSeq:1})
 await send(2,'play',{slots:[0],actionSeq:1})
 await send(1,'choose',{v:'nope',actionSeq:2})
 await send(2,'play',{slots:[0],actionSeq:2})
 const end=await send(3,'draw',{actionSeq:1})
 assert.equal(end.phase,'end')
 assert.equal(end.winner,id(4))
 const cues=saved().cues
 assert(cues.some(c=>c.k==='attack'&&c.from===id(2)))
 assert(cues.some(c=>c.k==='nope'&&c.from===id(1)))
 assert(cues.some(c=>c.k==='skip'&&c.from===id(2)))
 const plays=[['twins'],['twins','nope'],['attack','skip']]
 for(let i=0;i<10;i++){
  const v=await send(i,'view'),mine=await send(i,'stats')
  const expected={games:1,wins:1-i%2,deaths:i%2,tricks:plays[i]?.length??0,saves:0,draws:Number([0,1,3].includes(i))}
  const personal=finishRound(id(i),null,v)
  assert.deepEqual(personal,expected)
  finishRound(id(i),personal,v)
  assert.deepEqual(readStats(id(i)),{...expected,matches:[r.match]})
  for(const [field,value] of Object.entries(expected))assert.equal(mine[field],value)
  assert.deepEqual(mine.recent[0].played,plays[i]??[])
  assert.equal(mine.recent[0].placement,1+i%2)
  mergeStats(id(i),personal,mine)
  assert.deepEqual(readStats(id(i)),{...expected,matches:[r.match]})
 }
 assert(![...cache.values()].some(text=>/held|played|placement|ratings/.test(text)))
})

test('Revival clears placement for the whole team and counts waits per person, including one dead NOW player',()=>{
 const {r,deal,take,act,play,choose,show,owner,reload}=opponents()
 deal(0,'alterNow');deal(1,'zombie')
 r.deck.unshift(take('boom'),take('boom'))
 act(0,'draw')
 assert.equal(owner(0).placement,8)
 play(2)
 act(2,'choose',{order:[0,1,2]})
 act(1,'draw');choose(1,'0-zombie')
 choose(1,owner(0).id)
 assert.equal(owner(0).placement,undefined)
 for(const i of [0,2])assert.equal(show(1).players[i].placement,undefined)
 const {count,revived,active,plays}=r.study.waits
 assert.deepEqual({count,revived,active,plays},{count:2,revived:2,active:1,plays:1})
 reload()
})

test('A room without study data still scores teammates, without exposing invalid recap fields',async t=>{
 const {r,take}=opponents(5)
 delete r.study
 r.deck.unshift(take('boom'))
 const {send,sql}=table(t,r)
 await send(0,'draw',{actionSeq:1})
 const stats=await send(9,'stats')
 assert.equal(stats.wins,1)
 assert.deepEqual(stats.recent,[])
 assert(stats.history[0].summaryOnly&&stats.history[0].won)
 assert.equal(stats.history[0].placement,1)
 sql.prepare("UPDATE results SET review=json_set(review,'$.placement','secret','$.won','secret')").run()
 const legacy=await send(9,'stats')
 assert.equal(legacy.wins,1)
 assert.equal(legacy.history[0].won,undefined)
 assert(!JSON.stringify(legacy).includes('secret'))
})

test('Tied results do not invent a winner, loss or placement',()=>{
 const {r}=opponents()
 r.phase='end'
 for(const p of r.players){
  const review=report(r,p)
  assert.equal(review.won,undefined)
  assert.equal(review.placement,undefined)
 }
})
