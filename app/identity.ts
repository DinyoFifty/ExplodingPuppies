import {pups} from '../game/model.ts'

export const read=(k:string)=>{try{return localStorage.getItem('ep.'+k)||''}catch{return ''}}
export const save=(k:string,v:string)=>{try{localStorage.setItem('ep.'+k,v)}catch{}}
const valid=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
const dogIndex=(n:number)=>Number.isInteger(n)&&pups[n]?n:0
type Profile={token:string;name:string;dog:number}

// Keep the existing guest key. Never link accounts by display name or room code.
// A host-only backup survives a lost localStorage entry and vice versa.
function backup():Partial<Profile>{
 try{
  const value=document.cookie.split('; ').find(c=>c.startsWith('ep.profile='))?.slice(11)
  if(value)return JSON.parse(decodeURIComponent(value))||{}
 }catch{}
 return {}
}
export function rememberProfile(profile:Profile){
 save('guest',profile.token)
 save('name',profile.name)
 save('dog',String(profile.dog))
 try{
  document.cookie='ep.profile='+encodeURIComponent(JSON.stringify(profile))+'; Path=/; SameSite=Lax; Max-Age=31536000'+(location.protocol==='https:'?'; Secure':'')
 }catch{}
}
export function loadProfile(){
 const local=read('guest'),fallback=backup()
 const known=valid(local)?local:valid(fallback.token)?fallback.token:''
 const same=known&&known===fallback.token
 const name=read('name')||(same&&typeof fallback.name==='string'?fallback.name.slice(0,16):'')
 const dog=dogIndex(Number(read('dog')||(same?fallback.dog:0)))
 const profile={token:known||crypto.randomUUID(),name,dog}
 rememberProfile(profile)
 return {...profile,known:!!known,persistent:read('guest')===profile.token||backup().token===profile.token}
}

// Two first visits opened together must not race to initialize different keys.
export async function openProfile(){
 try{
  if(navigator.locks)return await navigator.locks.request('ep.profile',loadProfile)
 }catch{}
 return loadProfile()
}
