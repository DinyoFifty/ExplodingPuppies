// Per warm instance. Fixed keys, no retained samples, identifiers or timers.
export const limits={actionMs:250,frameBytes:65536,broadcastBytes:262144,sockets:24,roomBytes:262144}
type Metric=keyof typeof limits
const encoder=new TextEncoder()
const sample=()=>({count:0,last:0,max:0,total:0,exceeded:0,warnedAt:-Infinity})
export class RoomMetrics{
 readonly values={actionMs:sample(),frameBytes:sample(),broadcastBytes:sample(),sockets:sample(),roomBytes:sample()}
 recipients=0
 failures=0
 skipped=0
 retries=0
 private polls=0
 observe(key:Metric,value:number,now=Date.now()){
  const m=this.values[key]
  m.count++
  m.last=value
  m.max=Math.max(m.max,value)
  m.total+=value
  if(value<=limits[key])return
  m.exceeded++
  if(now-m.warnedAt<60000)return
  m.warnedAt=now
  try{console.warn(JSON.stringify({event:'room.threshold',metric:key,value:Math.ceil(value),limit:limits[key]}))}catch{this.skipped++}
 }
 action(action:string,status:number,start:number,data:string,changed:boolean,retries:number){
  if(status>=400)this.failures++
  this.retries+=retries
  const elapsed=Math.max(0,performance.now()-start)
  if(elapsed<=limits.actionMs&&!changed&&status<400&&(action==='view'||action==='spectate')&&this.polls++%100!==0){
   this.skipped++
   return
  }
  this.observe('actionMs',elapsed)
  if(changed||!this.values.roomBytes.count)this.observe('roomBytes',encoder.encode(data).byteLength)
 }
 frame(body:string,recipients?:number){
  const bytes=encoder.encode(body).byteLength
  this.observe('frameBytes',bytes)
  if(recipients!==undefined){
   this.recipients+=recipients
   this.observe('broadcastBytes',bytes*recipients)
  }
 }
 sockets(list:WebSocket[]){
  this.observe('sockets',list.reduce((n,ws)=>n+Number(ws.readyState===1),0))
 }
}
