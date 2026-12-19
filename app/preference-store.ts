import {decodeLocal,encodeLocal} from './storage.ts'
import {read,save,remove} from './identity.ts'
import {decodeOptions,options,type PreferenceCommand,type PreferenceRecord,type Options} from '../game/preferences.ts'

function localOptions(raw:string){
 try{
  const data=decodeLocal(raw)
  if(data)return decodeOptions(JSON.stringify(data))
 }catch{}
}
type Transport=(cmd:PreferenceCommand)=>Promise<PreferenceRecord|null>
export class PreferenceStore{
 readonly key:string
 private pendingKey:string
 private id:string
 private request:Transport
 private writing=false
 private pending=false
 private loaded=false
 value:Options

 constructor(playerId:string,request:Transport){
  this.id=playerId
  this.request=request
  this.key='preferences.'+playerId
  this.pendingKey='pendingPreferences.'+playerId
  const local=localOptions(read(this.key))
  this.value=local??options()
  this.loaded=!!local
  this.pending=!!local&&!!read(this.pendingKey)
 }
 // If both reads fail, preserve the existing seat's rules on rejoin.
 get reactions(){return this.loaded?this.value.reactions:undefined}
 async sync(){
  if(this.pending)return this.flush()
  const initial=this.value,raw=read(this.key)
  const remote=await this.request({action:'getPreferences'})
  if(initial!==this.value)return
  if(read(this.key)!==raw){this.reload();return}
  if(remote){
   if(remote.playerId!==this.id)throw Error('Invalid preferences')
   this.value=options(remote.settings)
   this.loaded=true
   save(this.key,encodeLocal(this.value))
  }else if(raw&&this.loaded){
   this.pending=true
   save(this.pendingKey,'1')
   await this.flush()
  }
 }
 reload(){
  const local=localOptions(read(this.key))
  if(local){this.value=local;this.loaded=true}
  return this.value
 }
 update(value:Options){
  this.loaded=true
  this.value=options(value)
  save(this.key,encodeLocal(this.value))
  save(this.pendingKey,'1')
  this.pending=true
  return this.flush()
 }
 // Only acknowledge the version that was sent. Retry a failed write on
 // reconnect or next load, even if the browser closed during the request.
 flush=async()=>{
  if(!this.pending||this.writing)return
  this.writing=true
  const settings=this.value
  try{
   const result=await this.request({action:'savePreferences',settings})
   if(result?.playerId===this.id&&settings===this.value){
    this.pending=false
    if(read(this.key)===encodeLocal(settings))remove(this.pendingKey)
   }
  }catch{}finally{
   this.writing=false
   if(this.pending&&settings!==this.value)void this.flush()
  }
 }
}
