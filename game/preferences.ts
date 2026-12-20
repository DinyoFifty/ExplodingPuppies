import {reactionTypes,readReactions,type Reactions} from './model.ts'

export type Options={reactions:Reactions;sorted:boolean;motion:boolean;tips:boolean}
export type PreferenceCommand={action:'getPreferences'}|{action:'savePreferences';settings:Options}
export type PreferenceRecord={playerId:string;settings:Options}

export function options(o?:Partial<Options>|null):Options{
 return {reactions:readReactions(o?.reactions),sorted:o?.sorted===true,motion:o?.motion!==false,tips:o?.tips!==false}
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const switches=['sorted','tips','motion'] as const

// Version zero stored the fields directly. Only legacy reads may fill in
// missing fields. A partial write or an unknown version must never reset a seat.
export function parseOptions(value:unknown,complete=false):Options|undefined{
 if(!record(value))return
 const version=value.schemaVersion
 if('schemaVersion' in value&&version!==0&&version!==1)return
 const data=version!==undefined&&'data' in value?value.data:value
 if(!record(data)||data!==value&&'schemaVersion' in data)return
 const full=complete||version===1
 if(!switches.some(k=>k in data)&&!('reactions' in data))return
 if(switches.some(k=>(full||k in data)&&typeof data[k]!=='boolean'))return
 if(full||'reactions' in data){
  const r=data.reactions
  if(!record(r)||(!('rules' in r)&&!('delay' in r)))return
  if((full||'delay' in r)&&![-1,0,5,10,15].includes(r.delay as number))return
  if(full||'rules' in r){
   if(!record(r.rules)||Object.entries(r.rules).some(([key,mode])=>
    !reactionTypes.some(k=>k===key)||(mode!=='always'&&mode!=='never')))return
  }
 }
 return options(data as Partial<Options>)
}
export function decodeOptions(value:string,complete=false){
 try{return parseOptions(JSON.parse(value),complete)}catch{return}
}
