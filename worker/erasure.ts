import {apply,id} from '../game/engine.ts'
import {setTeamAvailability} from '../game/entities.ts'
import {connected,presence,serializeRoom,snapshot,type Row} from '../game/lifecycle.ts'

// The directory stores a one-way guest digest, never the browser key. Keep
// only the revocation after cleanup so an old tab cannot recreate a profile.
export function retired(sql:SqlStorage,guest:string){
 return sql.exec('SELECT 1 FROM retired_guests WHERE guest=?',guest).toArray().length>0
}

export function eraseAccount(storage:DurableObjectStorage,guest:string){
 const sql=storage.sql
 storage.transactionSync(()=>{
  sql.exec('INSERT OR IGNORE INTO retired_guests VALUES(?)',guest)
  sql.exec('INSERT OR IGNORE INTO pending_erasure SELECT guest,code FROM seats WHERE guest=?',guest)
  sql.exec('DELETE FROM seats WHERE guest=?',guest)
  sql.exec('DELETE FROM player_profiles WHERE guest=?',guest)
  sql.exec('DELETE FROM player_preferences WHERE guest=?',guest)
  sql.exec('DELETE FROM results WHERE guest=?',guest)
  sql.exec('DELETE FROM game_limits WHERE subject IN (?,?)','entry'+guest,'write'+guest)
 })
}

// Run on the same serialized queue as moves and alarms. A room can already
// have expired or been reused, so match only by the authenticated digest.
export function eraseSeat(storage:DurableObjectStorage,row:Row|undefined,guest:string,now:number){
 const sql=storage.sql
 storage.transactionSync(()=>{
  sql.exec('DELETE FROM results WHERE guest=?',guest)
  sql.exec('DELETE FROM room_dismissals WHERE guest=?',guest)
  if(!row)return
  const r=snapshot(row).room
  if(!r)throw Error('Room recovery pending')
  const member=r.players.find(p=>p.guest===guest)
  const invites=r.invites?.filter(p=>p.guest!==guest)
  if(!member&&invites?.length===r.invites?.length)return
  r.invites=invites
  const state=presence(row)
  if(member){
   const host=member.id===r.host
   const name=member.name
   let alias='Former player'
   for(let i=2;r.players.some(p=>p.name===alias);i++)alias='Former player '+i
   member.name=alias
   // Keep the shared turn, prompts, cards and team controller rules intact.
   apply(r,guest,{action:'forget'},now)
   delete state.seats[member.id]
   if(!r.players.some(p=>!p.bot&&!p.away&&!p.removed)){
    sql.exec('DELETE FROM rooms WHERE code=?',r.code)
    return
   }
   if(host){
    r.host=r.players.find(p=>connected(state,p,now))?.id||r.host
    delete state.absent
   }
   if(r.teams)setTeamAvailability(r,p=>p.bot||connected(state,p,now),r.pausedAt??now)
   // History contains rendered display names. Don't keep private messages
   // for the former seat, and scrub the name in both copies of the save.
   r.log=r.log.filter(note=>note.for!==member.id)
   if(r.earlierLog)r.earlierLog=r.earlierLog.filter(note=>note.for!==member.id)
   // A one-letter nickname must not rewrite letters inside ordinary words.
   if(name)for(const list of [r.log,r.earlierLog??[]])for(const note of list){
    const text=note.text
    note.text=text.replaceAll(name,(match,at:number)=>
     /[\p{L}\p{N}]/u.test((text[at-1]??'')+(text[at+match.length]??''))?match:alias)
   }
  }
  const data=serializeRoom(r)
  sql.exec('UPDATE rooms SET data=?,checkpoint=?,presence=?,stamp=?,version=version+1 WHERE code=?',
   data,data,JSON.stringify(state),id(),r.code)
 })
}
