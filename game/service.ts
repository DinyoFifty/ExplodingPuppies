import {createRoom,roomCode,uniquePups,view,apply,tick,id,Invalid,check,shiftClocks,type Room} from './engine.ts'
import {report} from './rounds.ts'
import {saveDays,soloGraceMs,tags,type Review,type Recent,type Command,type SavedRoom} from './model.ts'
const lifetime=saveDays*86400000
// A closed tab cannot reliably send a final request. Renew on active polls,
// then collect abandoned bot tables on the next list, create or room request.
// Explicit saves and paused games keep the normal 30-day lifetime.
const expired=`(touched<=? OR (touched<=? AND json_extract(data,'$.pausedAt') IS NULL
 AND NOT coalesce(json_extract(data,'$.saved'),0)
 AND json_array_length(data,'$.players')>1
 AND (SELECT count(*) FROM json_each(data,'$.players') AS seat
      WHERE NOT json_extract(seat.value,'$.bot') AND NOT json_extract(seat.value,'$.away'))<=1))`
const sweep=(db:D1Database,now:number)=>db.prepare('DELETE FROM rooms WHERE '+expired).bind(now-lifetime,now-soloGraceMs)
const send=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
type Entry={match:string;review:string;finished:number;feedback:string|null;votes:string}
async function recent(db:D1Database,guest:string,solo:boolean,match?:string){
 // Never return anyone else's hand usage, guest ID or individual results.
 // A solo practice streak shouldn't displace the last 30 games with friends.
 const rows=await db.prepare(`SELECT r.match,r.finished,r.review,r.feedback,
   (SELECT json_group_array(v.feedback) FROM results v WHERE v.match=r.match AND v.feedback IS NOT NULL) AS votes
   FROM results r WHERE r.guest=? AND r.finished IS NOT NULL
   AND r.review IS NOT NULL AND NOT coalesce(json_extract(r.review,'$.summaryOnly'),0) AND ${match?'r.match=?':"(json_extract(r.review,'$.people')=1)=?"}
   ORDER BY r.finished DESC,r.match DESC LIMIT 30`)
   .bind(guest,match||Number(solo)).all<Entry>()
 return rows.results.map(({match,review,finished,feedback,votes}):Recent=>({
   ...JSON.parse(review),match,finished,mine:feedback?JSON.parse(feedback):undefined,
   ratings:JSON.parse(votes).map((s:string)=>JSON.parse(s))
 }))
}
export async function handle(request:Request,db:D1Database){
 try{
  check(request.headers.get('content-type')?.startsWith('application/json'),'JSON required.')
  const text=await request.text()
  check(text.length<10000,'Invalid request.')
  const c=JSON.parse(text) as Command&{token:string}
  check(c&&typeof c.token==='string'&&/^[a-f0-9-]{36}$/.test(c.token),'Missing guest key.')
  // Only an entire hand of private card IDs can exceed a normal command.
  check(text.length<1500||c.action==='arrange','Invalid request.')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(c.token))
  const guest=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
  const now=Date.now()
  if(c.action==='saved'){
   // A room code or matching nickname is never proof of seat ownership.
   // List metadata only, without running the game clock or waking bots.
   await sweep(db,now).run()
   const found=await db.prepare(`SELECT rooms.code AS code,
     json_extract(data,'$.phase') AS phase, json_extract(data,'$.turn') AS turn,
     json_extract(data,'$.round') AS round, json_extract(data,'$.pausedAt') AS pausedAt,
     json_array_length(data,'$.players') AS total, json_extract(p.value,'$.name') AS name,
     json_extract(p.value,'$.dog') AS dog
    FROM rooms JOIN json_each(rooms.data,'$.players') AS p
    WHERE touched>? AND instr(data,?)>0 AND json_extract(p.value,'$.guest')=?
     AND NOT coalesce(json_extract(p.value,'$.removed'),0)
     AND (json_extract(data,'$.phase')='play' OR NOT json_extract(p.value,'$.away'))
    ORDER BY touched DESC`).bind(now-lifetime,guest,guest).all<SavedRoom>()
   const invites=await db.prepare(`SELECT rooms.code AS code, 'lobby' AS phase,
      json_array_length(data,'$.players') AS total, json_extract(p.value,'$.name') AS name,
      json_extract(p.value,'$.dog') AS dog
     FROM rooms JOIN json_each(rooms.data,'$.invites') AS p
     WHERE json_extract(data,'$.phase')='lobby' AND json_extract(p.value,'$.guest')=?
     ORDER BY touched DESC`).bind(guest).all<SavedRoom>()
   return send({rooms:found.results,invites:invites.results.map(s=>({...s,invite:true}))})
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
   const summary:Review=JSON.parse(row.review),vote=c.rating
   check(summary.pool&&(vote===null||vote&&typeof vote.tag==='string'&&Object.hasOwn(tags,vote.tag)&&summary.pool.includes(vote.card)),'Choose a card and a reason from this game.')
   const raw=vote?JSON.stringify({card:vote.card,tag:vote.tag}):null
   await db.prepare('UPDATE results SET feedback=? WHERE guest=? AND match=?').bind(raw,guest,c.match).run()
  }
  if(c.action==='stats'||c.action==='rate'){
   const lifetimeStats=await db.prepare('SELECT COUNT(*) games, COALESCE(SUM(win),0) wins, COALESCE(SUM(draws),0) draws, COALESCE(SUM(score),0) saves, COALESCE(SUM(tricks),0) tricks, COALESCE(SUM(blasts),0) deaths FROM results WHERE guest=?').bind(guest).first()
   // Keep detailed reports bounded. The dropdown and progress use the full
   // per-guest index, independent of how many newer games were played.
   const [friends,solo,history]=await Promise.all([recent(db,guest,false),recent(db,guest,true),
    db.prepare(`SELECT match,finished,json_extract(review,'$.people') AS people,
     json_extract(review,'$.size') AS size,json_extract(review,'$.summaryOnly') AS summaryOnly,json_extract(review,'$.revive') AS revive
     FROM results WHERE guest=? AND finished IS NOT NULL AND review IS NOT NULL
     ORDER BY finished DESC,match DESC`).bind(guest).all<{revive:number}>()])
   return send({...lifetimeStats,history:history.results.map(g=>({...g,revive:!!g.revive})),
     recent:[...friends,...solo].sort((a,b)=>b.finished-a.finished)})
  }
  if(c.action==='create'){
   for(let n=0;n<4;n++){
    const r=createRoom(roomCode(),guest,c,now)
    const result=await db.batch([sweep(db,now),
     db.prepare('INSERT OR IGNORE INTO rooms(code,stamp,data,touched) VALUES(?,?,?,?)').bind(r.code,id(),JSON.stringify(r),now)])
    if(result[1].meta.changes)return send(view(r,guest,now))
   }
   throw new Invalid('Try creating the room again.')
  }
  check(typeof c.code==='string'&&/^[A-HJ-NP-Z2-9]{7}$/.test(c.code),'Enter a valid 7-character room code.')
  for(let i=0;i<4;i++){
   const row=await db.prepare('SELECT data, stamp, touched FROM rooms WHERE code=? AND touched>?').bind(c.code,now-lifetime).first<{data:string;stamp:string;touched:number}>()
   if(!row)return send({error:'Room not found. Check the code. Rooms expire after '+saveDays+' days of inactivity.'},404)
   const r:Room=JSON.parse(row.data)
   if(now-row.touched>=soloGraceMs){
    const gone=await db.prepare('DELETE FROM rooms WHERE code=? AND stamp=? AND '+expired)
     .bind(c.code,row.stamp,now-lifetime,now-soloGraceMs).run()
    if(gone.meta.changes)return send({error:'This room expired.'},404)
   }
   const member=r.players.find(q=>q.guest===guest)
   if(c.action==='pups')return send({taken:r.players.filter(q=>q!==member).map(q=>q.dog)})
   const forget=c.action==='forget'
   const invited=r.invites?.some(p=>p.guest===guest)
   if(forget&&(invited||member?.away)){
    if(member)member.removed=true
    if(invited)r.invites=r.invites!.filter(p=>p.guest!==guest)
    const gone=await db.prepare('UPDATE rooms SET data=?,stamp=? WHERE code=? AND stamp=?')
     .bind(JSON.stringify(r),id(),r.code,row.stamp).run()
    if(gone.meta.changes)return send({left:true})
    continue
   }
   if(c.action!=='join'&&(!member||(member.away&&c.action!=='rejoin')))return send({error:'This browser has no active seat in this room.'},403)
   const repaired=uniquePups(r)
   if(repaired)r.step++
   const before=r.phase
   // Sparse heartbeats let us suspend elapsed time when everyone closes the tab.
   // A player still watching the table keeps the existing timers running.
   const running=r.phase==='play'&&r.pausedAt==null
   const heartbeat=r.queue[0]?.until!=null?1000:5000
   const gap=now-row.touched
   const waking=running&&gap>heartbeat*2+1500
   if(waking)shiftClocks(r,gap)
   const inTime=c.action==='choose'&&r.queue[0]?.until&&now<r.queue[0].until
   // A confirmed NOW card gets the gap before the next bot move, even
   // if the bot became due in transit. apply validates the exact held card.
   const advanced=['view','play','draw','choose'].includes(c.action)&&!waking&&!inTime&&tick(r,now)
   if(!advanced){
    if(c.action==='view'){
     const legacy=member!.hand.some(card=>!card.id)
     if(!waking&&!legacy&&!repaired){
      if(gap>=(running?heartbeat:15000))await db.prepare('UPDATE rooms SET touched=? WHERE code=? AND stamp=? AND touched=?').bind(now,r.code,row.stamp,row.touched).run()
      const queued=r.shuffles?.find(x=>x.who===member!.id)?.cardId
      return send(c.step===r.step&&(c.botTier??0)===(r.botTier??0)&&c.queuedShuffle===queued?{same:true,now}:view(r,guest,now))
     }
     if(legacy&&!waking)r.step++
    }else apply(r,guest,c,now)
    if(waking&&['view','join','rejoin','preferences'].includes(c.action))r.step++
   }
   if((forget||c.action==='leave')&&!r.players.some(p=>!p.bot&&!p.removed&&(r.phase==='play'||!p.away))){
    const deleted=await db.prepare('DELETE FROM rooms WHERE code=? AND stamp=?').bind(r.code,row.stamp).run()
    if(deleted.meta.changes)return send({left:true})
    continue
   }
   // Assign private IDs once per stay in a hand, including old saved games.
   // Cards transferred to another player are new hand items.
   for(const p of r.players)if(!p.bot)for(const card of p.hand)card.id??=id()
   const stamp=id()
   const writes=[db.prepare('UPDATE rooms SET data=?, stamp=?, touched=? WHERE code=? AND stamp=?').bind(JSON.stringify(r),stamp,now,r.code,row.stamp)]
   if(before==='play'&&r.phase==='end'){
    // A losing concurrent request cannot record results for its own alternative outcome.
    for(const p of r.players.filter(q=>!q.bot)){
     const review=report(r,p)??{summaryOnly:true,size:r.players.length,
      people:r.players.filter(q=>!q.bot).length,revive:r.revive}
     writes.push(db.prepare('INSERT OR IGNORE INTO results(guest,match,win,score,draws,blasts,tricks,review,finished) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rooms WHERE code=? AND stamp=?)')
      .bind(p.guest,r.match,Number(r.winner===p.id),p.saves,p.draws,p.deaths,p.played,JSON.stringify(review),now,r.code,stamp))
    }
   }
   const [out]=await db.batch(writes)
   if(out.meta.changes)return send(c.action==='leave'||forget||c.action==='save'?{left:true}:view(r,guest,now))
  }
  return send({error:'The table changed. Try again.'},409)
 }catch(e){
  if(e instanceof Invalid||e instanceof SyntaxError)return send({error:e instanceof Invalid?e.message:'Invalid request.'},400)
  console.error('Room request failed',e instanceof Error?e.name:'error')
  return send({error:'Could not update the table. Try again.'},500)
 }
}
