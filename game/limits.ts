import type {GameDatabase} from './database.ts'
// Count the same subject across rooms and isolates. Only use Cloudflare's
// source address, never a client-provided forwarding chain.
export async function digest(key:string){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function permitted(db:GameDatabase,action:string,guest:string|undefined,ip:string|null,now:number){
 const bucket=Math.floor(now/10000)
 const entry=['join','create','rejoin','pups','socket'].includes(action)
 const group=entry?'entry':'write'
 async function allow(key:string,limit:number){
  const result=await db.prepare(`INSERT INTO game_limits(subject,bucket,hits) VALUES(?,?,1)
   ON CONFLICT(subject) DO UPDATE SET bucket=excluded.bucket,
    hits=CASE WHEN bucket<excluded.bucket THEN 1 ELSE hits+1 END
   WHERE bucket<excluded.bucket OR (bucket=excluded.bucket AND hits<?)`)
   .bind(group+key,bucket,limit).run()
  return !!result.meta.changes
 }
 if(ip&&!await allow('ip'+await digest(ip),entry?100:480))return false
 if(guest&&!await allow(guest,entry?16:64))return false
 // Indexed cleanup is bounded even after a long idle period.
 if(Math.random()<.05)await db.prepare(`DELETE FROM game_limits WHERE subject IN
   (SELECT subject FROM game_limits WHERE bucket<? LIMIT 128)`).bind(bucket-6).run()
 return true
}
export const slowDown=()=>Response.json({error:'Too many requests. Try again in a few seconds.'},
 {status:429,headers:{'Retry-After':'10','Cache-Control':'no-store'}})
