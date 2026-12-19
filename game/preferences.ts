import {readReactions,type Reactions} from './model.ts'

export type Options={reactions:Reactions;sorted:boolean;motion:boolean;tips:boolean}
export type PreferenceCommand={action:'getPreferences'}|{action:'savePreferences';settings:Options}
export type PreferenceRecord={playerId:string;settings:Options}

export function options(o?:Partial<Options>|null):Options{
 return {reactions:readReactions(o?.reactions),sorted:o?.sorted===true,motion:o?.motion!==false,tips:o?.tips!==false}
}
export function decodeOptions(value:string){
 try{
  const o=JSON.parse(value)
  if(o&&typeof o==='object'&&!Array.isArray(o))return options(o)
 }catch{}
}
