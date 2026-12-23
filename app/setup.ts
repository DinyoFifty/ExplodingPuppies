import type {Command,ExtraId,Pack,View} from '../game/model.ts'

export type Toggle=
 | {action:'revive'|'curse'|'meter'|'combos'|'quick'|'untimed'|'full'}
 | {action:'pack';pack:Pack}
 | {action:'extraPuppies';v:'on'|'off';target?:ExtraId|'all'}

// A bulk selection or turning the expansion off affects every card in it.
export function pendingToggle(pending:Toggle[],next:Toggle){
 return pending.find(c=>{
  if(c.action!==next.action)return false
  if(c.action==='pack'&&next.action==='pack')return c.pack===next.pack
  if(c.action==='extraPuppies'&&next.action==='extraPuppies')
   return !c.target||!next.target||c.target==='all'||next.target==='all'||c.target===next.target
  return true
 })
}

// Only independent lobby switches can wait behind a save. Each command
// uses the step from the preceding acknowledgement, never a predicted step.
export function switchQueue(display:(pending:Toggle[])=>void){
 let queue:Toggle[]=[]
 function cancel(){
  if(!queue.length)return
  queue=[]
  display([])
 }
 async function add(c:Toggle,room:()=>View|null,send:(command:Command)=>Promise<boolean|undefined>){
  const origin=room()
  if(!origin||origin.phase!=='lobby'||origin.host!==origin.me||origin.spectator||pendingToggle(queue,c))return
  const batch=queue
  batch.push(c)
  display([...batch])
  if(batch.length>1)return
  try{
   while(batch.length){
    const r=room()
    if(!r||r.phase!=='lobby'||r.code!==origin.code||r.leaseEpoch!==origin.leaseEpoch||
       r.me!==origin.me||r.host!==r.me||r.spectator||r.round!==origin.round)break
    const next=batch[0],step=r.step
    if(next.action==='full'&&r.players.length>3)break
    if(!await send({...next,step})||batch!==queue)break
    if((room()?.step??step)<=step)break
    batch.shift()
    display([...batch])
   }
  }finally{
   if(batch===queue)cancel()
  }
 }
 return {add,cancel}
}
