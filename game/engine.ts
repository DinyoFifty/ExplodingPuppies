import type {RoomTrace} from './diagnostics.ts'
import {initialDraft,validDraft,validOrder,type Draft} from './draft.ts'
import {hazardBalance,mergeTwins,promoteClaim,twinsSizes,twinsTargets} from './twins.ts'
import {assertInventory,checkHandIds,inventory,boundEvents,invariantFailure} from './integrity.ts'
import {accessFor,actorFor,actors,availableMembers,displaySeat,entityFor,individual,queuedFor,rotateTeam,twinsEnabled,type Team} from './entities.ts'
import {limitName,cleanName,validAvatar} from './profile.ts'
import {awards,credit,firstOut,cue,measure,payTurn,stackAttack,startStudy,used,type Study} from './rounds.ts'
import {faceUp,flip,reorder,putAt,takeAt,finalTwins,needsDead,autoDiscard,recoverable,removeDiscard} from './pile.ts'
import {afterRemoval,arrange,forgetPile,hazard,known,placement,remap,remember,threatens,type Memory} from './memory.ts'
import {parsePreset,boostCount,godBoostEnabled,protectedCards,quickCutSize,extraPreview,enhancedCard,plusEffects,roomSchema,paletteFor,packList,counts,requestCards,botPaces,botPace,stepSpeed,canChangeSpeed,deckVersion,capacity,lobbyBot,turnMs,revealMs,pups,title,match,specialPair,label,stackOrder,readReactions,targetKind,validTarget,towerSize,isQueuedAction,handSlots,type NowKind} from './model.ts'
import type {Key,Player,View,Table,Note,Steal,Command,Prompt,Option,Item,Reactions,ReactionType} from './model.ts'
export type Seat=Player & {removed?:boolean;layout?:string[];guest:string; hand:Item[]; cause:Key|null; deaths:number; prefs?:Reactions}
// One ordered queue for the table. The owner is an entity, an explicit
// controller is an individual member of that entity.
type Job={type:string;windowId?:number;playedBy?:string;fromMember?:string;nopeBy?:string;draft?:Draft;boosts?:number;teamSize?:number;plusUsed?:number;twins?:string[];enhanced?:boolean;cloneOK?:boolean;lift?:boolean;discardAt?:number; who:string; controller?:string; k?:Key; to?:string; v?:string; n?:number; ids?:string[]; until?:number; seq?:Key[]; seen?:string[]; pass?:string[]; aim?:string; as?:string; eligible?:string[]; auto?:Record<string,number>}
// Keep the original shuffles field so paused rooms can resume queued NOW plays.
type NowRequest={plusIds?:string[];controller?:string;plusId?:string;who:string;cardId:string;kind?:NowKind;target?:string}
type RoomNote=Note&{for?:string;marked?:string}
export type Room=Table&{supply?:Partial<Record<Key,number>>;teams?:Team[];teamTurnAt?:number;retiredBoom?:number;exposed?:number[];archaeologyClones?:number[];schemaVersion?:number;leaseCounter?:number;invites?:{guest:string;name:string;dog:number}[];known?:Memory;watchedBooms?:Record<string,number[]>;study?:Study;steals?:Steal[];players:Seat[];deck:Key[];discard:Key[];queue:Job[];shuffles?:NowRequest[];stash?:Key[];barkSpent?:boolean;log:RoomNote[];earlierLog?:RoomNote[];serial:number;playedTurn:number;choices:Key[]}
export class Invalid extends Error {}
export function check(value:unknown, why:string): asserts value {if(!value) throw new Invalid(why)}
export function checkRoomEnabled(r:Room){
 check(twinsEnabled||r.teams===undefined&&(r.deckVersion??0)<13,'Twins is disabled for this room.')
}
const rand=(n:number)=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*n)
const pick=<T,>(a:T[]):T=>a[rand(a.length)]
export const id=()=>crypto.randomUUID()
export const roomCode=()=>Array.from({length:7},()=>pick([...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'])).join('')
function mix<T>(a:T[]){for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function seat(r:Room,s:string,controller?:string){
 const team=r.teams?.find(t=>t.id===s)
 return team?actorFor(r,team,controller):r.players.find(p=>p.id===s)!
}
const acting=(r:Room,j:{who:string;controller?:string})=>seat(r,j.who,j.controller)
// A handoff changes who decides next, never who already played or drew.
const author=(r:Room,j:Job)=>seat(r,j.who,j.playedBy??j.controller)
const fromSeat=(p?:Seat)=>({to:p?.id,...(p&&individual(p)!==p&&{fromMember:individual(p).id})})
const declared=(p:Seat)=>individual(p)===p?{}:{controller:individual(p).id,playedBy:individual(p).id}
const assigned=(p:Seat)=>individual(p)===p?{}:{controller:individual(p).id}
// The picker shows the current controller at the team's turn position.
// Only the target is translated. The caller always comes from the lease.
const targetOwner=(r:Room,id?:string)=>r.teams?.find(t=>t.activeMember===id)?.id??id
const live=(r:Room)=>actors(r).filter(p=>!p.dead)
const dead=(r:Room)=>actors(r).filter(p=>p.dead)
const revivalsEnabled=(r:Room)=>r.revive&&!finalTwins(r)
const canRevive=(r:Room)=>revivalsEnabled(r)&&dead(r).length>0
const cardLabel=(r:Room,k:Key)=>k==='zombie'?label(k,revivalsEnabled(r)):title(k)
const has=(p:Seat,k:Key)=>p.hand.some(c=>c.k===k)
const bot=(p:Seat)=>p.bot||p.away
const wild=(r:Room)=>!actors(r).some(p=>has(p,'god'))&&!r.deck.includes('god')
const job=(type:string,who:string,more:Partial<Job>={}):Job=>({type,who,...more})
// A private choice stays with the member who received it, including across
// a later turn rotation. A disconnect may reassign that specific job.
const decision=(type:string,p:Seat,more:Partial<Job>={})=>job(type,p.id,{...more,...assigned(p)})
const push=(r:Room,...jobs:Job[])=>r.queue.unshift(...jobs)
const top=(r:Room)=>r.discard.at(-1)
const discard=(r:Room,k:Key)=>{if(k!=='god')r.discard.push(k)}
function log(r:Room,text:string,key?:Key,who?:string,marked?:string){
 r.log.unshift({text,key,seq:++r.serial,for:who,marked})
 // Keep only recent events in live updates. Append older entries in time order.
 if(r.log.length>55)(r.earlierLog??=[]).push(r.log.pop()!)
 return r.log[0]
}
// Keep the first owner of each pup, including seats in older shared rooms.
export function uniquePups(r:Room){
 const seen=new Set<number>()
 let changed=false
 for(const p of r.players){
  if(seen.has(p.dog)||!pups[p.dog]){
   p.dog=pups.findIndex((_,i)=>!r.players.some(q=>q.dog===i))
   check(p.dog>=0,'No pups left in this room.')
   changed=true
  }
  seen.add(p.dog)
 }
 return changed
}
function join(r:Room,guest:string,c:Command,isBot=false){
 check(r.phase==='lobby','This round has started. Join when the room returns to the lobby.')
 check(r.players.length<capacity(),'Room full. Up to ten players per table.')
 const name=cleanName(c.name)
 check(name && name===limitName(name),'Use a name between 1 and 16 characters.')
 check(!r.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'That name is in use. Pick another one.')
 const dog=validAvatar(c.dog)?c.dog:0
 const p:Seat={guest,id:id(),name,dog,bot:isBot,wins:0,away:false,dead:false,hand:[],draws:0,saves:0,played:0,deaths:0,cause:null}
 if(c.prefs&&!isBot)p.prefs=readReactions(c.prefs)
 r.players.push(p)
 uniquePups(r)
 if(r.invites)r.invites=r.invites.filter(i=>i.guest!==guest)
 if(!r.host)r.host=r.first=p.id
}
export function createRoom(code:string,guest:string,c:Command,now:number):Room{
 const r:Room={schemaVersion:roomSchema,code,palette:paletteFor(code),host:'',first:'',phase:'lobby',reaction:10,packs:[...packList],meter:false,combos:false,curse:false,quick:false,full:false,revive:true,step:1,match:'',turn:0,active:'',direction:1,debt:1,attacked:false,
  log:[],winner:'',time:now,round:0,players:[],deck:[],discard:[],queue:[],serial:0,playedTurn:0,choices:[]}
 join(r,guest,c);return r
}
function start(r:Room,now:number){
 const n=r.players.length
 check(n>=2 && n<=capacity(),'Add a bot or invite a friend first.')
 delete r.earlierLog
 delete r.exposed;delete r.archaeologyClones
 delete r.botTier;forgetPile(r);delete r.cues;delete r.chain
 delete r.shuffles
 delete r.steals
 delete r.stash
 delete r.barkSpent
 const pool=counts(r.packs,n,r.full,r.revive,false,r.curse,deckVersion,r.extraPuppies)
 const expected={...pool}
 const z=pool.zombie||0,imp=!!pool.implode, explosives=pool.boom||0
 const saves:Key[]=Array<Key>(z).fill('zombie')
 const starters=saves.splice(0,n)
 r.choices=(Object.keys(pool) as Key[]).filter(k=>pool[k]!>0)
 if(r.packs.includes('good'))r.choices.push('god')
 delete pool.defuse;delete pool.zombie;delete pool.boom;delete pool.implode
 const pile:Key[]=[]
 for(const k of Object.keys(pool) as Key[]) for(let j=0;j<pool[k]!;j++)pile.push(k)
 pile.push(...saves)
 mix(pile)
 // The six hidden cards belong to the Tower. Keep the protected faces,
 // including all Extra Puppies, in circulation.
 if(pool.tower){
   r.stash=[]
   for(let i=pile.length-1;i>=0&&r.stash.length<towerSize;i--){
     if(!protectedCards.has(pile[i]))r.stash.push(pile.splice(i,1)[0])
   }
   check(r.stash.length===towerSize,'Not enough cards for the Tower.')
 }
 r.players.forEach((p,i)=>{
   delete p.layout;delete p.barking;delete p.tower;delete p.claim;delete p.hipBat;delete p.outTurn;delete p.placement;delete p.cursed;delete p.curseUntilDraw
   const hand=mix([starters[i],...pile.splice(0,7)]).map(k=>({k}))
   Object.assign(p,{hand,dead:false,cause:null,deaths:0,played:0,draws:0,saves:0})
 })
 if(r.quick){
   const removed=pile.splice(0,quickCutSize(pile.length))
   for(const k of removed){
    if(protectedCards.has(k))pile.push(k)
    else expected[k]=expected[k]!-1
   }
 }
 const total=explosives+Number(imp)
 if(imp)pile.push('implode')
 for(let i=Number(imp);i<total;i++)pile.push('boom')
 Object.assign(r,{phase:'play',balanced:true,deckVersion,match:id(),deck:mix(pile),log:[],turn:1,active:r.first,direction:1,attacked:false,debt:1,winner:'',discard:[],queue:[],round:r.round+1,playedTurn:0})
 checkHandIds(r,true)
 assertInventory(r,expected)
 // The Quick cut is random. The original physical supply is private to this deal.
 r.supply=expected
 startStudy(r,now)
 log(r,seat(r,r.active).name+' goes first. '+total+' hazards in the pile.')
}
function next(r:Room,direction=r.direction){
 const order=actors(r),i=order.findIndex(p=>p.id===r.active)
 for(let j=1;j<=order.length;j++){
  const p=order[(i+j*direction+order.length)%order.length]
  if(!p.dead)return p.id
 }
 return ''
}
function discardBarks(r:Room){
 if(r.barkSpent){r.discard.push('bark','bark');delete r.barkSpent}
}
function passControl(r:Room,to:string){
 if(to===r.active)return
 rotateTeam(r)
 delete r.teamTurnAt
 r.active=to
 if(seat(r,to).hipBat)r.queue.push(job('batDiscard',to,{k:'hipBat'}))
}
function advance(r:Room,all=false,reverse=false){
 discardBarks(r)
 if(--r.debt<1||all||seat(r,r.active).dead){passControl(r,next(r));r.debt=1;r.attacked=false}
 else if(reverse)rotateTeam(r)
 else delete r.teamTurnAt
 payTurn(r)
 r.turn++;r.playedTurn=0
}
function attack(r:Room,to:string,n:number,k:Key,by?:string){
 discardBarks(r)
 if(k==='self')for(const member of participants(r,seat(r,to)))credit(r,member,'targeted')
 stackAttack(r,to,n,k,by);passControl(r,to);r.turn++;r.playedTurn=0
 log(r,seat(r,to).name+' owes '+r.debt+' turns.',k)
}
// An interception lives on the table until a draw or an elimination.
// The physical card may have been Clone. God Dog always returns to the mat.
function releaseClaim(r:Room,p:Seat,drawn=false){
 const claim=p.claim
 if(!claim)return
 if(drawn&&claim.remaining&&claim.remaining>1){
   claim.remaining--
   return seat(r,claim.by)
 }
 delete p.claim
 const team=r.teams?.find(t=>t.id===p.id)
 if(team)promoteClaim(r,team)
 // Enhanced claims use a counter. Both physical cards stay in discard.
 if(!claim.remaining)discard(r,claim.card)
 return seat(r,claim.by)
}
function participants(r:Room,p:Seat){
 const team=r.teams?.find(t=>t.id===p.id)
 return team?r.players.filter(q=>team.members.includes(q.id)):[p]
}
function finish(r:Room,winner?:Seat){
 discardBarks(r)
 // Simultaneous hazards may end the round while another placement is pending.
 for(const j of r.queue){
  if(j.type==='insert'||j.type==='danger'&&j.k==='boom')r.deck.push(j.k!)
 }
 if(winner){
  for(const member of participants(r,winner))member.wins++
  if(r.teams){
   winner.placement=1
   // A revival or a later merger can change the final number of places.
   // Order only final eliminations, including consecutive deaths in one turn.
   dead(r).sort((a,b)=>(b.outTurn??0)-(a.outTurn??0)||(a.placement??0)-(b.placement??0))
    .forEach((q,i)=>{q.placement=i+2})
  }
 }
 // This runs once inside the same room transaction as the win. Do not
 // reconstruct missed totals for an older lobby or a newly joined seat.
 for(const person of r.players){
  const total=person.session??={rounds:0,played:0,saves:0}
  total.rounds++;total.played+=person.played;total.saves+=person.saves
 }
 r.winner=winner?.id??'';r.phase='end';r.queue=[];r.active=''
 r.debt=0;r.attacked=false
 delete r.chain;delete r.botTier;delete r.shuffles;delete r.teamTurnAt;delete r.watchedBooms
 const winners=winner&&participants(r,winner)
 log(r,winners&&winners.length>1?winners.map(p=>p.name).join(' + ')+' won together!':
  winner?winner.name+' is the last pup standing!':'No cards left to draw. The round ends in a tie.')
}
// Use only the publicly announced cause and table events, never hand contents.
function lastWords(r:Room,p:Seat,k:Key){
 if(participants(r,p).length>1)return 'One blast. A whole litter.'
 if(k==='up')return 'It was face up. There were witnesses.'
 if(k==='bark')return 'The neighbors were right about the noise.'
 if(k==='devil')return 'Should’ve read the fine print.'
 if(p.deaths>1)return 'The second chance came with an expiration date.'
 if(p.saves>1)return p.saves+' saves. Still one short.'
 if(r.turn===1)return 'Didn’t even get the leash off.'
 return ['The deck won this argument.','One sniff too many.','Left a very small crater.',
  'The mail carrier has an alibi.','Asked for one last shuffle.','So close to walkies.'][(r.turn+p.dog+r.round)%6]
}
// A solo Zombie game can return to three living players after a save.
const retirePileTwins=(r:Room)=>live(r).length===2&&!canRevive(r)
// Elimination and a successful merger can each leave two living sides.
function lastTwoSides(r:Room,merger=false){
 if(!retirePileTwins(r))return
 const closed=finalTwins(r),clearPile=closed&&!dead(r).length
 // Preserve face-up positions. Reveal neither the original order nor hidden
 // removal positions through the discard pile or a bot's private memory.
 const removed:Key[]=[]
 for(let i=r.deck.length-1;i>=0;i--){
   const k=r.deck[i]
   if(k==='twins'||clearPile&&needsDead(k)){
    removed.push(takeAt(r,i))
    if(merger&&r.watchedBooms)remap(r,afterRemoval(i))
   }
 }
 if(removed.length&&!merger)forgetPile(r)
 for(const k of removed.sort()){
   discard(r,k)
   log(r,title(k)+' was automatically discarded from the draw pile.',k)
 }
 if(!closed)return
 log(r,'Two sides remain. Zombie Defuses now work as regular Defuses.')
 const held:Key[]=[]
 for(const p of actors(r)){
   p.hand=p.hand.filter(({k})=>{
     if(!needsDead(k))return true
     held.push(k)
     return false
   })
 }
 for(const k of held.sort()){
   discard(r,k)
   log(r,title(k)+' was automatically discarded.',k)
 }
 r.shuffles=r.shuffles?.filter(q=>q.kind!=='feed')
}
function kill(r:Room,p:Seat,k:Key){
 const balanced=twinsEnabled&&(r.deckVersion??0)>=13&&hazardBalance(r,0,k)
 // Expire queued claims before promoting the next surviving claimant.
 for(const t of r.teams??[])if(t.inheritedClaims){
   t.inheritedClaims=t.inheritedClaims.filter(c=>{
    if(t.id!==p.id&&c.by!==p.id)return true
    if(!c.remaining)discard(r,c.card)
    return false
   })
   if(!t.inheritedClaims.length)delete t.inheritedClaims
 }
 for(const q of actors(r))if(q.claim&&(q.id===p.id||q.claim.by===p.id)){
   releaseClaim(r,q)
   log(r,'The claim on '+q.name+'’s next draw expired.','take')
 }
 delete p.hipBat
 if(r.teams||(r.deckVersion??0)>=13)p.placement=live(r).length
 firstOut(r,participants(r,p))
 for(const member of participants(r,p))member.deaths++
 p.dead=true;p.cause=k;p.outTurn=r.turn
 cue(r,'pile',individual(p).id,'out',k)
 const epitaph=lastWords(r,p,k)
 log(r,participants(r,p).map(q=>q.name).join(' + ')+(k==='up'?' imploded!':k==='bark'?' fell to the Barking Puppies!':' exploded!')+' '+epitaph,k)
 // A cursed target can die to a hidden bomb during a Bark save. Only a
 // death caused by the pair itself reserves it for a later revival.
 const interruptedBark=r.queue.some(j=>j.type==='danger'&&j.who===p.id&&j.k==='bark')
 if((k==='bark'&&!r.revive)||interruptedBark)r.barkSpent=true
 if(!r.revive){
   // Keep a spare bomb separate from the fatal hazard. Losing Streaking
   // returns that bomb to the deck through the normal dead-seat rule.
   for(const {k} of p.hand)if(k!=='boom'&&k!=='devil')discard(r,k)
   p.hand=p.hand.filter(c=>c.k==='boom')
   hazards(r,p)
   delete p.layout
 }
 // Expire only this seat's existing response. A new Zombie window can
 // legitimately invite the eliminated player again.
 r.shuffles=r.shuffles?.filter(s=>s.who!==p.id&&s.target!==p.id)
 for(const j of r.queue){
  if(j.pass&&!j.pass.includes(p.id))j.pass.push(p.id)
  if(j.auto)delete j.auto[p.id]
  if(j.eligible)j.eligible=j.eligible.filter(id=>id!==p.id)
 }
 if(live(r).length===1)finish(r,live(r)[0])
 else{
   lastTwoSides(r)
   if(p.id===r.active)advance(r,true)
 }
 if(balanced&&r.phase==='play'&&!hazardBalance(r))invariantFailure('hazards','Hazard shortage after elimination')
}
const hazards=(r:Room,p:Seat,interceptedFrom?:Seat,drawn=false)=>{
 // A dead player can lose Streaking. Check their remaining cards on revival.
 if(r.revive&&p.dead)return
 while(p.hand.filter(c=>c.k==='boom').length>Number(has(p,'streak'))){
  // The incoming bomb explodes. Preserve the original card and its mark.
  p.hand.splice(p.hand.findLastIndex(c=>c.k==='boom'),1)
  if(p.dead){forgetPile(r);putAt(r,rand(r.deck.length+1),'boom');log(r,'An unprotected bomb returned to the pile.','boom')}
  // Bind the draw to its actual member before any reaction can intervene.
  // Other hand effects still default to the current defender.
  else push(r,job('danger',p.id,{k:'boom',...fromSeat(interceptedFrom),...(drawn&&assigned(p))}))
 }
}
function checkRevival(r:Room,p:Seat){
 if(p.dead)return
 if(p.cursed)p.curseUntilDraw=true
 if(has(p,'boom')&&!has(p,'streak')){
   p.hand.splice(p.hand.findIndex(c=>c.k==='boom'),1)
   kill(r,p,'boom')
 }else hazards(r,p)
}
function liftCurse(r:Room,p:Seat){
 if(!p.cursed||p.dead)return
 delete p.cursed;delete p.curseUntilDraw
 log(r,p.name+' broke the curse!','curse')
}
function get(r:Room,p:Seat,k:Key,{drawer,interceptedFrom,silent}:{drawer?:Seat;interceptedFrom?:Seat;silent?:boolean}={}){
 const draw=!!drawer
 if(k==='implode'){log(r,(drawer??p).name+' found the Imploding Puppy.','implode');push(r,decision('insert',p,{k:'up',...fromSeat(interceptedFrom),lift:draw&&p.cursed||undefined}));return}
 if(k==='up'){kill(r,drawer??p,k);return}
 if(autoDiscard(r,k)){
   discard(r,k)
   if(draw)liftCurse(r,p)
   log(r,cardLabel(r,k)+' was automatically discarded with only two sides left.',k)
   return
 }
 p.hand.push({k})
 if(k==='boom'&&(!has(p,'streak')||p.hand.filter(c=>c.k==='boom').length>1)){
   hazards(r,p,interceptedFrom,draw||!!interceptedFrom);return
 }
 if(draw)liftCurse(r,p)
 if(silent)return
 log(r,(draw?'You drew ':'You received ')+cardLabel(r,k)+'.',k,p.id)
}
function shuffle(r:Room){
 const before=inventory(r)
 forgetPile(r)
 if(r.exposed?.length)reorder(r,mix(r.deck.map((_,i)=>i)))
 else mix(r.deck)
 checkHandIds(r)
 assertInventory(r,before)
 cue(r,'discard','pile','shuffle')
}
function refill(r:Room){
 if(r.deck.length)return true
 const available:Key[]=[],spent:Key[]=[]
 for(const k of r.discard){
   if(k==='twins'||autoDiscard(r,k))spent.push(k)
   else available.push(k)
 }
 if(!available.length){finish(r);return false}
 const before=inventory(r)
 delete r.exposed;delete r.archaeologyClones
 r.deck=available
 r.discard=spent
 shuffle(r)
 assertInventory(r,before)
 log(r,'The empty draw pile was refilled from the discard pile.')
 return true
}
function draw(r:Room,p:Seat,i=0,drawer=p){
 if(!refill(r))return
 if(i===-1)i=r.deck.length-1
 check(Number.isInteger(i)&&i>=0&&i<r.deck.length,'Invalid draw position.')
 // Use the face-down pool before the draw. Visible hazards cannot
 // inflate the odds. Credit only the recipient after any save resolves.
 let risky=false
 if(r.study?.marks&&!faceUp(r,i)){
  let hidden=0,bombs=0
  r.deck.forEach((k,index)=>{
   if(faceUp(r,index))return
   hidden++
   if(k==='boom')bombs++
  })
  risky=bombs*4>=hidden
 }
 const card=takeAt(r,i)
 remap(r,afterRemoval(i))
 drawer.draws++
 cue(r,'pile',individual(drawer).id)
 const taker=releaseClaim(r,p,true)
 // The drawing seat pays the turn, even if a different player has to
 // defuse the draw. Receiving it never consumes another pending claim.
 push(r,job('end',p.id))
 if(taker&&!taker.dead&&taker.id!==p.id){
   cue(r,individual(drawer).id,individual(taker).id)
   liftCurse(r,p)
   log(r,taker.name+' intercepted '+drawer.name+'’s draw.','take')
   log(r,'You passed '+cardLabel(r,card)+' to '+taker.name+'.',card,p.id)
   if(risky&&r.study)r.study.riskyDraw=individual(taker).id
   get(r,taker,card,{interceptedFrom:drawer})
 }else{
   log(r,drawer.name+(i===0?' drew a card.':' drew from the pile.'))
   if(risky&&r.study)r.study.riskyDraw=individual(drawer).id
   get(r,p,card,{drawer})
 }
}
// A combo consumes at least two cards. Keep its result for the round even
// after the shared 55-move log rolls over. Only view() sends it to the two seats.
function recordSteal(r:Room,by:Seat,from:Seat,kind:Steal['kind'],card:Key,result:Steal['result']){
 if(result==='miss')log(r,'No match. No card changed hands.')
 else if(result==='tower')logTower(r,by,from)
 else log(r,by.name+' took a card from '+from.name+'.')
 if(result!=='miss')credit(r,by,'steals')
 r.steals??=[]
 r.steals.unshift({seq:r.serial,turn:r.turn,by:by.id,from:from.id,kind,card,result,
  ...(individual(by)!==by&&{actor:individual(by).id}),...(individual(from)!==from&&{victim:individual(from).id})})
 if(r.steals.length>128)r.steals.length=128
}
function logTower(r:Room,by:Seat,from:Seat){
 log(r,by.name+' took a card from '+from.name+'’s Tower. '+(from.tower??0)+' left.','tower')
}
function steal(r:Room,source:Seat,to:Seat,i:number,kind:Steal['kind']|'favor'|'feed'){
 const k=source.hand.splice(i,1)[0].k
 transfer(r,source,to,k,kind)
 hazards(r,source)
}
function transfer(r:Room,source:Seat,to:Seat,k:Key,kind:Steal['kind']|'favor'|'feed'){
 cue(r,individual(source).id,individual(to).id)
 const combo=kind==='two'||kind==='three'
 if(combo)recordSteal(r,to,source,kind,k,'hand')
 else {
   log(r,source.name+' gave a card to '+to.name+'.')
   log(r,'You gave away '+cardLabel(r,k)+'.',k,source.id)
 }
 // Only a draw can fill a free Streaking slot. A bomb taken directly
 // from another hand goes straight to the recipient's save decision.
 if(k==='boom')push(r,decision('danger',to,{k}))
 else get(r,to,k,{silent:combo||kind==='feed'&&!!to.cursed})
}
const rivals=(r:Room,p:Seat)=>live(r).filter(q=>q.id!==p.id&&(q.hand.length||q.tower))
// Only a merger expels inherited copies. Later Twins are ordinary private
// cards that an established team may spend singly without expanding.
function discardOnlyTwins(r:Room,p:Seat){
 return !!r.teams?.some(t=>t.id===p.id)||live(r).length===2
}
function usable(r:Room,p:Seat,k?:Key):boolean{
 if(!k||k.startsWith('dog')||['god','clone','up','boom','implode','devil','zombie','defuse','feral','watch','streak','nope'].includes(k))return false
 if(k==='takeOver'||k==='plusPlus')return false
 if(k==='twins')return twinsEnabled&&r.choices.includes(k)&&
   (discardOnlyTwins(r,p)||twinsTargets(r,p.id,0).length>0)
 if(k==='archaeology')return recoverable(r).size>0
 if(k==='flip4')return r.deck.length>0
 if(needsDead(k))return canRevive(r)
 if(k==='curse')return !!r.curse&&live(r).some(q=>q.id!==p.id&&!q.cursed)
 if(k==='arm')return wild(r)
 if(k==='take')return actors(r).some(q=>validTarget('take',p.id,q,q.hand.length))
 if(['heck','see','see5','share','alter','alterNow','alter5','dig','swap'].includes(k))return !!r.deck.length
 if(k==='tower')return !!r.stash?.length&&!actors(r).some(q=>q.tower!=null)
 if(k==='mark')return rivals(r,p).some(q=>q.hand.length)
 if(k==='favor')return !!rivals(r,p).length
 return true
}
// Check timing on the physical Clone before looking at the copied effect.
const onTurn=(r:Room,p:Seat)=>!p.dead&&p.id===r.active
const copyable=(k?:Key)=>k!=='tower'&&k!=='bark'&&k!=='twins'
function godOptions(r:Room,p:Seat){return r.choices.filter(k=>copyable(k)&&usable(r,p,k))}
function legal(r:Room,p:Seat,k:Key){
 if(r.phase!=='play'||r.queue.length||(p.dead&&!r.revive))return false
 if(!isQueuedAction(k)&&!onTurn(r,p))return false
 if(k==='god')return godOptions(r,p).length>0
 if(k==='clone'&&!copyable(top(r)))return false
 return usable(r,p,k==='clone'?top(r):k)
}
const doubleBark=(r:Room,p:Seat)=>p.hand.filter(c=>c.k==='bark').length+Number(!!p.barking)===2||
 !!r.teams?.some(t=>t.id===p.id&&t.extraBarking)
const facingBark=(r:Room,p:Seat)=>live(r).find(q=>q.id!==p.id&&q.barking)
function canBark(r:Room,p:Seat){
 return !!(p.barking&&(facingBark(r,p)||r.teams?.some(t=>t.id===p.id&&t.extraBarking))&&legal(r,p,'bark'))
}
function playBark(r:Room,p:Seat,aim?:string){
 const pair=doubleBark(r,p)
 if(pair&&!aim){
   push(r,decision('target',p,{k:'bark',v:'bark'}))
   return
 }
 const rival=pair?live(r).find(q=>q.id===aim&&q.id!==p.id):facingBark(r,p)||live(r).find(q=>q.id!==p.id&&has(q,'bark'))
 if(pair)check(rival,'Choose another living player.')
 const spent=p.hand.filter(c=>c.k==='bark').length
 p.hand=p.hand.filter(c=>c.k!=='bark')
 p.played+=spent;r.playedTurn++
 if(spent)used(r,p,'bark')
 cue(r,individual(p).id,rival?.id||'discard','play','bark')
 if(!rival){
   p.barking=true
   log(r,p.name+' placed a Barking Puppy face up. The other puppy can now hit them.','bark').revealUntil=0
   return
 }
 delete p.barking
 const team=r.teams?.find(t=>t.id===p.id)
 if(team)delete team.extraBarking
 if(!pair){
   if(rival.barking)delete rival.barking
   else rival.hand.splice(rival.hand.findIndex(c=>c.k==='bark'),1)
 }
 log(r,p.name+' triggered both Barking Puppies on '+rival.name+'!','bark').revealUntil=0
 push(r,decision('danger',rival,{k:'bark'}))
}
function play(r:Room,p:Seat,slots:number[],as?:string,aim?:string,selected:string[]=[],size?:number,boost=false){
 const expanded=twinsEnabled&&godBoostEnabled(r)
 check(Array.isArray(slots)&&slots.length>0&&slots.length<=(expanded?4:3)&&new Set(slots).size===slots.length&&slots.every(i=>Number.isInteger(i)&&p.hand[i]),'Select cards from your hand.')
 // God Dog plus a matching card can also be a special combo. A standalone
 // God Dog modifier requires explicit intent to keep that choice available.
 const god=expanded&&(boost||slots.some(i=>p.hand[i].k==='plusPlus'))
 const ks=stackOrder(p.hand,slots,top(r),god).map(i=>p.hand[i].k)
 const boosted=enhancedCard(ks,god)
 check(!boost||boosted&&expanded,'Choose a compatible boost.')
 check(size===undefined||ks.at(-1)==='twins','Only Twins has a team size.')
 check(!boosted||ks.length===2||expanded,'This game allows only one Plus Plus.')
 const power=boosted&&expanded?{boosts:ks.length-1}:{}
 const count=boosted?1:ks.length
 let k=boosted??ks[0]
 if(boosted)check(!as,'Choose only one base effect.')
 // A single tap and an explicit pair both trigger the same uncounterable
 // Bark action, even at tables where special combinations are disabled.
 if(k==='bark'&&(count===1||count===2&&ks[1]==='bark')){
  check(legal(r,p,k),'This card cannot be played now.')
  return playBark(r,p,aim)
 }
 if(count===1){
  check(legal(r,p,k),'This card cannot be played now.')
  if(k==='clone')k=top(r)!
  if(k==='god'){
   check(godOptions(r,p).includes(as as Key),'Pick an available action for God Dog.')
   k=as as Key
  }
 }else{
  check(onTurn(r,p)&&match(ks,r.combos,expanded)&&rivals(r,p).length,'Choose a matching pair or triple and a rival with cards.')
 }
 let twins:string[]|undefined
 const needs=targetKind(k,count)
 const stealPair=!!specialPair(ks)
 if(stealPair)check(!as&&size===undefined,'A pair can only steal a card.')
 if(k==='twins'&&!stealPair){
   check(!as&&ks.includes('twins'),'A physical Twins card is required.')
   if(discardOnlyTwins(r,p)){
    check(!boosted&&size===undefined&&aim===undefined&&!selected.length,'Twins can only be discarded now.')
    p.hand.splice(slots[0],1)
    discard(r,k)
    cue(r,individual(p).id,'discard','play',k)
    log(r,p.name+' discarded Twins.',k)
    return
   }
   size??=ks.length+1
   const eligible=twinsTargets(r,p.id,ks.length-1,size)
   twins=aim===undefined?selected:[...selected,aim]
   const required=size-1
   check(Number.isInteger(size)&&size>=2&&size<=ks.length+1,'Choose a legal team size.')
   check(eligible.length>=required&&twins.length<=required&&new Set(twins).size===twins.length&&
    twins.every(id=>eligible.some(q=>q.id===id)),'Choose eligible living solo players for Twins.')
   if(twins.length<required){
    push(r,job('target',p.id,{k,v:k,twins,ids:slots.map(String),teamSize:size,enhanced:!!boosted,...power}))
    return
   }
   aim=twins[0]
 }else if(needs){
  if(!aim){
   // Bots and clients that didn't preselect a target must still declare it
   // before anybody spends a Nope. No card has been spent yet.
   push(r,job('target',p.id,{k:stealPair?undefined:k,v:needs,ids:slots.map(String),as,...assigned(p),
    ...(stealPair&&{seq:ks}),...(power.boosts&&{...power,enhanced:true,seq:ks})}))
   return
  }
  check(actors(r).some(q=>q.id===aim&&validTarget(needs,p.id,q,q.hand.length)),'Choose an eligible player.')
 }else {
   if(boosted)check(!aim,'This play has no selectable target.')
   aim=k==='reverse2'?next(r,-r.direction):k==='attack'||k==='haunt'?next(r):undefined
 }
 slots.slice().sort((a,b)=>b-a).forEach(i=>p.hand.splice(i,1))
 const reserve=!boosted&&count===1&&k==='take'&&ks[0]!=='god'
 const discardAt=reserve||k==='twins'||stealPair?r.discard.length:undefined
 // A discarded hidden bomb goes into the explosion decision, not both piles.
 if(k==='archaeology'&&ks[0]==='clone'&&count===1)(r.archaeologyClones??=[]).push(r.discard.length)
 ks.forEach(x=>{if(x!=='boom')discard(r,x)});p.played+=ks.length
 if((boosted||count===1)&&['attack','haunt','self','reverse2','personal'].includes(k))credit(r,p,'attacks')
 used(r,p,...ks)
 cue(r,individual(p).id,'discard','play',count>1?ks.at(-1):k)
 if(p.id===r.active)r.playedTurn++
 const kind=count===3?'Three of a Kind':'Two of a Kind'
 const action=boosted?ks.map(x=>x==='god'?'God Dog as Plus Plus':cardLabel(r,x)).join(' + '):count>1?kind+' ('+ks.map(x=>cardLabel(r,x)).join(' + ')+')':(ks[0]!==k?title(ks[0])+' as ':'')+cardLabel(r,k)
 const names=twins?.map(id=>seat(r,id).name).join(' and ')??(aim?seat(r,aim).name:'')
 log(r,p.name+' played '+action+(names?' on '+names:'')+'.',ks.at(-1))
 push(r,job('block',p.id,{k:stealPair?undefined:k,n:0,to:p.id,pass:[],v:action,seq:ks,aim,discardAt,enhanced:!!boosted,...power,...declared(p),...(twins&&{twins,teamSize:size})}))
 // Losing a Streaking Puppy or discarding a held hazard is never countered by Nope.
 if(ks.includes('boom'))push(r,job('danger',p.id,{k:'boom'}))
 hazards(r,p)
}
function amount(j:Job,base=1){
 return base+boostCount(j)
}
function resolve(r:Room,j:Job){
 const p=acting(r,j),k=j.k!,a=p.id
 if(k==='takeOver'&&j.seq?.length===1){
   const insert=r.queue[0]
   if(!p.dead&&insert?.type==='insert'&&insert.k==='boom'&&insert.who===j.aim){
    insert.who=p.id
    delete insert.controller
    delete insert.draft
    Object.assign(insert,assigned(p))
    delete insert.seen
    log(r,p.name+' controls the placement.',k)
   }
   return
 }
 if(k==='watch'&&j.seq?.length===1){r.queue[0]?.seen?.push(p.id);return}
 if(p.dead&&!isQueuedAction(k))return
 if(k==='twins'){
   check(twinsEnabled&&j.twins&&j.twins.length===(j.teamSize??boostCount(j)+2)-1,'Invalid Twins selection.')
   const names=[p.name,...j.twins.map(key=>seat(r,key).name)]
   if(mergeTwins(r,j,rand,id())){
     log(r,names.join(' + ')+' formed a team.',k)
     lastTwoSides(r,true)
   }else log(r,'Twins could no longer form a team. The play ends.',k)
   return
 }
 const kind=targetKind(k,j.enhanced?1:j.seq?.length||1)
 if(kind&&j.aim){
   const q=seat(r,j.aim)
   if(validTarget(kind,p.id,q,q.hand.length))target(r,p,q,{...j,type:'target',v:kind})
   else log(r,q.name+' has no cards left. The play ends.')
   return
 }
 if(!j.enhanced&&(j.seq?.length??1)>1){push(r,decision('target',p,{v:j.seq!.length===2?'two':'three'}));return}
 switch(k){
  case 'skip':{
   const skip=Math.min(r.debt,amount(j))
   credit(r,author(r,j),'skips',skip)
   for(let i=0;i<skip;i++)advance(r)
   break
  }
  case 'flip4':{
   const order=flip(r,amount(j,4))
   remap(r,i=>order[i]??i,i=>i<order.length?-1:i)
   break
  }
  case 'archaeology':push(r,decision('recover',p,{k,enhanced:j.enhanced,boosts:j.boosts,plusUsed:j.boosts?j.seq!.filter(x=>x==='plusPlus').length:undefined}));break
  case 'reverse2':r.direction*=-1;attack(r,next(r),amount(j,2),k,j.playedBy);break
  case 'super':credit(r,author(r,j),'skips',r.debt);advance(r,true);break
  case 'reverse': if(live(r).length>2)r.direction*=-1;advance(r,false,true);break
  case 'attack':attack(r,next(r),amount(j,2),k,j.playedBy);break
  case 'personal':
   stackAttack(r,p.id,amount(j,3),k,j.playedBy)
   log(r,p.name+' now owes '+r.debt+' turns, including this one.',k);break
  case 'tower':{
   const team=r.teams?.find(t=>t.id===p.id)
   if(team){team.protection=r.stash!;delete r.stash}
   else p.tower=r.stash!.length
   log(r,author(r,j).name+' raised the Tower. The next six steals come from its stash.',k);break
  }
  case 'potluck':{
    const players=actors(r),start=players.findIndex(q=>q.id===p.id),n=players.length
    const order=Array.from({length:n},(_,i)=>players[(start+i*r.direction+n)%n])
    push(r,...order.filter(q=>!q.dead&&q.hand.some(c=>c.k!=='god')).map(q=>decision('give',q,{k,enhanced:j.enhanced,boosts:j.boosts})))
    break
  }
  case 'haunt':attack(r,next(r),dead(r).length*amount(j,3),k,j.playedBy);break
  case 'now':shuffle(r);log(r,'The draw pile was shuffled.',k);break
  case 'swap':{
   const last=r.deck.length-1
   const swap=(i:number)=>i===0?last:i===last?0:i
   remap(r,swap)
   if(last>0)reorder(r,r.deck.map((_,i)=>swap(i)))
   break
  }
  case 'bottom':draw(r,p,r.deck.length-1,author(r,j));break
  case 'heck':push(r,decision('heck',p,{k}));break
  case 'dig':if(r.deck.length>1)push(r,decision('dig',p));else log(r,'One card left. Dig Deeper has no effect.');break
  case 'see':case 'see5':case 'alter':case 'alter5':case 'alterNow':case 'share':
   push(r,job(k.startsWith('see')?'peek':'order',a,{k,enhanced:j.enhanced,boosts:j.boosts,seq:r.deck.slice(0,amount(j,k.endsWith('5')?5:3)),...assigned(p)}));break
  case 'mark':case 'self':case 'favor':case 'feed':case 'arm':push(r,decision('target',p,{v:k,k}));break
  case 'grave':case 'garbage':collect(r,k==='grave'?dead(r):live(r),j);break
 }
}
// The held pair is neutral. Returning either the bomb or both is safe.
// Check the current pile again for every donor, including resumed games.
function graveNeedsBomb(r:Room,p:Seat,j:Job,slots?:number[]){
 if(j.k!=='grave'||!has(p,'streak')||!has(p,'boom'))return false
 if(slots&&(!slots.some(i=>p.hand[i].k==='streak')||slots.some(i=>p.hand[i].k==='boom')))return false
 return !hazardBalance(r,0,'streak')
}
function giveSlots(r:Room,p:Seat,j:Job){
 // Recheck at the decision itself, including prompts from older saved games.
 if(p.dead!==(j.k==='grave'))return []
 return p.hand.flatMap(({k},i)=>{
   if(k==='god'&&(j.k==='potluck'||r.curse&&!j.to))return []
   if(k==='boom'&&j.k==='feed')return []
   if(k==='streak'&&amount(j)===1&&graveNeedsBomb(r,p,j))return []
   return [i]
 })
}
function collect(r:Room,list:Seat[],{k,enhanced,boosts}:Job,to?:string){
 const jobs=list.filter(p=>p.hand.length).map(p=>decision('give',p,{k,to,enhanced,boosts}))
 if(!to)jobs.push(job('mix',r.active))
 push(r,...jobs)
}
function targets(r:Room,p:Seat,j:Job){
 if(j.k==='twins')return twinsTargets(r,p.id,boostCount(j),j.teamSize).filter(q=>!j.twins?.includes(q.id))
 return actors(r).filter(q=>validTarget(j.v!,p.id,q,q.hand.length))
}
function target(r:Room,p:Seat,to:Seat,j:Job){
 const by=j.playedBy?author(r,j):p
 const team=r.teams?.find(t=>t.id===to.id)
 const stash=team?.protection??r.stash
 if(to.tower&&stash?.length&&['favor','two','three'].includes(j.v!)){
   const kind=j.v,combo=kind==='two'||kind==='three'
   const total=Math.min(stash.length,amount(j))
   for(let i=0;i<total;i++){
    const card=stash.splice(rand(stash.length),1)[0]
    if(!team)to.tower=stash.length
    cue(r,individual(to).id,individual(by).id)
    if(combo)recordSteal(r,by,to,kind,card,'tower')
    else logTower(r,by,to)
    get(r,p,card,{silent:combo})
   }
   if(total<amount(j)&&to.hand.length){
     const left=amount(j)-total-1
     push(r,decision('give',to,{to:p.id,k:'favor',...(left>0&&{boosts:left,enhanced:true})}))
   }
   return
 }
 switch(j.v){
  case 'hipBat':
   to.hipBat=(to.hipBat??0)+amount(j,3)
   log(r,to.name+' has '+to.hipBat+' Hip Bat discards left.','hipBat')
   break
  case 'curse':
   to.cursed=true
   to.layout=[] // Do not restore a pre-curse browser layout when sight returns.
   mix(to.hand)
   r.shuffles=r.shuffles?.filter(x=>x.who!==to.id)
   log(r,by.name+' cursed '+to.name+'. Their hand is face down.','curse')
   break
  case 'take':{
    // Pull only the successful card from beneath any Nope chain. A
    // canceled claim stays in discard where it was originally played.
    const card=j.seq!.at(-1)!
    if(j.discardAt!=null)removeDiscard(r,j.discardAt)
    to.claim=j.enhanced?{by:p.id,card,remaining:amount(j)}:{by:p.id,card}
    if((r.deckVersion??0)>=13)to.claim.playedAt=r.step
    log(r,by.name+' claimed '+to.name+(j.enhanced?'’s next '+(amount(j)===2?'two':amount(j))+' draws.':'’s next draw.'),'take')
    break
  }
  case 'bark':playBark(r,p,to.id);break
  case 'mark':{
    const candidates=to.hand.slice()
    for(let i=0;i<amount(j)&&candidates.length;i++){
     const hidden=candidates.filter(x=>!x.mark)
     const c=pick(hidden.length?hidden:candidates)
     candidates.splice(candidates.indexOf(c),1)
     c.mark=true;log(r,to.name+' is holding '+cardLabel(r,c.k)+'.',c.k,undefined,to.id)
    }
    break
  }
  case 'self':attack(r,to.id,amount(j,2),'self',j.playedBy);break
  case 'feed':collect(r,live(r).filter(q=>p.id!==q.id),j,to.id);break
  case 'favor':push(r,decision('give',to,{to:p.id,k:'favor',enhanced:j.enhanced,boosts:j.boosts}));break
  case 'two':{
    // Freeze this offer. A later drag only affects the next steal.
    const seq=handSlots(to.hand,r.revive,false,to.layout??[])
    push(r,decision('steal',p,{ids:seq.map(String),to:to.id}));break
  }
  case 'three':push(r,decision('request',p,{to:to.id}));break
  case 'arm':log(r,by.name+' challenged '+to.name+'!','arm');push(r,decision('deal',p,{to:to.id}));break
 }
}
function saveEffect(r:Room,p:Seat,k:Key){
 // God Dog returns to the mat after the save.
 // Both normal and blind saves must resolve the same underlying effect.
 if(k==='god')return 'zombie'
 if(k==='defuse'||k==='zombie')return k
 const last=top(r)
 if(k==='clone'&&onTurn(r,p)&&(last==='defuse'||last==='zombie'))return last
}
function saves(r:Room,p:Seat){
 const options:Option[]=[]
 p.hand.forEach(({k},i)=>{
   const effect=saveEffect(r,p,k)
   if(!effect||options.some(o=>o.card===k))return
   const name=cardLabel(r,effect)
   options.push({v:i+'-'+effect,label:k===effect?name:cardLabel(r,k)+' as '+name,card:k})
 })
 return options
}
function saved(r:Room,p:Seat,j:Job,slot:number){
 const cloneOK=top(r)==='takeOver'
 const k=p.hand[slot].k,kind=saveEffect(r,p,k)
 check(kind,'Choose a valid save.')
 p.hand.splice(slot,1)
 if(!p.curseUntilDraw&&!r.queue.some(t=>t.type==='danger'&&t.who===p.id))liftCurse(r,p)
 discard(r,k);p.saves++;p.played++;used(r,p,k)
 cue(r,individual(p).id,'discard','save',k)
 log(r,p.name+' used '+cardLabel(r,k)+(k!==kind?' as '+cardLabel(r,kind):'')+'.',k)
 const actions:Job[]=[]
 if(kind==='zombie'&&canRevive(r))actions.push(job('revive',p.id,assigned(p)))
 if(j.k==='bark')r.barkSpent=true
 else if(j.k!=='devil'){
   // Freeze the discard before the save covers it. All claimants compete
   // for this one decision, never for an unrelated revival placement.
   actions.push(job('claim',p.id,{k:kind,pass:[],cloneOK,...declared(p)}),job('insert',p.id,{k:'boom',...assigned(p)}))
 }
 if(kind==='zombie'&&actions.length)actions.unshift(job('watch',p.id,{pass:[],seen:[],...declared(p)}))
 // A stolen bomb can trigger a save outside the normal end-of-turn draw.
 if(kind==='zombie'&&revivalsEnabled(r)&&p.id===r.active&&!r.queue.some(t=>t.type==='end'&&t.who===p.id))
   r.queue.push(job('end',p.id))
 push(r,...actions)
}
const cardOpts=(r:Room,list:Key[])=>list.map((k,i)=>({v:String(i),label:cardLabel(r,k),card:k}))
function requestOptions(r:Room){
 return requestCards(r,cardOpts(r,r.choices)).filter(o=>!autoDiscard(r,o.card!))
  .sort((a,b)=>a.label.localeCompare(b.label))
}
// Choosing a card is always a server-side roll while cursed. Only the
// resulting public face or the next legal decision crosses the wire.
function burn(r:Room,p:Seat,i:number){
 const k=p.hand.splice(i,1)[0].k
 used(r,p,k)
 cue(r,individual(p).id,'discard','play',k)
 if(k==='boom'){
   log(r,p.name+' flipped a hidden Exploding Puppy!','boom')
   if(p.dead){
    forgetPile(r)
    putAt(r,rand(r.deck.length+1),'boom')
   }else push(r,job('danger',p.id,{k}))
 }else{
   discard(r,k)
   log(r,p.name+' lost '+cardLabel(r,k)+' on a blind play.',k)
   hazards(r,p)
 }
}
function blindPlay(r:Room,p:Seat,nowOnly=false){
 check(p.cursed&&p.hand.length>0&&(!p.dead||r.revive)&&!r.queue.length,'No blind play is available.')
 const i=rand(p.hand.length),k=p.hand[i].k
 if(nowOnly&&!isQueuedAction(k)||!legal(r,p,k)){burn(r,p,i);return}
 if(k==='god'){
   push(r,decision('wild',p,{ids:[String(i)]}))
   return
 }
 play(r,p,[i])
}
function blindSave(r:Room,p:Seat,j:Job){
 const i=rand(p.hand.length),k=p.hand[i].k
 if(saveEffect(r,p,k)){
   saved(r,p,j,i)
 }else{
   // A second hidden explosion needs its own save before sight returns.
   push(r,j)
   burn(r,p,i)
 }
}
function reactionChoices(r:Room,p:Seat,j:Job){
 if(j.type==='claim'){
   if(p.dead||p.cursed||p.id===j.who)return []
   const opts:Option[]=[]
   if(has(p,'takeOver'))opts.push(option('takeOver',title('takeOver'),'takeOver'))
   if((j.cloneOK||top(r)==='takeOver')&&has(p,'clone'))opts.push(option('clone','Clone as '+title('takeOver'),'clone'))
   return opts
 }
 const block=j.type==='block'
 if(p.cursed)return p.hand.length?[option('blind',block?'Try a blind Nope':'Try blind Clairvoyance')]:[]
 const key=block?'nope':'watch'
 const opts:Option[]=[]
 if(has(p,key))opts.push(option(key,block?'Nope':'Play Clairvoyance',key))
 // A counter is available only while the corresponding card is on top.
 // Keep the original response ID for clients that only have one choice.
 if(onTurn(r,p)&&top(r)===key&&has(p,'clone')&&(!block||!!j.n)){
   opts.push(option(opts.length?'clone':key,block?'Clone Nope':'Clone Clairvoyance','clone'))
 }
 return opts
}
const sharedResponse=(j?:Job)=>j?.type==='block'||j?.type==='watch'
const reactionKind=(j:Job)=>(j.n?'nope':j.enhanced?j.k:j.seq?.length===2?'two':j.seq?.length===3?'three':j.k) as ReactionType
// A team has one response slot. Prefer an eligible connected human over a
// bot even when the bot controls the regular turn. Never shorten that window.
function responder(r:Room,p:Seat,j:Job){
 const team=r.teams?.find(t=>t.id===p.id)
 if(!team||!sharedResponse(j))return p
 const members=availableMembers(r,team)
 if(!members.length)return p
 const kind=reactionKind(j)
 const willing=members.filter(m=>j.type==='watch'||m.prefs?.rules[kind]!=='never')
 const human=willing.find(m=>!bot(m)&&m.prefs?.rules[kind]==='always')??willing.find(m=>!bot(m))
 return actorFor(r,team,(human??willing[0]??members[0]).id)
}
// Save the private set of responders once per play or counter. Passing cannot
// change another player's deadline, and clients never see who was asked.
function openResponses(r:Room,j:Job,now:number){
 j.eligible=[];j.auto={}
 const kind=reactionKind(j)
 for(const actor of actors(r)){
   const q=responder(r,actor,j)
   if(q.id===j.to||(!r.revive&&q.dead))continue
   const mode=q.prefs?.rules[kind]
   if(mode==='never')continue
   if(!reactionChoices(r,q,j).length){
     if(mode!=='always'||bot(q))continue
     const delay=q.prefs?.delay??-1
     if(delay!==0)j.auto[q.id]=Math.min(j.until!,now+(delay<0?4+rand(5):delay)*1000)
   }
   j.eligible.push(q.id)
 }
}
function responders(r:Room,j:Job){
 const except=j.type==='block'?j.to:j.who
 return actors(r).filter(q=>q.id!==except&&(r.revive||!q.dead)&&!j.pass?.includes(q.id)&&
   (j.eligible?j.eligible.includes(q.id):reactionChoices(r,q,j).length>0)).map(p=>responder(r,p,j))
}
function option(v:string,label:string,card?:Key):Option{return {v,label,card}}
// Older rooms store rendered action names in the log and pending Nope window.
function displayCards(text=''){
 if(!text.includes('Dog-O-Lantern'))return text
 return text.replace(/(drew |received |gave away |passed |contributed |lost |holding |Kind \(| \+ )Dog-O-Lantern/g,'$1'+title('dog4'))
}
// A new action cannot start during the picker. Locate the modifier again
// on confirmation, since removing a lower discard can shift its position.
function committedPlus(r:Room,j:Job){
 const held=new Set<number>()
 let end=r.discard.length
 for(let n=j.plusUsed??Number(!!j.enhanced);n>0&&end>0;n--){
   end=r.discard.lastIndexOf('plusPlus',end-1)
   if(end>=0)held.add(end)
 }
 return held
}
function decrementBat(p:Seat){
 if(!p.hipBat||p.hipBat<=1)delete p.hipBat
 else p.hipBat--
}
function prompt(r:Room,p:Seat,j=r.queue[0]):Prompt|null{
 if(!j||obsolete(r,j))return null
 const make=(name:string,desc:string,options:Option[]=[],list?:Key[]):Prompt=>({kind:j.type,title:name,desc,options,cards:list,...(j.windowId!==undefined&&{windowId:j.windowId}),until:j.until||r.time+turnMs})
 const people=(a:Seat[])=>a.map(q=>({v:q.id,label:q.id===p.id?'You':q.name,dog:q.dog}))
 if(j.type==='block'||j.type==='watch'||j.type==='claim'){
  if(!responders(r,j).some(q=>q.id===p.id))return null
  if(j.type==='block'&&individual(p)!==p&&p.prefs?.rules[reactionKind(j)]==='never')return null
  const opts=[...reactionChoices(r,p,j),option('pass','Pass')]
  if(j.type==='claim')return make('Take over placement?',author(r,j).name+' used '+cardLabel(r,j.k!)+'. You can take over the secret placement before they confirm.',opts)
  if(j.type==='watch')return make('Watch the placement?',author(r,j).name+' used a '+cardLabel(r,'zombie')+'.'+(p.cursed?' Try a random card. A miss costs that card.':''),opts)
  const n=j.n||0
  const names=j.twins?.map(id=>seat(r,id).name).join(' and ')??(j.aim?seat(r,j.aim).name:'')
  const desc=author(r,j).name+' played '+displayCards(j.v)+(names?' on '+names:'')+'.'+(n%2?' It’s currently blocked.':'')
  return {...make(opts.length===1?'Pass this play?':n?'Nope the Nope?':'Play a Nope?',desc+(p.cursed?' A blind miss costs one card.':''),opts),passAt:j.auto?.[p.id]}
 }
 if(p.id!==j.who)return null
 const q=j.to?seat(r,j.to,j.fromMember):null
 const intercepted=q?'You intercepted the draw from '+q.name+'. ':''
 switch(j.type){
 case 'wild':return make('You flipped God Dog','Choose an available effect. You are still cursed.',godOptions(r,p).map(k=>option(k,cardLabel(r,k),k)),['god'])
 case 'peek':return make(title(j.k!),j.k==='share'?q!.name+' shared this order with you. The next draw is first.':'Only you can see this. The next draw is first.',[option('ok','Got it')],j.seq)
 case 'order':return make(title(j.k!),j.k==='share'?'Set the next draws, top first. '+shareWith(r,p).name+' will see your order.':'Move cards up or down. First in the list will be drawn next.',[],j.seq)
 case 'heck':{
   const name=p.claim&&seat(r,p.claim.by).name
   return make(title('heck'),name?'Your bottom card. '+name+' gets it if you draw. Putting it on top leaves the claim in place.':'Only you can see the bottom card. Take it or put it on top. Either choice ends one turn.',
     [option('keep',name?'Give to '+name:'Take the card'),option('top','Put on top')],[r.deck.at(-1)!])
 }
 case 'dig':return make('Dig Deeper','Keep this card or draw the second card sight unseen.',[option('keep','Keep this card'),option('second','Draw the second')],[r.deck[0]])
 case 'target':
 if(j.k==='twins'){
   const stack=stackOrder(p.hand,j.ids!.map(Number),top(r),true).map(i=>p.hand[i].k)
   return make(stack.map(k=>k==='god'?'God Dog as Plus Plus':title(k)).join(' + '),
    j.enhanced?'Choose teammate '+((j.twins?.length??0)+1)+' of '+((j.teamSize??3)-1)+'. The entire stack will be spent.':'Choose a teammate.',
    people(targets(r,p,j)),stack)
 }
 return make(j.v==='two'?'Two of a Kind':j.v==='three'?'Three of a Kind':title(j.k!),
 j.v==='feed'?'Who gets the cards?':j.v==='self'?'Who takes the attack?':j.v==='arm'?'Who do you challenge?':'Choose a player.',people(targets(r,p,j)))
 case 'batDiscard':
  return make('Hip Bat','Discard one card before you play or draw. '+p.hipBat+' sequences left, including this one.',
   p.cursed?[option('blind','Discard a random card')]:cardOpts(r,p.hand.map(c=>c.k)))
 case 'recover':{
  const options=[...recoverable(r,committedPlus(r,j))].map(([k,quantity])=>({...option(k,cardLabel(r,k),k),quantity}))
   .sort((a,b)=>a.label.localeCompare(b.label))
  const select=Math.min(amount(j),options.reduce((n,o)=>n+o.quantity,0))
  return {...make(title('archaeology'),select>2?'Choose '+select+' available cards. Each goes to a random position.':select===2?'Choose two cards. You can pick the same face twice if two remain. Each goes to a random position.':'Choose a card to return to a random position. Your turn continues.',options),select}
 }
 case 'give':{
  const slots=giveSlots(r,p,j)
  if(!slots.length)return null
  const select=Math.min(amount(j),slots.length)
  if(select>=2){
   const many=select===2?'two':String(select)
   if(p.cursed)return make(title(j.k!),'Contribute '+many+' random cards without looking.',[option('blind','Give '+many+' random cards')])
   const options=slots.map(i=>option(String(i),cardLabel(r,p.hand[i].k),p.hand[i].k))
   const desc=q?'Choose '+many+' cards together for '+q.name+'.':j.k==='potluck'?'Choose '+many+' cards. The '+(select===2?'second':'last')+' goes on top.':'Choose '+many+' cards to shuffle back into the pile.'
   const rule=graveNeedsBomb(r,p,j)?' If you choose Streaking Puppy, include its Exploding Puppy.':''
   return {...make('Plus Plus + '+title(j.k!),desc+rule,options),select}
  }
  if(p.cursed)return make(title(j.k!),q?'Give a random card to '+q.name+'.':'Contribute one random card without looking.',[option('blind',q?'Give a random card':'Place a random card')])
  const options=cardOpts(r,p.hand.map(c=>c.k)).filter((_,i)=>slots.includes(i))
  if(j.k==='feed'&&has(p,'boom'))return make(title('feed'),'Choose a card for '+q!.name+'. You can’t give an Exploding Puppy. Giving away Streaking Puppy sets it off.',options)
  if(j.k==='potluck')return make('Potluck','Place one card on top, face down. The last one placed is drawn first. No shuffle.',options.filter(o=>o.card!=='god'))
  return make(title(j.k!),q?'Choose one card to give '+q.name+'.':'Choose a card to shuffle into the draw pile.',options)
 }
 case 'request':return make('Ask '+q!.name,'Pick a card from this game. If they don’t have it, you get nothing.',requestOptions(r))
 case 'steal':return make('Steal from '+q!.name,'Pick one card. Marks and God Dog stay visible.',j.ids!.map((x,i)=>{
  const c=q!.hand[Number(x)];return c.mark||c.k==='god'?option(String(i),cardLabel(r,c.k),c.k):option(String(i),'Card '+(i+1))
 }))
 case 'danger':if(p.cursed){
   const more=r.queue.filter(t=>t.type==='danger'&&t.who===p.id).length
   return make(j.k==='bark'?'Barking Puppies!':j.k==='devil'?'Devil Dog!':'Exploding Puppy!',intercepted+
    (more>1?more+' saves needed. ':'')+'Flip one random card at a time. A miss costs that card. A hidden bomb needs another save.',
    [option('blind','Try a blind save · '+p.hand.length+' left'),option('die','Let me explode')],[j.k!])
  }
  return make(j.k==='bark'?'Barking Puppies!':j.k==='devil'?'Devil Dog!':'Exploding Puppy!',intercepted+(j.k==='bark'?'Use a save or explode. Saving discards both puppies at the end of the turn.':j.k==='devil'?'Save yourself or die. Devil Dog goes back to the mat.':revivalsEnabled(r)?'Use a save or sit out until someone revives you.':'Use a Defuse or you’re out for the round.'),[...saves(r,p),option('die','Let me explode')],[j.k!])
 case 'revive':return make('Revive a pup','One dead player must return to the game.',people(dead(r)))
 case 'insert':return make(j.k==='bark'?'Hide Barking Puppy '+j.n+' of 2':j.k==='up'?'Return it face up':'Hide the Exploding Puppy',intercepted+'Pick a secret position in the draw pile. The top card is drawn next.',[],[j.k!])
 case 'deal':return make('Set the trap','Only you know where God Dog starts. '+q!.name+' can keep or swap.',[option('me','Keep God Dog'),option('them','Give them God Dog')],['god','devil'])
 case 'duel':return make('Keep or swap?',q!.name+' dealt two cards face down. God Dog is yours if you guess right.',[option('keep','Keep my card'),option('swap','Swap cards')])
 }
 return null
}
function shareWith(r:Room,p:Seat){
 const players=actors(r),n=players.length
 return r.revive?players[(players.findIndex(q=>q.id===p.id)+r.direction+n)%n]:seat(r,next(r))
}
// Only the current private job may carry unfinished edits. Recompute legal
// options on hydration so a saved partial selection cannot authorize a card.
export function validSavedDraft(r:Room,j:Job){
 if(j!==r.queue[0]||!r.teams?.some(t=>t.id===j.who)||!j.draft||j.draft.revision<1)return false
 if(j.type==='order'&&!j.seq?.every((k,i)=>r.deck[i]===k))return false
 const m=prompt(r,acting(r,j))
 return !!m&&validDraft(m,j.draft,r.deck.length)
}
function preview(r:Room,p:Seat,c:Command,now:number){
 const j=r.queue[0]
 check(j&&j.who===p.id&&c.match===r.match&&c.step===r.step,'This decision changed.')
 const m=prompt(r,p)
 check(m&&(r.untimed||now<m.until),'This decision ended.')
 const revision=j.draft?.revision??0
 check(c.revision===revision,'This selection changed.')
 const next:Draft={revision:revision+1}
 if(c.order!==undefined)next.order=c.order.slice()
 if(c.v!==undefined)next.v=c.v
 check(validDraft(m,next,r.deck.length),'Choose an available position or card.')
 const previous=j.draft??initialDraft(m)!
 if(previous.v!==next.v||previous.order?.join()!==next.order?.join())j.draft=next
}
function visiblePrompt(r:Room,p:Seat,team:boolean,controls:boolean):Prompt|null{
 const j=r.queue[0]
 if(!j||r.pausedAt!=null)return null
 if(!team||sharedResponse(j))return prompt(r,p)
 if(j.type==='claim'){
  const claim=prompt(r,p)
  if(claim&&!controls)claim.readOnly=true
  return claim
 }
 if(j.who!==p.id)return null
 const actor=acting(r,j),m=prompt(r,actor)
 if(!m)return null
 if(!controls)m.readOnly=true
 const until=!controls&&teamPreviewUntil(r,actor)
 if(until)m.previewUntil=until
 let draft=j.draft
 if(until&&j.type==='order'){
  // Show the same permutation autoAnswer will use, without editing the pile or a saved draft.
  draft??={revision:0,order:arrange(actor,j.seq!,r.debt)}
  m.desc='Your team’s order, next draw first.'+(j.k==='share'?' '+shareWith(r,actor).name+' will see this order.':'')
 }
 draft??=initialDraft(m)
 if(draft)m.draft=draft
 if(j.type==='peek'&&j.k!=='share')m.desc='Only your team can see this. The next draw is first.'
 if(j.type==='heck'&&!p.claim)m.desc='Only your team can see the bottom card. Take it or put it on top. Either choice ends one turn.'
 if(j.type==='deal')m.desc='Your team chooses where God Dog starts. '+seat(r,j.to!).name+' can keep or swap.'
 return m
}
function respond(r:Room,p:Seat,v:string,order:number[]=[],now:number){
 const j=r.queue[0], choice=prompt(r,p)
 check(j&&choice,'No action is waiting for you.')
 const selections=choice.select?v.split(','):[v]
 if(choice.kind!=='insert'&&choice.kind!=='order'){
   check(selections.length===(choice.select??1),'Choose the required number of cards.')
   for(const value of selections){
    const opt=choice.options.find(o=>o.v===value)
    check(opt&&selections.filter(x=>x===value).length<=(opt.quantity??1),'Choose available cards from the list.')
   }
 }
 if(j.type==='block'||j.type==='watch'||j.type==='claim'){
   check(!j.auto?.[p.id]||now<j.auto[p.id],'Your pass already went through.')
   j.pass!.push(p.id)
   if(v==='pass')return
   const chosen=choice.options.find(o=>o.v===v)!.card
   const slot=p.cursed?rand(p.hand.length):p.hand.findIndex(x=>x.k===chosen)
   if(j.type==='claim'){
     // Consume the window before opening the counter. A Nope leaves the
     // original insert job untouched and does not reopen a second claim.
     r.queue.shift()
     const k=p.hand.splice(slot,1)[0].k
     discard(r,k);p.played++;used(r,p,k)
     cue(r,individual(p).id,'discard','play',k)
     const action=(k==='clone'?'Clone as ':'')+title('takeOver')
     log(r,p.name+' played '+action+'.',k)
     push(r,job('block',p.id,{k:'takeOver',n:0,to:p.id,pass:[],v:action,seq:[k],aim:j.who,windowId:r.step+1,until:Math.max(j.until!+1,now+r.reaction*1000),...declared(p)}))
     return
   }
   const key=j.type==='block'?'nope':'watch'
   if(p.cursed){
     const k=p.hand[slot].k
     const copy=k==='clone'&&onTurn(r,p)&&top(r)===key&&(key==='watch'||!!j.n)
     if(k!==key&&!copy){burn(r,p,slot);return}
   }
   const k=p.hand.splice(slot,1)[0].k
   discard(r,k);p.played++;used(r,p,k)
   cue(r,individual(p).id,'discard',j.type==='block'?'nope':'play',k)
   if(j.type==='block'){
     credit(r,p,'nopes')
     if(individual(p)!==p)j.nopeBy=individual(p).id
     else delete j.nopeBy
     j.to=p.id;j.n=(j.n||0)+1;j.pass=[];j.until=Math.max((j.until||0)+1,now+r.reaction*1000)
     j.eligible=undefined;j.auto=undefined;j.windowId=r.step+1
     log(r,p.name+(k==='clone'?' used Clone as Nope.':j.n%2?' said Nope!':' canceled the Nope!'),k)
   }else{
     const action=k==='clone'?'Clone as Clairvoyance NOW':'Clairvoyance NOW'
     log(r,p.name+' used '+action+'.',k)
     j.until=undefined;delete j.windowId
     push(r,job('block',p.id,{k:'watch',n:0,to:p.id,pass:[],v:action,seq:[k],...declared(p)}))
   }
   return
 }
 // Validate private placements before consuming the decision.
 if(j.type==='order'){
   const n=j.seq!.length
   check(j.seq!.every((k,i)=>r.deck[i]===k),'The draw pile changed. Refresh the table.')
   check(validOrder(order,n),'Use each card exactly once.')
 }
 if(j.type==='insert')check(v==='random'||(/^\d+$/.test(v)&&Number(v)<=r.deck.length),'Pick a valid position.')
 if(j.type==='give'&&!p.cursed)check(!graveNeedsBomb(r,p,j,selections.map(Number)),'Return Streaking Puppy with its Exploding Puppy or choose another card.')
 r.queue.shift()
 const q=j.to?seat(r,j.to):null
 switch(j.type){
 case 'wild':play(r,p,j.ids!.map(Number),v);break
 case 'peek':credit(r,p,'future',j.seq!.length);remember(r,p,j.seq!);break
 case 'order':{
   const n=j.seq!.length
   credit(r,p,'future',n)
   remap(r,i=>i<n?-1:i)
   const arranged=order.map(i=>j.seq![i])
   remember(r,p,arranged)
   reorder(r,order);log(r,p.name+' returned the cards.',j.k)
   if(j.k==='share')push(r,decision('peek',shareWith(r,p),{...fromSeat(p),k:'share',seq:r.deck.slice(0,n)}))
   break
 }
 case 'heck':
   if(v==='keep')draw(r,p,r.deck.length-1)
   else{
     remember(r,p,[r.deck.at(-1)!],r.deck.length-1)
     remap(r,i=>(i+1)%r.deck.length,()=>-1)
     reorder(r,r.deck.map((_,i)=>i?i-1:r.deck.length-1))
     log(r,p.name+' put the bottom card on top.','heck')
     advance(r)
   }
   break
 case 'dig':remember(r,p,[r.deck[0]]);draw(r,p,v==='second'?1:0);break
 case 'target':
   if(j.ids)play(r,p,j.ids.map(Number),j.as,v,j.twins,j.teamSize,!!j.boosts)
   else target(r,p,seat(r,v),j)
   break
 case 'batDiscard':{
  const i=p.cursed?rand(p.hand.length):Number(v)
  const {k}=p.hand.splice(i,1)[0]
  decrementBat(p)
  cue(r,individual(p).id,'discard','play',k)
  log(r,p.name+' discarded '+cardLabel(r,k)+' for Hip Bat.',k)
  if(k==='boom')push(r,job('danger',p.id,{k}))
  else discard(r,k)
  hazards(r,p)
  break
 }
 case 'recover':{
  // The prompt was rebuilt against the current discard above. Resolve
  // physical indices first, before removing either copy or shuffling NOW.
  const indices:number[]=[]
  const reserved=committedPlus(r,j)
  for(const value of selections){
    const i=r.discard.findIndex((k,i)=>k===value&&!reserved.has(i)&&!indices.includes(i)&&!r.archaeologyClones?.includes(i))
    indices.push(i)
  }
  indices.sort((a,b)=>b-a).forEach(i=>removeDiscard(r,i))
  forgetPile(r)
  for(const k of selections as Key[]){
   putAt(r,rand(r.deck.length+1),k)
   log(r,p.name+' returned '+cardLabel(r,k)+' to the draw pile.',k)
   cue(r,'discard','pile','move',k)
  }
  break
 }
 case 'give':{
  // A blind draw that would strand a bomb takes the next random slot instead.
  const blind=p.cursed?mix(giveSlots(r,p,j)):null
  const slots=blind?blind.slice(0,amount(j)):selections.map(Number)
  if(blind&&graveNeedsBomb(r,p,j,slots))slots[slots.findIndex(i=>p.hand[i].k==='streak')]=blind[slots.length]
  const chosen=slots.map(i=>p.hand[i])
  slots.sort((a,b)=>b-a).forEach(i=>p.hand.splice(i,1))
  for(const c of chosen){
    if(q){transfer(r,p,q,c.k,j.k==='feed'?'feed':'favor');continue}
    if(c.k==='twins'&&retirePileTwins(r)){
     discard(r,c.k)
     log(r,'Twins was automatically discarded instead of returning to the pile.',c.k)
     continue
    }
    cue(r,individual(p).id,'pile')
    if(j.k==='potluck'){remap(r,i=>i+1);remember(r,p,[c.k]);putAt(r,0,c.k);log(r,p.name+' put a card on top.','potluck')}
    else {r.deck.push(c.k);log(r,p.name+' returned a card.')}
    if(p.cursed&&j.k!=='grave')log(r,'You contributed '+cardLabel(r,c.k)+'.',c.k,p.id)
  }
  hazards(r,p)
  break
 }
 case 'request':{
  const want=r.choices[Number(v)],slot=q!.hand.findIndex(c=>c.k===want)
  if(slot<0)recordSteal(r,p,q!,'three',want,'miss')
  else steal(r,q!,p,slot,'three')
  break
 }
 case 'steal':steal(r,q!,p,Number(j.ids![Number(v)]),'two');break
 case 'danger':
   if(v==='die')kill(r,p,j.k!)
   else if(p.cursed)blindSave(r,p,j)
   else saved(r,p,j,Number(v.split('-')[0]))
   break
 case 'revive':{
   const balanced=twinsEnabled&&(r.deckVersion??0)>=13&&hazardBalance(r)
   const deadPup=seat(r,v);deadPup.dead=false;delete deadPup.outTurn;delete deadPup.placement
   for(const member of participants(r,deadPup))credit(r,member,'revivals')
   cue(r,individual(p).id,v,'revive','zombie')
   log(r,p.name+' revived '+deadPup.name+'!','zombie')
   if(deadPup.cause==='bark')push(r,...[1,2].map(n=>job('insert',p.id,{k:'bark',n,seen:j.seen,...assigned(p)})))
   else if(deadPup.cause&&deadPup.cause!=='devil')push(r,job('insert',p.id,{k:deadPup.cause,seen:j.seen,...assigned(p)}))
   deadPup.cause=null
   // Return the original hazards even if the revived player dies again.
   checkRevival(r,deadPup)
   if(balanced&&r.phase==='play'&&!hazardBalance(r))invariantFailure('hazards','Hazard shortage after revival')
   break
 }
 case 'insert':{
   const i=v==='random'?rand(r.deck.length+1):Number(v)
   const viewers=[...new Set([...(j.seen||[]),p.id])]
   placement(r,i,j.k!,viewers,p.id)
   putAt(r,i,j.k!)
   if(j.lift)liftCurse(r,p)
   cue(r,individual(p).id,'pile')
   const event=log(r,p.name+' put '+(j.k==='bark'?'a Barking Puppy back.':j.k==='up'?'the Imploding Puppy back face up.':'an Exploding Puppy back.'),j.k)
   if(j.k==='up'||j.k==='bark')event.revealUntil=0
   for(const w of viewers){
     const note=log(r,'Placement: '+cardLabel(r,j.k!)+' at #'+(i+1)+' of '+r.deck.length+' from the top.',j.k,w)
     if(participants(r,seat(r,w)).some(q=>!bot(q))){
       note.placement={slot:i+1,total:r.deck.length,watch:w!==p.id}
       note.revealUntil=0
     }
   }
   break
 }
 case 'deal':push(r,decision('duel',q!,{...fromSeat(p),v:v==='me'?p.id:q!.id}));break
 case 'duel':{
  const winner=(j.v===p.id)===(v==='keep')?p:q!,loser=winner===p?q!:p
  winner.hand.push({k:'god'})
  cue(r,'discard',individual(winner).id,'play','god')
  log(r,p.name+(v==='keep'?' kept. ':' swapped. ')+winner.name+' won God Dog. '+loser.name+' got Devil Dog!','god')
  push(r,decision('danger',loser,{k:'devil'}),job('end',q!.id));break
 }
 }
}
// Resolve a confirmed NOW play only after the entire current action, including
// private choices, has finished. A card leaving the hand voids the request.
function nowSlot(p:Seat,cardId:string,kind:Key='now'){
 return p.hand.findIndex(c=>c.k===kind&&c.id===cardId)
}
const modifiers=(q:Pick<NowRequest,'plusId'|'plusIds'>)=>q.plusIds??(q.plusId===undefined?[]:[q.plusId])
function nowSlots(r:Room,p:Seat,q:NowRequest){
 // A Twins merger can change the owner's curse between filtering and play.
 if(p.cursed||bot(p)||p.dead&&!r.revive)return
 const kind=q.kind??'now',base=nowSlot(p,q.cardId,kind)
 if(base<0)return
 if(q.plusIds&&(!twinsEnabled||!godBoostEnabled(r)||q.plusId!==undefined||!q.plusIds.length))return
 const ids=modifiers(q)
 if(!ids.length)return [base]
 const slots=ids.map(id=>p.hand.findIndex(c=>c.id===id&&!!id&&(c.k==='plusPlus'||q.plusIds&&c.k==='god')))
 if(slots.includes(-1)||new Set(slots).size!==slots.length||
   enhancedCard([...slots.map(i=>p.hand[i].k),kind],!!q.plusIds)!==kind)return
 return [...slots,base]
}
function obsolete(r:Room,j:Job){
 // A blind response can eliminate a side during a pending action.
 if(needsDead(j.k)&&!canRevive(r)&&
    (j.type==='give'||j.type==='target'||j.type==='block'&&(j.enhanced||j.seq?.length===1)))return true
 const actor=seat(r,j.who),other=j.to&&seat(r,j.to)
 switch(j.type){
  case 'batDiscard':return actor.dead||r.active!==actor.id||!actor.hipBat
  case 'recover':return actor.dead||!recoverable(r,committedPlus(r,j)).size
  case 'block':return actor.dead&&!isQueuedAction(j.k!)&&j.k!=='watch'
  case 'give':return !giveSlots(r,actor,j).length||!!other&&(j.k==='feed'?!other.dead:other.dead)
  case 'steal':case 'request':return actor.dead||!other||other.dead||!other.hand.length
  case 'target':return actor.dead&&j.k!=='feed'||!targets(r,actor,j).length
  case 'dig':return actor.dead||r.deck.length<2
  case 'heck':return actor.dead||!r.deck.length
  case 'order':case 'peek':return !j.seq?.length||!r.deck.length||actor.dead&&!(r.revive&&['alterNow','share'].includes(j.k!))
  case 'revive':return actor.dead||!canRevive(r)
  default:return false
 }
}
function drain(r:Room,now:number){
 // Stamp new reveals once, using the same room clock for commands and AI.
 // Include a normal polling interval for clients waiting on the next view.
 for(const note of r.log){
   if(note.revealUntil===0)note.revealUntil=now+revealMs+botPaces[0].poll
 }
 if(r.shuffles)r.shuffles=r.shuffles.filter(q=>nowSlots(r,acting(r,q),q))
 while(r.phase==='play'){
   const j=r.queue[0]
   if(!j){
     if(seat(r,r.active).dead){advance(r,true);continue}
     const next=r.shuffles?.shift()
     if(!next)return
     const owner=acting(r,next),slots=nowSlots(r,owner,next)
     // Never redirect a queued gift if its recipient was revived.
     if(next.kind==='feed'&&!actors(r).some(q=>q.id===next.target&&q.dead))continue
     if(slots&&legal(r,owner,next.kind??'now'))play(r,owner,slots,undefined,next.target,[],undefined,!!next.plusIds)
     continue
   }
   if(obsolete(r,j)){r.queue.shift();continue}
   const p=acting(r,j)
   switch(j.type){
    case 'block':case 'watch':case 'claim':{
     if(j.until===undefined){j.until=now+r.reaction*1000;j.windowId=r.step+1}
     if(j.type==='block'&&!j.eligible)openResponses(r,j,now)
     if(now<j.until&&responders(r,j).length)return
     r.queue.shift()
     if(j.type==='claim')break
     if(j.type==='watch'){
       // A blind response can start a second save for the same team.
       // Only this save's revival and its own bomb share these witnesses.
       if(r.teams){
        const [first,second,third]=r.queue
        const revival=first?.type==='revive'&&first.who===p.id
        if(revival)first.seen=j.seen
        const claim=revival?second:first,insert=revival?third:second
        if(claim?.type==='claim'&&claim.who===p.id&&insert?.type==='insert'&&insert.who===p.id)insert.seen=j.seen
       }else for(const x of r.queue)if(x.who===p.id&&(x.type==='revive'||x.type==='insert'))x.seen=j.seen
     }else if((j.n||0)%2)log(r,j.v+' was canceled.','nope')
     else resolve(r,j)
     break
    }
    case 'danger':
      if(p.dead){r.queue.shift();if(j.k==='boom')r.deck.push('boom');break}
      if(p.cursed?p.hand.length:saves(r,p).length)return
      r.queue.shift();kill(r,p,j.k!);break
    case 'batDiscard':
      if(p.hand.length)return
      decrementBat(p);r.queue.shift();break
    case 'give':
      if(giveSlots(r,p,j).length)return
      r.queue.shift();break
    case 'target':if(targets(r,p,j).length)return;r.queue.shift();break
    case 'end':r.queue.shift();if(p.id===r.active)advance(r);break
    case 'mix':r.queue.shift();shuffle(r);log(r,'The draw pile was shuffled.');break
    // Older rounds deferred this check until after placement.
    case 'check':r.queue.shift();checkRevival(r,p);break
    default:return
   }
 }
}
function trapDepth(r:Room,span:number){
 // With a deep pile, save some threats for a later lap.
 const laps=Math.floor(r.deck.length/(span+1))
 return (laps>=2?rand(Math.ceil(laps*.75)):0)*(span+1)+rand(span)
}
// Use only the bot's hand, public state and its own knowledge of the pile.
const permanentSave=(k:Key)=>k==='zombie'||k==='defuse'||k==='god'
function keepValue(r:Room,p:Seat,k:Key){
 const first=known(r,p)
 const threat=threatens(p,first)||r.deck.length<=live(r).length*2
 if(k==='streak'&&has(p,'boom')||k==='boom')return 150
 if(permanentSave(k))return p.hand.filter(c=>permanentSave(c.k)).length>1?76:110
 if(!p.claim&&r.queue[0].type==='batDiscard'){
   // A Defuse cannot stop an armed Imploding Puppy. Keep a way around it.
   if(first==='up'&&['skip','reverse','super','attack','self','reverse2','heck','flip4'].includes(k))return 120
   if(k==='bottom'||k==='swap'||k==='dig'){
     const alternate=known(r,p,k==='dig'?1:r.deck.length-1)
     if(r.deck.length<2||threatens(p,alternate))return 25
     if(first==='up')return 120
   }
 }
 if(k==='streak')return 80
 if(['attack','self','reverse2','super'].includes(k))return r.attacked?92:70
 if(['skip','reverse','alter5','alter','alterNow','share','bottom','now'].includes(k))return threat?82:50
 if(k==='nope'||k==='clone'||k==='plusPlus')return 65
 if(k.startsWith('dog'))return has(p,k)?20:5
 return 30
}
function autoAnswer(r:Room,p:Seat,now:number){
 const m=prompt(r,p)!
 const draft=r.queue[0].draft
 if(draft?.order||draft?.v&&m.kind==='insert'){
   respond(r,p,draft.v??'',draft.order,now);return
 }
 const safeFirst=(k:Key)=>k==='up'?3:k==='boom'?2:k==='implode'?1:0
 switch(m.kind){
  case 'order':{
   const order=bot(p)?arrange(p,m.cards!,r.debt):m.cards!.map((_,i)=>i).sort((a,b)=>safeFirst(m.cards![a])-safeFirst(m.cards![b]))
   respond(r,p,'',order,now);return
  }
  case 'insert':{
   let where=rand(3)===0?'0':'random'
   if(bot(p)){
    // When another turn is still due, leave enough room for our draws.
    const active=seat(r,r.active)
    const ending=r.queue.some(j=>j.type==='end'&&j.who===active.id)
    const left=Math.max(0,r.debt-Number(ending))
    const recipient=left?active:seat(r,next(r))
    const mine=(recipient.claim?.by??recipient.id)===p.id
    // A bomb placed on top is easy to read. Vary the depth, aiming
    // for a rival after our remaining draws and before our next lap.
    const span=Math.max(1,live(r).length-1)
    const index=mine?Math.max(1,left)+rand(span):trapDepth(r,span)
    where=String(Math.min(r.deck.length,m.cards![0]==='bark'?r.deck.length:index))
   }
   respond(r,p,where,[],now);return
  }
  case 'peek':respond(r,p,'ok',[],now);return
 }
 const opts=m.options
 if(m.kind==='recover'||m.kind==='batDiscard'||m.select){
   const recover=m.kind==='recover'
   const ranked=opts.flatMap(o=>Array<Option>(o.quantity??1).fill(o))
   if(!p.cursed)ranked.sort((a,b)=>(recover?-1:1)*(keepValue(r,p,a.card!)-keepValue(r,p,b.card!)))
   const picked=draft?.v?draft.v.split(','):[]
   for(const v of picked)ranked.splice(ranked.findIndex(o=>o.v===v),1)
   const selected=[...picked,...ranked.map(o=>o.v)].slice(0,m.select??1)
   if(graveNeedsBomb(r,p,r.queue[0],selected.map(Number)))selected[selected.length-1]=String(p.hand.findIndex(c=>c.k==='boom'))
   respond(r,p,selected.join(','),[],now)
   return
 }
 let v=pick(opts).v
 if(m.kind==='dig'){
   const first=m.cards![0],second=known(r,p,1)
   // If both draws are dangerous, prefer a defusable bomb over certain death.
   const dig=p.claim?!hazard(first):threatens(p,first)&&(!threatens(p,second)||first==='up'&&second==='boom')
   v=(bot(p)?dig:safeFirst(first))?'second':'keep'
 }
 if(m.kind==='heck'){
   const danger=bot(p)?(p.claim?hazard(m.cards![0]):threatens(p,m.cards![0])):safeFirst(m.cards![0])>0
   v=(p.claim?!danger:danger)?'top':'keep'
 }
 if(m.kind==='danger'&&!p.cursed){
   // A Clone save depends on the current discard. Keep the reusable
   // options in hand for when it is too late to copy that discard.
   v=(bot(p)?['clone','zombie','defuse','god'].map(k=>opts.find(o=>o.card===k)).find(Boolean)||opts[0]:opts[0]).v
 }
 if(m.kind==='revive'&&bot(p)){
   const longest=Math.min(...opts.map(o=>seat(r,o.v).outTurn??0))
   v=pick(opts.filter(o=>(seat(r,o.v).outTurn??0)===longest)).v
 }
 if(p.cursed&&m.kind==='danger')v='blind'
 if(m.kind==='give'&&!p.cursed)v=(opts.find(o=>o.card!.startsWith('dog'))||opts.find(o=>!['zombie','defuse','god','streak'].includes(o.card!))||opts[0]).v
 if(m.kind==='target'&&opts.length>1&&v===p.id)v=opts.find(o=>o.v!==p.id)!.v
 if(m.kind==='request'){
   const rival=seat(r,r.queue[0].to!)
   const exposed=rival.hand.filter(c=>c.mark||c.k==='god').map(c=>c.k)
   const visible=opts.filter(o=>o.card!=='boom'&&exposed.includes(o.card!))
   v=(preferredSteal(visible)||opts.find(o=>o.card==='zombie')||opts[0]).v
 }
 if(m.kind==='steal')v=(preferredSteal(opts)||pick(opts.filter(o=>!o.card))||opts[0]).v
 respond(r,p,v,[],now)
}
function preferredSteal(options:Option[]){
 return options.find(o=>o.card&&(permanentSave(o.card)||o.card==='streak'))||
  options.find(o=>o.card&&o.card!=='boom')
}
function shouldBlock(r:Room,p:Seat,j:Job){
 if(!reactionChoices(r,p,j).length)return false
 if(p.cursed)return (j.n||0)%2===1?j.who===p.id:j.aim===p.id&&rand(2)===0
 const blocked=!!((j.n||0)%2)
 // A counter only helps our own play if it's currently being stopped.
 if(j.who===p.id)return blocked
 if(blocked)return false
 const aimed=j.aim===p.id
 if(aimed){
   if(j.k==='attack'||j.k==='reverse2'||j.k==='self'||j.k==='haunt'){
    const passOn=has(p,'attack')||has(p,'reverse2')||has(p,'self')||(has(p,'haunt')&&dead(r).length>0)
    return !passOn||r.debt>=4||threatens(p,known(r,p))
   }
   if(j.k==='arm'||j.k==='take'||j.k==='curse'||j.k==='hipBat'||j.k==='takeOver')return true
   if(!p.tower&&(!j.enhanced&&(j.seq?.length||1)>1||j.k==='favor'))return p.hand.length<=3||has(p,'god')||has(p,'streak')||has(p,'zombie')
 }
 if(p.dead)return j.k==='grave'&&p.hand.length<=2
 const soon=next(r)===p.id
 const trap=hazard(known(r,p))
 if(soon&&trap&&['skip','super','reverse'].includes(j.k!))return r.debt===1||j.k==='super'
 if(trap&&r.active!==p.id&&['now','alter','alter5','alterNow','swap','share'].includes(j.k!))return true
 return (j.k==='alterNow'||j.k==='now')&&r.active===p.id&&known(r,p)!==undefined&&!trap
}
function botPlay(r:Room,p:Seat,i:number,target?:string){
 const k=p.hand[i].k
 // Only pay for additional cards that exist. Old rooms allow one boost.
 const effect=plusEffects[k]
 const limit=k==='skip'?r.debt-1:effect&&['see','see5','alter','alter5','alterNow','share','flip4'].includes(k)?
  r.deck.length-(effect.amount-1):Infinity
 if(twinsEnabled&&godBoostEnabled(r)&&effect){
   const slots=p.hand.flatMap((c,n)=>c.k==='plusPlus'?[n]:[])
   const god=p.hand.findIndex(c=>c.k==='god')
   if(god>=0)slots.push(god)
   if(slots.length>limit)slots.splice(Math.max(0,limit))
   const size=k==='twins'&&slots.length?twinsSizes(r,p.id,slots.length).at(-1):undefined
   if(k==='twins')slots.splice((size??2)-2)
   play(r,p,[...slots,i],undefined,target,[],size,slots.length>0)
   return
 }
 const plus=p.hand.findIndex(c=>c.k==='plusPlus')
 const boost=plus>=0&&!!effect&&limit>0&&k!=='twins'
 play(r,p,boost?[plus,i]:[i],undefined,target)
}
function botTurn(r:Room,p:Seat){
 // Only make off-turn bot moves at a bot's ordinary decision time.
 // A human's turn or confirmed NOW play always has priority.
 if(r.revive){
   const helper=dead(r).find(q=>{
    if(!bot(q)||q.cursed||!has(q,'feed')||!legal(r,q,'feed'))return false
    const t=r.teams?.find(t=>t.id===q.id)
    return !t||!availableMembers(r,t).some(m=>!bot(m))
   })
   if(helper)return botPlay(r,helper,helper.hand.findIndex(c=>c.k==='feed'),helper.id)
 }
 if(canBark(r,p)){playBark(r,p);return}
 if(p.cursed){
   // Bots have the same face-down hand as guests. No looking for a save,
   // a matching pair, a NOW card or a Streaking Puppy before deciding.
   if(p.hand.length&&!p.claim&&(hazard(known(r,p))||r.attacked&&rand(3)===0))blindPlay(r,p)
   else draw(r,p)
   return
 }
 const first=known(r,p),danger=threatens(p,first)
 if(p.claim&&hazard(first)){draw(r,p);return}
 const slots=p.hand.map((_,i)=>i).filter(i=>legal(r,p,p.hand[i].k))
 const as=(i:number)=>p.hand[i].k==='clone'?top(r)!:p.hand[i].k
 const prefer=(...keys:Key[])=>keys.map(k=>slots.find(i=>as(i)===k)).find(i=>i!==undefined)
 const send=(i:number)=>botPlay(r,p,i)
 const twins=prefer('twins')
 if(twins!==undefined&&r.combos&&live(r).length===2&&rivals(r,p).length){
   const partner=p.hand.findIndex((c,i)=>i!==twins&&(c.k==='twins'||c.k==='clone'))
   if(partner>=0)return play(r,p,[twins,partner],undefined,rivals(r,p)[0].id)
 }
 if(twins!==undefined)return send(twins)
 const counter=prefer('haunt','reverse2','attack','self')
 const dodge=prefer('skip','reverse','super')
 const second=known(r,p,1),last=known(r,p,r.deck.length-1)
 const draws:Key[]=[]
 // Do not commit to a forced bad draw when another move can cover the debt.
 if(r.deck.length>1&&(p.claim||!danger||!threatens(p,second)))draws.push('dig')
 draws.push('heck')
 if(p.claim||!threatens(p,last))draws.push('bottom','swap')
 const change=prefer('alter5','alter','alterNow','share',...draws,'now','garbage','grave')
 const shield=prefer('tower')
 const flip=prefer('flip4')
 if(first==='up'&&flip!==undefined)return send(flip)
 const recovery=prefer('archaeology')
 if(recovery!==undefined&&!r.playedTurn&&(danger||!has(p,'zombie')||r.deck.length<=live(r).length))return send(recovery)
 if(shield!==undefined&&!r.playedTurn&&!danger&&!r.attacked)return send(shield)
 if(r.attacked||danger){
   if(counter!==undefined)return send(counter)
   if(r.debt>1&&prefer('super')!==undefined)return send(prefer('super')!)
   if(danger&&dodge!==undefined){
     // Prefer covering the full debt to gambling on an unseen second or last card.
     const skips=slots.filter(i=>as(i)==='skip'||as(i)==='reverse').length
     const boosts=!has(p,'skip')?0:godBoostEnabled(r)?
      p.hand.filter(c=>c.k==='plusPlus'||c.k==='god').length:Number(has(p,'plusPlus'))
     if(r.debt===1||skips+boosts>=r.debt)return send(dodge)
   }
   if(danger&&change!==undefined)return send(change)
   if(danger&&dodge!==undefined)return send(dodge)
   if(danger&&first==='up'&&prefer('god')!==undefined){
     const opts=godOptions(r,p),choice=opts.find(k=>['attack','super','skip','now'].includes(k))
     if(choice)return play(r,p,[prefer('god')!],choice)
   }
   // A known bomb with a save is preferable to an unsavable draw.
   if(first==='up'&&p.hand.some(c=>permanentSave(c.k))){
     const escape=(second==='boom'?prefer('dig'):undefined)??(last==='boom'?prefer('bottom','swap'):undefined)
     if(escape!==undefined)return send(escape)
   }
   if(r.attacked&&first===undefined&&dodge!==undefined)return send(dodge)
 }
 if(first!==undefined&&!danger&&!p.claim){draw(r,p);return}
 if(!r.playedTurn&&rivals(r,p).length){
  const plusPairs=twinsEnabled&&godBoostEnabled(r)
  const candidates=p.hand.flatMap(({k},i)=>k.startsWith('dog')||k==='feral'||
    r.combos&&(k==='twins'||plusPairs&&k==='plusPlus')?[i]:[])
  const clone=p.hand.findIndex(c=>c.k==='clone')
  for(const i of candidates){
   const other=candidates.filter(t=>t!==i)
   if(clone>=0)other.push(clone)
   const group=[i]
   for(const t of other){
    if(match([...group,t].map(idx=>p.hand[idx].k),r.combos,plusPairs))group.push(t)
    if(group.length===3)break
   }
   if(group.length>1){
    const choices=rivals(r,p).filter(q=>q.tower||q.hand.some(c=>!c.mark||c.k!=='boom'))
    if(!choices.length)break
    const exposed=choices.filter(q=>!q.tower&&q.hand.some(c=>c.k==='god'||c.mark&&c.k!=='boom'))
    const target=pick(exposed.length?exposed:choices)
    // A pair can take a marked safe slot or a Tower card. If a marked
    // bomb leaves just one other slot, take that slot without naming it.
    const bombs=target.hand.filter(c=>c.mark&&c.k==='boom').length
    if(exposed.length||target.tower||bombs&&target.hand.length-bombs===1)group.splice(2)
    play(r,p,group,undefined,target.id)
    return
   }
  }
 }
 const setup=prefer('personal')
 if(counter!==undefined&&setup!==undefined&&!r.playedTurn)return send(setup)
 if(counter!==undefined&&r.playedTurn<=1&&(as(counter)==='haunt'||rand(100)<38))return send(counter)
 const scout=prefer('see5','see','alter5','alter','share','dig','heck','flip4')
 if(first===undefined&&scout!==undefined&&r.playedTurn<2)return send(scout)
 const action=prefer('curse','hipBat','bark','arm','favor','take','mark','potluck','archaeology')
 if(action!==undefined&&r.playedTurn<2&&(as(action)==='bark'||as(action)==='curse'||rand(100)<60))return send(action)
 if(p.claim&&change!==undefined&&r.playedTurn<2)return send(change)
 draw(r,p)
}
// Freeze each independent deadline, including individual automatic passes.
export function shiftClocks(r:Room,ms:number){
 if(ms<=0)return
 r.time+=ms
 if(r.teamTurnAt!==undefined)r.teamTurnAt+=ms
 for(const t of r.teams??[])if(t.botSince!==undefined)t.botSince+=ms
 for(const note of r.log)if(note.revealUntil)note.revealUntil+=ms
 for(const j of r.queue){
  if(j.until!==undefined)j.until+=ms
  if(j.auto)for(const id of Object.keys(j.auto))j.auto[id]+=ms
 }
}
// Human choices and automatic passes keep their own deadlines. This gate
// applies only to AI work, including a bot answering a pending prompt.
function botStart(r:Room,team?:Team){
 return Math.max(r.time,team?.botSince??r.time)
}
function botAge(r:Room,p:Seat,now:number){
 return now-botStart(r,r.teams?.find(t=>t.id===p.id))
}
// Only assigned decisions reach this clock. Live reactions use their own
// deadline, and polls and reconnects must not restart a teammate's preview.
function teamPreviewUntil(r:Room,p:Seat){
 if(r.botTier!==3||!r.teams||!bot(p))return
 const j=r.queue[0]
 if(j?.who!==p.id)return
 if(j.type==='danger'&&p.cursed)return // A blind save can require many consecutive flips.
 const team=r.teams.find(t=>t.id===p.id)
 if(!team||!availableMembers(r,team).some(member=>!bot(member)))return
 const extra=j.type==='peek'||j.type==='order'?200*Math.max(0,j.seq!.length-3):0
 return botStart(r,team)+3400+extra
}
function botReady(r:Room,p:Seat,now:number,kind:'move'|'response',humanResponding=false){
 if(r.log.some(note=>(note.revealUntil??0)>now)&&r.players.some(p=>!bot(p)))return false
 if(kind==='move'&&now<(teamPreviewUntil(r,p)??0))return false
 // A queued NOW play can interrupt at any speed. Only a live human response needs the normal delay.
 const pace=humanResponding?botPaces[0]:botPace(r)
 return botAge(r,p,now)>=pace[kind]
}
function botResponse(r:Room,p:Seat,j:Job){
 if(j.type==='claim')return reactionChoices(r,p,j)[0].v
 if(j.type==='watch')return !p.cursed?'watch':rand(5)===0?'blind':'pass'
 if(!shouldBlock(r,p,j))return 'pass'
 return p.cursed?'blind':'nope'
}
// The move clock drives bot pace and timed prompts. The team's turn clock
// survives reactions and changes of controller within the same owed turn.
function recordMove(r:Room,now:number){
 measure(r,now)
 r.time=now
 r.step++
 if(r.teams?.some(t=>t.id===r.active))r.teamTurnAt??=now
}
// Progress is clocked by room polls. A compare-and-swap in the storage layer
// allows only one client to advance a bot or time out the same decision.
export function tick(r:Room,now:number,trace?:RoomTrace){
 checkRoomEnabled(r)
 if(r.phase!=='play'||r.pausedAt!=null)return false
 const j=r.queue[0],age=now-(j?r.time:r.teamTurnAt??r.time)
 if(j&&obsolete(r,j)||!j&&seat(r,r.active).dead){
   // Let drain release invalid decisions even at an untimed table.
 }else if(j&&(j.type==='block'||j.type==='watch'||j.type==='claim')){
   if(trace){trace.advance=now<j.until!?'reaction':'timeout';trace.actor=0}
   if(now<j.until!){
    const waits=responders(r,j)
    const due=waits.filter(q=>j.auto?.[q.id]&&j.auto[q.id]<=now)
    if(due.length)j.pass!.push(...due.map(q=>q.id))
    const humanResponding=waits.some(q=>!bot(q)&&!due.includes(q))
    let changed=due.length>0
    // Consecutive passes share one delay. A real play or even a missed
    // blind attempt changes the table and must end this poll.
    for(const q of waits){
     if(!bot(q)||due.includes(q))continue
     if(!botReady(r,q,now,'response',humanResponding))break
     const v=botAge(r,q,now)>=6000?'pass':botResponse(r,q,j)
     respond(r,q,v,[],now)
     changed=true
     if(v!=='pass')break
    }
    if(!changed&&waits.length)return false
   }
 }else{
   const p=j?acting(r,j):seat(r,r.active)
   if(bot(p)?!botReady(r,p,now,'move'):r.untimed||age<turnMs)return false
   if(trace){
    trace.advance=bot(p)?'bot':'timeout'
    trace.actor=r.players.indexOf(individual(p))+1
   }
   if(bot(p)&&botAge(r,p,now)>=6000){
    // Bypass strategy after a stalled bot poll. Use only legal choices and
    // leave reveal, pause and human clocks alone.
    if(!j)draw(r,p)
    else{
     const m=prompt(r,p)
     const previewedOrder=m?.kind==='order'&&teamPreviewUntil(r,p)
     if(j.draft||m?.select||m?.kind==='batDiscard'||previewedOrder)autoAnswer(r,p,now)
     else if(m?.kind==='order')respond(r,p,'',m.cards!.map((_,i)=>i),now)
     else if(m?.kind==='insert')respond(r,p,'random',[],now)
     else if(m?.options.length){
      const safe=m.kind==='give'&&m.options.find(o=>!['boom','streak','zombie','defuse','god'].includes(o.card!))
      respond(r,p,(safe||m.options[0]).v,[],now)
     }
     else r.queue.shift()
    }
   }else if(j)autoAnswer(r,p,now)
   else if(bot(p))botTurn(r,p)
   else {log(r,p.name+' timed out.');draw(r,p)}
 }
 drain(r,now)
 if(r.teams)checkHandIds(r,true)
 boundEvents(r);recordMove(r,now);return true
}
// One host command per change, including bulk selection. Recompute eligibility
// from the current seats. Never accept a list or copy counts from a client.
function configureExtras(r:Room,c:Command){
 check(c.step===r.step,'The table changed. Try again.')
 check(c.v==='on'||c.v==='off','Choose on or off.')
 const enabled=c.v==='on'
 const current=r.extraPuppies??{enabled:false,excluded:[]}
 if(c.target===undefined){
  check(enabled!==current.enabled,'Extra Puppies is already set that way.')
  r.extraPuppies={...current,enabled}
  return
 }
 check(current.enabled,'Turn on Extra Puppies first.')
 const cards=extraPreview(current,r.players.length)
 const changes=cards.filter(card=>card.eligible&&(c.target==='all'||card.id===c.target)&&card.selected!==enabled)
 check(changes.length,'No eligible cards to change.')
 const excluded=new Set(current.excluded)
 for(const {id} of changes){
  if(enabled)excluded.delete(id)
  else excluded.add(id)
 }
 r.extraPuppies={enabled:true,excluded:[...excluded]}
}
// The ordinary play route also accepts a physical NOW or a boosted NOW.
// An inactive teammate cannot use that route for a combo or an imitation.
function directNow(p:Seat,c:Command){
 if(c.action!=='play'||!Array.isArray(c.slots)||c.slots.length>4)return false
 const keys=c.slots.map(i=>p.hand[i]?.k)
 const k=keys.length===1?keys[0]:enhancedCard(keys,!!c.boost||keys.includes('plusPlus'))
 return !!k&&isQueuedAction(k)
}
export function apply(r:Room,guest:string,c:Command,now:number){
 checkRoomEnabled(r)
 const member=r.players.find(q=>q.guest===guest)
 if(c.action==='join'||c.action==='rejoin'){
   if(c.action==='rejoin')check(member&&!member.bot&&!member.removed&&!member.away,'This browser has no saved seat in this room.')
   const returning=member?.away||!r.host
   if(!member)join(r,guest,c)
   else {member.away=false;delete member.removed;if(c.prefs)member.prefs=readReactions(c.prefs)}
   if(!r.host)r.host=r.players.find(q=>!bot(q))!.id
   if(!member||returning)r.step++
   return
 }
 check(member&&!member.away&&!member.removed,'Join this room first.')
 if(c.action==='save'){
   check(r.phase!=='play','Pause the game before saving.')
   return
 }
 if(c.action==='preferences'){member.prefs=readReactions(c.prefs);return}
 const isHost=member.id===r.host
 if(c.action==='pause'||c.action==='resume'){
   check(isHost&&r.phase==='play','Only the host can pause or resume a game.')
   check(c.step===r.step,'The table changed. Try again.')
   if(c.action==='pause'){
     check(r.pausedAt==null,'Already paused.')
     r.pausedAt=now
   }else{
     check(r.pausedAt!=null,'Already playing.')
     shiftClocks(r,now-r.pausedAt)
     delete r.pausedAt
   }
   r.step++;return
 }
 if(['leave','kick','forget'].includes(c.action)){
   const out=c.action==='kick'?r.players.find(q=>q.id===c.target):member
   check(out&&(c.action!=='kick'||(isHost&&r.phase==='lobby'&&out!==member)),'Cannot remove this player.')
   if(r.phase==='lobby'){
     r.players=r.players.filter(q=>q!==out)
   }else{
     // Keep the seat ID, hand, and any pending decisions intact. The bot
     // inherits the turn but never earns results for the previous player.
     out.bot=true;out.away=true;out.guest='bot-'+id()
     delete out.prefs;delete out.layout
     r.shuffles=r.shuffles?.filter(x=>x.who!==out.id&&x.controller!==out.id)
     log(r,out.name+' left the table.')
   }
   if(out.id===r.host)r.host=r.players.find(q=>!bot(q))?.id||''
   if(out.id===r.first)r.first=r.host
   r.step++;return
 }
 check(r.pausedAt==null,'The host paused the game. Reopen the room to continue.')
 if(r.phase==='play'){
   if(c.action==='botSpeed'){
     // A bot can move in transit. Bind the tap to this round and the
     // displayed tier without extending a turn or a human response timer.
     const roster=r.teams?{...r,players:r.players.map(q=>({...q,dead:entityFor(r,q).dead}))}:r
     check(c.match===r.match&&canChangeSpeed(roster,member.id),'Bot speed is unavailable now.')
     const tier=r.botTier??0
     if(c.v==='+'||c.v==='-'){
       check(c.botTier===tier,'Bot speed changed. Try again.')
       r.botTier=stepSpeed(tier,c.v)
     }else if(c.v===String(tier)){
       // Old clients send the displayed numeric tier and cycle through wire values.
       r.botTier=(tier+1)%botPaces.length
     }
     return
   }
   const owner=entityFor(r,member)
   const p=actorFor(r,owner,member.id)
   const nowCommand=['shuffleNow','alterNow','feedNow','cancelNow','cancelShuffle'].includes(c.action)
   let nowOnly=false
   if('members' in owner){
     const access=accessFor(r,guest)
     check(access,'Join this room first.')
     nowOnly=(access.pending?.controller??owner.activeMember)!==member.id
     if(nowOnly)check(c.action==='arrange'||nowCommand||c.action==='choose'&&sharedResponse(r.queue[0])||
       c.action==='blind'||directNow(p,c),'Another teammate controls this action.')
   }
   if(c.action==='arrange'){
     check(!p.cursed&&c.match===r.match,'You can only arrange your visible hand in this round.')
     const ids=c.layout
     check(Array.isArray(ids),'Choose a hand order.')
     const held=new Set(p.hand.map(card=>card.id))
     check(!ids.length||ids.length===p.hand.length&&new Set(ids).size===ids.length&&
       ids.every(key=>typeof key==='string'&&held.has(key)),'Your hand changed. Move the card again.')
     // Only the owner sees this order. Leave hand indices, timers and
     // decision steps untouched, including an already open steal.
     if('members' in owner){
       check(c.layoutVersion===owner.layoutVersion,'The shared hand changed.')
       const next=ids.length?ids.slice():owner.hand.map(card=>card.id!)
       if(next.some((id,i)=>owner.layout[i]!==id)){
         owner.layout=next
         owner.layoutVersion++
       }
     }else p.layout=ids.slice()
     return
   }
   if(c.action==='preview'){
     check('members' in owner&&!nowOnly,'Only the deciding teammate can edit this selection.')
     preview(r,p,c,now)
     return
   }
   // A precise card and round ID survive bot steps. Never accept an old slot
   // or grant this exception to a combo, Clone, God Dog or other action.
   if(nowCommand){
     check(!p.cursed,'You must play blind while cursed.')
     check(c.match===r.match&&typeof c.cardId==='string'&&!!c.cardId,'Select a NOW card in this round.')
     const queued=queuedFor(r,member)
     if(c.action==='cancelShuffle'||c.action==='cancelNow'){
       check(queued?.cardId===c.cardId,'That play is no longer queued.')
       r.shuffles=r.shuffles!.filter(x=>x!==queued)
       return
     }
     const kind=c.action==='feedNow'?'feed':c.action==='alterNow'?'alterNow':'now'
     check(!bot(p)&&(!p.dead||r.revive),'You can’t play a NOW card while out in this mode.')
     check(nowSlot(p,c.cardId,kind)>=0,'That NOW card is no longer in your hand.')
     check(!r.queue.some(j=>j.type==='batDiscard'&&j.who===p.id),'Discard for Hip Bat first.')
     const request:NowRequest={who:p.id,cardId:c.cardId,kind,plusId:c.plusId,plusIds:c.plusIds,...assigned(p)}
     if(c.plusId!=null||c.plusIds!==undefined){
       check(nowSlots(r,p,request),'Choose a compatible Plus Plus in your hand.')
       check((kind==='feed'||!c.target)&&usable(r,p,kind),'That combination is unavailable.')
     }
     const target=kind==='feed'?targetOwner(r,c.target):undefined
     if(kind==='feed')check(revivalsEnabled(r)&&actors(r).some(q=>q.id===target&&q.dead),'Choose a dead player.')
     const ids=modifiers(request)
     if(queued?.cardId===c.cardId&&queued.target===target&&modifiers(queued).join()===ids.join())return
     check(!queued,'You already have a NOW play queued.')
     if('members' in owner)check(!r.shuffles?.some(q=>q.who===p.id&&
       (q.cardId===c.cardId||modifiers(q).some(id=>ids.includes(id)))),'That card is already queued.')
     r.shuffles??=[]
     r.shuffles.push({...request,target})
     // Private queue changes must not restart anyone’s timer or decision.
     if(r.queue.length)return
     drain(r,now)
     if(r.teams)checkHandIds(r,true)
     recordMove(r,now)
     return
   }
   const pending=r.queue[0]
   if(c.action==='choose'&&pending?.until!=null){
    check(now<pending.until&&(c.windowId==null||pending.windowId===c.windowId)&&(c.window==null||pending.until===c.window),'That reaction window closed.')
   }
   // Another team's Pass advances the step without closing this window.
   // A takeover still requires that team's controller, unlike a shared Nope.
   const sameWindow=c.action==='choose'&&pending?.until!==undefined&&pending.until===c.window&&
    (sharedResponse(pending)||pending.type==='claim')
   check(c.step===r.step||sameWindow,'The table changed. Try that move again.')
   if(r.queue.length) {
    check(c.action==='choose','Finish the current action first.')
    if(pending.draft||c.revision!==undefined){
      check(c.revision===(pending.draft?.revision??0),'This selection changed.')
      if(pending.draft)check(pending.type==='order'?c.order?.join()===pending.draft.order?.join():
       c.v===pending.draft.v,'Confirm the current selection.')
    }
    respond(r,p,c.v??'',c.order,now)
   }else if(c.action==='play'){
    check(!p.cursed,'You must play blind while cursed.')
    play(r,p,c.slots||[],c.v,targetOwner(r,c.target),[],c.teamSize,c.boost)
   }else if(c.action==='blind')blindPlay(r,p,nowOnly)
   else if(c.action==='bark'){check(canBark(r,p),'No pair of face-up puppies is ready.');playBark(r,p)}
   else {
    check(c.action==='draw'&&p.id===r.active&&!p.dead,'Wait for your turn.')
    draw(r,p)
   }
   drain(r,now)
   if(r.teams)checkHandIds(r,true)
 }else{
   check(isHost,'Only the host can change the table.')
   if(r.phase==='end'){
    check(c.action==='lobby','Return to the lobby first.')
    if((r.deckVersion??0)>=13)r.match=''
    r.phase='lobby';r.players=r.players.filter(q=>!q.away)
    for(const q of r.players){q.hand=[];q.dead=false;delete q.layout;delete q.barking;delete q.tower;delete q.claim;delete q.hipBat;q.cause=null}
    delete r.stash;delete r.barkSpent;delete r.chain;forgetPile(r);delete r.cues;delete r.study;delete r.steals
    for(const q of r.players){delete q.outTurn;delete q.placement;delete q.cursed;delete q.curseUntilDraw}
    delete r.exposed;delete r.archaeologyClones;delete r.teams;delete r.retiredBoom;delete r.supply
    delete r.earlierLog
    r.deck=[];r.discard=[];r.log=[];r.queue=[];r.winner='';r.first=r.host
   }else switch(c.action){
    case 'bot':
     join(r,'bot-'+id(),{action:'bot',...lobbyBot(r.players,pick,c)},true);break
    case 'preset':{
     check(c.step===r.step,'The table changed. Try again.')
     const preset=parsePreset(c.preset)
     check(preset,'Invalid game setup.')
     Object.assign(r,preset)
     break
    }
    case 'pack':{
     const k=c.pack;check(k&&k!=='zombie'&&packList.includes(k),'Unknown pack.')
     r.packs=r.packs.includes(k)?r.packs.filter(x=>x!==k):[...r.packs,k]
     break
    }
    case 'extraPuppies':configureExtras(r,c);break
    case 'curse':case 'meter':case 'combos':case 'revive':case 'quick':case 'full':case 'untimed':r[c.action]=!r[c.action];break
    case 'reaction':check([6,10,15,120].includes(Number(c.v)),'Choose a response time.');r.reaction=Number(c.v);break
    case 'first':check(c.target&&seat(r,c.target),'Select a player.');r.first=c.target;break
    case 'start':start(r,now);break
    default:throw new Invalid('Unknown action.')
   }
 }
 recordMove(r,now)
}
export function view(r:Room,guest:string|null,now:number):View{
 checkRoomEnabled(r)
 const member=guest===null?{...r.players[0],id:'',hand:[],layout:undefined,cursed:false}:r.players.find(x=>x.guest===guest&&!x.away)
 check(member,'Join this room first.')
 const owner=entityFor(r,member),p=actorFor(r,owner,member.id)
 const j=r.queue[0]
 const controls=!('members' in owner)||member.id===(j?.who===owner.id&&j.controller||owner.activeMember)
 // Only listed fields are public. Adding a private property to Room or Seat
 // must never make it visible to another player.
 const {deck,discard,steals}=r
 // Apply the same audience and curse checks to both parts of the round.
 const log=r.phase==='end'&&r.earlierLog?r.log.concat(r.earlierLog.slice().reverse()):r.log
 const players=actors(r)
 const table:Table={
  code:r.code,palette:r.palette??paletteFor(r.code),host:r.host,phase:r.phase,match:r.match,step:r.step,round:r.round,pausedAt:r.pausedAt,
  first:r.first,active:displaySeat(r,r.active),direction:r.direction,debt:r.debt,attacked:r.attacked,
  turn:r.turn,winner:displaySeat(r,r.winner),time:r.teamTurnAt??r.time,chain:r.chain,cues:r.cues,botTier:r.botTier,
  balanced:r.balanced,deckVersion:r.deckVersion,packs:r.packs,full:r.full,quick:r.quick,
  extraPuppies:r.phase==='lobby'||(r.deckVersion??0)>=12?r.extraPuppies:undefined,
  revive:r.revive,curse:r.curse,meter:r.meter,combos:r.combos,untimed:r.untimed,reaction:r.reaction
 }
 const focus=j?.controller??displaySeat(r,j?.who||r.active)
 let waiting=''
 if(j)waiting=j.type==='block'?'Waiting for Nopes…':j.type==='watch'?'Clairvoyance window…':j.type==='claim'?'Defuse reaction…':acting(r,j).name+' is deciding…'
 const up=deck[0]==='up'
 // An armed Imploding Puppy carries its orientation in the deck, not in exposed.
 const revealed=r.choices.includes('flip4')||r.exposed?.length||deck.includes('up')
  ?deck.flatMap((k,at)=>faceUp(r,at)?[{at,k}]:[]):undefined
 const watchedBooms=guest===null?undefined:r.watchedBooms?.[p.id]
 const visibleTop=revealed?.[0]?.at===0?revealed[0].k:undefined
 const possible=deck.filter(k=>k==='boom'||k==='up').length+players.filter(q=>q.id!==p.id&&has(q,'boom')&&!q.hand.some(c=>c.k==='boom'&&c.mark)).length
 const unknown=r.packs.includes('streak')&&r.turn>1&&!has(p,'streak')&&!players.some(q=>q.hand.some(c=>c.k==='boom'&&c.mark))
 const percent=(v:number)=>Math.max(0,Math.min(100,Math.round(100*v/(deck.length||1))))
 const a=percent(possible-Number(unknown)),b=percent(possible)
 const risk=up||visibleTop==='boom'?'100%':visibleTop?'0%':(a===b?b:a+'–'+b)+'%'
 const pending=j?.type==='block'?{who:j.playedBy??focus,target:j.aim&&displaySeat(r,j.aim),
  ...(j.twins&&{targets:j.twins}),...(j.twins?.[1]&&{secondTarget:j.twins[1]}),name:displayCards(j.v),cards:j.seq||[],n:j.n||0,
  last:j.n&&j.to?j.nopeBy??displaySeat(r,j.to):undefined,until:j.until!}:undefined
 // A Nope suspends the underlying watch choice. Only show it to players
 // still eligible to answer. Commands always use the front of the queue.
 const next=r.queue[1]
 const pausedWatch=guest!==null&&r.pausedAt==null&&j?.type==='block'&&j.k==='watch'&&next?.type==='watch'
  ?prompt(r,p,{...next,until:j.until}):null
 const showTwins=twinsEnabled&&controls&&!p.cursed&&has(p,'twins')&&legal(r,p,'twins')
 const order=r.teams?{
  teams:r.teams.map(({id,members,activeMember,rotationIndex})=>({id,members:[...members],activeMember,rotationIndex})),
  turnSeats:players.map(q=>r.players.indexOf(individual(q))),
  chain:r.chain?.map(link=>({...link,by:link.by&&displaySeat(r,link.by),to:displaySeat(r,link.to)}))
 }:{}
 return {...table,...order,...(finalTwins(r)&&{revivalsOver:true}),...(r.phase==='end'&&{awards:awards(r)}),revealed,reactionUntil:j?.until,spectator:guest===null||undefined,risk:guest===null?'?':p.cursed&&!up&&!visibleTop?'?':risk,pending,canBark:guest!==null&&controls&&r.pausedAt==null&&canBark(r,p),players:r.players.map(person=>{
   const q=actorFor(r,entityFor(r,person)),{hand,cause}=q
   return {id:person.id,name:person.name,dog:person.dog,bot:person.bot,away:person.away,dead:q.dead,wins:person.wins,draws:person.draws,
   ...(r.phase!=='play'&&person.session&&{session:{rounds:person.session.rounds,played:person.session.played,saves:person.session.saves}}),
   saves:person.saves,played:person.played,cursed:q.cursed,curseUntilDraw:q.curseUntilDraw,outTurn:q.outTurn,
   barking:q.barking,tower:q.tower,hipBat:q.hipBat,claim:r.teams&&q.claim?{...q.claim,by:displaySeat(r,q.claim.by)}:q.claim,
   ...(r.teams&&{placement:q.placement}),...((r.teams||r.phase==='end')&&{deaths:person.deaths}),barkVictim:cause==='bark'&&r.revive,count:hand.length,marks:q.id===p.id&&p.cursed?[]:hand.filter(c=>c.mark).map(c=>c.k),god:!(q.id===p.id&&p.cursed)&&hand.some(c=>c.k==='god')}
  }),
  ...(watchedBooms&&{watchedBooms:[...watchedBooms]}),
  ...(pausedWatch&&{pausedWatch}),
  ...(twinsEnabled&&godBoostEnabled(r)&&!p.cursed&&has(p,'god')?{godBoost:true}:{}),
  ...(showTwins?{twinsBoost:twinsTargets(r,p.id,1).length>0,twinsSizes:twinsSizes(r,p.id,3),twinsDiscard:discardOnlyTwins(r,p)}:{}),
  ...('members' in owner&&!p.cursed?{layoutVersion:owner.layoutVersion}:{}),
  now,me:member.id,layout:p.cursed?undefined:'members' in owner&&!owner.layout.length?owner.hand.map(c=>c.id!):p.layout,hand:p.cursed?[]:p.hand,queuedShuffle:p.cursed?undefined:queuedFor(r,member)?.cardId,top:top(r)||null,pile:deck.length,up:deck[0]==='up',discard:discard.length,godFree:wild(r),
  steals:steals?.filter(s=>s.by===p.id||s.from===p.id||s.by===member.id||s.from===member.id)
   .map(s=>r.teams?{seq:s.seq,turn:s.turn,kind:s.kind,card:s.card,result:s.result,
    by:s.actor??displaySeat(r,s.by),from:s.victim??displaySeat(r,s.from),mine:s.by===p.id||s.by===member.id}:s)??[],
  log:log.filter(e=>!e.for||e.for===p.id||e.for===member.id).map(({marked,seq,text,key,revealUntil,placement})=>p.cursed&&marked&&(marked===p.id||'members' in owner&&owner.members.includes(marked))?{seq,text:'One of your cards was marked.',key:'mark'}:{seq,text:displayCards(text),key,revealUntil,placement}),prompt:guest===null?null:visiblePrompt(r,p,'members' in owner,controls),waiting,focus,
  legal:p.cursed?[]:p.hand.map(c=>(controls||isQueuedAction(c.k))&&r.pausedAt==null&&legal(r,p,c.k)),choices:controls&&!p.cursed&&has(p,'god')?godOptions(r,p):[],history:discard.slice(r.phase==='end'?0:-40).reverse()}
}
