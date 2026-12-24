import type {Room} from './engine.ts'

// Append only within schema 1. Unknown command strings and error text never
// enter the ring. Seat ordinals refer only to the roster at this revision.
const actions=('unknown create join rejoin leave forget save disconnect view spectate pups pause resume '+
 'preferences bot kick pack preset reaction revive meter curse extraPuppies combos full quick untimed first start lobby '+
 'botSpeed arrange preview play choose draw blind bark shuffleNow feedNow alterNow cancelNow cancelShuffle alarm').split(' ')
const reasons=['ok','duplicate','stale','conflict','ignored','lease','denied','invalid','invariant','damaged','busy',
 'internal','timeout','bot','reaction','controller','retry','turn','pending','window'] as const
const phases=['unknown','lobby','play','end']
const outcomes=['applied','rejected','advanced','observed']
const transports=['http','socket','system']
const flags=['recover','disconnect','pause','wake','transfer','controller','opened','closed','ended','retry','rebind'] as const
type Flag=typeof flags[number]
const index=(list:readonly string[],value:string)=>Math.max(0,list.indexOf(value))
const bounded=(n:number,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0?Math.min(n,max):0
function position(r:Room){
 return [bounded(r.step),bounded(r.turn),index(phases,r.phase),bounded(r.queue.length,64)]
}
export class RoomTrace{
 actor=0
 before=[0,0,0,0]
 after?:number[]
 window?:number
 reason:typeof reasons[number]='ok'
 advance:''|'bot'|'timeout'|'controller'|'reaction'=''
 changes=0
 retries=0
 readonly action:string
 readonly transport:'http'|'socket'|'system'
 constructor(action:string,transport:RoomTrace['transport']){
  this.action=action
  this.transport=transport
 }
 flag(name:Flag){this.changes|=1<<flags.indexOf(name)}
 begin(r:Room,guest:string){
  this.before=position(r)
  this.actor=r.players.findIndex(p=>p.guest===guest)+1
  this.window=r.queue[0]?.windowId
  this.advance=''
 }
 // Invoked only after winning the conditional write.
 commit(r:Room,guest:string){
  this.after=position(r)
  if(!this.advance)this.actor||=r.players.findIndex(p=>p.guest===guest)+1
  if(r.phase==='end'&&this.before[2]!==index(phases,'end'))this.flag('ended')
  if(r.queue[0]?.windowId!==this.window){
   if(this.window)this.flag('closed')
   if(r.queue[0]?.windowId)this.flag('opened')
  }
 }
 finish(status:number){
  if(this.reason==='ok'&&status>=400)this.reason=status===403?'denied':status===409?'conflict':
   status===422?'damaged':status===503?'busy':status>=500?'internal':'invalid'
  if(this.reason!=='ok')return 'rejected'
  if(this.advance&&this.after){this.reason=this.advance;return 'advanced'}
  return this.after?'applied':'observed'
 }
}

export function pack(trace:RoomTrace,sequence:number,now:number,from:number,to:number,outcome:string){
 // Numeric tuple keeps even the maximum counters under 256 bytes.
 return JSON.stringify([1,bounded(sequence),bounded(Math.floor(now/1000)),bounded(trace.actor,10),
  index(actions,trace.action),index(transports,trace.transport),index(outcomes,outcome),
  index(reasons,trace.reason),bounded(from),bounded(to),...trace.before,...(trace.after??trace.before),
  bounded(trace.changes,65535),bounded(trace.retries,10)])
}
export function unpack(data:string){
 const a=JSON.parse(data)
 if(!Array.isArray(a)||a.length!==20||a[0]!==1||!a.every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Invalid diagnostic')
 const state=(i:number)=>({step:a[i],turn:a[i+1],phase:phases[a[i+2]],queueDepth:a[i+3]})
 return {schema:a[0],sequence:a[1],timestamp:a[2],actor:a[3],action:actions[a[4]],transport:transports[a[5]],
  outcome:outcomes[a[6]],reason:reasons[a[7]],previousRevision:a[8],revision:a[9],before:state(10),after:state(14),
  flags:flags.filter((_,i)=>a[18]&(1<<i)),retries:a[19]}
}
