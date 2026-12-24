import { type Key, label } from '../game/model.ts'

// The same key is used for hand art, the draw/discard piles and every choice.
export const inks: Record<Key,string> = {
  twins:'#bd2226',
  reverse2:'#e82079',takeOver:'#13bea9',archaeology:'#9b6238',flip4:'#2a68de',hipBat:'#265a95',plusPlus:'#3939ab',
  attack:'#f57632', self:'#fca11f', haunt:'#a959d3', skip:'#32acd5', super:'#437ae0',
  reverse:'#16b5a5', nope:'#f34043', favor:'#e77faa', now:'#2bb675',
  see:'#2daede', see5:'#4167d8', watch:'#b856c9', alter:'#9060e4', alter5:'#e458ae',
  clone:'#08aeb5', dig:'#dd8b3b', bottom:'#80b73b', swap:'#efa233',
  boom:'#fc423f', implode:'#8854dd', up:'#ff3882', zombie:'#22b66e', defuse:'#10b27b',
  streak:'#f074af', arm:'#f15c24', god:'#f1b91a', devil:'#f3453f',
  dog4:'#e88721', dog5:'#30ba87', dog6:'#83bd23', dog7:'#975cb5', feral:'#ee6389',
  curse:'#a638d4',grave:'#8052ba', feed:'#30ba96', garbage:'#9cbd3c', mark:'#faaf38',
  heck:'#ff7a31',take:'#9752dc',bark:'#fa633a',tower:'#677ce0',personal:'#fd942c',share:'#18bcac',alterNow:'#0babe5',potluck:'#e45989'
}
const lines:Partial<Record<Key,string>>={
  takeOver:'I’ll Take It\nFrom Here',archaeology:'Amateur\nArchaeology',
  haunt:'Attack of\nthe Dead',feed:'Feed\nthe Dead',
  see:'See the\nFuture', see5:'See the\nFuture',
  alter:'Alter the\nFuture',alter5:'Alter the\nFuture',alterNow:'Alter the\nFuture',
  take:'I’ll Take\nThat',heck:'Raising\nHeck',tower:'Tower of\nPower',share:'Share the\nFuture',
  swap:'Swap Top\nand Bottom',bottom:'Draw from\nthe Bottom',
  dog5:'Franken\nDog',dog6:'Electro\nDog',curse:'Curse of the\nDog Butt',dog7:'Vampire\nDog'
}
// The same image is used for both blind duel positions, including on error.
const special='backs/duel.webp'
export const backArt={deck:'backs/deck.webp',duel:special,god:special,devil:special} as const
export type BackKind=keyof typeof backArt

export const explosions=['cards/boom.webp','cards/boom-house.webp','cards/boom-car.webp'] as const
// Pick a shared edition for this match, without tracking any hidden physical card.
export function explosionEdition(match:string){
 let seed=0
 for(const c of match)seed=(seed*31+c.charCodeAt(0))>>>0
 return seed%explosions.length
}

export function faceArt(k:Key,revive=true,edition=0){
 if(k==='boom')return explosions[edition%explosions.length]
 if(k==='up')k='implode'
 if(k==='zombie'&&!revive)k='defuse'
 return 'cards/'+k+'.webp'
}

// One public sheet for every room. Its contents never depend on a hand,
// the deck order or a player's choices. The builder and renderer share the
// exact same grid, with duplicated edges for fractional Safari zoom levels.
export function printGrid(){
 const files=[...new Set([...(Object.keys(inks) as Key[]).map(k=>faceArt(k)),
  ...explosions,...Object.values(backArt),'setup/extra-puppies.webp'])]
 const w=130,h=182,pad=2,cols=8
 const cellW=w+2*pad,cellH=h+2*pad,width=cols*cellW,height=Math.ceil(files.length/cols)*cellH
 const cells=files.map((file,i)=>{
  const left=i%cols*cellW,top=Math.floor(i/cols)*cellH
  const position=100*(left+pad)/(width-w)+'% '+100*(top+pad)/(height-h)+'%'
  return {file,left,top,position}
 })
 return {w,h,pad,width,height,cells,size:100*width/w+'% '+100*height/h+'%'}
}

export function cardPrint(k:Key,revive:boolean){
  const name=label(k,revive)
  const badge=k==='alterNow'?'NOW 3×':name.match(/ \(([235]×)\)$/)?.[1] ?? (name.endsWith(' NOW')?'NOW':k==='up'?'FACE UP':'')
  const simple=name.replace(/ (?:\([235]×\)|NOW|↑)$/,'')
  const heading=lines[k]??(simple.length>9?simple.replace(' ','\n'):simple)
  return {name,heading,badge,caption:k==='alterNow'?simple.replace(/ NOW$/,''):simple}
}

// Use the printed multiplier and orientation in voice control labels.
export function spokenCard(k:Key,revive:boolean){
 return label(k,revive).replace(/[()]/g,'').replace('↑','face up')
}

// A load event can precede WebKit's decode. Keep the sheet behind the
// print until a painted frame, and ignore a late decode after a retry.
export function settlePrint(image:HTMLImageElement){
 const frame=image.parentElement?.parentElement
 if(!frame?.style.backgroundImage)return
 const source=image.src
 const clear=()=>requestAnimationFrame(()=>{
  if(image.isConnected&&image.src===source&&image.complete&&image.naturalWidth&&
     image.parentElement?.parentElement===frame)frame.removeAttribute('style')
 })
 if(image.decode)void image.decode().then(clear,()=>{/* Retain the preview on decode failure. */})
 else clear()
}
