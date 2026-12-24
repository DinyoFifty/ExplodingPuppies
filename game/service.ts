import type {RoomTrace} from './diagnostics.ts'
import type {GameDatabase} from './database.ts'
import {accessFor,displaySeat,entityFor,queuedFor,setTeamAvailability} from './entities.ts'
import {StateInvariantError,inventory,assertInventory,checkHandIds,boundEvents} from './integrity.ts'
import {digest} from './limits.ts'
import {decodeOptions,options} from './preferences.ts'
import {limitName,cleanName,validAvatar,validPlayerId,type ProfileFields} from './profile.ts'
import {createRoom,uniquePups,apply,tick,id,Invalid,check,checkRoomEnabled,shiftClocks} from './engine.ts'
import {report,roundOutcome} from './rounds.ts'
import {capacity,cards,tags,idleCapMs,validRoomCode,type TeamUpdate,type Item,type Key,type Rating,type Review,type Recent} from './model.ts'
import {readCommand,Oversize} from './protocol.ts'
import {connected,expiresAt,ownsLease,playerView,presence,quarantine,serializeRoom,sleeping,snapshot,touch,transition,updateHost,type Row} from './lifecycle.ts'
const send=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
type Entry={match:string;review:string;finished:number;feedback:string|null;votes:string}
function stored(raw:string){
 try{return JSON.parse(raw)}catch{return}
}
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
const card=(k:unknown):k is Key=>typeof k==='string'&&Object.hasOwn(cards,k)
// Keep optional results out of older reports and never echo unchecked JSON.
function resultFields(size:number,won:unknown,placement:unknown){
 if(typeof won!=='boolean')return
 if(typeof placement==='number'&&count(placement)&&placement>0&&placement<=size&&(placement===1)===won)
  return {won,placement}
 return {won}
}
function readReview(raw:string):Review|undefined{
 const data=stored(raw)
 if(!data||typeof data!=='object'||data.summaryOnly||
   'schemaVersion' in data&&data.schemaVersion!==0&&data.schemaVersion!==1)return
 const {size,people,revive,quick,curse,ms,turns,peak,waits,held,played,pool}=data
 if(![size,people,ms,turns,peak].every(count)||size<2||size>capacity()||people<1||people>size||
    typeof revive!=='boolean'||typeof quick!=='boolean'||curse!=null&&typeof curse!=='boolean'||
    ![held,played,pool].every(items=>Array.isArray(items)&&items.every(card))||!waits)return
 const {count:n,revived,ms:waitMs,longest,turns:waitTurns,active,plays}=waits
 if(![n,revived,waitMs,longest,waitTurns,active,plays].every(count)||revived>n||active>n)return
 return {size,people,revive,quick,curse,ms,turns,peak,held,played,pool,...resultFields(size,data.won,data.placement),
  waits:{count:n,revived,ms:waitMs,longest,turns:waitTurns,active,plays}}
}
function readRating(raw:string|null,pool:Key[]):Rating|undefined{
 const value=raw&&stored(raw)
 if(value&&card(value.card)&&pool.includes(value.card)&&typeof value.tag==='string'&&Object.hasOwn(tags,value.tag))
  return {card:value.card,tag:value.tag}
}
// SQLite can reorder WHERE clauses. Keep every JSON filter inside CASE so a
// truncated row never reaches json_extract, even when it sorts before good rows.
const validSummary=`
 (json_type(review,'$.schemaVersion') IS NULL OR json_extract(review,'$.schemaVersion') IN (0,1))
 AND json_type(review,'$.size')='integer' AND json_extract(review,'$.size') BETWEEN 2 AND ${capacity()}
 AND json_type(review,'$.people')='integer' AND json_extract(review,'$.people') BETWEEN 1 AND json_extract(review,'$.size')
 AND json_type(review,'$.revive') IN ('true','false')`
async function recent(db:GameDatabase,guest:string,solo:boolean,match?:string){
 // Never return anyone else's hand usage, guest ID or individual results.
 // A solo practice streak shouldn't displace the last 30 games with friends.
 const rows=await db.prepare(`SELECT r.match,r.finished,r.review,r.feedback,
   (SELECT json_group_array(v.feedback) FROM results v WHERE v.match=r.match AND v.feedback IS NOT NULL) AS votes
   FROM results r WHERE r.guest=? AND r.finished IS NOT NULL
   AND CASE WHEN json_valid(review) THEN ${validSummary}
    AND NOT coalesce(json_extract(review,'$.summaryOnly'),0)
    AND ${match?'r.match=?':"(json_extract(review,'$.people')=1)=?"} END
   ORDER BY r.finished DESC,r.match DESC LIMIT 30`)
   .bind(guest,match||Number(solo)).all<Entry>()
 const result:Recent[]=[]
 for(const {match,review,finished,feedback,votes} of rows.results){
  const details=readReview(review)
  if(!details||!count(finished))continue
  const all=stored(votes),ratings:Rating[]=[]
  if(Array.isArray(all))for(const raw of all){
   const rating=typeof raw==='string'&&readRating(raw,details.pool)
   if(rating)ratings.push(rating)
  }
  result.push({...details,match,finished,mine:readRating(feedback,details.pool),ratings})
 }
 return result
}
export type Input=Awaited<ReturnType<typeof readCommand>>
// A synced reader already has the physical IDs in this exact hand version.
export function layoutSlots(hand:Item[],layout:string[]){
 const slots=new Map(hand.map((c,i)=>[c.id,i]))
 return layout.map(id=>slots.get(id)!)
}
export type RoomSync={
 // A cold Worker has no history and simply returns a fresh snapshot.
 privateTail?:{base:number;version:number;latest:Map<string,number>}
 publish:(update:TeamUpdate,readers:Map<string,{tab:string;epoch:number}>)=>void
}
export function identity(c:Input){
 // Older tabs use token. Both spellings address the same existing stats and seats.
 const player=c.playerId??c.token
 check(validPlayerId(player)&&(!c.token||c.token===player),'Missing guest key.')
 return digest(player)
}
export async function readPreferences(db:GameDatabase,guest:string){
 const row=await db.prepare('SELECT settings FROM player_preferences WHERE guest=?').bind(guest).first<{settings:string}>()
 // Distinguish a missing preference record from a damaged or unsupported one.
 return row?decodeOptions(row.settings):null
}

// The Worker validates identity and admission before routing. A room may
// create only its own assigned code, even if another room already exists.
export async function dispatch(db:GameDatabase,c:Input,guest:string,now:number,assignedCode?:string,sync?:RoomSync,trace?:RoomTrace){
 try{
  const playerId=c.playerId??c.token
  if(c.action==='getPreferences'){
   const settings=await readPreferences(db,guest)
   if(settings===undefined)return send({error:'Unsupported saved preferences.'},422)
   return send(settings?{playerId,settings}:null)
  }
  if(c.action==='savePreferences'){
   check(c.settings,'Missing preferences.')
   const settings=options(c.settings)
   await db.prepare(`INSERT INTO player_preferences(guest,settings) VALUES(?,?)
    ON CONFLICT(guest) DO UPDATE SET settings=excluded.settings`).bind(guest,JSON.stringify({...settings,schemaVersion:1})).run()
   return send({playerId,settings})
  }
  if(c.action==='profile'){
   const profile=await db.prepare('SELECT nickname,avatar_id AS avatarId FROM player_profiles WHERE guest=?')
    .bind(guest).first<ProfileFields>()
   return send(profile?{playerId,...profile}:null)
  }
  if(c.action==='saveProfile'){
   const nickname=cleanName(c.nickname)
   check(typeof c.nickname==='string'&&nickname===limitName(nickname)&&validAvatar(c.avatarId),'Choose a valid nickname and pup.')
   await db.prepare(`INSERT INTO player_profiles(guest,nickname,avatar_id) VALUES(?,?,?)
    ON CONFLICT(guest) DO UPDATE SET nickname=excluded.nickname,avatar_id=excluded.avatar_id`)
    .bind(guest,nickname,c.avatarId).run()
   return send({playerId,nickname,avatarId:c.avatarId})
  }
  if(c.action==='report'){
   check(typeof c.match==='string'&&c.match.length===36,'Choose a completed game.')
   const [game]=await recent(db,guest,false,c.match)
   check(game,'Choose a game you played.')
   return send(game)
  }
  if(c.action==='rate'){
   check(typeof c.match==='string'&&c.match.length===36,'Choose a completed game.')
   const row=await db.prepare('SELECT review FROM results WHERE guest=? AND match=?').bind(guest,c.match).first<{review:string|null}>()
   check(row?.review,'Choose a game you played.')
   const summary=readReview(row.review),vote=c.rating
   check(summary&&(vote===null||vote&&typeof vote.tag==='string'&&Object.hasOwn(tags,vote.tag)&&summary.pool.includes(vote.card)),'Choose a card and a reason from this game.')
   const raw=vote?JSON.stringify({card:vote.card,tag:vote.tag}):null
   await db.prepare('UPDATE results SET feedback=? WHERE guest=? AND match=?').bind(raw,guest,c.match).run()
  }
  if(c.action==='stats'||c.action==='rate'){
   const lifetimeStats=await db.prepare('SELECT COUNT(*) games, COALESCE(SUM(win),0) wins, COALESCE(SUM(draws),0) draws, COALESCE(SUM(score),0) saves, COALESCE(SUM(tricks),0) tricks, COALESCE(SUM(blasts),0) deaths FROM results WHERE guest=?').bind(guest).first()
   // Keep detailed reports bounded. The dropdown and progress use the full
   // per-guest index, independent of how many newer games were played.
   const [friends,solo,history]=await Promise.all([recent(db,guest,false),recent(db,guest,true),
    db.prepare(`SELECT match,finished,json_extract(review,'$.people') AS people,
     json_type(review,'$.won') AS outcome,json_extract(review,'$.placement') AS placement,
     json_extract(review,'$.size') AS size,json_extract(review,'$.summaryOnly') AS summaryOnly,json_extract(review,'$.revive') AS revive
     FROM results WHERE guest=? AND finished>=0 AND CASE WHEN json_valid(review) THEN ${validSummary} END
     ORDER BY finished DESC,match DESC`).bind(guest).all<{revive:number;size:number;outcome:string|null;placement:unknown}>()])
   return send({...lifetimeStats,history:history.results.map(({outcome,placement,...g})=>({...g,revive:!!g.revive,
     ...resultFields(g.size,outcome==='true'?true:outcome==='false'?false:undefined,placement)})),
     recent:[...friends,...solo].sort((a,b)=>b.finished-a.finished)})
  }
  if(c.action==='create'){
   check(assignedCode&&!c.code,'Choose Create room from the home screen.')
   const r=createRoom(assignedCode,guest,c,now),state=presence()
   touch(r,state,r.players[0],c,now)
   const json=serializeRoom(r)
   const result=await db.prepare(`INSERT OR IGNORE INTO rooms(code,stamp,data,checkpoint,touched,expires_at,presence)
     VALUES(?,?,?,?,?,?,?)`).bind(r.code,id(),json,json,now,expiresAt(r.phase,now),JSON.stringify(state)).run()
   if(!result.meta.changes)return send({error:'Room code in use.'},409)
   trace?.commit(r,guest)
   return send(playerView(r,guest,state,now,1,true))
  }
  check(c.code&&validRoomCode(c.code),'Enter a valid 7-character room code.')
  const broken=()=>send({error:'This save is damaged. Choose another room or create a new one.'},422)
  const stale=()=>{
   if(trace)trace.reason='lease'
   return send({error:'Another tab controls this seat.',superseded:true},409)
  }
  for(let i=0;i<10;i++){
   const row=await db.prepare('SELECT * FROM rooms WHERE code=?').bind(c.code).first<Row>()
   if(!row)return send({error:'Room not found or expired. Check the code or choose Create room.'},404)
   const {room:r,recovered}=snapshot(row)
   const deadline=r?expiresAt(r.phase,row.touched):row.expires_at??row.touched+idleCapMs
   if(now>=deadline){
    const gone=await db.prepare('DELETE FROM rooms WHERE code=? AND stamp=? AND touched=?')
     .bind(c.code,row.stamp,row.touched).run()
    if(!gone.meta.changes)continue
    transition('delete',now)
    return send({error:'This room expired.'},404)
   }
   if(row.quarantined)return broken()
   if(!r){
    if(await quarantine(db,row,now))return broken()
    continue
   }
   // A disabled ruleset is a valid save. Do not roll it back, advance a
   // timer, issue a lease or serve a partial view through a fast path.
   checkRoomEnabled(r)
   const state=presence(row)
   if(recovered){
    const result=await db.prepare('UPDATE rooms SET data=checkpoint,version=version+1,stamp=? WHERE code=? AND stamp=?')
     .bind(id(),r.code,row.stamp).run()
    if(result.meta.changes){transition('recover',now);trace?.flag('recover')}
    continue
   }
   trace?.begin(r,guest)
   const member=r.players.find(q=>!q.bot&&q.guest===guest)
   const peer=member&&state.seats[member.id]
   // A temporarily covered seat retains its owner. Explicit leave replaces
   // the guest, drops presence and records a dismissal, so it cannot match.
   const claiming=c.action==='rejoin'||c.action==='join'
   const covered=!!(claiming&&member?.away&&!member.removed&&c.tabId&&c.resumeToken&&c.resumeToken===peer?.resumeToken)
   if(c.action==='pups')return send({taken:r.players.filter(q=>q!==member).map(q=>q.dog),playing:r.phase==='play',
    seated:!!member&&!member.removed&&!member.away,palette:r.palette})
   const waking=sleeping(state,row.touched,now)
   if(c.action==='spectate'){
    check(r.phase!=='lobby','This room is still in the lobby.')
    return send({...playerView(r,null,state,now,row.version),sleeping:waking})
   }
   const leaving=c.action==='forget'||c.action==='leave'
   if(c.action==='rejoin'||leaving||c.action==='join'&&member?.away){
    const dismissed=member?.removed||member?.away&&!covered||r.invites?.some(p=>p.guest===guest)||
     await db.prepare('SELECT 1 FROM room_dismissals WHERE code=? AND guest=?').bind(r.code,guest).first()
    if(dismissed)return leaving?send({left:true}):send({error:'You left this room.'},410)
   }
   if(c.action!=='join'&&(!member||member.away&&!covered||member.removed))return send({error:'This browser has no active seat in this room.'},403)
   if(member&&(!ownsLease(peer,c)||!peer&&r.leaseCounter&&!c.tabId))return stale()
   let repeatClaim=false
   if(claiming){
    // An invite or display name never identifies a seat. Authenticate before
    // touching clocks or grace, and repeat these checks on every CAS retry.
    // A protocol 1 rollback can preserve the original guest and lease but
    // omit the new field. Only re-enroll that exact surviving lease.
    const matches=peer?.resumeToken?c.resumeToken===peer.resumeToken:
     r.phase==='end'||peer&&c.resumeEpoch===peer.epoch
    if(c.resumeToken&&(!member||!matches))
     return send({error:'This saved seat is no longer valid. Use the original browser or watch the game.'},403)
    if(peer?.resumeToken&&peer.tab!==c.tabId){
     if(!c.reclaim&&!c.resumeToken)return send({error:'Update the game to resume your seat.',reload:true},409)
     if(!c.resumeToken)return send({error:'Reopen this game in the browser that saved your seat.'},403)
     if(c.resumeEpoch!==peer.epoch)return stale()
    }
    // An acknowledgement can disappear during a handoff. A duplicate from
    // the winning tab gets its full snapshot without another write or turn.
    repeatClaim=!!(member&&peer?.resumeToken&&peer.tab===c.tabId&&peer.seq===(c.visibilitySeq??0)&&
       !waking&&connected(state,member,now))
    if(member&&covered){member.away=false;r.step++}
   }
   if(member&&peer&&peer.tab===c.tabId&&(c.visibilitySeq??0)<peer.seq){
    if(trace)trace.reason='ignored'
    return send({ignored:true,outcome:'ignored',actionSeq:c.actionSeq})
   }
   // A monotonically increasing action number belongs to one seat lease.
   // Check after ownership, on every CAS retry, before timers or side effects.
   const numbered=c.actionSeq!=null
   const decision=['play','draw','choose','blind','bark'].includes(c.action)
   const mutating=!claiming&&!['view','disconnect','forget'].includes(c.action)
   if(member&&peer?.tab&&(decision||peer.ordered&&mutating||r.teams&&['shuffleNow','feedNow','alterNow','cancelNow','cancelShuffle','arrange','preview'].includes(c.action))){
    check(numbered,'Missing action number.')
   }
   if(numbered){
    check(member&&peer?.tab&&c.leaseEpoch===peer.epoch&&c.tabId===peer.tab,'Missing action lease.')
    check(mutating,'Unexpected action number.')
    if(c.actionSeq! <= (peer.actionSeq??0)){
     const outcome=c.actionSeq===peer.actionSeq?'duplicate':'stale'
     if(trace)trace.reason=outcome
     return send({...playerView(r,guest,state,now,row.version),duplicate:true,actionSeq:c.actionSeq,outcome})
    }
   }
   const conflict=()=>{
    if(trace)trace.reason='conflict'
    return send({...playerView(r,guest,state,now,row.version),conflict:true,outcome:'conflict',actionSeq:c.actionSeq})
   }
   const setup=mutating&&(r.phase==='lobby'||c.action==='lobby')&&!['leave','save','preferences'].includes(c.action)
   if(setup&&member?.id===r.host&&(numbered||c.step!==undefined)&&c.step!==r.step){
    check(numbered,'The table changed. Try again.')
    return conflict()
   }
   if(decision&&c.match!==undefined&&c.match!==r.match)return conflict()
   // Ordered tabs bind decisions to the round and the exact window they saw.
   // A different player's Pass advances the step but leaves the window open.
   if(decision&&peer?.ordered){
    check(c.match!==undefined,'Missing round.')
    const job=r.queue[0]
    if(c.action==='choose'&&job?.until!=null&&['block','watch','claim'].includes(job.type)&&
       (c.window!==job.until||c.windowId!==job.windowId))return conflict()
    if(c.step===undefined||c.step>r.step||c.windowId!==undefined&&job?.windowId!==c.windowId)return conflict()
    if(c.step!==r.step&&!(c.action==='choose'&&c.window!==undefined&&c.window===job?.until&&
       c.step>=(job.windowId??0)&&['block','watch','claim'].includes(job.type)))return conflict()
   }
   const disconnect=c.action==='disconnect'
   if(disconnect&&(!peer||peer.hidden))return send({disconnected:true})
   const owner=member&&entityFor(r,member)
   const preview=c.action==='preview'
   const editing=owner&&'members' in owner&&(preview||c.action==='arrange')?owner:undefined
   const revision=()=>preview?r.queue[0]?.draft?.revision??0:editing?.layoutVersion
   const priorRevision=editing&&revision()
   const submitted=preview?c.revision:c.layoutVersion
   // Revalidate after every failed CAS. Only the decision owner may compare
   // preview revisions. A conflict returns that caller's own authoritative view.
   const staleConfirmation=c.action==='choose'&&c.revision!==undefined&&owner&&'members' in owner&&
    r.queue[0]?.who===owner.id&&accessFor(r,guest)?.controls&&c.revision!==(r.queue[0].draft?.revision??0)
   if(staleConfirmation||editing&&c.match!==undefined&&submitted!==undefined&&(!preview||c.step!==undefined)&&
     (c.match!==r.match||preview&&c.step!==r.step||submitted!==priorRevision&&
      (!preview||r.queue[0]?.who===editing.id&&accessFor(r,guest)?.controls))){
    return conflict()
   }
   const priorStep=r.step,priorSpeed=r.botTier
   const wasConnected=editing&&member&&connected(state,member,now)
   const freeze=waking&&r.phase==='play'&&r.pausedAt==null&&!disconnect
   // Adjust existing clocks before assigning a fresh bot response time.
   if(freeze)shiftClocks(r,now-(state.sleep??row.touched))
   // Include the authenticated caller before touch. Recheck after a possible
   // merger, pause or leave. Resume shifts the frozen bot clock exactly once.
   const refreshTeams=(beforeTouch:boolean)=>!!r.teams&&setTeamAvailability(r,p=>
    beforeTouch&&p===member?!disconnect&&!leaving:p.bot||connected(state,p,now),r.pausedAt??now)
   const deciding=()=>r.queue[0]?.controller??displaySeat(r,r.queue[0]?.who??r.active)
   const previousController=r.teams&&deciding()
   const handoff=refreshTeams(true)
   const controllerChanged=handoff&&previousController!==deciding()
   if(repeatClaim&&!handoff)return send(playerView(r,guest,state,now,row.version,true))
   const legacy=owner?.hand.some(card=>!card.id)
   const repaired=uniquePups(r)
   if(repaired)r.step++
   const before=r.phase,previousHost=r.host
   const previousAbsence=state.absent
   const startSleep=state.sleep
   // A late hide must not move an already inferred sleep anchor forward.
   if(waking&&disconnect)state.sleep??=row.touched
   if(freeze)delete state.sleep
   const heartbeat=r.queue[0]?.until!=null?1000:2500
   const pending=r.queue[0]
   const autoPass=owner&&pending?.auto?.[owner.id]
   const inTime=c.action==='choose'&&pending?.until&&now<Math.min(pending.until,autoPass??Infinity)
   // A confirmed NOW card gets the gap before the next bot move, even
   // if the bot became due in transit. apply validates the exact held card.
   // New deals are compared with the original supply at serialization.
   // For older saves the last valid snapshot is the only known baseline.
   const expected=before==='play'&&!r.supply?inventory(r):undefined
   // A request that first reveals a lost connection cannot inherit permission
   // to decide for the team. Return the new snapshot before accepting a move.
   const staleMove=controllerChanged&&(decision||preview)&&deciding()===member?.id&&
    !(c.action==='choose'&&['block','watch','claim'].includes(r.queue[0]?.type))
   const advanced=staleMove||!controllerChanged&&(c.action==='view'||decision)&&!waking&&!inTime&&tick(r,now,trace)
   if(trace&&!advanced&&trace.advance){
    trace.advance=''
    trace.actor=r.players.findIndex(p=>p.guest===guest)+1
   }
   // Only a player's public move should wake ordinary readers. Isolate
   // apply from polls that advance bots, presence changes and private edits.
   const commandStep=r.step
   if(!advanced&&!disconnect&&c.action!=='view')apply(r,guest,c,now)
   const publicMove=r.step!==commandStep||r.botTier!==priorSpeed
   const seat=r.players.find(q=>q.guest===guest)
   if(seat){
    touch(r,state,seat,c,now)
    if(numbered)state.seats[seat.id].actionSeq=c.actionSeq
   }
   for(const key of Object.keys(state.seats))if(!r.players.some(p=>!p.bot&&p.id===key))delete state.seats[key]
   if(r.phase==='end')for(const peer of Object.values(state.seats))delete peer.resumeToken
   if(leaving&&member?.id===previousHost){
    const next=r.players.find(q=>connected(state,q,now))
    if(next)r.host=next.id
    delete state.absent
   }
   const reassigned=refreshTeams(false)||handoff
   const transferred=updateHost(r,state,now,waking)
   if(reassigned||transferred||freeze||legacy)r.step++
   const enrolling=c.action==='view'&&c.reclaim&&!peer?.resumeToken&&r.phase!=='end'
   if(c.action==='view'&&!enrolling&&!advanced&&!waking&&!legacy&&!repaired&&!transferred&&!reassigned&&
      peer&&!peer.hidden&&peer.seq===(c.visibilitySeq??0)&&now-peer.at<heartbeat&&
      state.absent===previousAbsence){
    const queued=queuedFor(r,member!)?.cardId
    const tail=sync?.privateTail
    const unrelated=tail?.version===row.version&&c.version!=null&&c.version<row.version&&
     c.version>=(tail.latest.get(owner!.id)??tail.base)
    return send((c.version==null&&!r.teams||c.version===row.version||unrelated)&&c.step===r.step&&
     (c.botTier??0)===(r.botTier??0)&&c.queuedShuffle===queued?
     {same:true,now,version:unrelated?c.version:row.version,leaseEpoch:peer.epoch}:playerView(r,guest,state,now,row.version))
   }
   if(leaving&&!r.players.some(p=>!p.bot&&!p.away&&!p.removed)){
    const deleted=await db.prepare('DELETE FROM rooms WHERE code=? AND stamp=?').bind(r.code,row.stamp).run()
    if(deleted.meta.changes){transition('delete',now);return send({left:true})}
    continue
   }
   // Assign private IDs once per stay in a hand, including old saved games.
   // Cards transferred to another player are new hand items.
   checkHandIds(r,true)
   boundEvents(r)
   if(expected)assertInventory(r,expected)
   const stamp=id()
   const at=Math.max(now,row.touched)
   const privateOnly=editing&&wasConnected&&r.step===priorStep&&state.absent===previousAbsence
   const changed=editing&&priorRevision!==revision()
   const heartbeatOnly=(c.action==='view'||disconnect||privateOnly&&!changed)&&!advanced&&!freeze&&!repaired&&!legacy&&!transferred&&!reassigned&&row.checkpoint!=null
   const data=heartbeatOnly?'':serializeRoom(r)
   const writes=[heartbeatOnly?
    db.prepare('UPDATE rooms SET version=version+1,stamp=?,touched=?,expires_at=?,presence=? WHERE code=? AND stamp=?')
     .bind(stamp,at,expiresAt(r.phase,at),JSON.stringify(state),r.code,row.stamp):
    db.prepare('UPDATE rooms SET data=?,checkpoint=?,version=version+1,stamp=?,touched=?,expires_at=?,presence=? WHERE code=? AND stamp=?')
     .bind(data,data,stamp,at,expiresAt(r.phase,at),JSON.stringify(state),r.code,row.stamp)]
   // A stale leave/join must never win a race against a newer room version.
   // The tombstone and the seat change commit together, or neither does.
   if(leaving)writes.push(db.prepare(`INSERT OR IGNORE INTO room_dismissals(code,guest)
     SELECT code,? FROM rooms WHERE code=? AND stamp=?`).bind(guest,r.code,stamp))
   if(c.action==='join')writes.push(db.prepare(`DELETE FROM room_dismissals WHERE guest=? AND code=?
     AND EXISTS (SELECT 1 FROM rooms WHERE code=? AND stamp=?)`).bind(guest,r.code,r.code,stamp))
   if(before==='play'&&r.phase==='end'){
    // A losing concurrent request cannot record results for its own alternative outcome.
    for(const p of r.players.filter(q=>!q.bot)){
     const review=report(r,p)??{...roundOutcome(r,p),summaryOnly:true,size:r.players.length,
      people:r.players.filter(q=>!q.bot).length,revive:r.revive}
     writes.push(db.prepare('INSERT OR IGNORE INTO results(guest,match,win,score,draws,blasts,tricks,review,finished) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rooms WHERE code=? AND stamp=?)')
      .bind(p.guest,r.match,Number(review.won??r.winner===p.id),p.saves,p.draws,p.deaths,p.played,JSON.stringify({...review,schemaVersion:1}),now,r.code,stamp))
    }
   }
   const [out]=await db.batch(writes)
   if(!out.meta.changes){
    if(trace)trace.retries++
    // On a busy table, stagger retries so competing seats do not all
    // read the next stamp together. Revalidate the lease on every retry.
    if(i>0)await new Promise(resolve=>setTimeout(resolve,Math.random()*8*i))
    continue
   }
   if(trace){
    trace.commit(r,guest)
    if(staleMove)trace.advance='controller'
    if(reassigned)trace.flag('controller')
    if(transferred)trace.flag('transfer')
    if(disconnect||leaving||waking&&startSleep==null)trace.flag('disconnect')
    if(startSleep==null&&state.sleep!=null||c.action==='pause'||waking&&startSleep==null)trace.flag('pause')
    if(waking&&!disconnect&&state.sleep==null||c.action==='resume')trace.flag('wake')
   }
   // Send only committed changes. Ordinary moves invalidate the snapshot.
   // Shared-hand edits stay inside the current team's live seat leases.
   if(sync&&(r.teams||publicMove||transferred)){
    const update:TeamUpdate={match:r.match,step:r.step,base:row.version,version:row.version+1}
    if(privateOnly){
     const tail=sync.privateTail?.version===row.version?sync.privateTail:
      {base:row.version,version:row.version,latest:new Map<string,number>()}
     tail.version=update.version
     if(changed)tail.latest.set(editing.id,update.version)
     sync.privateTail=tail
     if(preview)update.draft=r.queue[0]?.draft
     else {update.layoutSlots=layoutSlots(editing.hand,editing.layout);update.layoutVersion=editing.layoutVersion}
    }else delete sync.privateTail
    if(changed||priorStep!==r.step||priorSpeed!==r.botTier){
     const readers=new Map<string,{tab:string;epoch:number}>()
     for(const p of r.players){
      if(p.guest===guest||!connected(state,p,now)||privateOnly&&!editing.members.includes(p.id))continue
      const {tab,epoch}=state.seats[p.id]
      if(tab)readers.set(p.guest,{tab,epoch})
     }
     if(readers.size)sync.publish(update,readers)
    }
   }
   if(disconnect||leaving)transition('disconnect',now)
   if(startSleep==null&&state.sleep!=null||c.action==='pause')transition('pause',now)
   if(waking&&!disconnect&&state.sleep==null){
    if(startSleep==null){
     transition('disconnect',row.touched)
     transition('pause',row.touched)
    }
    transition('wake',now)
   }
   if(transferred)transition('host',now)
   if(disconnect)return send({disconnected:true,sleeping:state.sleep!=null})
   const receipt=numbered?{actionSeq:c.actionSeq,outcome:advanced?'advanced':'applied'}:{}
   if(leaving||c.action==='save')return send({left:true,...receipt})
   const result=playerView(r,guest,state,now,row.version+1,claiming||enrolling)
   // A timeout or controller transfer can consume a sequence without applying the tap.
   if(advanced&&c.action!=='view')return send({...result,...receipt,conflict:true,outcome:'advanced'})
   return send({...result,...receipt})
  }
  return send({error:'The table changed. Try again.'},409)
 }catch(e){
  if(trace&&e instanceof StateInvariantError)trace.reason='invariant'
  if(trace&&e instanceof Invalid){
   if(e.message==='Wait for your turn.')trace.reason='turn'
   else if(e.message==='Finish the current action first.')trace.reason='pending'
   else if(e.message==='That reaction window closed.')trace.reason='window'
   else if(e.message==='Another teammate controls this action.')trace.reason='controller'
  }
  return failure(e)
 }
}
export function failure(e:unknown){
  if(e instanceof Oversize)return send({error:e.message},413)
  if(e instanceof Invalid||e instanceof SyntaxError)return send({error:e instanceof Invalid?e.message:'Invalid request.'},400)
  if(e instanceof Error&&/SQLITE_BUSY|database is locked|overloaded/i.test(e.message))return send({error:'Room busy. Reconnecting…'},503)
  // The Worker reports a bounded failure category. Exception fields are private.
  return send({error:'Could not update the table. Try again.'},500)
}
