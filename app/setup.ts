import {extraPreview,presetFor,protectedCards,quickCutSize,tableCounts,towerSize} from '../game/model.ts'
import type {Command,ExtraId,Pack,SetupPreset,View} from '../game/model.ts'

export function deckPreview(r:View){
 const n=Math.max(2,r.players.length)
 const pool=tableCounts(r,n)
 const total=Object.values(pool).reduce((sum,count)=>sum+count,0)
 const reserve=pool.tower?towerSize:0
 const pile=total-8*n-reserve
 // The deal cuts before adding hazards. Protected cards can land in the
 // starting hands, in the cut (and return), or elsewhere in the pile.
 const safe=pile-(pool.boom??0)-(pool.implode??0)
 const cut=r.phase==='lobby'&&r.quick?quickCutSize(safe):0
 let protectedCount=0
 if(cut)for(const key of protectedCards)protectedCount+=pool[key]??0
 const maxReturned=Math.min(cut,protectedCount)
 const count=(before:number)=>maxReturned?`${before-cut}–${before-cut+maxReturned}`:String(before-cut)
 return {n,pool,reserve,total,size:count(total),draw:count(pile),variable:maxReturned>0}
}

export type Toggle=
 | {action:'revive'|'curse'|'meter'|'combos'|'quick'|'untimed'|'full'}
 | {action:'pack';pack:Pack}
 | {action:'extraPuppies';v:'on'|'off';target?:ExtraId|'all'}
type SetupCommand=Toggle|{action:'first';target:string}|{action:'reaction';v:string}|{action:'preset';preset:SetupPreset}
export type SwitchDraft=SetupCommand & {checked?:boolean}

// Only the host's lobby sees this projection. Apply absolute choices so a
// confirmed change still in the queue for one render cannot invert twice.
export function previewSetup(room:View,drafts:SwitchDraft[]):View{
 if(!drafts.length||room.phase!=='lobby'||room.spectator||room.me!==room.host)return room
 const r={...room}
 for(const c of drafts){
  if(c.action==='preset')Object.assign(r,presetFor(c.preset))
  else if(c.action==='reaction')r.reaction=Number(c.v)
  else if(c.action==='first'){
   if(r.players.some(p=>p.id===c.target))r.first=c.target
  }else if(c.action==='extraPuppies'){
   const enabled=c.v==='on',current=r.extraPuppies??{enabled:false,excluded:[]}
   if(!c.target)r.extraPuppies={...current,enabled}
   else if(current.enabled){
    const excluded=new Set(current.excluded)
    for(const {id,eligible} of extraPreview(current,r.players.length)){
     if(!eligible||c.target!=='all'&&c.target!==id)continue
     if(enabled)excluded.delete(id)
     else excluded.add(id)
    }
    r.extraPuppies={enabled:true,excluded:[...excluded]}
   }
  }else if(c.checked!==undefined){
   if(c.action==='pack'){
    if(c.checked!==r.packs.includes(c.pack))r.packs=c.checked?[...r.packs,c.pack]:r.packs.filter(k=>k!==c.pack)
   }else if(c.action!=='full'||r.players.length<=3)r[c.action]=c.checked
  }
 }
 return r
}

// A bulk selection or turning the expansion off affects every card in it.
export function pendingToggle(pending:SwitchDraft[],next:SetupCommand){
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
function desired(c:SwitchDraft){
 if(c.action==='first')return c.target
 if(c.action==='reaction')return c.v
 return c.checked
}
function confirmed(r:View,c:SetupCommand){
 if(c.action==='first')return r.players.some(p=>p.id===c.target)?r.first:undefined
 if(c.action==='reaction')return String(r.reaction)
 if(c.action==='preset')return
 if(c.action==='pack')return r.packs.includes(c.pack)
 if(c.action!=='extraPuppies')return !!r[c.action]
 if(!c.target)return !!r.extraPuppies?.enabled
 if(!r.extraPuppies?.enabled)return
 return extraPreview(r.extraPuppies,r.players.length).find(row=>row.id===c.target&&row.eligible)?.selected
}

function sameLobby(r:View|null,origin:View):r is View{
 return !!r&&r.phase==='lobby'&&r.code===origin.code&&r.leaseEpoch===origin.leaseEpoch&&
  r.me===origin.me&&r.host===r.me&&!r.spectator&&r.round===origin.round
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
  if(!origin||!sameLobby(origin,origin))return
  const batch=queue
  if(batch.length&&(c.action==='preset'||batch[0].action==='preset'))return
  const previous=pendingToggle(batch,c)
  if(previous){
   // Bulk edits and the expansion master lock their dependents. Only a
   // second choice for this exact control can replace its pending value.
   const next=desired(c),last=desired(previous)
   if(next===undefined||last===undefined||last===next||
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
    if(!sameLobby(r,origin))break
    const current=batch[0],{checked,...command}=current
    const choice=checked??desired(command)
    if(command.action==='full'&&r.players.length>3)break
    if(choice!==undefined){
     const on=confirmed(r,command)
     if(on===undefined)break
     if(on===choice){
      batch.shift()
      display([...batch])
      continue
     }
    }
    const step=r.step
    if(!await send({...command,step})||batch!==queue)break
    const saved=room()
    if(!sameLobby(saved,origin)||saved.step<=step||choice!==undefined&&confirmed(saved,command)!==choice)break
    if(batch[0]===current){
     batch.shift()
     display([...batch])
    }
   }
   return batch===queue&&!batch.length
  }finally{
   if(batch===queue)cancel()
  }
 }
 return {add,cancel}
}
