import type {Room,Seat} from './engine.ts'
import {displaySeat,entityFor,individual} from './entities.ts'
import {awardKeys,type Award,type AwardKind,type Cue,type Key,type Review,type WaitStats} from './model.ts'

// Aggregate counts stay inside the room. Only the winning seats and scores
// of completed rounds are public. Older saves have no speculative history.
type Marks=Partial<Record<AwardKind,number>>
export function credit(r:Room,p:Seat,kind:AwardKind,n=1){
 const row=r.study?.marks?.[individual(p).id]
 if(row)row[kind]=(row[kind]??0)+n
}
export function firstOut(r:Room,members:Seat[]){
 const marks=r.study?.marks
 if(marks&&!Object.values(marks).some(s=>s.firstOut))
  for(const p of members)credit(r,p,'firstOut',r.turn)
}
export function awards(r:Room):Award[]{
 if(r.phase!=='end')return []
 const team=r.teams?.find(t=>t.id===r.winner)
 const list:Award[]=[]
 for(const kind of awardKeys){
  if(kind==='twins'){
   if(team)list.push({kind,ids:[...team.members],score:team.members.length})
   continue
  }
  const scores=r.players.map(p=>kind==='saves'?p.saves:r.study?.marks?.[p.id]?.[kind]??0)
  const score=Math.max(...scores)
  if(!Number.isSafeInteger(score)||score<=0)continue
  const ids=r.players.filter((_,i)=>scores[i]===score).map(p=>p.id)
  if(ids.length<r.players.length)list.push({kind,ids,score})
 }
 return list
}
type Wait={ms:number;turn:number;plays:number}
type Usage={held:Key[];played:Key[]}
export type Study={
 marks?:Record<string,Marks>;riskyDraw?:string
 elapsed:number;peak:number;out:Record<string,Wait>;users:Record<string,Usage>;waits:WaitStats
}
export function startStudy(r:Room,now:number){
 r.time=now
 r.study={marks:Object.fromEntries(r.players.map(p=>[p.id,{hand:p.hand.length}])),elapsed:0,peak:0,out:{},users:{},waits:{count:0,revived:0,ms:0,longest:0,turns:0,active:0,plays:0}}
 for(const p of r.players)if(!p.bot)r.study.users[p.id]={held:[],played:[]}
}
export function used(r:Room,p:Seat,...keys:Key[]){
 // A projected actor owns the team's cards. Only the person who chose the
 // action receives play credit, including an off-turn reaction.
 const id=individual(p).id
 const u=r.study?.users[id]
 if(!u||p.away)return
 const w=r.study?.out[id]
 if(p.dead&&w)w.plays++
 for(const k of keys)if(!u.played.includes(k))u.played.push(k)
}
// r.time is shifted on both pause and sleep. Only commit the active interval
// after a valid decision, never on a poll, queued request or failed move.
export function measure(r:Room,now:number){
 const s=r.study
 if(!s)return
 s.elapsed+=Math.max(0,now-r.time)
 if(r.attacked)s.peak=Math.max(s.peak,r.debt)
 for(const p of r.players){
  const owner=entityFor(r,p),row=s.marks?.[p.id]
  if(row)row.hand=Math.max(row.hand??0,owner.hand.length)
  if(s.riskyDraw===p.id&&(owner.dead||!r.queue.some(j=>j.type==='danger'&&j.who===owner.id))){
   if(!owner.dead)credit(r,p,'lucky')
   delete s.riskyDraw
  }
  const u=s.users[p.id]
  if(!u)continue
  if(!p.away)for(const c of owner.hand)if(!u.held.includes(c.k))u.held.push(c.k)
  if(!r.revive)continue
  const w=s.out[p.id]
  if(w&&(!owner.dead||r.phase==='end')){
   const a=s.waits,d=s.elapsed-w.ms
   a.count++;a.revived+=Number(!owner.dead)
   a.ms+=d;a.longest=Math.max(a.longest,d);a.turns+=r.turn-w.turn
   a.active+=Number(w.plays>0);a.plays+=w.plays
   delete s.out[p.id]
  }else if(!w&&owner.dead&&r.phase==='play'){
   s.out[p.id]={ms:s.elapsed,turn:owner.outTurn??r.turn,plays:0}
  }
 }
}
// A tied game has no winner. Keep historical and ordinary reports unchanged.
export function roundOutcome(r:Room,p:Seat){
 if(!r.teams||!r.winner)return
 const owner=entityFor(r,p)
 return {won:owner.id===r.winner,placement:owner.placement}
}
// No hand histories or identifiers from other people in a personal report.
export function report(r:Room,p:Seat):Review|undefined{
 const s=r.study,u=s?.users[p.id]
 if(!s||!u||r.phase!=='end')return
 return {...roundOutcome(r,p),curse:!!r.curse,size:r.players.length,people:Object.keys(s.users).length,revive:r.revive,quick:r.quick,
   turns:r.turn,ms:s.elapsed,peak:s.peak,waits:s.waits,held:u.held,played:u.played,pool:r.choices}
}
// Movement cues are public. Pass a face only when the table saw it.
export function cue(r:Room,from:string,to:string,kind:Cue['kind']='move',k?:Key){
 const a=r.cues??=[]
 // Capture the visible endpoints now. Later rotation must not move a cue.
 if(r.teams){from=displaySeat(r,from);to=displaySeat(r,to)}
 a.push({seq:(a.at(-1)?.seq||0)+1,from,to,kind,k})
 if(a.length>8)a.shift()
}
export function stackAttack(r:Room,to:string,n:number,k:Key,by=displaySeat(r,r.active)){
 if(!r.attacked)r.chain=[]
 // Older saved games may already owe turns.
 r.chain??=[{to:r.active,added:r.debt,remaining:r.debt}]
 r.chain.push({by,to,k,added:n,remaining:n})
 r.debt=(r.attacked?r.debt:0)+n;r.attacked=true
}
export function payTurn(r:Room){
 const first=r.chain?.find(link=>link.remaining>0)
 if(first)first.remaining--
 if(!r.attacked)delete r.chain
}
