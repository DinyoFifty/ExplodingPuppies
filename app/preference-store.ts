import {encodeLocal,supportedSchema} from './storage.ts'
import {telemetry} from './telemetry.ts'
import {read,save,remove} from './identity.ts'
import {decodeOptions,options,parseOptions,type PreferenceCommand,type PreferenceRecord,type Options} from '../game/preferences.ts'

type Transport=(cmd:PreferenceCommand)=>Promise<PreferenceRecord|null>
export type AnimationChoices={cards:boolean;ui:boolean}
type Pending={settings:Options;raw?:string}
export class PreferenceStore{
 readonly key:string
 readonly animationKeys:Record<keyof AnimationChoices,string>
 private pendingKey:string
 private id:string
 private request:Transport
 private writing=false
 private pending?:Pending
 private loaded=false
 private canSeed=false
 value:Options

 constructor(playerId:string,request:Transport){
  this.id=playerId
  this.request=request
  this.key='preferences.'+playerId
  this.animationKeys={cards:this.key+'.cards',ui:this.key+'.ui'}
  this.pendingKey='pendingPreferences.'+playerId
  const marker=read(this.pendingKey),raw=read(this.key)
  const local=decodeOptions(raw,marker==='1')
  this.value=local??options()
  // A damaged flag carries no intent. Keep the settings for display, but
  // wait for a trusted read or edit before changing a live seat's rules.
  this.loaded=!!local&&(!marker||marker==='1')
  this.canSeed=!!local&&!marker
  if(local&&marker==='1')this.pending={settings:local,raw}
  else if(marker){remove(this.pendingKey);void telemetry.report('fallback.storage')}
 }
 // Local to this guest and browser. Only the master belongs in the synced options.
 get animations():AnimationChoices{
  return {cards:read(this.animationKeys.cards)!=='0',ui:read(this.animationKeys.ui)!=='0'}
 }
 // If both reads fail, preserve the existing seat's rules on rejoin.
 get reactions(){return this.loaded?this.value.reactions:undefined}
 async sync(){
  if(this.pending)return this.flush()
  const initial=this.value,raw=read(this.key)
  const remote=await this.request({action:'getPreferences'})
  if(initial!==this.value)return
  if(read(this.key)!==raw){this.reload();return}
  if(remote!==null){
   const settings=supportedSchema(remote)&&remote.playerId===this.id&&parseOptions(remote.settings,true)
   if(!settings)throw Error('Invalid preferences')
   this.value=settings
   this.loaded=true
   save(this.key,encodeLocal(settings))
  }else if(this.canSeed&&raw&&this.loaded){
   // Migrate pre-sync settings only after an explicit "no record" response.
   this.canSeed=false
   await this.update(this.value)
  }
 }
 reload(){
  const raw=read(this.key)
  if(this.pending?.raw===raw)return this.value
  this.pending=undefined
  this.canSeed=false
  const local=decodeOptions(raw)
  if(local){this.value=local;this.loaded=true}
  return this.value
 }
 update(value:Options){
  this.loaded=true
  this.canSeed=false
  const settings=this.value=options(value)
  const raw=encodeLocal(settings)
  // A quota failure must not mark a previous snapshot as the new edit.
  const durable=save(this.key,raw)&&save(this.pendingKey,'1')
  this.pending={settings,raw:durable?raw:undefined}
  return this.flush()
 }
 // Bind retries to the exact local edit. A storage event or late response
 // cannot acknowledge a new edit, even if it came from another tab.
 flush=async()=>{
  const edit=this.pending
  if(!edit||this.writing)return
  if(edit.raw!==undefined&&(read(this.key)!==edit.raw||read(this.pendingKey)!=='1')){
   this.pending=undefined
   this.reload()
   return
  }
  this.writing=true
  try{
   const result=await this.request({action:'savePreferences',settings:edit.settings})
   const saved=result&&supportedSchema(result)&&result.playerId===this.id&&parseOptions(result.settings,true)
   if(saved&&this.pending===edit&&encodeLocal(saved)===encodeLocal(edit.settings)){
    this.pending=undefined
    if(edit.raw!==undefined&&read(this.key)===edit.raw)remove(this.pendingKey)
   }
  }catch{
   // Retry the same edit on reconnect or on the next load.
  }finally{
   this.writing=false
   if(this.pending&&edit!==this.pending)void this.flush()
  }
 }
}
