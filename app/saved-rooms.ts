import {decodeLocal,encodeLocal} from './storage.ts'
import {normalizeCode,validRoomCode,type SavedRoom,type View} from '../game/model.ts'
import {savedRoom} from '../game/profile.ts'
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
 private key:string
 private leftKey:string
 private left=new Set<string>()
 private rows:SavedRoom[]=[]
 constructor(playerId:string){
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
 sync(rows:SavedRoom[]){
  if(!Array.isArray(rows))throw Error('Invalid saved rooms')
  const valid=clean(rows)
  if(rows.length&&!valid.length)throw Error('Invalid saved rooms')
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
