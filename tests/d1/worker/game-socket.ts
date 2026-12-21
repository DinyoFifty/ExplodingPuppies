import {allowedOrigin} from '../../../worker/origin.ts'
import {permitted,slowDown} from '../../../game/limits.ts'
import {handle} from '../../../game/service.ts'

// The socket carries exactly one read/heartbeat at a time. Mutations stay
// on HTTP, and all bot moves use the same durable transaction as a move.
export async function acceptGameSocket(request:Request,db:D1Database,ctx:ExecutionContext,draining:()=>boolean){
 if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426})
 if(!allowedOrigin(request))return new Response(null,{status:403})
 if(!await permitted(db,'socket',undefined,request.headers.get('CF-Connecting-IP'),Date.now()))return slowDown()
 const [client,server]=Object.values(new WebSocketPair())
 server.accept()
 let busy=false,interval=0,frames=0
 const close=(code:number,why:string)=>{try{server.close(code,why)}catch{}}
 server.addEventListener('message',event=>{
  if(Date.now()-interval>=1000){interval=Date.now();frames=0}
  if(++frames>20){close(1008,'Slow down');return}
  if(draining()){close(1012,'Restart');return}
  if(typeof event.data!=='string'||event.data.length>2048||new TextEncoder().encode(event.data).length>2048){
   close(1009,'Payload too large');return
  }
  if(event.data==='ping'){server.send('pong');return}
  if(busy){close(1008,'Wait for the current snapshot');return}
  try{
   const input=JSON.parse(event.data)
   if(!['view','spectate'].includes(input?.action))throw Error()
  }catch{close(1008,'Expected a room snapshot request');return}
  busy=true
  const pending=handle(new Request(request.url,{method:'POST',headers:{'Content-Type':'application/json'},body:event.data}),db)
   .then(async result=>{
    const data=await result.text()
    if(server.readyState===1)server.send('{"status":'+result.status+',"data":'+data+'}')
   }).catch(()=>close(1011,'Retry')).finally(()=>{busy=false})
  ctx.waitUntil(pending)
 })
 return new Response(null,{status:101,webSocket:client})
}
