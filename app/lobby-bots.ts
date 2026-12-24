import {capacity,lobbyBot,type View,type Command} from '../game/model.ts'

type Seat=View['players'][number]
export type BotEdit={add:Seat}|{remove:string}
type Read=()=>View|null
type Send=(command:Command)=>Promise<boolean|undefined>

// A join between writes can claim a pending name or pup. Resolve collisions
// the same way in the preview and the next request, without rerolling on render.
function available(players:Seat[],seat:Seat){
 if(!players.some(p=>p.dog===seat.dog||p.name.toLowerCase()===seat.name.toLowerCase()))return seat
 return {...seat,...lobbyBot(players,choices=>choices[0],seat)}
}

// Drafts are host-only. Never persist them or feed them to the socket, leases
// or command sequence. A confirmed human seat always wins a capacity race.
export function previewBots(room:View,edits:BotEdit[]):View{
 if(!edits.length)return room
 const players=room.players.slice()
 for(const edit of edits){
  if('add' in edit){
   if(players.length<capacity())players.push(available(players,edit.add))
  }else{
   const i=players.findIndex(p=>p.bot&&p.id===edit.remove)
   if(i>=0)players.splice(i,1)
  }
 }
 return {...room,players,first:players.some(p=>p.id===room.first)?room.first:room.host}
}

function hosting(r:View|null,origin:View):r is View{
 return !!r&&r.phase==='lobby'&&!r.spectator&&r.host===r.me&&r.me===origin.me&&
  r.code===origin.code&&r.round===origin.round&&r.leaseEpoch===origin.leaseEpoch
}

export function botQueue(display:(edits:BotEdit[])=>void){
 let queue:BotEdit[]=[],serial=0
 // Keep the draft row mounted when its server ID arrives. The response can
 // beat React's next paint, so the old X handler must still identify that bot.
 const rows=new Map<string,string>()
 const key=(id:string)=>rows.get(id)??id
 function interrupt(){
  if(!queue.length)return
  queue=[]
  display([])
 }
 function cancel(){
  rows.clear()
  interrupt()
 }
 async function change(remove:string|undefined,read:Read,send:Send,seen?:View){
  const origin=read()
  if(!origin||!hosting(origin,seen??origin))return
  const batch=queue
  const {players}=previewBots(origin,batch)
  if(remove){
   const seat=players.find(p=>p.bot&&(p.id===remove||key(p.id)===remove))
   if(!seat)return
   remove=seat.id
   const i=batch.findIndex(e=>'add' in e&&e.add.id===remove)
   // No round trip for a bot removed before its add left this browser.
   if(i>0){
    batch.splice(i,1)
    display(batch.slice())
    return
   }
   batch.push({remove})
  }else{
   if(players.length>=capacity())return
   const pup=lobbyBot(players,items=>items[Math.floor(Math.random()*items.length)])
   batch.push({add:{...pup,id:'draft-'+(++serial),bot:true,dead:false,away:false,
    wins:0,played:0,draws:0,saves:0,count:0,marks:[],god:false}})
  }
  display(batch.slice())
  if(batch.length>1)return
  try{
   while(batch.length){
    const before=read()
    if(!hosting(before,origin))break
    const edit=batch[0]
    if('remove' in edit&&!before.players.some(p=>p.id===edit.remove&&p.bot))break
    let command:Command
    if('add' in edit){
     const {name,dog}=available(before.players,edit.add)
     command={action:'bot',name,dog}
    }else command={action:'kick',target:edit.remove}
    const ok=await send({...command,step:before.step})
    const after=read()
    if(!ok||batch!==queue||!hosting(after,origin)||after.step<=before.step)break
    if('add' in edit){
     // The server issues seat IDs. Resolve an X tapped during this POST by
     // the newly created bot alone, never a row number, nickname or dog.
     const added=after.players.filter(p=>p.bot&&!before.players.some(q=>q.id===p.id))
     if(added.length!==1)break
     rows.set(added[0].id,edit.add.id)
     const i=batch.findIndex(e=>'remove' in e&&e.remove===edit.add.id)
     if(i>=0)batch[i]={remove:added[0].id}
    }else if(after.players.some(p=>p.id===edit.remove))break
    for(const id of rows.keys())if(!after.players.some(p=>p.bot&&p.id===id))rows.delete(id)
    batch.shift()
    display(batch.slice())
   }
  }finally{
   if(batch===queue)interrupt()
  }
 }
 return {change,cancel,interrupt,key}
}
