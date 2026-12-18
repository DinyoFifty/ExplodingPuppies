import {createRoom,roomCode,view,apply,tick,id,Invalid,check,type Room} from './engine.ts'
import type {Command} from './model.ts'
const day=86400000
const send=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
export async function handle(request:Request,db:D1Database){
 try{
  check(request.headers.get('content-type')?.startsWith('application/json'),'JSON required.')
  const text=await request.text()
  check(text.length<1500,'Invalid request.')
  const c=JSON.parse(text) as Command&{token:string}
  check(c&&typeof c.token==='string'&&/^[a-f0-9-]{36}$/.test(c.token),'Missing guest key.')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(c.token))
  const guest=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
  const now=Date.now()
  if(c.action==='stats'){
   return send(await db.prepare('SELECT COUNT(*) games, COALESCE(SUM(win),0) wins, COALESCE(SUM(draws),0) draws, COALESCE(SUM(score),0) saves, COALESCE(SUM(tricks),0) tricks, COALESCE(SUM(blasts),0) deaths FROM results WHERE guest=?').bind(guest).first())
  }
  if(c.action==='create'){
   for(let n=0;n<4;n++){
    const r=createRoom(roomCode(),guest,c,now)
    const result=await db.batch([db.prepare('DELETE FROM rooms WHERE touched<?').bind(now-day),
     db.prepare('INSERT OR IGNORE INTO rooms(code,stamp,data,touched) VALUES(?,?,?,?)').bind(r.code,id(),JSON.stringify(r),now)])
    if(result[1].meta.changes)return send(view(r,guest,now))
   }
   throw new Invalid('Try creating the room again.')
  }
  check(typeof c.code==='string'&&/^[A-HJ-NP-Z2-9]{7}$/.test(c.code),'Enter a valid 7-character room code.')
  for(let i=0;i<4;i++){
   const row=await db.prepare('SELECT data, stamp FROM rooms WHERE code=? AND touched>?').bind(c.code,now-day).first<{data:string;stamp:string}>()
   if(!row)return send({error:'Room not found. Check the invite or create a new room.'},404)
   const r:Room=JSON.parse(row.data)
   if(c.action!=='join'&&!r.players.some(q=>q.guest===guest&&!q.away))return send({error:'You are no longer in this room.'},403)
   const before=r.phase
   const inTime=c.action==='choose'&&r.queue[0]?.until&&now<r.queue[0].until
   const advanced=c.action!=='join'&&c.action!=='leave'&&c.action!=='preferences'&&!inTime&&tick(r,now)
   if(!advanced){
    if(c.action==='view')return send(c.step===r.step?{same:true,now}:view(r,guest,now))
    apply(r,guest,c,now)
   }
   const stamp=id()
   const writes=[db.prepare('UPDATE rooms SET data=?, stamp=?, touched=? WHERE code=? AND stamp=?').bind(JSON.stringify(r),stamp,now,r.code,row.stamp)]
   if(before==='play'&&r.phase==='end'){
    // A losing concurrent request cannot record results for its own alternative outcome.
    for(const p of r.players.filter(q=>!q.bot)){
     writes.push(db.prepare('INSERT OR IGNORE INTO results(guest,match,win,score,draws,blasts,tricks) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rooms WHERE code=? AND stamp=?)')
      .bind(p.guest,r.match,Number(r.winner===p.id),p.saves,p.draws,p.deaths,p.played,r.code,stamp))
    }
   }
   const [out]=await db.batch(writes)
   if(out.meta.changes)return send(c.action==='leave'?{left:true}:view(r,guest,now))
  }
  return send({error:'The table changed. Try again.'},409)
 }catch(e){
  if(e instanceof Invalid||e instanceof SyntaxError)return send({error:e instanceof Invalid?e.message:'Invalid request.'},400)
  console.error('Room request failed',e instanceof Error?e.name:'error')
  return send({error:'Could not update the table. Try again.'},500)
 }
}
