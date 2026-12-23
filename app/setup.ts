import {extraPreview} from '../game/model.ts'
import type {Command,ExtraId,Pack,View} from '../game/model.ts'

export type Toggle=
 | {action:'revive'|'curse'|'meter'|'combos'|'quick'|'untimed'|'full'}
 | {action:'pack';pack:Pack}
 | {action:'extraPuppies';v:'on'|'off';target?:ExtraId|'all'}

// A bulk selection or turning the expansion off affects every card in it.
export function pendingToggle<T extends Toggle>(pending:T[],next:Toggle){
 return pending.find(c=>{
  if(c.action!==next.action)return false
  if(c.action==='pack'&&next.action==='pack')return c.pack===next.pack
  if(c.action==='extraPuppies'&&next.action==='extraPuppies')
   return !c.target||!next.target||c.target==='all'||next.target==='all'||c.target===next.target
  return true
 })
}

// Keep the intended state local. Most server commands invert the setting,
// so never replay a click without checking the last confirmed room.
export type SwitchDraft=Toggle & {checked?:boolean}
function confirmed(r:View,c:Toggle){
 if(c.action==='pack')return r.packs.includes(c.pack)
 if(c.action!=='extraPuppies')return !!r[c.action]
 if(!c.target)return !!r.extraPuppies?.enabled
 if(!r.extraPuppies?.enabled)return
 return extraPreview(r.extraPuppies,r.players.length).find(row=>row.id===c.target&&row.eligible)?.selected
}

export function switchQueue(display:(pending:SwitchDraft[])=>void){
 let queue:SwitchDraft[]=[]
 function cancel(){
  if(!queue.length)return
  queue=[]
  display([])
 }
 async function add(c:SwitchDraft,room:()=>View|null,send:(command:Command)=>Promise<boolean|undefined>){
  const origin=room()
  if(!origin||origin.phase!=='lobby'||origin.host!==origin.me||origin.spectator)return
  const batch=queue
  const previous=pendingToggle(batch,c)
  if(previous){
   // Bulk edits and the expansion master lock their dependents. Only a
   // second choice for this exact control can replace its pending value.
   if(c.checked===undefined||previous.checked===undefined||previous.checked===c.checked||
      c.action==='extraPuppies'&&previous.action==='extraPuppies'&&previous.target!==c.target)return
   batch[batch.indexOf(previous)]=c
   display([...batch])
   return
  }
  batch.push(c)
  display([...batch])
  if(batch.length>1)return
  try{
   while(batch.length){
    const r=room()
    if(!r||r.phase!=='lobby'||r.code!==origin.code||r.leaseEpoch!==origin.leaseEpoch||
       r.me!==origin.me||r.host!==r.me||r.spectator||r.round!==origin.round)break
    const current=batch[0],{checked,...command}=current
    if(command.action==='full'&&r.players.length>3)break
    if(checked!==undefined){
     const on=confirmed(r,command)
     if(on===undefined)break
     if(on===checked){
      batch.shift()
      display([...batch])
      continue
     }
    }
    const step=r.step
    if(!await send({...command,step})||batch!==queue)break
    const saved=room()
    if(!saved||saved.step<=step||checked!==undefined&&confirmed(saved,command)!==checked)break
    if(batch[0]===current){
     batch.shift()
     display([...batch])
    }
   }
  }finally{
   if(batch===queue)cancel()
  }
 }
 return {add,cancel}
}
