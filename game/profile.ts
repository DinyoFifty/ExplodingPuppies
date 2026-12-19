import {pups} from './model.ts'

export type PlayerProfile={playerId:string;nickname:string;avatarId:number}
export type ProfileFields=Omit<PlayerProfile,'playerId'>
export type ProfileCommand={action:'profile'}|({action:'saveProfile'}&ProfileFields)

export const validPlayerId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)
export const validAvatar=(id:unknown):id is number=>typeof id==='number'&&Number.isInteger(id)&&id>=0&&id<pups.length
export const cleanName=(name:unknown)=>typeof name==='string'
 ?name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/\s+/gu,' '):''

// Count user-visible characters. Never slice in the middle of an emoji.
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null
export function limitName(name:string){
 const parts=segmenter?Array.from(segmenter.segment(name),s=>s.segment):Array.from(name)
 let result=''
 for(const part of parts.slice(0,16)){
  if(result.length+part.length>100)break
  result+=part
 }
 return result
}
