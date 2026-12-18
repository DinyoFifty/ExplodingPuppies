import {packList,counts,cards,capacity,turnMs,pups,title,match,label,stackOrder,readReactions,targetKind,validTarget,towerSize,isQueuedAction} from './model.ts'
import type {Key,Player,View,Table,Pack,Note,Command,Prompt,Option,Item,Reactions,ReactionType} from './model.ts'
export type Seat=Player & {guest:string; hand:Item[]; cause:Key|null; deaths:number; prefs?:Reactions}
type Job={type:string;discardAt?:number; who:string; k?:Key; to?:string; v?:string; n?:number; ids?:string[]; until?:number; seq?:Key[]; seen?:string[]; pass?:string[]; aim?:string; as?:string; eligible?:string[]; auto?:Record<string,number>}
// Keep the original shuffles field so paused rooms can resume queued NOW plays.
type NowRequest={who:string;cardId:string;kind?:'now'|'alterNow'}
export type Room=Table&{players:Seat[];deck:Key[];discard:Key[];queue:Job[];shuffles?:NowRequest[];stash?:Key[];barkSpent?:boolean;log:(Note&{for?:string})[];serial:number;playedTurn:number;choices:Key[]}
export class Invalid extends Error {}
export function check(value:unknown, why:string): asserts value {if(!value) throw new Invalid(why)}
const rand=(n:number)=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*n)
const pick=<T,>(a:T[]):T=>a[rand(a.length)]
export const id=()=>crypto.randomUUID()
export const roomCode=()=>Array.from({length:7},()=>pick([...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'])).join('')
function mix<T>(a:T[]){for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
const seat=(r:Room,s:string)=>r.players.find(p=>p.id===s)!
const live=(r:Room)=>r.players.filter(p=>!p.dead)
const dead=(r:Room)=>r.players.filter(p=>p.dead)
const has=(p:Seat,k:Key)=>p.hand.some(c=>c.k===k)
const bot=(p:Seat)=>p.bot||p.away
const wild=(r:Room)=>!r.players.some(p=>has(p,'god'))&&!r.deck.includes('god')
const job=(type:string,who:string,more:Partial<Job>={}):Job=>({type,who,...more})
const push=(r:Room,...jobs:Job[])=>r.queue.unshift(...jobs)
const top=(r:Room)=>r.discard.at(-1)
const discard=(r:Room,k:Key)=>{if(k!=='god')r.discard.push(k)}
function log(r:Room,text:string,key?:Key,who?:string){
 r.log.unshift({text,key,seq:++r.serial,for:who});r.log.length=Math.min(55,r.log.length)
}
function join(r:Room,guest:string,c:Command,isBot=false){
 check(r.phase==='lobby','This round has started. Join when the room returns to the lobby.')
 check(r.players.length<capacity(r.packs),'Room full. Up to ten players per table.')
 const name=typeof c.name==='string'?c.name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/\s+/gu,' '):''
 check(name && name.length<=16,'Use a name between 1 and 16 characters.')
 check(!r.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'That name is in use. Pick another one.')
 const dog=Number.isInteger(c.dog) && c.dog!>=0 && c.dog!<pups.length?c.dog!:0
 const p:Seat={guest,id:id(),name,dog,bot:isBot,wins:0,away:false,dead:false,hand:[],draws:0,saves:0,played:0,deaths:0,cause:null}
 if(c.prefs&&!isBot)p.prefs=readReactions(c.prefs)
 r.players.push(p);if(!r.host)r.host=r.first=p.id
}
export function createRoom(code:string,guest:string,c:Command,now:number):Room{
 const r:Room={code,host:'',first:'',phase:'lobby',reaction:10,packs:[...packList],meter:true,combos:true,quick:false,full:false,revive:true,step:1,match:'',turn:0,active:'',direction:1,debt:1,attacked:false,
  log:[],winner:'',time:now,round:0,players:[],deck:[],discard:[],queue:[],serial:0,playedTurn:0,choices:[]}
 join(r,guest,c);return r
}
function start(r:Room){
 const n=r.players.length
 check(n>=2 && n<=capacity(r.packs),'Add a bot or invite a friend first.')
 delete r.shuffles
 delete r.stash
 delete r.barkSpent
 const pool=counts(r.packs,n,r.full,r.revive)
 const z=pool.zombie||0,imp=!!pool.implode, explosives=pool.boom||0
 const saves:Key[]=Array<Key>(z).fill('zombie')
 const starters=saves.splice(0,n)
 r.choices=Object.keys(pool) as Key[]
 if(r.packs.includes('good'))r.choices.push('god')
 delete pool.defuse;delete pool.zombie;delete pool.boom;delete pool.implode
 const pile:Key[]=[]
 for(const k of Object.keys(pool) as Key[]) for(let j=0;j<pool[k]!;j++)pile.push(k)
 pile.push(...saves)
 mix(pile)
 // The six hidden cards belong to the Tower, never to a player's hand. Keep
 // both barking cards, the Tower and the only Streaking Puppy in circulation.
 if(pool.tower){
   r.stash=[]
   for(let i=pile.length-1;i>=0&&r.stash.length<towerSize;i--){
     if(!['bark','tower','streak'].includes(pile[i]))r.stash.push(pile.splice(i,1)[0])
   }
   check(r.stash.length===towerSize,'Not enough cards for the Tower.')
 }
 r.players.forEach((p,i)=>{
   delete p.barking;delete p.tower;delete p.claim
   const hand=mix([starters[i],...pile.splice(0,7)]).map(k=>({k}))
   Object.assign(p,{hand,dead:false,cause:null,deaths:0,played:0,draws:0,saves:0})
 })
 if(r.quick){
   const removed=pile.splice(0,Math.floor(pile.length/3))
   pile.push(...removed.filter(k=>k==='streak'||k==='bark'||k==='tower'))
 }
 const total=explosives+Number(imp)
 if(imp)pile.push('implode')
 for(let i=Number(imp);i<total;i++)pile.push('boom')
 Object.assign(r,{phase:'play',balanced:true,match:id(),deck:mix(pile),log:[],turn:1,active:r.first,direction:1,attacked:false,debt:1,winner:'',discard:[],queue:[],round:r.round+1,playedTurn:0})
 log(r,seat(r,r.active).name+' goes first. '+total+' hazards in the pile.')
}
function next(r:Room){
 const i=r.players.findIndex(p=>p.id===r.active)
 for(let j=1;j<=r.players.length;j++){
  const p=r.players[(i+j*r.direction+r.players.length)%r.players.length]
  if(!p.dead)return p.id
 }
 return ''
}
function discardBarks(r:Room){
 if(r.barkSpent){r.discard.push('bark','bark');delete r.barkSpent}
}
function advance(r:Room,all=false){
 discardBarks(r)
 if(--r.debt<1||all||seat(r,r.active).dead){r.active=next(r);r.debt=1;r.attacked=false}
 r.turn++;r.playedTurn=0
}
function attack(r:Room,to:string,n:number,k:Key){
 discardBarks(r)
 r.debt=(r.attacked?r.debt:0)+n;r.attacked=true;r.active=to;r.turn++;r.playedTurn=0
 log(r,seat(r,to).name+' owes '+r.debt+' turns.',k)
}
// An interception lives on the table until a draw or an elimination.
// The physical card may have been Clone. God Dog always returns to the mat.
function releaseClaim(r:Room,p:Seat){
 const claim=p.claim
 if(!claim)return
 delete p.claim
 discard(r,claim.card)
 return seat(r,claim.by)
}
function kill(r:Room,p:Seat,k:Key){
 for(const q of r.players)if(q.claim&&(q===p||q.claim.by===p.id)){
   releaseClaim(r,q)
   log(r,'The claim on '+q.name+'’s next draw expired.','take')
 }
 p.dead=true;p.deaths++;p.cause=k;
 log(r,p.name+(k==='up'?' imploded!':k==='bark'?' was knocked out by the Barking Puppies!':' exploded!'),k)
 if(k==='bark'&&!r.revive)r.barkSpent=true
 if(has(p,'god')&&!r.revive)p.hand=p.hand.filter(c=>c.k!=='god')
 if(live(r).length===1){
  const winner=live(r)[0];winner.wins++;r.winner=winner.id;r.phase='end';r.queue=[];r.active=''
  delete r.shuffles
  log(r,winner.name+' is the last pup standing!')
 }
}
const hazards=(r:Room,p:Seat,interceptedFrom?:string)=>{
 while(p.hand.filter(c=>c.k==='boom').length>Number(has(p,'streak'))){
  p.hand.splice(p.hand.findIndex(c=>c.k==='boom'),1)
  if(p.dead){r.deck.splice(rand(r.deck.length+1),0,'boom');log(r,'An unprotected bomb returned to the pile.','boom')}
  else push(r,job('danger',p.id,{k:'boom',to:interceptedFrom}))
 }
}
function get(r:Room,p:Seat,k:Key,draw=false,interceptedFrom?:string){
 if(draw)p.draws++
 if(k==='implode'){log(r,p.name+' found the Imploding Puppy.','implode');push(r,job('insert',p.id,{k:'up',to:interceptedFrom}));return}
 if(k==='up'){kill(r,p,k);return}
 p.hand.push({k})
 if(k==='boom'&&(!has(p,'streak')||p.hand.filter(c=>c.k==='boom').length>1)){
   hazards(r,p,interceptedFrom);return
 }
 log(r,(draw?'You drew ':'You received ')+label(k,r.revive)+'.',k,p.id)
}
function draw(r:Room,p:Seat,i=0){
 check(r.deck.length>0,'No cards left to draw.')
 const card=r.deck.splice(i,1)[0]
 const taker=releaseClaim(r,p)
 // The drawing seat pays the turn, even if a different player has to
 // defuse the draw. Receiving it never consumes another pending claim.
 push(r,job('end',p.id))
 if(taker&&!taker.dead){
   p.draws++
   log(r,taker.name+' intercepted '+p.name+'’s draw.','take')
   log(r,'You passed '+label(card,r.revive)+' to '+taker.name+'.',card,p.id)
   get(r,taker,card,false,p.id)
 }else{
   log(r,p.name+(i===0?' drew a card.':' drew from the pile.'))
   get(r,p,card,true)
 }
}
function steal(r:Room,source:Seat,to:Seat,i:number){
 if(i<0){log(r,'No match. No card changed hands.');return}
 const k=source.hand.splice(i,1)[0].k
 log(r,source.name+' gave a card to '+to.name+'.')
 log(r,'You gave away '+label(k,r.revive)+'.',k,source.id)
 get(r,to,k);hazards(r,source)
}
const rivals=(r:Room,p:Seat)=>live(r).filter(q=>q!==p&&(q.hand.length||q.tower))
function usable(r:Room,p:Seat,k?:Key):boolean{
 if(!k||k.startsWith('dog')||['god','clone','up','boom','implode','devil','zombie','defuse','feral','watch','streak','nope'].includes(k))return false
 if(['feed','haunt','grave'].includes(k))return r.revive&&!!dead(r).length
 if(k==='arm')return wild(r)
 if(k==='take')return r.players.some(q=>validTarget('take',p.id,q,q.hand.length))
 if(k==='heck')return !!r.deck.length
 if(k==='tower')return !!r.stash?.length&&!r.players.some(q=>q.tower!=null)
 if(k==='mark')return rivals(r,p).some(q=>q.hand.length)
 if(k==='favor')return !!rivals(r,p).length
 return true
}
const copyable=(k?:Key)=>k!=='tower'&&k!=='bark'
function godOptions(r:Room,p:Seat){return r.choices.filter(k=>copyable(k)&&usable(r,p,k))}
function legal(r:Room,p:Seat,k:Key){
 if(r.phase!=='play'||r.queue.length||(p.dead&&!r.revive))return false
 if((p.dead||p.id!==r.active)&&k!=='feed'&&!isQueuedAction(k))return false
 if(k==='god')return godOptions(r,p).length>0
 if(k==='clone'&&!copyable(top(r)))return false
 return usable(r,p,k==='clone'?top(r):k)
}
const doubleBark=(p:Seat)=>p.hand.filter(c=>c.k==='bark').length+Number(!!p.barking)===2
const facingBark=(r:Room,p:Seat)=>live(r).find(q=>q!==p&&q.barking)
function canBark(r:Room,p:Seat){
 return !!(p.barking&&facingBark(r,p)&&legal(r,p,'bark'))
}
function playBark(r:Room,p:Seat,aim?:string){
 const pair=doubleBark(p)
 if(pair&&!aim){
   push(r,job('target',p.id,{k:'bark',v:'bark'}))
   return
 }
 const rival=pair?live(r).find(q=>q.id===aim&&q!==p):facingBark(r,p)||live(r).find(q=>q!==p&&has(q,'bark'))
 if(pair)check(rival,'Choose another living player.')
 const spent=p.hand.filter(c=>c.k==='bark').length
 p.hand=p.hand.filter(c=>c.k!=='bark')
 p.played+=spent;r.playedTurn++
 if(!rival){
   p.barking=true
   log(r,p.name+' placed a Barking Puppy face up. The other puppy can now hit them.','bark')
   return
 }
 delete p.barking
 if(!pair){
   if(rival.barking)delete rival.barking
   else rival.hand.splice(rival.hand.findIndex(c=>c.k==='bark'),1)
 }
 log(r,p.name+' triggered both Barking Puppies on '+rival.name+'!','bark')
 push(r,job('danger',rival.id,{k:'bark'}))
}
function play(r:Room,p:Seat,slots:number[],as?:string,aim?:string){
 check(Array.isArray(slots)&&slots.length>0&&slots.length<=3&&new Set(slots).size===slots.length&&slots.every(i=>Number.isInteger(i)&&p.hand[i]),'Select cards from your hand.')
 const ks=stackOrder(p.hand,slots).map(i=>p.hand[i].k)
 const count=ks.length
 let k=ks[0]
 if(count===1){
  check(legal(r,p,k),'This card cannot be played now.')
  if(k==='bark')return playBark(r,p,aim)
  if(k==='clone')k=top(r)!
  if(k==='god'){
   check(godOptions(r,p).includes(as as Key),'Pick an available action for God Dog.')
   k=as as Key
  }
 }else{
  check(p.id===r.active&&!p.dead&&match(ks,r.combos)&&rivals(r,p).length,'Choose a matching pair or triple and a rival with cards.')
 }
 const needs=targetKind(k,count)
 if(needs){
  if(!aim){
   // Bots and clients that didn't preselect a target must still declare it
   // before anybody spends a Nope. No card has been spent yet.
   push(r,job('target',p.id,{k,v:needs,ids:slots.map(String),as}))
   return
  }
  check(r.players.some(q=>q.id===aim&&validTarget(needs,p.id,q,q.hand.length)),'Choose an eligible player.')
 }else aim=k==='attack'||k==='haunt'?next(r):undefined
 slots.slice().sort((a,b)=>b-a).forEach(i=>p.hand.splice(i,1))
 const discardAt=count===1&&k==='take'&&ks[0]!=='god'?r.discard.length:undefined
 // A discarded hidden bomb goes into the explosion decision, not both piles.
 ks.forEach(x=>{if(x!=='boom')discard(r,x)});p.played+=count
 if(p.id===r.active)r.playedTurn++
 const kind=count===3?'Three of a Kind':'Two of a Kind'
 const action=count>1?kind+' ('+ks.map(x=>label(x,r.revive)).join(' + ')+')':(ks[0]!==k?title(ks[0])+' as ':'')+label(k,r.revive)
 log(r,p.name+' played '+action+(aim?' on '+seat(r,aim).name:'')+'.',ks.at(-1))
 push(r,job('block',p.id,{k,n:0,to:p.id,pass:[],v:action,seq:ks,aim,discardAt}))
 // Losing a Streaking Puppy or discarding a held hazard is never countered by Nope.
 if(ks.includes('boom'))push(r,job('danger',p.id,{k:'boom'}))
 hazards(r,p)
}
function resolve(r:Room,j:Job){
 const p=seat(r,j.who),k=j.k!,a=p.id
 if(k==='watch'&&j.seq?.length===1){r.queue[0]?.seen?.push(p.id);return}
 if(p.dead&&k!=='feed'&&(!k||!isQueuedAction(k)))return
 const kind=targetKind(k,j.seq?.length||1)
 if(kind&&j.aim){
   const q=seat(r,j.aim)
   if(validTarget(kind,p.id,q,q.hand.length))target(r,p,q,job('target',a,{v:kind,k,seq:j.seq,discardAt:j.discardAt}))
   else log(r,q.name+' has no cards left. The play ends.')
   return
 }
 if((j.seq?.length??1)>1){push(r,job('target',a,{v:j.seq!.length===2?'two':'three'}));return}
 switch(k){
  case 'skip': advance(r);break
  case 'super':advance(r,true);break
  case 'reverse': if(live(r).length>2)r.direction*=-1;advance(r);break
  case 'attack':attack(r,next(r),2,k);break
  case 'personal':
   r.debt=(r.attacked?r.debt:0)+3;r.attacked=true
   log(r,p.name+' now owes '+r.debt+' turns, including this one.',k);break
  case 'tower':
   p.tower=r.stash!.length
   log(r,p.name+' raised the Tower. The next six steals come from its stash.',k);break
  case 'potluck':{
    const start=r.players.indexOf(p),n=r.players.length
    const order=Array.from({length:n},(_,i)=>r.players[(start+i*r.direction+n)%n])
    push(r,...order.filter(q=>!q.dead&&q.hand.some(c=>c.k!=='god')).map(q=>job('give',q.id,{k})))
    break
  }
  case 'haunt':attack(r,next(r),dead(r).length*3,k);break
  case 'now':mix(r.deck);log(r,'The draw pile was shuffled.',k);break
  case 'swap':if(r.deck.length>1)[r.deck[0],r.deck[r.deck.length-1]]=[r.deck.at(-1)!,r.deck[0]];break
  case 'bottom':draw(r,p,r.deck.length-1);break
  case 'heck':push(r,job('heck',a,{k}));break
  case 'dig':if(r.deck.length>1)push(r,job('dig',a));else log(r,'One card left. Dig Deeper has no effect.');break
  case 'see':case 'see5':case 'alter':case 'alter5':case 'alterNow':case 'share':
   push(r,job(k.startsWith('see')?'peek':'order',a,{k,seq:r.deck.slice(0,k.endsWith('5')?5:3)}));break
  case 'mark':case 'self':case 'favor':case 'feed':case 'arm':push(r,job('target',a,{v:k,k}));break
  case 'grave':case 'garbage':collect(r,k==='grave'?dead(r):r.revive?r.players:live(r),k);break
 }
}
function collect(r:Room,list:Seat[],k:Key,to?:string){
 const jobs=list.filter(p=>p.hand.length).map(p=>job('give',p.id,{k,to}))
 if(!to)jobs.push(job('mix',r.active))
 push(r,...jobs)
}
function targets(r:Room,p:Seat,j:Job){
 return r.players.filter(q=>validTarget(j.v!,p.id,q,q.hand.length))
}
function target(r:Room,p:Seat,to:Seat,j:Job){
 if(to.tower&&r.stash?.length&&['favor','two','three'].includes(j.v!)){
   const card=r.stash.splice(rand(r.stash.length),1)[0]
   to.tower=r.stash.length
   log(r,p.name+' took a card from '+to.name+'’s Tower. '+to.tower+' left.','tower')
   get(r,p,card)
   return
 }
 switch(j.v){
  case 'take':{
    // Pull only the successful card from beneath any Nope chain. A
    // canceled claim stays in discard where it was originally played.
    const card=j.seq![0]
    if(j.discardAt!=null)r.discard.splice(j.discardAt,1)
    to.claim={by:p.id,card}
    log(r,p.name+' claimed '+to.name+'’s next draw.','take')
    break
  }
  case 'bark':playBark(r,p,to.id);break
  case 'mark':{
    const c=pick(to.hand.filter(x=>!x.mark).length?to.hand.filter(x=>!x.mark):to.hand)
    c.mark=true;log(r,to.name+' is holding '+label(c.k,r.revive)+'.',c.k);break
  }
  case 'self':attack(r,to.id,2,'self');break
  case 'feed':collect(r,live(r).filter(q=>p!==q),'feed',to.id);break
  case 'favor':push(r,job('give',to.id,{to:p.id,k:'favor'}));break
  case 'two':{
    const seq=mix(to.hand.map((_,i)=>i))
    push(r,job('steal',p.id,{ids:seq.map(String),to:to.id}));break
  }
  case 'three':push(r,job('request',p.id,{to:to.id}));break
  case 'arm':log(r,p.name+' challenged '+to.name+'!','arm');push(r,job('deal',p.id,{to:to.id}));break
 }
}
function saves(r:Room,p:Seat){
 const options:Option[]=[]
 p.hand.forEach(({k},i)=>{
   const put=(key:Key)=>{if(!options.some(o=>o.label===(k===key?label(k,r.revive):label(k,r.revive)+' as '+label(key,r.revive))))options.push({v:i+'-'+key,label:k===key?label(k,r.revive):label(k,r.revive)+' as '+label(key,r.revive),card:k})}
   if(k==='defuse'||k==='zombie')put(k)
   if(k==='clone'&&!p.dead&&p.id===r.active&&(top(r)==='defuse'||top(r)==='zombie'))put(top(r)!)
   // Both modes use the same save card. Only Zombie games revive a player.
   if(k==='god')put('zombie')
 });return options
}
function saved(r:Room,p:Seat,j:Job,v:string){
 if(v==='die'){kill(r,p,j.k!);return}
 const [slot,kind]=v.split('-'),k=p.hand.splice(Number(slot),1)[0].k
 discard(r,k);p.saves++;p.played++
 log(r,p.name+' used '+label(k,r.revive)+(k!==kind?' as '+label(kind as Key,r.revive):'')+'.',k)
 const actions:Job[]=[]
 if(r.revive&&kind==='zombie'&&dead(r).length)actions.push(job('revive',p.id))
 if(j.k==='bark')r.barkSpent=true
 else if(j.k!=='devil')actions.push(job('insert',p.id,{k:'boom'}))
 if(kind==='zombie'&&actions.length)actions.unshift(job('watch',p.id,{pass:[],seen:[]}))
 // A stolen bomb can trigger a save outside the normal end-of-turn draw.
 if(r.revive&&kind==='zombie'&&p.id===r.active&&!r.queue.some(t=>t.type==='end'&&t.who===p.id))
   r.queue.push(job('end',p.id))
 push(r,...actions)
}
const cardOpts=(r:Room,list:Key[])=>list.map((k,i)=>({v:String(i),label:label(k,r.revive),card:k}))
function reactionChoices(r:Room,p:Seat,j:Job){
 const block=j.type==='block'
 const key=block?'nope':'watch'
 const opts:Option[]=[]
 if(has(p,key))opts.push(option(key,block?'Nope':'Play Clairvoyance',key))
 // A counter is available only while the corresponding card is on top.
 // Keep the original response ID for clients that only have one choice.
 if(!p.dead&&p.id===r.active&&top(r)===key&&has(p,'clone')&&(!block||!!j.n)){
   opts.push(option(opts.length?'clone':key,block?'Clone Nope':'Clone Clairvoyance','clone'))
 }
 return opts
}
// Save the private set of responders once per play or counter. Passing cannot
// change another player's deadline, and clients never see who was asked.
function openResponses(r:Room,j:Job,now:number){
 j.eligible=[];j.auto={}
 const kind=(j.n?'nope':j.seq?.length===2?'two':j.seq?.length===3?'three':j.k) as ReactionType
 for(const q of r.players){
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
 return r.players.filter(q=>q.id!==except&&(r.revive||!q.dead)&&!j.pass?.includes(q.id)&&
   (j.eligible?j.eligible.includes(q.id):reactionChoices(r,q,j).length>0))
}
function option(v:string,label:string,card?:Key):Option{return {v,label,card}}
function prompt(r:Room,p:Seat):Prompt|null{
 const j=r.queue[0]
 if(!j)return null
 const make=(name:string,desc:string,options:Option[]=[],list?:Key[]):Prompt=>({kind:j.type,title:name,desc,options,cards:list,until:j.until||r.time+turnMs})
 const people=(a:Seat[])=>a.map(q=>({v:q.id,label:q.id===p.id?'You':q.name,dog:q.dog}))
 if(j.type==='block'||j.type==='watch'){
  if(!responders(r,j).includes(p))return null
  const opts=[...reactionChoices(r,p,j),option('pass','Pass')]
  if(j.type==='watch')return make('Watch the placement?',seat(r,j.who).name+' used a '+label('zombie',r.revive)+'.',opts)
  const n=j.n||0
  const desc=seat(r,j.who).name+' played '+j.v+(j.aim?' on '+seat(r,j.aim).name:'')+'. '+(n%2?'It’s currently blocked.':'It’s about to happen.')
  return {...make(opts.length===1?'Pass this play?':n?'Nope the Nope?':'Play a Nope?',desc,opts),passAt:j.auto?.[p.id]}
 }
 if(p.id!==j.who)return null
 const q=j.to?seat(r,j.to):null
 const intercepted=q?'You intercepted the draw from '+q.name+'. ':''
 switch(j.type){
 case 'peek':return make(title(j.k!),j.k==='share'?q!.name+' shared this order with you. The next draw is first.':'Only you can see this. The next draw is first.',[option('ok','Got it')],j.seq)
 case 'order':return make(title(j.k!),j.k==='share'?'Set the next draws, top first. '+shareWith(r,p).name+' will see your order.':'Move cards up or down. First in the list will be drawn next.',[],j.seq)
 case 'heck':{
   const name=p.claim&&seat(r,p.claim.by).name
   return make(title('heck'),name?'Your bottom card. '+name+' gets it if you draw. Putting it on top leaves the claim in place.':'Only you can see the bottom card. Take it or put it on top. Either choice ends one turn.',
     [option('keep',name?'Give to '+name:'Take the card'),option('top','Put on top')],[r.deck.at(-1)!])
 }
 case 'dig':return make('Dig Deeper','Keep this card or draw the second card sight unseen.',[option('keep','Keep this card'),option('second','Draw the second')],[r.deck[0]])
 case 'target':return make(j.v==='two'?'Two of a Kind':j.v==='three'?'Three of a Kind':title(j.k!),
 j.v==='feed'?'Who gets the cards?':j.v==='self'?'Who takes the attack?':j.v==='arm'?'Who do you challenge?':'Choose a player.',people(targets(r,p,j)))
 case 'give':{
  const options=cardOpts(r,p.hand.map(c=>c.k))
  if(j.k==='potluck')return make('Potluck','Place one card on top, face down. The last one placed is drawn first. No shuffle.',options.filter(o=>o.card!=='god'))
  return make(title(j.k!),q?'Choose one card to give '+q.name+'.':'Choose a card to shuffle into the draw pile.',options)
 }
 case 'request':return make('Ask '+q!.name,'Pick a card. If they don’t have it, you get nothing.',cardOpts(r,r.choices).sort((a,b)=>a.label.localeCompare(b.label)))
 case 'steal':return make('Steal from '+q!.name,'Pick one card. Marks and God Dog stay visible.',j.ids!.map((x,i)=>{
  const c=q!.hand[Number(x)];return c.mark||c.k==='god'?option(x,label(c.k,r.revive),c.k):option(x,'Card '+(i+1))
 }))
 case 'danger':return make(j.k==='bark'?'Barking Puppies!':j.k==='devil'?'Devil Dog!':'Exploding Puppy!',intercepted+(j.k==='bark'?'Use a save or explode. Saving discards both puppies at the end of the turn.':j.k==='devil'?'Save yourself or die. Devil Dog goes back to the mat.':r.revive?'Use a save or sit out until someone revives you.':'Use a Defuse or you’re out for the round.'),[...saves(r,p),option('die','Let me explode')],[j.k!])
 case 'revive':return make('Revive a pup','One dead player must return to the game.',people(dead(r)))
 case 'insert':return make(j.k==='bark'?'Hide Barking Puppy '+j.n+' of 2':j.k==='up'?'Return it face up':'Hide the Exploding Puppy',intercepted+'Pick a secret position in the draw pile. The top card is drawn next.',[],[j.k!])
 case 'deal':return make('Set the trap','Only you know where God Dog starts. '+q!.name+' can keep or swap.',[option('me','Keep God Dog'),option('them','Give them God Dog')],['god','devil'])
 case 'duel':return make('Keep or swap?',q!.name+' dealt two cards face down. God Dog is yours if you guess right.',[option('keep','Keep my card'),option('swap','Swap cards')])
 }
 return null
}
function shareWith(r:Room,p:Seat){
 const n=r.players.length
 return r.revive?r.players[(r.players.indexOf(p)+r.direction+n)%n]:seat(r,next(r))
}
function respond(r:Room,p:Seat,v:string,order:number[]=[],now:number){
 const j=r.queue[0], choice=prompt(r,p)
 check(j&&choice,'No action is waiting for you.')
 if(choice.kind!=='insert'&&choice.kind!=='order')check(choice.options.some(o=>o.v===v),'Choose one of the options shown.')
 if(j.type==='block'||j.type==='watch'){
   check(!j.auto?.[p.id]||now<j.auto[p.id],'Your pass already went through.')
   j.pass!.push(p.id)
   if(v==='pass')return
   const chosen=choice.options.find(o=>o.v===v)!.card
   const slot=p.hand.findIndex(x=>x.k===chosen)
   const k=p.hand.splice(slot,1)[0].k
   discard(r,k);p.played++
   if(j.type==='block'){
     j.to=p.id;j.n=(j.n||0)+1;j.pass=[];j.until=Math.max((j.until||0)+1,now+r.reaction*1000)
     j.eligible=undefined;j.auto=undefined
     log(r,p.name+(k==='clone'?' used Clone as Nope.':j.n%2?' said Nope!':' canceled the Nope!'),k)
   }else{
     const action=k==='clone'?'Clone as Clairvoyance NOW':'Clairvoyance NOW'
     log(r,p.name+' used '+action+'.',k)
     j.until=undefined
     push(r,job('block',p.id,{k:'watch',n:0,to:p.id,pass:[],v:action,seq:[k]}))
   }
   return
 }
 // Validate private placements before consuming the decision.
 if(j.type==='order'){
   const n=j.seq!.length
   check(Array.isArray(order)&&order.length===n&&new Set(order).size===n&&order.every(i=>Number.isInteger(i)&&i>=0&&i<n),'Use each card exactly once.')
 }
 if(j.type==='insert')check(v==='random'||(/^\d+$/.test(v)&&Number(v)<=r.deck.length),'Pick a valid position.')
 r.queue.shift()
 const q=j.to?seat(r,j.to):null
 switch(j.type){
 case 'peek':break
 case 'order':{
   const n=j.seq!.length
   r.deck.splice(0,n,...order.map(i=>j.seq![i]));log(r,p.name+' returned the cards.',j.k)
   if(j.k==='share')push(r,job('peek',shareWith(r,p).id,{to:p.id,k:'share',seq:r.deck.slice(0,n)}))
   break
 }
 case 'heck':
   if(v==='keep')draw(r,p,r.deck.length-1)
   else{
     r.deck.unshift(r.deck.pop()!)
     log(r,p.name+' put the bottom card on top.','heck')
     advance(r)
   }
   break
 case 'dig':draw(r,p,v==='second'?1:0);break
 case 'target':
   if(j.ids)play(r,p,j.ids.map(Number),j.as,v)
   else target(r,p,seat(r,v),j)
   break
 case 'give':
  if(q)steal(r,p,q,Number(v))
  else {
    const c=p.hand.splice(Number(v),1)[0]
    if(j.k==='potluck'){r.deck.unshift(c.k);log(r,p.name+' put a card on top.','potluck')}
    else {r.deck.push(c.k);log(r,p.name+' returned a card.')}
    hazards(r,p)
  }
  break
 case 'request':{
  const want=r.choices[Number(v)];log(r,p.name+' requested '+label(want,r.revive)+'.',want)
  steal(r,q!,p,q!.hand.findIndex(c=>c.k===want));break
 }
 case 'steal':steal(r,q!,p,Number(v));break
 case 'danger':saved(r,p,j,v);break
 case 'revive':{
   const deadPup=seat(r,v);deadPup.dead=false
   log(r,p.name+' revived '+deadPup.name+'!','zombie')
   if(deadPup.cause==='bark')push(r,...[1,2].map(n=>job('insert',p.id,{k:'bark',n,seen:j.seen})))
   else if(deadPup.cause&&deadPup.cause!=='devil')push(r,job('insert',p.id,{k:deadPup.cause,seen:j.seen}))
   deadPup.cause=null
   r.queue.push(job('check',v));break
 }
 case 'insert':{
   const i=v==='random'?rand(r.deck.length+1):Number(v)
   r.deck.splice(i,0,j.k!)
   log(r,p.name+' put '+(j.k==='bark'?'a Barking Puppy back.':j.k==='up'?'the Imploding Puppy back face up.':'an Exploding Puppy back.'),j.k)
   for(const w of [...(j.seen||[]),p.id])log(r,'Placement: '+label(j.k!,r.revive)+' at #'+(i+1)+' of '+r.deck.length+' from the top.',j.k,w)
   break
 }
 case 'deal':push(r,job('duel',q!.id,{to:p.id,v:v==='me'?p.id:q!.id}));break
 case 'duel':{
  const winner=(j.v===p.id)===(v==='keep')?p:q!,loser=winner===p?q!:p
  winner.hand.push({k:'god'})
  log(r,p.name+(v==='keep'?' kept. ':' swapped. ')+winner.name+' won God Dog. '+loser.name+' got Devil Dog!','god')
  push(r,job('danger',loser.id,{k:'devil'}),job('end',q!.id));break
 }
 }
}
// Resolve a confirmed NOW play only after the entire current action, including
// private choices, has finished. A card leaving the hand voids the request.
function nowSlot(p:Seat,cardId:string,kind:Key='now'){
 return p.hand.findIndex(c=>c.k===kind&&c.id===cardId)
}
function drain(r:Room,now:number){
 if(r.shuffles)r.shuffles=r.shuffles.filter(({who,cardId,kind})=>{
   const owner=seat(r,who)
   return !bot(owner)&&(!owner.dead||r.revive)&&nowSlot(owner,cardId,kind)>=0
 })
 while(r.phase==='play'){
   const j=r.queue[0]
   if(!j){
     if(seat(r,r.active).dead)advance(r,true)
     const next=r.shuffles?.shift()
     if(!next)return
     const owner=seat(r,next.who),slot=nowSlot(owner,next.cardId,next.kind)
     if(slot>=0&&legal(r,owner,next.kind??'now'))play(r,owner,[slot])
     continue
   }
   const p=seat(r,j.who)
   switch(j.type){
    case 'block':case 'watch':{
     j.until??=now+r.reaction*1000
     if(j.type==='block'&&!j.eligible)openResponses(r,j,now)
     if(now<j.until&&responders(r,j).length)return
     r.queue.shift()
     if(j.type==='watch'){
       for(const x of r.queue)if(x.who===p.id&&(x.type==='revive'||x.type==='insert'))x.seen=j.seen
     }else if((j.n||0)%2)log(r,j.v+' was canceled.','nope')
     else resolve(r,j)
     break
    }
    case 'danger':
      if(p.dead){r.queue.shift();if(j.k==='boom')r.deck.push('boom');break}
      if(saves(r,p).length)return
      r.queue.shift();kill(r,p,j.k!);break
    case 'give':
      if(j.k==='potluck'?!p.dead&&p.hand.some(c=>c.k!=='god'):p.hand.length>0)return
      r.queue.shift();break
    case 'target':if(targets(r,p,j).length)return;r.queue.shift();break
    case 'end':r.queue.shift();if(p.id===r.active)advance(r);break
    case 'mix':r.queue.shift();mix(r.deck);log(r,'The draw pile was shuffled.');break
    case 'check':r.queue.shift();hazards(r,p);break
    default:return
   }
 }
}
function autoAnswer(r:Room,p:Seat,now:number){
 const m=prompt(r,p)!
 const safeFirst=(k:Key)=>k==='up'?3:k==='boom'?2:k==='implode'?1:0
 switch(m.kind){
  case 'order':respond(r,p,'',m.cards!.map((_,i)=>i).sort((a,b)=>safeFirst(m.cards![a])-safeFirst(m.cards![b])),now);return
  case 'insert':respond(r,p,rand(3)===0?'0':'random',[],now);return
  case 'peek':respond(r,p,'ok',[],now);return
 }
 const opts=m.options
 let v=pick(opts).v
 if(m.kind==='dig')v=safeFirst(m.cards![0])?'second':'keep'
 if(m.kind==='heck'){
   const danger=safeFirst(m.cards![0])>0
   v=(p.claim?!danger:danger)?'top':'keep'
 }
 if(m.kind==='danger')v=opts[0].v
 if(m.kind==='give')v=(opts.find(o=>o.card!.startsWith('dog'))||opts.find(o=>!['zombie','defuse','god','streak'].includes(o.card!))||opts[0]).v
 if(m.kind==='target'&&opts.length>1&&v===p.id)v=opts.find(o=>o.v!==p.id)!.v
 if(m.kind==='request')v=(opts.find(o=>o.card==='zombie')||opts[0]).v
 if(m.kind==='steal')v=(opts.find(o=>o.card==='god'||o.card==='zombie')||pick(opts)).v
 respond(r,p,v,[],now)
}
function botTurn(r:Room,p:Seat){
 if(canBark(r,p)){playBark(r,p);return}
 if(p.claim&&r.deck[0]==='up'){draw(r,p);return}
 const slots=p.hand.map((_,i)=>i).filter(i=>legal(r,p,p.hand[i].k))
 const escape=slots.find(i=>['skip','super','attack','haunt','self','reverse','swap','bottom','heck','now','alter','alter5','alterNow','share'].includes(p.hand[i].k==='clone'?top(r)!:p.hand[i].k))
 if(!r.playedTurn&&rivals(r,p).length&&!(escape!==undefined&&(r.attacked||r.deck[0]==='up'))){
  const dogSlots=p.hand.map((c,i)=>i).filter(i=>p.hand[i].k.startsWith('dog')||p.hand[i].k==='feral')
  const clone=p.hand.findIndex(c=>c.k==='clone')
  for(const i of dogSlots){
   const other=dogSlots.filter(t=>t!==i)
   if(clone>=0)other.push(clone)
   const group=[i]
   for(const t of other){
    if(match([...group,t].map(idx=>p.hand[idx].k),r.combos))group.push(t)
    if(group.length===3)break
   }
   if(group.length>1&&(slots.length===0||rand(100)<40)){
    play(r,p,group,undefined,pick(rivals(r,p)).id)
    return
   }
  }
 }
 const i=r.deck[0]==='up'&&escape!==undefined?escape:pick(slots)
 if(i!==undefined&&r.playedTurn<2&&(r.deck[0]==='up'||(r.attacked&&escape!==undefined)||rand(100)<(r.playedTurn?18:43))){
  play(r,p,[i],p.hand[i].k==='god'?pick(godOptions(r,p)):undefined)
 }else draw(r,p)
}
// Freeze each independent deadline, including individual automatic passes.
export function shiftClocks(r:Room,ms:number){
 if(ms<=0)return
 r.time+=ms
 for(const j of r.queue){
  if(j.until!==undefined)j.until+=ms
  if(j.auto)for(const id of Object.keys(j.auto))j.auto[id]+=ms
 }
}
// Progress is clocked by room polls. A compare-and-swap in the storage layer
// allows only one client to advance a bot or time out the same decision.
export function tick(r:Room,now:number){
 if(r.phase!=='play'||r.pausedAt!=null)return false
 const j=r.queue[0],age=now-r.time
 if(j&&(j.type==='block'||j.type==='watch')){
   if(now<j.until!){
    const waits=responders(r,j)
    const due=waits.filter(q=>j.auto?.[q.id]&&j.auto[q.id]<=now)
    if(due.length)j.pass!.push(...due.map(q=>q.id))
    else {
      const q=waits.find(bot)
      if(!q||age<550)return false
      const nope=j.type==='block'&&((j.n!%2===1&&j.who===q.id)||rand(6)===0)
      respond(r,q,j.type==='watch'?'watch':nope?'nope':'pass',[],now)
    }
   }
 }else{
   const p=seat(r,j?.who||r.active)
   if(r.untimed&&!bot(p))return false
   if(age<(bot(p)?(live(r).some(q=>!bot(q))?1100:320):turnMs))return false
   if(j)autoAnswer(r,p,now)
   else if(bot(p))botTurn(r,p)
   else {log(r,p.name+' timed out.');draw(r,p)}
 }
 drain(r,now);r.time=now;r.step++;return true
}
export function apply(r:Room,guest:string,c:Command,now:number){
 const p=r.players.find(q=>q.guest===guest)
 if(c.action==='join'||c.action==='rejoin'){
   if(c.action==='rejoin')check(p&&!p.bot,'This browser has no saved seat in this room.')
   const returning=p?.away||!r.host
   if(!p)join(r,guest,c)
   else {p.away=false;if(c.prefs)p.prefs=readReactions(c.prefs)}
   if(!r.host)r.host=r.players.find(q=>!bot(q))!.id
   if(!p||returning)r.step++
   return
 }
 check(p&&!p.away,'Join this room first.')
 if(c.action==='preferences'){p.prefs=readReactions(c.prefs);return}
 const isHost=p.id===r.host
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
 check(r.pausedAt==null,'The host paused the game. Reopen the room to continue.')
 if(c.action==='leave'||c.action==='kick'){
   const out=c.action==='leave'?p:r.players.find(q=>q.id===c.target)
   check(out&&(c.action==='leave'||(isHost&&r.phase==='lobby'&&out!==p)),'Cannot remove this player.')
   // An older client can still request a bot when the last person exits.
   // Keep that last human seat and host instead of abandoning the table.
   if(r.phase==='play'&&r.players.every(q=>q===out||bot(q))){
     r.pausedAt=now;r.step++;return
   }
   if(r.phase==='lobby')r.players=r.players.filter(q=>q!==out)
   else {out.away=true;r.shuffles=r.shuffles?.filter(x=>x.who!==out.id);log(r,out.name+' left the table.')}
   if(out.id===r.host)r.host=r.players.find(q=>!bot(q))?.id||''
   if(out.id===r.first)r.first=r.host
   r.step++;return
 }
 if(r.phase==='play'){
   // A precise card and round ID survive bot steps. Never accept an old slot
   // or grant this exception to a combo, Clone, God Dog or other action.
   if(c.action==='shuffleNow'||c.action==='alterNow'||c.action==='cancelNow'||c.action==='cancelShuffle'){
     check(c.match===r.match&&typeof c.cardId==='string'&&!!c.cardId,'Select a NOW card in this round.')
     const queued=r.shuffles?.find(x=>x.who===p.id)
     if(c.action==='cancelShuffle'||c.action==='cancelNow'){
       check(queued?.cardId===c.cardId,'That play is no longer queued.')
       r.shuffles=r.shuffles!.filter(x=>x!==queued)
       return
     }
     const kind=c.action==='alterNow'?'alterNow':'now'
     check(!bot(p)&&(!p.dead||r.revive),'You can’t play a NOW card while out in this mode.')
     check(nowSlot(p,c.cardId,kind)>=0,'That NOW card is no longer in your hand.')
     if(queued?.cardId===c.cardId)return
     check(!queued,'You already have a NOW play queued.')
     r.shuffles??=[]
     r.shuffles.push({who:p.id,cardId:c.cardId,kind})
     // Private queue changes must not restart anyone’s timer or decision.
     if(r.queue.length)return
     drain(r,now)
     r.step++;r.time=now
     return
   }
   const pending=r.queue[0]
   const sameWindow=c.action==='choose'&&pending?.until!==undefined&&pending.until===c.window&&(pending.type==='block'||pending.type==='watch')
   check(c.step===r.step||sameWindow,'The table changed. Try that move again.')
   if(r.queue.length) {
    check(c.action==='choose','Finish the current action first.')
    respond(r,p,c.v??'',c.order,now)
   }else if(c.action==='play')play(r,p,c.slots||[],c.v,c.target)
   else if(c.action==='bark'){check(canBark(r,p),'No pair of face-up puppies is ready.');playBark(r,p)}
   else {
    check(c.action==='draw'&&p.id===r.active&&!p.dead,'Wait for your turn.')
    draw(r,p)
   }
   drain(r,now)
 }else{
   check(isHost,'Only the host can change the table.')
   if(r.phase==='end'){
    check(c.action==='lobby','Return to the lobby first.')
    r.phase='lobby';r.players=r.players.filter(q=>!q.away)
    for(const q of r.players){q.hand=[];q.dead=false;delete q.barking;delete q.tower;delete q.claim;q.cause=null}
    delete r.stash;delete r.barkSpent
    r.deck=[];r.discard=[];r.log=[];r.queue=[];r.winner='';r.first=r.host
   }else switch(c.action){
    case 'bot':{
     const available=pups.map((_,i)=>i).filter(i=>!r.players.some(q=>q.dog===i))
     const names=['Waffles','Nacho','Maple','Pickles','Bingo','Pepper','Bean','Scout','Mochi','Moose','Winston','Duke']
     const name=pick(names.filter(s=>!r.players.some(q=>q.name.toLowerCase()===s.toLowerCase())))
     join(r,'bot-'+id(),{action:'bot',name,dog:available.length?pick(available):rand(pups.length)},true);break
    }
    case 'pack':{
     const k=c.pack;check(k&&k!=='zombie'&&packList.includes(k),'Unknown pack.')
     r.packs=r.packs.includes(k)?r.packs.filter(x=>x!==k):[...r.packs,k]
     break
    }
    case 'meter':case 'combos':case 'revive':case 'quick':case 'full':case 'untimed':r[c.action]=!r[c.action];break
    case 'reaction':check([6,10,15,120].includes(Number(c.v)),'Choose a response time.');r.reaction=Number(c.v);break
    case 'first':check(c.target&&seat(r,c.target),'Select a player.');r.first=c.target;break
    case 'start':start(r);break
    default:throw new Invalid('Unknown action.')
   }
 }
 r.step++;r.time=now
}
export function view(r:Room,guest:string,now:number):View{
 const p=r.players.find(x=>x.guest===guest&&!x.away)
 check(p,'Join this room first.')
 const {players,queue,shuffles,deck,discard,log,serial,playedTurn,choices,stash,barkSpent,...table}=r
 const j=queue[0]
 const focus=(j?.who||r.active)
 let waiting=''
 if(j)waiting=j.type==='block'?'Waiting for Nopes…':j.type==='watch'?'Clairvoyance window…':seat(r,j.who).name+' is deciding…'
 const up=deck[0]==='up'
 const possible=deck.filter(k=>k==='boom'||k==='up').length+players.filter(q=>q!==p&&has(q,'boom')&&!q.hand.some(c=>c.k==='boom'&&c.mark)).length
 const unknown=r.packs.includes('streak')&&r.turn>1&&!has(p,'streak')&&!players.some(q=>q.hand.some(c=>c.k==='boom'&&c.mark))
 const percent=(v:number)=>Math.max(0,Math.min(100,Math.round(100*v/(deck.length||1))))
 const a=percent(possible-Number(unknown)),b=percent(possible)
 const risk=up?'100%':(a===b?b:a+'–'+b)+'%'
 const pending=j?.type==='block'?{who:j.who,target:j.aim,name:j.v||'',cards:j.seq||[],n:j.n||0,last:j.n?j.to:undefined,until:j.until!}:undefined
 return {...table,risk,pending,canBark:r.pausedAt==null&&canBark(r,p),players:players.map(({guest,hand,cause,deaths,prefs,...q})=>({...q,barkVictim:cause==='bark'&&r.revive,count:hand.length,marks:hand.filter(c=>c.mark).map(c=>c.k),god:hand.some(c=>c.k==='god')})),
  now,me:p.id,hand:p.hand,queuedShuffle:shuffles?.find(x=>x.who===p.id)?.cardId,top:top(r)||null,pile:deck.length,up:deck[0]==='up',discard:discard.length,godFree:wild(r),
  log:log.filter(e=>!e.for||e.for===p.id).map(({for:recipient,...e})=>e),prompt:r.pausedAt==null?prompt(r,p):null,waiting,focus,
  legal:p.hand.map(c=>r.pausedAt==null&&legal(r,p,c.k)),choices:has(p,'god')?godOptions(r,p):[],history:discard.slice(-40).reverse()}
}
