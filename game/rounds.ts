import type {Room,Seat} from './engine.ts'
import {displaySeat,entityFor,individual} from './entities.ts'
import type {Cue,Key,Review,WaitStats} from './model.ts'

type Wait={ms:number;turn:number;plays:number}
type Usage={held:Key[];played:Key[]}
export type Study={
 elapsed:number;peak:number;out:Record<string,Wait>;users:Record<string,Usage>;waits:WaitStats
}
export function startStudy(r:Room,now:number){
 r.time=now
 r.study={elapsed:0,peak:0,out:{},users:{},waits:{count:0,revived:0,ms:0,longest:0,turns:0,active:0,plays:0}}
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
  const u=s.users[p.id]
  if(!u)continue
  const owner=entityFor(r,p)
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
