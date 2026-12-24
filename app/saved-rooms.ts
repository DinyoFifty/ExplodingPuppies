import {decodeLocal,encodeLocal} from './storage.ts'
import {normalizeCode,validRoomCode,type SavedRoom,type View} from '../game/model.ts'
import {savedRoom,validPlayerId} from '../game/profile.ts'
import {read,remove,save} from './identity.ts'

function clean(rows:SavedRoom[]){
 const result=new Map<string,SavedRoom>()
 for(const row of rows){
  const summary=savedRoom(row)
  if(summary)result.set(summary.code,summary)
 }
 return [...result.values()]
}

// Only cache banner metadata. The server owns seats, hands and room lifetime.
export class SavedRooms{
 private playerId:string
 private activeKey:string
 private key:string
 private leftKey:string
 private left=new Set<string>()
 private rows:SavedRoom[]=[]
 constructor(playerId:string){
  this.playerId=playerId
  this.activeKey='active.'+playerId
  this.key='rooms.'+playerId
  this.leftKey='left.'+playerId+'.'
  try{
   const raw=read(this.key)
   const rows=decodeLocal(raw)
   if(Array.isArray(rows))this.rows=clean(rows)
   else if(raw)remove(this.key)
  }catch{remove(this.key)}
 }
 dismissed(code:string){code=normalizeCode(code);return this.left.has(code)||read(this.leftKey+code)==='1'}
 list(){return this.rows.filter(s=>!this.dismissed(s.code))}
 private sessionKey(code:string){return 'resume.'+this.playerId+'.'+code}
 credentials(code:string){
  if(!validRoomCode(code)||this.dismissed(code))return
  const key=this.sessionKey(code),raw=read(key)
  if(!raw)return
  try{
   const s=decodeLocal(raw)
   if(s?.roomCode===code&&s.playerId===this.playerId&&validPlayerId(s.resumeToken)&&
      Number.isSafeInteger(s.leaseEpoch)&&s.leaseEpoch>0)
    return {resumeToken:s.resumeToken,resumeEpoch:s.leaseEpoch as number}
  }catch{}
  remove(key)
 }
 // Only an explicit Play here gesture can use a newer directory epoch.
 // Keep the last acknowledged credentials until the room accepts the claim.
 reclaim(code:string,rows:SavedRoom[]){
  const current=this.credentials(code),row=clean(rows).find(s=>s.code===code)
  if(!current||!row||row.phase==='end'||!row.leaseEpoch||row.leaseEpoch<=current.resumeEpoch)return
  return {resumeToken:current.resumeToken,resumeEpoch:row.leaseEpoch}
 }
 active(){
  const code=read(this.activeKey)
  return this.credentials(code)?code:''
 }
 // Recover a lost profile pointer only from a complete local seat, never
 // from an invite, nickname, arbitrary room summary or another profile.
 static activePlayer(){
  const id=read('activeGuest')
  if(validPlayerId(id)&&new SavedRooms(id).active())return id
 }
 home(code:string){
  if(read(this.activeKey)!==code)return
  remove(this.activeKey)
  if(read('activeGuest')===this.playerId)remove('activeGuest')
 }
 private clearSession(code:string){
  this.home(code)
  remove(this.sessionKey(code))
 }
 bind({code,leaseEpoch,resumeToken,phase,pausedAt,spectator}:View){
  if(spectator||this.dismissed(code)||!validRoomCode(code))return
  if(phase==='end'){this.clearSession(code);return}
  const token=resumeToken??this.credentials(code)?.resumeToken
  if(!validPlayerId(token)||!leaseEpoch)return
  const session={roomCode:code,playerId:this.playerId,resumeToken:token,leaseEpoch}
  if(!save(this.sessionKey(code),encodeLocal(session)))return
  if(phase==='play'&&pausedAt==null){save(this.activeKey,code);save('activeGuest',this.playerId)}
  else this.home(code)
 }
 sync(rows:SavedRoom[],serverNow?:number){
  if(!Array.isArray(rows))throw Error('Invalid saved rooms')
  const valid=clean(rows)
  // Cache deadlines on the device clock. An offline estimate never revokes a seat.
  if(serverNow&&Number.isSafeInteger(serverNow)){
   const offset=Date.now()-serverNow
   for(const row of valid)if(row.expiresAt)row.expiresAt+=offset
  }
  if(rows.length&&!valid.length)throw Error('Invalid saved rooms')
  for(const row of valid)if(row.phase==='end'&&row.leaseEpoch===this.credentials(row.code)?.resumeEpoch)this.clearSession(row.code)
  this.rows=valid.filter(s=>!this.dismissed(s.code))
  save(this.key,encodeLocal(this.rows))
  return this.rows
 }
 remember(v:View){
  const {code,phase,turn,round,pausedAt,players,me}=v
  const seat=players.find(p=>p.id===me)
  if(!seat||this.dismissed(code))return
  const row={code,phase,turn,round,pausedAt,leaseEpoch:v.leaseEpoch,name:seat.name,dog:seat.dog,total:players.length}
  this.sync([row,...this.rows.filter(s=>s.code!==code)])
 }
 drop(code:string,dismiss=false){
  code=normalizeCode(code)
  this.clearSession(code)
  if(dismiss){
   this.left.add(code)
   save(this.leftKey+code,'1')
  }
  return this.sync(this.rows.filter(s=>s.code!==code))
 }
 joined(code:string){
  code=normalizeCode(code)
  this.left.delete(code)
  remove(this.leftKey+code)
 }
 // Another tab left or deliberately joined by code.
 changed(key:string|null){
  const prefix='ep.'+this.leftKey
  if(!key?.startsWith(prefix))return
  const code=key.slice(prefix.length)
  if(!validRoomCode(code))return
  if(read(this.leftKey+code)!=='1')this.left.delete(code)
  return code
 }
}
