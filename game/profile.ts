import {capacity,normalizeCode,pups,validRoomCode,type SavedRoom} from './model.ts'

export type PlayerProfile={playerId:string;nickname:string;avatarId:number}
export type ProfileFields=Omit<PlayerProfile,'playerId'>
export type ProfileCommand={action:'profile'}|({action:'saveProfile'}&ProfileFields)

export const validPlayerId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)
export const validAvatar=(id:unknown):id is number=>typeof id==='number'&&Number.isInteger(id)&&id>=0&&id<pups.length

// The directory and the browser cache share the same public seat fields.
// Never expose arbitrary properties or let a stored value redirect a room.
export function savedRoom(value:unknown):SavedRoom|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return
 const row=value as SavedRoom&{schemaVersion?:number}
 if('schemaVersion' in row&&row.schemaVersion!==0&&row.schemaVersion!==1)return
 const code=normalizeCode(row.code)
 const {phase,name,dog,total,turn,round,pausedAt,leaseEpoch,sleeping,expiresAt}=row
 if(!validRoomCode(code)||!validAvatar(dog)||!['lobby','play','end'].includes(phase)||row.invite||
    typeof name!=='string'||!Number.isInteger(total)||total<1||total>capacity()||
    !Number.isSafeInteger(turn)||turn<0||!Number.isSafeInteger(round)||round<0||
    [pausedAt,leaseEpoch].some(n=>n!=null&&(!Number.isSafeInteger(n)||n<0))||
    (sleeping!=null&&typeof sleeping!=='boolean'))return
 return {code,phase,name,dog,total,turn,round,
  ...expiresAt!=null&&Number.isSafeInteger(expiresAt)&&expiresAt>0&&{expiresAt},
  ...pausedAt!=null&&{pausedAt},...leaseEpoch!=null&&{leaseEpoch},...sleeping!=null&&{sleeping}}
}
export const cleanName=(name:unknown)=>typeof name==='string'
 ?name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/\s+/gu,' '):''

// Count user-visible characters. Never slice in the middle of an emoji.
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null
export function limitName(name:string){
 const parts=segmenter?Array.from(segmenter.segment(name),s=>s.segment):Array.from(name)
 let result=''
 for(const part of parts.slice(0,16)){
  if(result.length+part.length>100)break
  result+=part
 }
 return result
}
