import {parseArgs} from 'node:util'
import {execFileSync} from 'node:child_process'
import {apply,createRoom,Invalid,tick,view} from '../game/engine.ts'
import {checkHandIds,StateInvariantError} from '../game/integrity.ts'
import {validateGameState} from '../game/lifecycle.ts'
import {botPace,packList,revealMs,turnMs} from '../game/model.ts'
import {displaySeat,entityFor} from '../game/entities.ts'
import {seeded,stream} from './simulation-tools.mjs'
import {expect,service,SyncError} from './stress-service.mjs'

const {values}=parseArgs({options:{
 seed:{type:'string'},games:{type:'string'},replay:{type:'string'},json:{type:'boolean'},edges:{type:'boolean'}
}})
function integer(value,min){
 const n=Number(value)
 if(!/^\d+$/.test(value)||!Number.isSafeInteger(n)||n<min||n>=0xffffffff)throw Error('Invalid seed or game count')
 return n
}
if(values.replay!==undefined&&(values.seed!==undefined||values.games!==undefined||values.edges))throw Error('Use --replay alone or --seed with --games')
const first=integer(values.replay??values.seed??'0',0)
const games=values.replay?1:integer(values.games??'3000',1)
if(first+games>0xffffffff)throw Error('Seed range overflow')
// Pinned regressions and mixed human/bot schedules. Replay derives the
// entire scenario from the seed, independent of batch position.
const edges=[284,316,1624,2164,524,90000,90001,90002,90003,90004]
const report={
 harness:'tests/stress.mjs',baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),firstSeed:first,
 requestedGames:games,games:0,edgeSeeds:[],completed:0,byPlayers:{},transitionsValidated:0,checks:0,
 chaos:{play:0,draw:0,rapid:0,duplicates:0,outOfTurn:0,disconnects:0,reconnects:0,pendingReconnects:0,oldLeases:0,handoffs:0,delayed:0,overtaken:0},
 coverage:{},longestTurn:{moves:0},longestGame:{moves:0},mostTurns:{turns:0},
 invariantFailures:0,syncFailures:0,otherFailures:0,failures:[]
}
const cover=k=>report.coverage[k]=(report.coverage[k]??0)+1
const policies=['aggressive','defensive','conservative','random']
function choose(v,policy,rng){
 const actions=v.hand.flatMap(({k},i)=>v.legal[i]&&k!=='god'?[i]:[])
 const preferred=policy==='aggressive'?['attack','reverse2','self','curse','hipBat','mark']:
  policy==='defensive'?['skip','reverse','super','see','alter','see5','alter5']:[]
 const slot=actions.find(i=>preferred.includes(v.hand[i].k))
 if(slot!=null)return {action:'play',slots:[slot]}
 if(!actions.length||rng()%10<(policy==='conservative'?7:2))return {action:'draw'}
 return {action:'play',slots:[actions[rng()%actions.length]]}
}

const roomService=service()
async function game(seed,ctx){
 const n=2+seed%5,policy=policies[Math.floor(seed/5)%4]
 const config=stream(seed^0x612d),rng=stream(seed^0xbacf)
 const {begin,validate,counts,network}=ctx
 report.byPlayers[n]=(report.byPlayers[n]??0)+1
 cover(policy)
 begin('create',1000)
 let r=createRoom('ABCDEFG','host',{name:'Host'},1000)
 validate(r,true)
 function act(action,fields={}){
  begin(action,r.time+1)
  apply(r,'host',{action,step:r.step,...fields},r.time+1)
  checkHandIds(r,true)
  validate(r,true)
 }
 for(let i=1;i<n;i++){
  if(i===1&&seed>=90000&&seed<=90004){
   begin('join',r.time+1)
   apply(r,'guest',{action:'join',name:'Guest'},r.time+1)
   validate(r,true)
  }else act('bot')
 }
 const all=seed%4===0
 if(!all)for(const pack of packList.slice(1))if(config()%2)act('pack',{pack})
 if(all||config()%2)act('extraPuppies',{v:'on'})
 for(const flag of ['curse','combos','revive','quick','full']){
  if((all&&['curse','combos'].includes(flag))||config()%2)act(flag)
 }
 act('start')
 for(let i=0;i<seed%4&&r.players.some(p=>p.bot);i++)act('botSpeed',{v:String(r.botTier??0),match:r.match})
 cover('tier'+(r.botTier??0))
 cover(r.revive?'zombie':'regular')
 cover(r.quick?'quick':'normal')
 if(r.curse)cover('curse')
 if(r.combos)cover('combos')
 if(r.extraPuppies?.enabled)cover('extras')
 if(r.packs.length<packList.length)cover('subset')
 const dropAt=1+network()%15
 let dropped=false,moves=0,length=0,wrong=false
 while(r.phase==='play'){
  if(moves>=3000)throw Error('move cap')
  const turn=r.turn
  if(!dropped&&moves&&(moves>=dropAt||r.queue.length&&network()%4===0)){
   r=await roomService.inject(r,ctx)
   dropped=true
  }
  const host=r.players[0]
  if(!moves){
   const move=choose(view(r,'host',r.time),policy,rng)
   r=await roomService.inject(r,ctx,move)
  }else if(!r.queue.length&&displaySeat(r,r.active)===host.id){
   const move=choose(view(r,'host',r.time),policy,rng)
   act(move.action,move)
  }else{
   if(!r.queue.length&&entityFor(r,host).id!==r.active&&(!wrong||network()%12===0)){
    const before=JSON.stringify(r)
    begin('out-of-turn',r.time)
    let rejected=false
    try{apply(r,'host',{action:'draw',step:r.step},r.time)}
    catch(e){
     if(!(e instanceof Invalid))throw e
     const team=entityFor(r,host)
     rejected=e.message==='Wait for your turn.'||
      e.message==='Another teammate controls this action.'&&team.members&&team.activeMember!==host.id
    }
    validate(r,false)
    expect(rejected&&before===JSON.stringify(r),'illegal draw')
    wrong=true
    counts.outOfTurn++
   }
   let changed=false
   for(const delay of [botPace(r).move+1,revealMs+1,turnMs+1]){
    const now=r.time+delay
    begin('tick',now)
    changed=tick(r,now)
    if(changed)checkHandIds(r,true)
    validate(r,changed)
    if(changed)break
   }
   if(!changed)throw Error('clock stalled')
  }
  moves++;length++
  if(length>report.longestTurn.moves)report.longestTurn={moves:length,seed,turn}
  if(turn!==r.turn)length=0
  if(r.queue[0]?.type==='block')cover('nopeWindows')
  if(r.queue[0]?.n>0&&r.queue[0].type==='block')cover('counters')
  if(r.chain?.length>1)cover('stackedAttacks')
 }
 if(ctx.requireHandoff)expect(dropped,'missing pinned reconnect')
 expect(r.phase==='end'&&(r.winner||!r.deck.length&&r.discard.every(k=>k==='twins')),'invalid finish')
 if(r.teams?.length)cover('teamGames')
 if(r.teams?.length>1)cover('multipleTeams')
 if(moves>report.longestGame.moves)report.longestGame={moves,seed}
 if(r.turn>report.mostTurns.turns)report.mostTurns={turns:r.turn,seed}
}
async function run(seed){
 report.games++
 if(edges.includes(seed))report.edgeSeeds.push(seed)
 const recent=[]
 let at=0,index=0,invariant
 const ctx={requireHandoff:seed===284||seed===316,counts:report.chaos,network:stream(seed^0x3745),
  begin(kind,now){
   at=now;index++
   recent.push(kind)
   if(recent.length>32)recent.shift()
  },
  validate(r,changed){
   validateGameState(r)
   if(invariant)throw new StateInvariantError()
   report.checks++
   if(changed)report.transitionsValidated++
  }}
 // Keep structured error events on stderr and detect failures caught inside
 // dispatch, including fallback to a valid checkpoint.
 const error=console.error
 console.error=(line,...rest)=>{
  if(typeof line==='string'&&line.startsWith('{"event":"game.invariant"'))invariant=JSON.parse(line).reason
  error(line,...rest)
 }
 try{
  await seeded(seed,()=>game(seed,ctx))
  report.completed++
 }catch(e){
  const type=invariant||e instanceof StateInvariantError?'invariant':e instanceof SyncError||e.code==='ERR_ASSERTION'?'sync':'other'
  report[type+'Failures']++
  const reason=invariant??(e instanceof SyncError||['clock stalled','move cap'].includes(e.message)?e.message:e.name)
  report.failures.push({type,reason,seed,index,at,recent,replay:'node tests/stress.mjs --replay '+seed})
 }finally{console.error=error}
}
const info=console.info
console.info=(kind,...args)=>{if(kind!=='room')info(kind,...args)}
try{
 for(let i=0;i<games;i++)await run(first+i)
 if(values.edges)for(const seed of edges)if(seed<first||seed>=first+games)await run(seed)
}finally{console.info=info;roomService.close()}
if(values.json)console.log(JSON.stringify(report,null,2))
else{
 console.log(`${report.completed}/${report.games} games | ${report.transitionsValidated} validated transitions | ${report.checks} checks`)
 console.log('Chaos',report.chaos)
 console.log('Longest turn',report.longestTurn,'Longest game',report.longestGame,'Most turns',report.mostTurns)
 console.log(`${report.invariantFailures} invariant failures | ${report.syncFailures} sync failures | ${report.otherFailures} other failures`)
 for(const f of report.failures)console.log(f.type,f.reason,'operation',f.index,f.replay)
}
if(report.failures.length)process.exitCode=1
