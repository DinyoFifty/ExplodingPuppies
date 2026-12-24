export const pups = ['Corgi','Husky','Golden Retriever','Pug','Samoyed','Dalmatian','Dachshund','Schnauzer','Beagle','West Highland Terrier','Shiba Inu','French Bulldog']
export const colors = ['#ffbc35','#63c4f1','#7edcb4','#f88777','#f8a8d1','#8eacf5','#58d4cf','#c4a3f5','#ef9850','#f08eae','#ffaf6c','#aca3ff']
export const packs = {
 zombie:{name:'Zombie Puppies',description:'Revivals, Clone and moves from beyond the grave.',color:'#8de29e',dog:4},
 good:{name:'Good vs Evil',description:'Duel for God Dog with Armageddon or set a trap with Raising Heck.',color:'#ffca54',dog:3},
 implode:{name:'Imploding Puppies',description:'Reverse, Alter the Future and a face-up threat.',color:'#7dd2f1',dog:1},
 streak:{name:'Streaking Puppies',description:'Hide a bomb, mark rivals and see five cards ahead.',color:'#e1a7fa',dog:6},
 bark:{name:'Barking Puppies',description:'Pair the puppies, steal a draw or rearrange cards off turn.',color:'#ff9956',dog:0}
} as const
export type Pack = keyof typeof packs
export const packList=Object.keys(packs) as Pack[]
export const turnMs=120000
export const revealMs=3000
export const hourMs=3600000
export const roomHours={lobby:2,play:24,end:48} as const
export const idleCapMs=48*hourMs
export const presenceGraceMs=8000
export const hostGraceMs=30000
export const normalizeCode=(code:unknown)=>typeof code==='string'?code.trim().toUpperCase():''
export const validRoomCode=(code:string)=>/^[A-HJ-NP-Z2-9]{7}$/.test(code)
export const paletteFor=(code:string)=>['lagoon','indigo','forest'][[...normalizeCode(code)].reduce((n,c)=>n+c.charCodeAt(0),0)%3]
export const capacity=()=>10
const botNames=['Waffles','Nacho','Maple','Pickles','Bingo','Pepper','Bean','Scout','Mochi','Moose','Winston','Duke']
// The host can preview the same random pup the server will seat. A concurrent
// join can take either choice, so validate both against the current roster.
export function lobbyBot(players:Pick<Player,'name'|'dog'>[],pick:<T>(items:T[])=>T,preview:Pick<Command,'name'|'dog'>={}){
 const names=botNames.filter(s=>!players.some(p=>p.name.toLowerCase()===s.toLowerCase()))
 const dogs=pups.map((_,i)=>i).filter(i=>!players.some(p=>p.dog===i))
 return {name:preview.name&&names.includes(preview.name)?preview.name:pick(names),
  dog:preview.dog!==undefined&&dogs.includes(preview.dog)?preview.dog:pick(dogs)}
}
// Build policy shared by the server and setup. A saved pick cannot enable Twins.
export const twinsEnabled=true
export const deckVersion=twinsEnabled?14:12
// Saved deals use their original copy counts in both the guide and card requests.
const reverseFlipCopies=(n:number,version:number=deckVersion)=>{
 if(version>=14)return n<6?1:2
 return n<4?1:n<6?2:n<9?3:4
}
const legacyPlusDescription='Play with a compatible card to increase its effect by one. A Nope cancels both. You can’t boost Clone, pairs or triples.'
const legacyGodDescription='Imitate an eligible card, except Nope or Twins. Can save you or complete a match. Returns to the mat after use. Its back is visible.'
export const extraCards={
 reverse2:{name:'Reverse 2x',copies:reverseFlipCopies,
  desc:'Reverse direction and end without drawing. The next player takes two turns plus any attack turns you owe.'},
 takeOver:{name:'I’ll Take It From Here',copies:()=>1,
  desc:'When another player uses either Defuse, take over before they put the Exploding Puppy back. Only you choose its position. Your teammates can watch.'},
 archaeology:{name:'Amateur Archaeology',copies:(n:number,version:number=deckVersion)=>version>=14?(n<8?1:2):n<5?1:n<8?2:3,
  desc:'Choose an eligible discard, even a Defuse. Put it at a random spot in the draw pile and keep playing.'},
 flip4:{name:'Flip 4',copies:reverseFlipCopies,
  desc:'Flip the top four cards as one stack, or all that remain. The last card in the stack comes to the top. Everyone sees face-up cards. An Imploding Puppy arms face up and disarms face down. Keep playing.'},
 hipBat:{name:'Hip Bat',copies:(n:number,version:number=deckVersion)=>version>=14?(n<7?1:2):n<4?1:n<7?2:3,
  desc:'A living rival discards one card at the start of their next three turn sequences. Consecutive turns count once. More bats extend the effect.'},
 plusPlus:{name:'Plus Plus',copies:(n:number)=>n<6?1:2,
  desc:twinsEnabled?'Stack up to two Plus Plus cards and God Dog with a compatible card. Each adds one. A Nope cancels the whole play. Clone, pairs and triples can’t be boosted. With Special combos, pair Plus Plus with another Plus Plus or Clone to steal one card.':legacyPlusDescription},
 twins:{name:'Twins',copies:(n:number)=>n<3?0:n<6?1:n<9?2:3,
  desc:twinsEnabled?'Share one hand with a living solo player. Each boost allows one more, up to five players total. Keep at most one Defuse when you join. Extras return to the pile at random. Collect more later. Only a real Twins can start a team. Teams keep Twins drawn or received later and may discard them without using a turn. With Special combos, pair with Twins or Clone to steal. Discarded Twins stay out of play.':'Join a living solo player and share one hand. Plus Plus lets you choose two. Clone and God Dog can’t copy Twins. Discarded Twins stay out of play, even with Amateur Archaeology.'}
}
export type ExtraId=keyof typeof extraCards
export const extraIds=Object.keys(extraCards) as ExtraId[]
// Missing means off. An empty exclusion list includes every eligible card.
export type ExtraPuppies={enabled:boolean;excluded:ExtraId[]}
export function validExtras(value:ExtraPuppies|undefined){
 return value===undefined||!!value&&typeof value.enabled==='boolean'&&Array.isArray(value.excluded)&&
  value.excluded.length<=extraIds.length&&value.excluded.every(k=>extraIds.includes(k))&&new Set(value.excluded).size===value.excluded.length
}
export function extraPreview(settings:ExtraPuppies|undefined,players:number,version:number=deckVersion){
 const n=Math.max(2,players) // Same two-seat minimum as the lobby deck guide.
 return extraIds.map(id=>{
  const copies=extraCards[id].copies(n,version)
  const selected=!!settings?.enabled&&copies>0&&!settings.excluded.includes(id)
  const preview=id==='twins'&&(!twinsEnabled||version<13)
  return {id,eligible:copies>0,selected,quantity:selected?copies:0,preview}
 })
}
// Name, effect, card family, illustrated pup
const entry=(name:string,desc:string,tone:number,dog:number)=>({name,desc,tone,dog})
export const cards={
 reverse2:entry('Reverse (2×)',extraCards.reverse2.desc,5,1),
 takeOver:entry(extraCards.takeOver.name,extraCards.takeOver.desc,2,2),
 archaeology:entry(extraCards.archaeology.name,extraCards.archaeology.desc,4,8),
 flip4:entry(extraCards.flip4.name,extraCards.flip4.desc,3,1),
 hipBat:entry(extraCards.hipBat.name,extraCards.hipBat.desc,3,3),
 plusPlus:entry(extraCards.plusPlus.name,extraCards.plusPlus.desc,2,6),
 twins:entry(extraCards.twins.name,extraCards.twins.desc,0,2),
 boom:entry('Exploding Puppy','Defuse or explode. Streaking Puppy lets you hide one you draw. If you take one from another hand or discard your own, it explodes.',0,0),
 defuse:entry('Defuse','Stop an explosion. Secretly slide the Exploding Puppy back anywhere in the draw pile.',1,2),
 zombie:entry('Zombie Defuse','Save yourself from an Exploding Puppy. Revive one dead player if possible. Secretly put both hazards back separately.',1,4),
 attack:entry('Attack (2×)','End without drawing. Give the next player two turns plus any turns you still owe from an attack.',0,1),
 self:entry('Targeted Attack (2×)','Give any player, including yourself, two turns plus any outstanding attack turns. No draw.',0,0),
 haunt:entry('Attack of the Dead','Pass three turns per dead player, plus any attack turns you owe, to the next player. Requires a dead player.',0,5),
 skip:entry('Skip','End one turn without drawing. If you owe more, keep playing.',2,6),
 super:entry('Super Skip','End all your remaining turns without drawing.',2,3),
 nope:entry('Nope','Cancel an action, combo or another Nope before it resolves. Cannot stop a hazard or a save. Dead players can respond in Zombie games.',0,3),
 now:entry('Shuffle NOW','Shuffle the draw pile between actions. You can play this off turn or while dead.',4,8),
 bark:entry('Barking Puppy','The living rival with the other puppy must defuse or explode. If nobody has it, yours waits face up. Have both? Pick any living rival. No Nope. Your turn continues.',0,0),
 tower:entry('Tower of Power','Protect your hand against six steals. Each Favor, pair or triple takes a random card from your hidden stash instead. The stash stays yours if you revive.',3,2),
 personal:entry('Personal Attack (3×)','Take three turns starting with this one. If you already owe attack turns, add three. Another Attack passes your remaining turns along with its own.',0,6),
 share:entry('Share the Future (3×)','Rearrange the next three cards. Only you and the next player in order see the result. Your turn continues.',3,1),
 alterNow:entry('Alter the Future NOW (3×)','Privately rearrange the next three cards between moves, even on another player’s turn. The current player keeps their turn.',2,1),
 potluck:entry('Potluck','Starting with you, each living player puts one card face down on top in turn order. No shuffle. The last card placed is the next draw.',1,3),
 heck:entry('Raising Heck','Look at the bottom card in private. Take it or move it to the top. Either choice ends one turn.',0,0),
 take:entry('I’ll Take That','Pick a rival. You get the next card they draw, even if it explodes. Skipping delays the steal. Only one claim per rival.',3,1),
 favor:entry('Favor','Choose another living pup. They choose one of their cards to give you.',5,8),
 see:entry('See the Future (3×)','Privately look at the next three cards. Their order stays the same.',3,7),
 see5:entry('See the Future (5×)','Privately look at the next five cards. Their order stays the same.',3,7),
 alter:entry('Alter the Future (3×)','Privately rearrange the top three cards in any order.',3,1),
 alter5:entry('Alter the Future (5×)','Privately rearrange the top five cards in any order.',3,1),
 dig:entry('Dig Deeper','Inspect the top card. Keep it or take the second card and leave the first on top. No effect with one card left.',4,6),
 clone:entry('Clone','Copy the top discard on your turn, even for NOW cards. The only off-turn exception is I’ll Take It From Here during a Defuse. Special combos allow matches. You can’t copy another Clone.',5,5),
 feed:entry('Feed the Dead NOW','Play between actions on anyone’s turn, even while dead. Choose a dead player, including yourself. Each other living player gives them a card if able, except an Exploding Puppy.',1,4),
 grave:entry('Grave Robber','Every dead player with cards puts one into the draw pile. Shuffle it. Requires a dead player.',1,7),
 watch:entry('Clairvoyance NOW','After someone plays a Zombie Defuse, watch their secret placements. Dead players can watch too.',3,5),
 arm:entry('Armageddon','Set God Dog and Devil Dog face down for a duel. Your rival keeps or swaps. Ends one turn without drawing.',0,3),
 god:entry('God Dog',twinsEnabled?'Imitate an eligible card, save yourself or complete a match. With Plus Plus enabled, add one boost. Can’t copy Nope or Twins. Returns to the mat after use. Its back is visible.':legacyGodDescription,4,4),
 devil:entry('Devil Dog','The loser of Armageddon must use a save or die. Devil Dog returns to the mat, never the draw pile.',0,1),
 feral:entry('Feral Dog','Wild only for matching dog cards. Play with a dog card as a pair or a triple.',5,0),
 implode:entry('Imploding Puppy','First draw, secretly put it back face up. A face-up draw kills immediately. No Defuse, Nope or Streaking Puppy can prevent it.',2,1),
 up:entry('Imploding Puppy ↑','Face up. Drawing this card means instant elimination. No save works.',0,1),
 reverse:entry('Reverse','Change direction and end one turn without drawing. With two players this acts as a Skip.',2,8),
 bottom:entry('Draw from the Bottom','Take the bottom card instead of the top. That ends one turn.',2,6),
 streak:entry('Streaking Puppy','Secretly hold one Exploding Puppy you draw. If this card leaves your hand, the hidden puppy explodes. A second bomb or a face-up Imploding Puppy still goes off.',1,6),
 swap:entry('Swap Top and Bottom','Exchange the first and last cards in the pile without seeing them.',2,5),
 garbage:entry('Garbage Collection','Each living player with cards secretly puts one into the draw pile. Then shuffle. You may return a hidden Exploding Puppy this way.',1,7),
 curse:entry('Curse of the Dog Butt','Choose a living rival. They play blind until a safe draw or successful blind save. If they die cursed, they must revive and draw safely. Curses cannot stack.',3,0),
 mark:entry('Mark','Expose a random card in a living rival’s hand until it leaves their hand.',4,0),
 dog4:entry('Pup-Kin','Match two to steal a card or three to request one by name.',1,5),
 dog5:entry('Franken Dog','Match two to steal a card or three to request one by name.',5,8),
 dog6:entry('Electro Dog','Match two to steal a card or three to request one by name.',2,4),
 dog7:entry('Vampire Dog','Match two to steal a card or three to request one by name.',1,7)
}
export type Key=keyof typeof cards
// Closed list shared by hand selection, the Worker, hints and bot decisions.
// The amount is per contributor, per dead player, or per play as described.
const boost=(amount:number,desc:string)=>({amount,desc})
export const plusEffects:Partial<Record<Key,ReturnType<typeof boost>>>={
 ...(twinsEnabled?{twins:boost(2,'Invite up to one extra living solo player per boost. Choose a team of two to five, including you. All boosts are spent.')}:{}),
 attack:boost(3,'Pass three turns plus outstanding attack turns.'),
 self:boost(3,'Assign three turns plus outstanding attack turns.'),
 reverse2:boost(3,'Reverse play and pass three turns plus outstanding attack turns.'),
 haunt:boost(4,'Pass four turns per dead player plus outstanding attack turns.'),
 personal:boost(4,'Take four turns, adding four to existing attack debt.'),
 skip:boost(2,'Skip up to two of your remaining turns.'),
 see:boost(4,'See up to four cards.'),see5:boost(6,'See up to six cards.'),
 alter:boost(4,'Rearrange up to four cards.'),alter5:boost(6,'Rearrange up to six cards.'),
 alterNow:boost(4,'Rearrange up to four cards, even off turn.'),
 share:boost(4,'Rearrange and share up to four cards.'),
 mark:boost(2,'Mark two different random cards if available.'),
 take:boost(2,'Intercept the next two actual draws. Your death ends the claim.'),
 favor:boost(2,'Your rival gives you two cards together if available.'),
 grave:boost(2,'Each dead player returns up to two cards. Shuffle the pile.'),
 feed:boost(2,'Each other living player gives up to two eligible cards to the dead pup.'),
 garbage:boost(2,'Each living player returns up to two cards. Shuffle the pile.'),
 potluck:boost(2,'Each living player puts up to two cards on top, in turn order.'),
 archaeology:boost(2,'Recover up to two eligible discards, each at a random position.'),
 flip4:boost(5,'Flip the top five cards as one stack, or all that remain. Reverse their order and turn each card over.'),
 hipBat:boost(4,'Require one discard for four continuous turn sequences.')
}
export function godBoostEnabled(r:{deckVersion?:number;choices:Key[]}){
 return (r.deckVersion??0)>=13&&r.choices.includes('plusPlus')
}
// Old saved actions only have the one-boost flag.
export function boostCount(j:{enhanced?:boolean;boosts?:number}){
 return j.boosts??Number(!!j.enhanced)
}
export function plusAmount(k:Key,boosts:number){
 return (k==='twins'?3:plusEffects[k]!.amount)-1+boosts
}
export function enhancedCard(keys:Key[],allowGod=false){
 if(keys.length<2||keys.length>4||keys.length>2&&!twinsEnabled&&!allowGod)return
 const physical=keys.filter(k=>k==='plusPlus').length
 const god=allowGod?keys.filter(k=>k==='god').length:0
 if(physical>2||god>1||physical+god!==keys.length-1)return
 const k=keys.find(x=>x!=='plusPlus'&&x!=='god')
 return k&&(plusEffects[k]||allowGod&&k==='twins')?k:undefined
}
export const reactionTypes=[...(twinsEnabled?['twins'] as const:[]),'reverse2','takeOver','archaeology','flip4','hipBat','attack','self','personal','haunt','curse','heck','take','favor','skip','super','reverse','see','see5','alter','alter5','alterNow','share','now','nope','two','three','mark','arm','feed','grave','watch','garbage','potluck','tower','bottom','swap','dig'] as const
export type NowKind='now'|'alterNow'|'feed'
export const isQueuedAction=(k:Key):k is NowKind=>k==='now'||k==='alterNow'||k==='feed'
export const towerSize=6
// Neither the Tower stash nor the Quick game cut can remove these cards.
export const protectedCards:ReadonlySet<Key>=new Set<Key>(['bark','tower','streak','curse',...extraIds])
export const quickCutSize=(remainingSafe:number)=>Math.floor(remainingSafe/3)
export type ReactionType=typeof reactionTypes[number]
export type Reactions={rules:Partial<Record<ReactionType,'always'|'never'>>,delay:number}
export function readReactions(input?:Reactions):Reactions{
 const rules:Reactions['rules']={}
 for(const k of reactionTypes){
  const mode=input?.rules?.[k]
  if(mode==='always'||mode==='never')rules[k]=mode
 }
 return {rules,delay:input&&[0,5,10,15].includes(input.delay)?input.delay:-1}
}
export type PendingPlay={targets?:string[];who:string;target?:string;secondTarget?:string;name:string;cards:Key[];n:number;last?:string;until:number}
export function targetKind(k:Key|undefined,count:number){
 if(count===2)return 'two'
 if(count===3)return 'three'
 return k==='hipBat'||k==='curse'||k==='arm'||k==='feed'||k==='self'||k==='take'||k==='favor'||k==='mark'?k:undefined
}
export function validTarget(kind:string,who:string,p:Pick<Player,'id'|'dead'|'tower'|'claim'|'cursed'>,size:number){
 if(kind==='feed')return p.dead
 if(p.dead)return false
 if(kind==='hipBat')return p.id!==who
 if(kind==='curse')return p.id!==who&&!p.cursed
 if(kind==='self')return true
 if(kind==='take')return p.id!==who&&!p.claim
 return p.id!==who&&(kind==='arm'||kind==='bark'||size>0||(kind!=='mark'&&!!p.tower))
}
export const tones=['#fc806d','#87dfaa','#83d7f9','#ccabfe','#ffca56','#f6a2ca']
export const title=(k:Key)=>cards[k].name
export const label=(k:Key,revive:boolean)=>k==='zombie'&&!revive?'Defuse':title(k)
export function explain(k:Key,revive:boolean,version:number=deckVersion){
 if(version<13&&k==='plusPlus')return legacyPlusDescription
 if(version<13&&k==='god')return legacyGodDescription
 return !revive&&k==='zombie'?cards.defuse.desc:!revive&&k==='watch'?'Watch where another player puts an Exploding Puppy after a Defuse.':!revive&&k==='now'?'Shuffle the pile any time between actions while alive.':cards[k].desc
}
export function counts(packs:Pack[],n:number,full=false,revive=true,legacy=false,curse=false,version:number=deckVersion,extras?:ExtraPuppies){
 // Version 11 scales duplicates without changing saved deals or the optional
 // five-seat pool at small tables. Four seats keep all four dog families.
 const scaled=!legacy&&version>=11
 const out:Partial<Record<Key,number>>={}
 function add(group:Partial<Record<Key,number>>){for(const k of Object.keys(group) as Key[])out[k]=(out[k]||0)+group[k]!}


 if(packs.includes('zombie')){
   const all=full||n>=4
   if(all||n===2)add({zombie:2,attack:2,nope:2,skip:1,super:1,see:2,now:1,clone:1,favor:1,dig:2,watch:1,dog4:4,dog5:4})
   if(all||n===3)add({zombie:3,haunt:3,nope:3,skip:2,super:1,see:2,now:1,feed:2,clone:2,grave:1,favor:2,dig:2,watch:1,dog6:4,dog7:4})
   // The small three-seat pool loses four dead-only cards with revivals
   // off. Without Streaking's extra draw tools and Super Skip, give the
   // base pool three more safe cards to cover the third starting hand.
   if(scaled&&!full&&n===3&&!packs.includes('streak'))add({see:1,dig:1,super:1})
   if(scaled&&n===4)Object.assign(out,{
     zombie:4,skip:2,see:3,now:1,clone:2,favor:2,dig:3,watch:1,feed:1,haunt:2
   })
   add({boom:4})
   if(n>5){
     for(const k of Object.keys(out) as Key[]){
       if(k.startsWith('dog'))continue
       out[k]=Math.round(out[k]!*n/5)
     }
     // Seven seats already gain four matching dogs. Stagger the next
     // extra copies of the two four-per-five actions until eight seats.
     if(scaled&&n===7){out.see=5;out.dig=5}
     const sets=Math.round(4*n/5)
     for(let i=4;i<sets;i++)add({[('dog'+(i%4+4))]:4})
     out.boom=n-1
   }
 }
 const useFive=n<=3?full:n===4&&!scaled
 const factor=useFive?1:n/5
 const qty=(m:number)=>Math.max(1,Math.round(m*factor))
 if(packs.includes('good'))add({arm:qty(3)})
 if(packs.includes('implode'))add({implode:1,feral:qty(4),self:qty(3),reverse:qty(4),bottom:qty(4),alter:qty(4)})
 if(packs.includes('streak'))add({boom:1,streak:1,super:qty(1),see5:qty(1),alter5:qty(1),swap:qty(3),garbage:qty(1),mark:qty(3)})
 if(scaled&&out.implode){
   if(n===7)out.reverse=5
   if(n===2&&!full){out.reverse=1;out.feral=1}
 }
 if(scaled&&out.streak){
   if(n===2&&!full&&out.see)out.see=1
   if(n===6)out.swap=3
 }
 if(packs.includes('bark')){
   const group=full&&n<4?5:n
   const copies=group<=3?1:group<=(scaled?6:5)?2:group<=8?3:4
   add({bark:2,personal:copies,share:copies,alterNow:Math.max(1,copies-1)})
   if(group>=3)add({potluck:group<=(scaled?6:5)?1:2})
   if(scaled&&group===8)out.share=4
   if(group>=4)add({tower:1})
   if(out.alter)out.alter=copies
 }
 out.boom=n-1+Number(!!out.streak||(!!out.implode&&n===2))-Number(!!out.implode)
 // Old rounds keep their original breakdown until the host deals again.
 if(!legacy){
   // The strength of Attack of the Dead already scales with eliminations.
   // Shift excess copies to ordinary attacks in both modes before the toggle.
   if(out.haunt){
     const keep=n===2?0:n===3?1:2
     out.attack=(out.attack||0)+out.haunt-keep
     out.haunt=keep
   }
   if(n>=6&&out.skip&&out.super){
     // At ten seats Streaking adds two Super Skips. Keep all twelve
     // defenses, but let seven of them stop only one turn of a chain.
     const shift=version>=10&&n===10&&out.streak?-1:1
     out.super+=shift
     out.skip-=shift
   }
   if(out.arm){
     out.heck=qty(2)
     if(out.bottom)out.bottom-=out.heck
   }
   if(out.bark){
     const take=out.personal!
     out.take=take
     // Offset interceptions with some second-card draws and public marks.
     if(out.dig)out.dig-=Math.ceil(take/2)
     if(out.mark){
       out.mark-=Math.floor(take/2)
       // Keep Mark stable as the fourth interception enters at nine.
       if(scaled&&n===9){out.mark++;if(out.dig)out.dig--}
     }
   }
 }
 if(!revive||(!legacy&&n===2)){delete out.feed;delete out.grave;delete out.haunt}
 if(curse)out.curse=n<=5?1:2
 if(version>=12&&extras?.enabled){
  for(const {id,quantity,preview} of extraPreview(extras,n,version))if(!preview&&quantity)out[id]=quantity
  if(version>=14){
   // Offset only selected Extras after pack scaling. Full deck still uses actual seats here.
   const cut=Math.floor(n/3)
   if(out.reverse2&&out.attack&&out.attack>2)out.attack=Math.max(2,out.attack-cut)
   if(out.flip4&&out.see&&out.see>2)out.see=Math.max(2,out.see-cut)
  }
 }
 return out
}
export type Cue={seq:number;from:string;to:string;k?:Key;kind:'move'|'play'|'nope'|'save'|'out'|'revive'|'shuffle'}
export type Link={by?:string;to:string;k?:Key;added:number;remaining:number}
export type SessionScore={rounds:number;played:number;saves:number}
export type Player={session?:SessionScore;placement?:number;deaths?:number;connected?:boolean;cursed?:boolean;curseUntilDraw?:boolean;outTurn?:number;id:string;name:string;dog:number;bot:boolean;away:boolean;dead:boolean;wins:number;draws:number;saves:number;played:number;barking?:boolean;tower?:number;hipBat?:number;claim?:{by:string;card:Key;remaining?:number;playedAt?:number}}
// The room clock gates each bot decision. Polls only wake the clock.
// Wire values 1 and 2 are the same Fast speed for saved rooms and older clients.
// Keep Ultra on value 3 so older tabs still recognize its animation budget.
const fastPace={name:'Fast',move:1400,response:640,poll:470} as const
export const botPaces=[
 {name:'Normal',move:2100,response:950,poll:680},
 fastPace,fastPace,
 {name:'Ultra',move:100,response:80,poll:120}
] as const
const speedSteps=[0,1,3] as const
export function speedIndex(tier:number){
 return tier===3?2:tier?1:0
}
export function stepSpeed(tier:number,change:'+'|'-'){
 return speedSteps[speedIndex(tier)+(change==='+'?1:-1)]??tier
}
export type Table={extraPuppies?:ExtraPuppies;palette?:string;botTier?:number;curse?:boolean;chain?:Link[];cues?:Cue[];code:string;host:string;phase:'lobby'|'play'|'end';balanced?:boolean;deckVersion?:number;pausedAt?:number;reaction:number;packs:Pack[];meter:boolean;combos:boolean;quick:boolean;full:boolean;revive:boolean;untimed?:boolean;step:number;match:string;
 active:string;direction:number;debt:number;attacked:boolean;turn:number;winner:string;time:number;round:number;first:string}
type SeatedTable=Table&{players:Player[]}
export function botsRemaining(r:SeatedTable){
 return r.phase==='play'&&r.pausedAt==null&&r.players.some(p=>!p.bot)&&r.players.every(p=>p.bot||p.dead)
}
export function canChangeSpeed(r:SeatedTable,id:string){
 // Keep shared spectator controls only for finished human play without revivals.
 return r.phase==='play'&&r.pausedAt==null&&(r.host===id||(!r.revive&&botsRemaining(r)))&&
   r.players.some(p=>p.id===id&&!p.bot&&!p.away)
}
export function botPace(r:Table){
 return botPaces[r.botTier??0]??botPaces[0]
}
// A saved round keeps the breakdown it was dealt, even after an update.
export function tableCounts(r:Pick<Table,'phase'|'packs'|'full'|'revive'|'curse'|'balanced'|'deckVersion'|'extraPuppies'>,n:number){
 const lobby=r.phase==='lobby'
 return counts(r.packs,n,r.full,r.revive,!lobby&&!r.balanced,r.curse,lobby?deckVersion:r.deckVersion??9,r.extraPuppies)
}
// Filter by the deal, never by private hands or the remaining draw pile.
// Keep option IDs intact so saved prompts still resolve to the same cards.
export function requestCards(r:SeatedTable,options:Option[]){
 const pool=tableCounts(r,r.players.length)
 return options.filter(({card})=>card==='god'?r.packs.includes('good'):card&&(pool[card]??0)>0)
}
export type Item={k:Key;mark?:boolean;id?:string}
export type Option={quantity?:number;v:string;label:string;dog?:number;card?:Key}
export type Draft={revision:number;order?:number[];v?:string}
export type TeamUpdate={layoutSlots?:number[];match:string;step:number;base:number;version:number;layout?:string[];layoutVersion?:number;draft?:Draft}
export type Prompt={windowId?:number;readOnly?:boolean;previewUntil?:number;draft?:Draft;select?:number;kind:string;title:string;desc:string;options:Option[];cards?:Key[];until:number;passAt?:number}
export type Note={text:string;key?:Key;seq:number;revealUntil?:number;placement?:{slot:number;total:number;watch:boolean}}
export type Steal={mine?:boolean;actor?:string;victim?:string;seq:number;turn:number;by:string;from:string;kind:'two'|'three';card:Key;result:'hand'|'tower'|'miss'}
export const zombieFaces=(r:Pick<View,'revive'|'revivalsOver'>)=>r.revive&&!r.revivalsOver
export type TeamView={id:string;members:string[];activeMember:string;rotationIndex:number}
export function teamOf(v:Pick<View,'teams'>,id:string){
 return v.teams?.find(t=>t.id===id||t.members.includes(id))
}
export function won(v:Pick<View,'teams'|'winner'>,id:string){
 return !!id&&!!v.winner&&(id===v.winner||teamOf(v,v.winner)?.members.includes(id)===true)
}
export const awardKeys=['attacks','nopes','steals','saves','future','skips','targeted','revivals','hand','firstOut','lucky','twins'] as const
export type AwardKind=typeof awardKeys[number]
export type Award={kind:AwardKind;ids:string[];score:number}
export type Outcome='applied'|'advanced'|'conflict'|'duplicate'|'stale'|'ignored'
export type View=Table&{revivalsOver?:boolean;outcome?:Outcome;actionSeq?:number;duplicate?:boolean;ignored?:boolean;awards?:Award[];teams?:TeamView[];godBoost?:boolean;twinsSizes?:number[];layoutVersion?:number;conflict?:boolean;resumeToken?:string;version?:number;reactionUntil?:number;leaseEpoch?:number;spectator?:boolean;sleeping?:boolean;players:(Player & {count:number; marks:Key[]; god:boolean;barkVictim?:boolean})[]; me:string; pending?:PendingPlay;canBark?:boolean;
  revealed?:{at:number;k:Key}[];watchedBooms?:number[];hand:Item[];layout?:string[];queuedShuffle?:string;top:Key|null;pile:number;up:boolean;discard:number;godFree:boolean;now:number;log:Note[];steals:Steal[];prompt:Prompt|null;
  pausedWatch?:Prompt;risk:string;waiting:string;legal:boolean[];twinsBoost?:boolean;twinsDiscard?:boolean;turnSeats?:number[];choices:Key[];focus:string;history:Key[]}
export type WaitStats={count:number;revived:number;ms:number;longest:number;turns:number;active:number;plays:number}
export type Review={placement?:number;won?:boolean;curse?:boolean;size:number;people:number;revive:boolean;quick:boolean;turns:number;ms:number;peak:number;waits:WaitStats;held:Key[];played:Key[];pool:Key[]}
export const tags={strong:'Too strong',rare:'Hard to use',frustrating:'Frustrating'} as const
export type Rating={card:Key;tag:keyof typeof tags}
export type Recent=Review&{match:string;finished:number;mine?:Rating;ratings:Rating[]}
export type RoundSummary=Pick<Recent,'match'|'finished'|'people'|'size'|'revive'>&{placement?:number;won?:boolean;summaryOnly?:boolean}
export type Stats={history?:RoundSummary[];recent?:Recent[];games:number; wins:number; draws:number; saves:number; tricks:number; deaths:number}
export type SavedRoom={expiresAt?:number;leaseEpoch?:number;sleeping?:boolean}&Pick<Table,'code'|'phase'|'turn'|'round'|'pausedAt'>&{name:string;dog:number;total:number;invite?:boolean}
// Table settings only. A preset cannot specify seats, card counts or player preferences.
export type SetupPreset=Pick<Table,'packs'|'revive'|'quick'|'combos'|'full'|'meter'|'reaction'>&{
 curse:boolean;untimed:boolean;extraPuppies:ExtraPuppies
}
export function presetFor(r:SetupPreset|Table):SetupPreset{
 const {revive,quick,combos,full,meter,reaction}=r
 return {revive,quick,combos,full,meter,reaction,curse:!!r.curse,untimed:!!r.untimed,
  packs:packList.filter(k=>r.packs.includes(k)),
  extraPuppies:{enabled:!!r.extraPuppies?.enabled,excluded:extraIds.filter(k=>r.extraPuppies?.excluded.includes(k))}}
}
export function parsePreset(value:unknown){
 if(!value||typeof value!=='object')return
 const p=value as SetupPreset
 if(!Array.isArray(p.packs)||!p.packs.includes('zombie')||p.packs.length>packList.length||
    new Set(p.packs).size!==p.packs.length||!p.packs.every(k=>packList.includes(k))||
    ![6,10,15,120].includes(p.reaction)||!p.extraPuppies||!validExtras(p.extraPuppies)||
    ![p.revive,p.quick,p.combos,p.full,p.meter,p.curse,p.untimed].every(x=>typeof x==='boolean'))return
 return presetFor(p)
}
export type Command={windowId?:number;ordered?:boolean;preset?:SetupPreset;teamSize?:number;boost?:boolean;plusIds?:string[];sync?:boolean;layoutVersion?:number;revision?:number;reclaim?:boolean;resumeToken?:string;resumeEpoch?:number;version?:number;actionSeq?:number;tabId?:string;leaseEpoch?:number;visibilitySeq?:number;botTier?:number;layout?:string[];rating?:Rating|null;action:string; name?:string; dog?:number; target?:string; pack?:Pack; slots?:number[]; order?:number[]; v?:string; window?:number; step?:number; code?:string; prefs?:Reactions; cardId?:string; plusId?:string; match?:string; queuedShuffle?:string}
// Show and play the same stack. God Dog goes back to the mat. When a
// regular dog and a Feral Dog both match, put the named dog under Clone.
export function stackOrder(hand:Item[],slots:number[],top?:Key|null,allowGod=false){
 if(enhancedCard(slots.map(i=>hand[i].k),allowGod)){
   const weight=(i:number)=>hand[i].k==='plusPlus'?0:hand[i].k==='god'?1:2
   return slots.slice().sort((a,b)=>weight(a)-weight(b))
 }
 // Selecting Clone first copies the exposed dog. The discarded dog stays
 // where it is. Only matching cards actually in hand count toward the set.
 if(slots.length>1&&hand[slots[0]].k==='clone'&&top?.startsWith('dog')&&
    slots.slice(1).every(i=>hand[i].k===top))return slots.slice()
 if(!slots.some(i=>hand[i].k==='clone'))return slots.slice()
 const rank=(k:Key)=>k==='clone'?3:k==='god'?0:k==='feral'?1:2
 return slots.slice().sort((a,b)=>rank(hand[a].k)-rank(hand[b].k))
}
export const isDefuse=(k:Key)=>k==='zombie'||k==='defuse'
export function combo(ks:Key[]){
 // A save may be stolen, but it can never pay for a steal.
 if(ks.includes('plusPlus')||ks.includes('twins')||ks.some(isDefuse))return false
 if(ks.length<2||ks.length>3||ks.filter(k=>k==='clone').length>1)return false
 if(ks.some(k=>k==='up'||k==='implode'||k==='devil'||k==='bark'||k==='tower'))return false
 const base=ks.filter(k=>k!=='clone'&&k!=='god'&&k!=='feral')
 if(!base.length) return ks.includes('feral')
 if(ks.includes('god')&&['nope','boom','streak'].includes(base[0]))return false
 return (!ks.includes('feral')||base[0].startsWith('dog'))&&base.every(k=>title(k)===title(base[0]))
}

// These cards can pay for a pair, never a triple. Clone completes the
// pair without copying its other card or applying that card’s effect.
export function specialPair(ks:Key[]){
 if(ks.length!==2)return
 const base=ks[0]==='clone'?ks[1]:ks[0]
 if((base==='twins'||base==='plusPlus')&&ks.every(k=>k===base||k==='clone'))return base
}
export function match(ks:Key[],special:boolean,allowPlusPair:boolean=twinsEnabled){
 const pair=specialPair(ks)
 if(pair)return special&&(pair==='twins'?twinsEnabled:allowPlusPair)
 if(!combo(ks))return false
 return special||ks.every(k=>k.startsWith('dog')||k==='feral')
}

// Map the visible positions to the original hand indices without moving cards.
// Keep even identical cards distinct, and append anything newly received.
export function handSlots(hand:Item[],revive:boolean,sorted:boolean,order:string[]){
 const slots=hand.map((_,i)=>i)
 if(sorted)return slots.sort((a,b)=>label(hand[a].k,revive).localeCompare(label(hand[b].k,revive)))
 if(!order.length)return slots
 const ranks=new Map(order.map((id,i)=>[id,i]))
 const rank=(i:number)=>ranks.get(hand[i].id??'')??order.length
 return slots.sort((a,b)=>rank(a)-rank(b))
}

// A schema tag is independent of deck balance and of the live snapshot version.
export const roomSchema=1
