import { type Key, label } from '../game/model.ts'

// The same key is used for hand art, the draw/discard piles and every choice.
// Zombie Defuse keeps its art when revivals are off.
export const inks: Record<Key,string> = {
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
  haunt:'Attack of\nthe Dead',feed:'Feed\nthe Dead',
  see:'See the\nFuture', see5:'See the\nFuture',
  alter:'Alter the\nFuture',alter5:'Alter the\nFuture',alterNow:'Alter the\nFuture',
  take:'I’ll Take\nThat',heck:'Raising\nHeck',tower:'Tower of\nPower',share:'Share the\nFuture',
  swap:'Swap Top\nand Bottom',bottom:'Draw from\nthe Bottom',
  dog4:'Dog-O-\nLantern',dog5:'Franken\nDog',dog6:'Electro\nDog',curse:'Curse of the\nDog Butt',dog7:'Vampire\nDog'
}
export const backArt={deck:'backs/deck.webp',god:'backs/god.webp',devil:'backs/devil.webp'} as const
export type BackKind=keyof typeof backArt

// The printed sheet has two Attack of the Dead panels for the same action.
export function faceArt(k:Key,guide=false){
  return 'cards/'+(guide&&k==='haunt'?'haunt-guide':k)+'.webp'
}

export function cardPrint(k:Key,revive:boolean){
  const name=label(k,revive)
  const badge=k==='alterNow'?'NOW 3×':name.match(/ \(([235]×)\)$/)?.[1] ?? (name.endsWith(' NOW')?'NOW':k==='up'?'FACE UP':'')
  const simple=name.replace(/ (?:\([235]×\)|NOW|↑)$/,'')
  const heading=lines[k]??(simple.length>9?simple.replace(' ','\n'):simple)
  return {name,heading,badge}
}

// Use the printed multiplier and orientation in voice control labels.
export function spokenCard(k:Key,revive:boolean){
 return label(k,revive).replace(/[()]/g,'').replace('↑','face up')
}
