import {basePath} from '../game/build.ts'
import {decodeLocal,encodeLocal} from './storage.ts'
import {decodeOptions} from '../game/preferences.ts'
import {limitName,cleanName,validAvatar,validPlayerId,type PlayerProfile,type ProfileCommand,type ProfileFields} from '../game/profile.ts'

export const read=(k:string)=>{try{return localStorage.getItem('ep.'+k)||''}catch{return ''}}
export const save=(k:string,v:string)=>{try{localStorage.setItem('ep.'+k,v)}catch{}}
export const remove=(k:string)=>{try{localStorage.removeItem('ep.'+k)}catch{}}
const profileKey=(id:string)=>'profile.'+id
const pendingKey=(id:string)=>'pendingProfile.'+id

function parse(value:string,allowIdOnly=false):PlayerProfile|undefined{
 try{
  const data=decodeLocal(value)
  // Migrate the original cookie without ever copying extra fields back.
  const playerId=data.playerId??data.token
  const nickname=data.nickname??data.name
  const avatarId=data.avatarId??data.dog
  if(!validPlayerId(playerId))return
  if(typeof nickname==='string'&&validAvatar(avatarId))return {playerId,nickname:limitName(cleanName(nickname)),avatarId}
  if(allowIdOnly)return {playerId,nickname:'',avatarId:0}
 }catch{}
}
function backup(){
 try{
  const value=document.cookie.split(/;\s*/).find(c=>c.startsWith('ep.profile='))?.slice(11)
  if(value)return parse(decodeURIComponent(value),true)
 }catch{}
}
export function rememberProfile({playerId,nickname,avatarId}:PlayerProfile){
 const value=JSON.stringify({playerId,nickname,avatarId})
 save('guest',playerId)
 save(profileKey(playerId),encodeLocal({playerId,nickname,avatarId}))
 try{
  document.cookie='ep.profile='+encodeURIComponent(value)+'; Path='+basePath+'; SameSite=Lax; Max-Age=31536000'+(location.protocol==='https:'?'; Secure':'')
 }catch{}
}

export function loadProfile(){
 const local=read('guest'),cookie=backup()
 const known=validPlayerId(local)?local:cookie?.playerId
 const playerId=known||crypto.randomUUID()
 const stored=parse(read(profileKey(playerId)))
 const fallback=cookie?.playerId===playerId?cookie:undefined
 // Only migrate unscoped keys when the original guest key is still present.
 const oldName=local===playerId?limitName(cleanName(read('name'))):''
 const oldDog=local===playerId?read('dog'):''
 const recovered=stored?.playerId!==playerId&&!!fallback
 const profile=stored?.playerId===playerId?stored:{
  playerId,nickname:oldName||fallback?.nickname||'',
  avatarId:oldDog&&validAvatar(Number(oldDog))?Number(oldDog):fallback?.avatarId??0
 }
 // Bind the legacy shared key to its original owner before changing guest.
 const legacy=local===playerId&&read('preferences')
 if(legacy&&!read('preferences.'+playerId)){
  const settings=decodeOptions(legacy)
  if(settings)save('preferences.'+playerId,encodeLocal(settings))
 }
 if(local!==playerId||read('preferences.'+playerId))remove('preferences')
 rememberProfile(profile)
 const persistent=read('guest')===playerId||backup()?.playerId===playerId
 if(read(profileKey(playerId))){remove('name');remove('dog')}
 return {profile,known:!!known,persistent,recovered}
}

// Returning browsers read synchronously. Serialize only first-time ID creation.
export function openProfile(){
 if(validPlayerId(read('guest'))||backup())return loadProfile()
 try{
  if(navigator.locks)return navigator.locks.request('ep.profile',loadProfile).catch(loadProfile)
 }catch{}
 return loadProfile()
}

type Transport=(cmd:ProfileCommand)=>Promise<PlayerProfile|null>
export class ProfileSession{
 profile:PlayerProfile
 private request:Transport
 private pending:boolean
 private timer?:ReturnType<typeof setTimeout>
 private saving=false

 constructor(profile:PlayerProfile,request:Transport){
  this.profile=profile
  this.request=request
  this.pending=!!(profile.nickname||profile.avatarId)&&!!read(pendingKey(profile.playerId))
 }
 // A different tab may have edited the profile during a fetch or a match.
 latest(){
  const stored=parse(read(profileKey(this.profile.playerId)))
  if(stored?.playerId===this.profile.playerId&&!this.pending)this.profile=stored
  return this.profile
 }
 async sync(recovered=false){
  const local=this.profile
  if(this.pending)return this.flush()
  const remote=await this.request({action:'profile'})
  const latest=this.latest()
  if(latest.nickname!==local.nickname||latest.avatarId!==local.avatarId)return
  if(remote){
   if(remote.playerId!==local.playerId||!validAvatar(remote.avatarId)||typeof remote.nickname!=='string')throw Error('Invalid profile')
   if(remote.nickname===local.nickname&&remote.avatarId===local.avatarId)return
   // A tab can close between the cookie write and the network save. Losing
   // localStorage also loses the pending flag. Preserve that complete backup.
   const keepLocal=local.nickname?recovered||!remote.nickname:recovered&&local.avatarId!==0&&!remote.nickname
   if(!keepLocal){
    this.profile=remote
    rememberProfile(remote)
    return
   }
  }
  if(local.nickname||local.avatarId){
   // Existing players can predate the profile table.
   this.pending=true
   await this.flush()
  }
 }
 edit(change:Partial<ProfileFields>){
  const old=this.latest()
  const nickname=limitName(cleanName(change.nickname))||old.nickname
  const avatarId=validAvatar(change.avatarId)?change.avatarId:old.avatarId
  if(nickname===old.nickname&&avatarId===old.avatarId)return
  this.profile={playerId:old.playerId,nickname,avatarId}
  rememberProfile(this.profile)
  this.pending=true
  save(pendingKey(old.playerId),'1')
  clearTimeout(this.timer)
  this.timer=setTimeout(()=>void this.flush(),350)
 }
 // Serialize writes so a slow response to an earlier keystroke cannot win.
 flush=async()=>{
  clearTimeout(this.timer)
  if(this.saving||!this.pending)return
  this.saving=true
  const sent=this.profile
  try{
   await this.request({action:'saveProfile',nickname:sent.nickname,avatarId:sent.avatarId})
   if(this.profile===sent){
    this.pending=false
    remove(pendingKey(sent.playerId))
   }
  }catch{
   // Keep the local edit for the next connection or tab open.
   save(pendingKey(sent.playerId),'1')
  }finally{
   this.saving=false
   if(sent!==this.profile)void this.flush()
  }
 }
}
