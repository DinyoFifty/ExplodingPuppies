import {basePath} from '../game/build.ts'
import {decodeLocal,encodeLocal,supportedSchema} from './storage.ts'
import {decodeOptions} from '../game/preferences.ts'
import {limitName,cleanName,validAvatar,validPlayerId,type PlayerProfile,type ProfileCommand,type ProfileFields} from '../game/profile.ts'

export const read=(k:string)=>{try{return localStorage.getItem('ep.'+k)||''}catch{return ''}}
export const save=(k:string,v:string)=>{
 try{
  // A denied read is not evidence that the key is empty.
  if(localStorage.getItem('ep.'+k)!==v)localStorage.setItem('ep.'+k,v)
  return true
 }catch{return false}
}
export const remove=(k:string)=>{try{localStorage.removeItem('ep.'+k)}catch{}}
const profileKey=(id:string)=>'profile.'+id
const pendingKey=(id:string)=>'pendingProfile.'+id

// A personal bookmark can prefill a fresh private tab. Never import a
// player ID, a seat or any other profile field from the address bar.
export function nicknameDraft(nickname:string,hash:string){
 if(nickname||!hash.startsWith('#nickname='))return nickname
 return limitName(cleanName(new URLSearchParams(hash.slice(1)).get('nickname')))
}

function fields(data:Record<string,unknown>):PlayerProfile|undefined{
 if(!supportedSchema(data))return
 const playerId=data.playerId??data.token
 const nickname=data.nickname??data.name
 const avatarId=data.avatarId??data.dog
 if(validPlayerId(playerId)&&typeof nickname==='string'&&validAvatar(avatarId))
  return {playerId,nickname:limitName(cleanName(nickname)),avatarId}
}
function parse(value:string){
 try{return fields(decodeLocal(value))}catch{return}
}
function backup(){
 try{
  const value=document.cookie.split(/;\s*/).find(c=>c.startsWith('ep.profile='))?.slice(11)
  if(!value)return
  const data=decodeLocal(decodeURIComponent(value))
  if(!supportedSchema(data))return
  const profile=fields(data)
  if(profile)return {...profile,complete:true,unsaved:data.unsaved===true}
  // A legacy ID-only cookie can request the server copy, never write one.
  const playerId=data.playerId??data.token
  if(validPlayerId(playerId))return {playerId,nickname:'',avatarId:0,complete:false,unsaved:false}
 }catch{}
}
export function rememberProfile({playerId,nickname,avatarId}:PlayerProfile){
 save('guest',playerId)
 const saved=save(profileKey(playerId),encodeLocal({playerId,nickname,avatarId}))
 const value=encodeLocal({playerId,nickname,avatarId,unsaved:saved?undefined:true})
 try{
  document.cookie='ep.profile='+encodeURIComponent(value)+'; Path='+basePath+'; SameSite=Lax; Max-Age=31536000'+(location.protocol==='https:'?'; Secure':'')
 }catch{}
}

export function loadProfile(recoverSeat?:()=>string|undefined){
 const local=read('guest'),cookie=backup()
 const existing=validPlayerId(local)?local:cookie?.playerId
 const restored=existing?undefined:recoverSeat?.()
 const known=existing??(validPlayerId(restored)?restored:undefined)
 const playerId=known||crypto.randomUUID()
 const raw=read(profileKey(playerId))
 const stored=parse(raw)
 const fallback=cookie?.playerId===playerId?cookie:undefined
 if(stored?.playerId!==playerId){
  if(raw)remove(profileKey(playerId))
  // A flag alone cannot reconstruct a pending edit. Fetch the server copy
  // before a blank recovery profile can overwrite an existing nickname.
  if(!fallback?.complete)remove(pendingKey(playerId))
 }
 // Only migrate unscoped keys when the original guest key is still present.
 const oldName=local===playerId?limitName(cleanName(read('name'))):''
 const oldDog=local===playerId?read('dog'):''
 const recovered=!!fallback&&(stored?.playerId!==playerId||fallback.unsaved)
 const profile=stored?.playerId===playerId&&!fallback?.unsaved?stored:{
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
 if(!known||restored||stored?.playerId===playerId||fallback||oldName||oldDog)rememberProfile(profile)
 const persistent=read('guest')===playerId||backup()?.playerId===playerId
 if(parse(read(profileKey(playerId)))?.playerId===playerId){remove('name');remove('dog')}
 return {profile,known:!!known,persistent,recovered}
}

// Returning browsers read synchronously. Serialize only first-time ID creation.
export function openProfile(recoverSeat?:()=>string|undefined){
 if(validPlayerId(read('guest'))||backup())return loadProfile()
 const load=()=>loadProfile(recoverSeat)
 try{
  if(navigator.locks)return navigator.locks.request('ep.profile',load).catch(load)
 }catch{}
 return load()
}

type Transport=(cmd:ProfileCommand)=>Promise<PlayerProfile|null>
export class ProfileSession{
 profile:PlayerProfile
 private request:Transport
 private pending:boolean
 private timer?:ReturnType<typeof setTimeout>
 private saving=false
 private edits=0

 constructor(profile:PlayerProfile,request:Transport){
  this.profile=profile
  this.request=request
  const pending=read(pendingKey(profile.playerId))
  const stored=pending==='1'?parse(read(profileKey(profile.playerId))):undefined
  this.pending=stored?.playerId===profile.playerId&&stored.nickname===profile.nickname&&stored.avatarId===profile.avatarId
  if(pending&&!this.pending)remove(pendingKey(profile.playerId))
 }
 // A different tab may have edited the profile during a fetch or a match.
 latest(){
  const cookie=backup()
  if(cookie?.unsaved&&cookie.playerId===this.profile.playerId)return this.profile
  const stored=parse(read(profileKey(this.profile.playerId)))
  if(stored?.playerId===this.profile.playerId&&!this.pending)this.profile=stored
  return this.profile
 }
 restoreLocal(){
  const {playerId}=this.profile
  const guest=read('guest')
  if(guest!==playerId){
   if(validPlayerId(guest)||backup()?.playerId!==playerId)return
   save('guest',playerId)
  }
  const stored=parse(read(profileKey(playerId)))
  if(stored?.playerId===playerId)return
  const cookie=backup()
  if(!this.pending&&cookie?.complete&&cookie.playerId===playerId){
   this.profile={playerId,nickname:cookie.nickname,avatarId:cookie.avatarId}
  }
  if(this.pending||this.profile.nickname||this.profile.avatarId)rememberProfile(this.profile)
 }
 async sync(recovered=false){
  const local=this.profile,edits=this.edits
  if(this.pending)return this.flush()
  const remote=await this.request({action:'profile'})
  const latest=this.latest()
  // Typing then clearing, or cycling back to Corgi, still counts as an edit.
  if(edits!==this.edits||latest.nickname!==local.nickname||latest.avatarId!==local.avatarId)return
  if(remote!==null){
   if(!supportedSchema(remote)||remote.playerId!==local.playerId||!validAvatar(remote.avatarId)||typeof remote.nickname!=='string')throw Error('Invalid profile')
   if(remote.nickname===local.nickname&&remote.avatarId===local.avatarId)return
   // A tab can close between the cookie write and the network save. Losing
   // localStorage also loses the pending flag. Preserve that complete backup.
   const keepLocal=!!(local.nickname||local.avatarId)&&(recovered||!!read(profileKey(local.playerId)))
   if(!keepLocal){
    this.profile={playerId:local.playerId,nickname:limitName(cleanName(remote.nickname)),avatarId:remote.avatarId}
    rememberProfile(this.profile)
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
  const nickname=change.nickname===undefined?old.nickname:limitName(cleanName(change.nickname))
  const avatarId=validAvatar(change.avatarId)?change.avatarId:old.avatarId
  if(nickname===old.nickname&&avatarId===old.avatarId)return
  this.edits++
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
    if(read(profileKey(sent.playerId))===encodeLocal(sent))remove(pendingKey(sent.playerId))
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
