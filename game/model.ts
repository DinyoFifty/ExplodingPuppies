export const pups = ['Corgi','Husky','Golden','Pug','Samoyed','Dalmatian','Dachshund','Schnauzer','Beagle']
export const colors = ['#ffbc35','#63c4f1','#7edcb4','#f88777','#f8a8d1','#8eacf5','#58d4cf','#c4a3f5','#ef9850']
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
export const saveDays=30
export const capacity=(_a:Pack[])=>10
// Name, effect, card family, illustrated pup
const entry=(name:string,desc:string,tone:number,dog:number)=>({name,desc,tone,dog})
export const cards={
 boom:entry('Exploding Puppy','Use a save or explode. With a Streaking Puppy, you can hold one of these in secret.',0,0),
 defuse:entry('Defuse','Stop an explosion. Secretly slide the Exploding Puppy back anywhere in the draw pile.',1,2),
 zombie:entry('Zombie Defuse','Save yourself from an Exploding Puppy. Revive one dead player if possible. Secretly put both hazards back separately.',1,4),
 attack:entry('Attack (2×)','End without drawing. Give the next player two turns plus any turns you still owe from an attack.',0,1),
 self:entry('Targeted Attack (2×)','Give any player, including yourself, two turns plus any outstanding attack turns. No draw.',0,0),
 haunt:entry('Attack of the Dead','Pass three turns per dead player, plus any attack turns you owe, to the next player. Requires a dead player.',0,5),
 skip:entry('Skip','End one turn without drawing. If you owe more, keep playing.',2,6),
 super:entry('Super Skip','End all your remaining turns without drawing.',2,3),
 nope:entry('Nope','Cancel an action, combo or another Nope before it resolves. Cannot stop a hazard or a save. Dead players can respond in Zombie games.',0,3),
 now:entry('Shuffle NOW','Shuffle the draw pile between actions. You can play this off turn or while dead.',4,8),
 bark:entry('Barking Puppy','Play to make a rival holding the other puppy save or explode. If nobody has it, yours stays face up and you become the target. With both puppies, choose any living rival. No Nope.',0,0),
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
 clone:entry('Clone','On your turn, copy the top discard or finish a match from your hand. Clone always goes on top. You can’t copy another Clone.',5,5),
 feed:entry('Feed the Dead NOW','Choose a dead player, even yourself. All living players except you give them one card each if able. Play between actions.',1,4),
 grave:entry('Grave Robber','Every dead player with cards puts one into the draw pile. Shuffle it. Requires a dead player.',1,7),
 watch:entry('Clairvoyance NOW','After someone plays a Zombie Defuse, watch their secret placements. Dead players can watch too.',3,5),
 arm:entry('Armageddon','Set God Dog and Devil Dog face down for a duel. Your rival keeps or swaps. Ends one turn without drawing.',0,3),
 god:entry('God Dog','Imitate a card in this game except Nope. Can save you or complete a match. Returns to the mat after use. Its back is visible.',4,4),
 devil:entry('Devil Dog','The loser of Armageddon must use a save or die. Devil Dog returns to the mat, never the draw pile.',0,1),
 feral:entry('Feral Dog','Wild only for matching dog cards. Play with a dog card as a pair or a triple.',5,0),
 implode:entry('Imploding Puppy','First draw, secretly put it back face up. A face-up draw kills immediately. No Defuse, Nope or Streaking Puppy can prevent it.',2,1),
 up:entry('Imploding Puppy ↑','Face up. Drawing this card means instant elimination. No save works.',0,1),
 reverse:entry('Reverse','Change direction and end one turn without drawing. With two players this acts as a Skip.',2,8),
 bottom:entry('Draw from the Bottom','Take the bottom card instead of the top. That ends one turn.',2,6),
 streak:entry('Streaking Puppy','Keep one Exploding Puppy harmlessly in your hand. Losing this card sets it off. It cannot protect you from an Imploding Puppy.',1,6),
 swap:entry('Swap Top and Bottom','Exchange the first and last cards in the pile without seeing them.',2,5),
 garbage:entry('Garbage Collection','Everyone with cards secretly puts one into the draw pile. Then shuffle. You may return a hidden Exploding Puppy this way.',1,7),
 curse:entry('Curse of the Dog Butt','Choose a living rival. They play cards at random until a safe draw or successful blind save. A curse survives death and revival. It cannot stack.',3,0),
 mark:entry('Mark','Expose a random card in a living rival’s hand until it leaves their hand.',4,0),
 dog4:entry('Dog-O-Lantern','Match two to steal a card or three to request one by name.',1,5),
 dog5:entry('Franken Dog','Match two to steal a card or three to request one by name.',5,8),
 dog6:entry('Electro Dog','Match two to steal a card or three to request one by name.',2,4),
 dog7:entry('Vampire Dog','Match two to steal a card or three to request one by name.',1,7)
}
export type Key=keyof typeof cards
export const reactionTypes=['attack','self','personal','haunt','curse','heck','take','favor','skip','super','reverse','see','see5','alter','alter5','alterNow','share','now','nope','two','three','mark','arm','feed','grave','watch','garbage','potluck','tower','bottom','swap','dig'] as const
export const isQueuedAction=(k:Key)=>k==='now'||k==='alterNow'
export const towerSize=6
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
export type PendingPlay={who:string;target?:string;name:string;cards:Key[];n:number;last?:string;until:number}
export function targetKind(k:Key|undefined,count:number){
 if(count===2)return 'two'
 if(count===3)return 'three'
 return k==='curse'||k==='arm'||k==='feed'||k==='self'||k==='take'||k==='favor'||k==='mark'?k:undefined
}
export function validTarget(kind:string,who:string,p:Pick<Player,'id'|'dead'|'tower'|'claim'|'cursed'>,size:number){
 if(kind==='feed')return p.dead
 if(p.dead)return false
 if(kind==='curse')return p.id!==who&&!p.cursed
 if(kind==='self')return true
 if(kind==='take')return p.id!==who&&!p.claim
 return p.id!==who&&(kind==='arm'||kind==='bark'||size>0||(kind!=='mark'&&!!p.tower))
}
export const tones=['#fc806d','#87dfaa','#83d7f9','#ccabfe','#ffca56','#f6a2ca']
export const title=(k:Key)=>cards[k].name
export const label=(k:Key,revive:boolean)=>k==='zombie'&&!revive?'Defuse':title(k)
export const explain=(k:Key,revive:boolean)=>!revive&&k==='zombie'?cards.defuse.desc:!revive&&k==='watch'?'Watch where another player puts an Exploding Puppy after a Defuse.':!revive&&k==='now'?'Shuffle the pile any time between actions while alive.':cards[k].desc
export function counts(packs:Pack[],n:number,full=false,revive=true,legacy=false,curse=false){
 const out:Partial<Record<Key,number>>={}
 function add(group:Partial<Record<Key,number>>){for(const k of Object.keys(group) as Key[])out[k]=(out[k]||0)+group[k]!}


 if(packs.includes('zombie')){
   const all=full||n>=4
   if(all||n===2)add({zombie:2,attack:2,nope:2,skip:1,super:1,see:2,now:1,clone:1,favor:1,dig:2,watch:1,dog4:4,dog5:4})
   if(all||n===3)add({zombie:3,haunt:3,nope:3,skip:2,super:1,see:2,now:1,feed:2,clone:2,grave:1,favor:2,dig:2,watch:1,dog6:4,dog7:4})
   add({boom:4})
   if(n>5){
     for(const k of Object.keys(out) as Key[]){
       if(k.startsWith('dog'))continue
       out[k]=Math.round(out[k]!*n/5)
     }
     const sets=Math.round(4*n/5)
     for(let i=4;i<sets;i++)add({[('dog'+(i%4+4))]:4})
     out.boom=n-1
   }
 }
 const factor=n<=3&&!full?n/5:n<=5?1:n/5
 const qty=(m:number)=>Math.max(1,Math.round(m*factor))
 if(packs.includes('good'))add({arm:qty(3)})
 if(packs.includes('implode'))add({implode:1,feral:qty(4),self:qty(3),reverse:qty(4),bottom:qty(4),alter:qty(4)})
 if(packs.includes('streak'))add({boom:1,streak:1,super:qty(1),see5:qty(1),alter5:qty(1),swap:qty(3),garbage:qty(1),mark:qty(3)})
 if(packs.includes('bark')){
   const group=full&&n<4?5:n
   const copies=group<=3?1:group<=5?2:group<=8?3:4
   add({bark:2,personal:copies,share:copies,alterNow:Math.max(1,copies-1)})
   if(group>=3)add({potluck:group<=5?1:2})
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
   if(n>=6&&out.skip&&out.super){out.skip--;out.super++}
   if(out.arm){
     out.heck=qty(2)
     if(out.bottom)out.bottom-=out.heck
   }
   if(out.bark){
     const take=out.personal!
     out.take=take
     // Offset interceptions with some second-card draws and public marks.
     if(out.dig)out.dig-=Math.ceil(take/2)
     if(out.mark)out.mark-=Math.floor(take/2)
   }
 }
 if(!revive||(!legacy&&n===2)){delete out.feed;delete out.grave;delete out.haunt}
 if(curse)out.curse=n<=5?1:2
 return out
}
export type Cue={seq:number;from:string;to:string;k?:Key;kind:'move'|'play'|'nope'|'save'|'out'|'revive'|'shuffle'}
export type Link={by?:string;to:string;k?:Key;added:number;remaining:number}
export type Player={cursed?:boolean;outTurn?:number;id:string;name:string;dog:number;bot:boolean;away:boolean;dead:boolean;wins:number;draws:number;saves:number;played:number;barking?:boolean;tower?:number;claim?:{by:string;card:Key}}
export type Table={curse?:boolean;chain?:Link[];cues?:Cue[];code:string;host:string;phase:'lobby'|'play'|'end';balanced?:boolean;pausedAt?:number;reaction:number;packs:Pack[];meter:boolean;combos:boolean;quick:boolean;full:boolean;revive:boolean;untimed?:boolean;step:number;match:string;
 active:string;direction:number;debt:number;attacked:boolean;turn:number;winner:string;time:number;round:number;first:string}
export type Item={k:Key;mark?:boolean;id?:string}
export type Option={v:string;label:string;dog?:number;card?:Key}
export type Prompt={kind:string;title:string;desc:string;options:Option[];cards?:Key[];until:number;passAt?:number}
export type Note={text:string;key?:Key;seq:number}
export type View=Table&{players:(Player & {count:number; marks:Key[]; god:boolean;barkVictim?:boolean})[]; me:string; pending?:PendingPlay;canBark?:boolean;
  hand:Item[];queuedShuffle?:string;top:Key|null;pile:number;up:boolean;discard:number;godFree:boolean;now:number;log:Note[];prompt:Prompt|null;
  risk:string;waiting:string;legal:boolean[];choices:Key[];focus:string;history:Key[]}
export type WaitStats={count:number;revived:number;ms:number;longest:number;turns:number;active:number;plays:number}
export type Review={curse?:boolean;size:number;people:number;revive:boolean;quick:boolean;turns:number;ms:number;peak:number;waits:WaitStats;held:Key[];played:Key[];pool:Key[]}
export const tags={strong:'Too strong',rare:'Hard to use',frustrating:'Frustrating'} as const
export type Rating={card:Key;tag:keyof typeof tags}
export type Recent=Review&{match:string;finished:number;mine?:Rating;ratings:Rating[]}
export type Stats={recent?:Recent[];games:number; wins:number; draws:number; saves:number; tricks:number; deaths:number}
export type SavedRoom=Pick<Table,'code'|'phase'|'turn'|'round'|'pausedAt'>&{name:string;dog:number;total:number}
export type Command={rating?:Rating|null;action:string; name?:string; dog?:number; target?:string; pack?:Pack; slots?:number[]; order?:number[]; v?:string; window?:number; step?:number; code?:string; prefs?:Reactions; cardId?:string; match?:string; queuedShuffle?:string}
// Show and play the same stack. God Dog goes back to the mat. When a
// regular dog and a Feral Dog both match, put the named dog under Clone.
export function stackOrder(hand:Item[],slots:number[]){
 if(!slots.some(i=>hand[i].k==='clone'))return slots.slice()
 const rank=(k:Key)=>k==='clone'?3:k==='god'?0:k==='feral'?1:2
 return slots.slice().sort((a,b)=>rank(hand[a].k)-rank(hand[b].k))
}
export const isDefuse=(k:Key)=>k==='zombie'||k==='defuse'
export function combo(ks:Key[]){
 // A save may be stolen, but it can never pay for a steal.
 if(ks.some(isDefuse))return false
 if(ks.length<2||ks.length>3||ks.filter(k=>k==='clone').length>1)return false
 if(ks.some(k=>k==='up'||k==='implode'||k==='devil'||k==='bark'||k==='tower'))return false
 const base=ks.filter(k=>k!=='clone'&&k!=='god'&&k!=='feral')
 if(!base.length) return ks.includes('feral')
 if(ks.includes('god')&&['nope','boom','streak'].includes(base[0]))return false
 return (!ks.includes('feral')||base[0].startsWith('dog'))&&base.every(k=>title(k)===title(base[0]))
}

export function match(ks:Key[],special:boolean){
 if(!combo(ks))return false
 return special||(ks.length===2&&ks.some(k=>k.startsWith('dog')||k==='feral'))
}
