import {zombieFaces,enhancedCard,isQueuedAction,match,plusAmount,plusEffects,stackOrder,twinsEnabled,type Key,type View} from '../game/model.ts'

export const turnPlayers=(r:View)=>r.turnSeats?.map(i=>r.players[i])??r.players
export const expanded=(r:View)=>twinsEnabled&&(r.deckVersion??0)>=13
export const modifier=(r:View,k:Key)=>k==='plusPlus'||k==='god'&&expanded(r)&&!!r.godBoost

export function canQueue(r:View,k:Key){
 const me=r.players.find(p=>p.id===r.me)!
 return r.prompt?.kind!=='batDiscard'&&isQueuedAction(k)&&!me.cursed&&(!me.dead||r.revive)&&r.pausedAt==null&&
   (k!=='alterNow'||r.pile>0)&&(k!=='feed'||zombieFaces(r)&&turnPlayers(r).some(p=>p.dead))
}

// The server knows the hidden hazard count and the eligible solo seats.
// The hand controls only reduce that list to what this stack can afford.
export function teamSizes(r:View,boosts:number){
 return (r.twinsSizes??(r.twinsBoost?[3]:[])).filter(n=>n<=boosts+2)
}

export function boostBase(r:View,slots:number[]){
 if(slots.length>2&&!expanded(r))return
 const base=enhancedCard(slots.map(i=>r.hand[i].k),expanded(r)&&!!r.godBoost)
 if(!base||base==='twins'&&!teamSizes(r,slots.length-1).length)return
 if(expanded(r)){
  const ids=slots.map(i=>r.hand[i].id)
  if(!ids.every(Boolean)||new Set(ids).size!==ids.length)return
 }
 const i=slots.find(i=>r.hand[i].k===base)!
 if(r.legal[i]||!r.queuedShuffle&&canQueue(r,base))return base
}

export function canMatch(r:View,slots:number[]){
 return r.active===r.me&&!r.waiting&&match(slots.map(i=>r.hand[i].k),r.combos,expanded(r))&&
  new Set(slots).size===slots.length&&
  turnPlayers(r).some(p=>p.id!==r.me&&!p.dead&&(p.count||p.tower))
}

function canSelect(r:View,slots:number[]){
 if(canMatch(r,slots))return true
 if(!slots.some(i=>modifier(r,r.hand[i].k)))return false
 if(boostBase(r,slots))return true
 // A pair can still become a boost stack if the player adds a base card.
 return expanded(r)&&slots.length<=3&&slots.every(i=>modifier(r,r.hand[i].k))&&
  r.hand.some((c,i)=>!modifier(r,c.k)&&!!boostBase(r,[...slots,i]))
}
// Either card can start a pair. Check each unordered pair at most once
// and skip pairs that cannot add another highlight to a large shared hand.
export function partnerFlags(r:View){
 const flags=r.hand.map(()=>false)
 for(let i=1;i<flags.length;i++){
  for(let j=0;j<i;j++){
   if(flags[i]&&flags[j])continue
   if(canSelect(r,[i,j]))flags[i]=flags[j]=true
  }
 }
 return flags
}
export function matches(r:View,sel:number[]){
 if(sel.length>=4)return []
 return r.hand.flatMap((_,i)=>!sel.includes(i)&&canSelect(r,[...sel,i])?[i]:[])
}
export function deselect(r:View,sel:number[],slot:number){
 if(r.hand[slot].k==='bark')return []
 const next=sel.filter(i=>i!==slot)
 return next.length<=1||canSelect(r,next)?next:[]
}

// A NOW play can outlive several turns. Resolve every modifier by its
// original card ID and never replace a missing copy with a different one.
export function nowBoost(r:View,base:number,ids:string[]){
 if(!ids.length)return {}
 const slots=[...ids.map(id=>r.hand.findIndex(c=>c.id===id)),base]
 if(slots.includes(-1)||boostBase(r,slots)!==r.hand[base].k)return
 const ordered=stackOrder(r.hand,slots,r.top,!!r.godBoost).slice(0,-1)
 return ordered.length===1&&r.hand[ordered[0]].k==='plusPlus'
  ?{plusId:ids[0]}:{plusIds:ordered.map(i=>r.hand[i].id!)}
}

export function boostedText(k:Key,boosts:number){
 if(boosts===1)return plusEffects[k]!.desc
 const n=plusAmount(k,boosts)
 switch(k){
  case 'attack':case 'self':case 'reverse2':return (k==='reverse2'?'Reverse play. ':'')+'Pass '+n+' turns plus any outstanding attack turns.'
  case 'personal':return 'Take '+n+' turns plus any outstanding attack turns.'
  case 'haunt':return 'Pass '+n+' turns per dead player plus any outstanding attack turns.'
  case 'skip':return 'Skip up to '+n+' remaining turns.'
  case 'see':case 'see5':return 'See up to '+n+' cards.'
  case 'share':return 'Rearrange and share up to '+n+' cards.'
  case 'alter':case 'alter5':case 'alterNow':return 'Rearrange up to '+n+' cards.'
  case 'mark':return 'Mark up to '+n+' different random cards.'
  case 'take':return 'Intercept the next '+n+' draws.'
  case 'favor':return 'Your rival gives you up to '+n+' cards.'
  case 'archaeology':return 'Return up to '+n+' eligible discards to random positions.'
  case 'grave':return 'Each dead player returns up to '+n+' cards. Shuffle the pile.'
  case 'feed':return 'Each other living player gives up to '+n+' cards to the dead pup.'
  case 'garbage':return 'Each player returns up to '+n+' cards. Shuffle the pile.'
  case 'potluck':return 'Each living player puts up to '+n+' cards on top.'
  case 'flip4':return 'Reverse and flip up to '+n+' cards on top of the pile.'
  case 'hipBat':return 'Require one discard for '+n+' consecutive turn sequences.'
 }
}
