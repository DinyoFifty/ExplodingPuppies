import {canChangeSpeed,speedIndex,stepSpeed,type Command,type View} from '../game/model.ts'

function controls(room:View|null,origin:View):room is View{
 return !!room&&!room.spectator&&room.code===origin.code&&room.match===origin.match&&
  room.host===origin.host&&room.me===origin.me&&room.leaseEpoch===origin.leaseEpoch&&
  canChangeSpeed(room,room.me)
}

// Only the control previews the desired tier. Polling, bot pacing and all
// decisions keep using the last confirmed room. Opposite taps can cancel
// each other while the first step is on the wire.
export function speedQueue(display:(tier:number|undefined)=>void){
 let draft:{tier:number}|undefined
 function cancel(){
  if(!draft)return
  draft=undefined
  display(undefined)
 }
 async function change(by:'+'|'-',origin:View,read:()=>View|null,send:(c:Command)=>Promise<boolean|undefined>){
  const room=read()
  if(!controls(room,origin))return
  const tier=draft?.tier??origin.botTier??0
  const next=stepSpeed(tier,by)
  if(next===tier)return
  if(draft){
   draft.tier=next
   display(next)
   return
  }
  if(tier!==(room.botTier??0))return
  const batch={tier:next}
  draft=batch
  display(next)
  let confirmed=tier
  try{
   while(draft===batch&&speedIndex(confirmed)!==speedIndex(batch.tier)){
    const v=speedIndex(confirmed)<speedIndex(batch.tier)?'+':'-'
    const ok=await send({action:'botSpeed',match:origin.match,botTier:confirmed,v})
    const after=read()
    if(!ok||!controls(after,origin)||(after.botTier??0)!==stepSpeed(confirmed,v))break
    confirmed=after.botTier??0
   }
  }finally{
   if(draft===batch)cancel()
  }
 }
 return {change,cancel}
}
