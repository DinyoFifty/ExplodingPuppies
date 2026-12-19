import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadProfile,rememberProfile} from '../app/identity.ts'

function browser(){
 const entries=new Map()
 let cookie=''
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)
 }})
 globalThis.location={protocol:'https:'}
 globalThis.document={
  get cookie(){return 'other=1; '+cookie},
  set cookie(value){cookie=value.split(';')[0]}
 }
 return entries
}
test('Existing guest keeps the same seats after a tab restart and loss of either store',()=>{
 const entries=browser(),token=crypto.randomUUID()
 entries.set('ep.guest',token)
 const profile={token,name:'Pup 🐾 + ß',dog:9}
 entries.set('ep.name',profile.name)
 entries.set('ep.dog','9')
 const restored={...profile,persistent:true,known:true}
 assert.deepEqual(loadProfile(),restored)
 entries.clear()
 assert.deepEqual(loadProfile(),restored)
 document.cookie=''
 assert.deepEqual(loadProfile(),restored)
 rememberProfile({...profile,name:'New name'})
 entries.clear()
 assert.equal(loadProfile().name,'New name')
})
test('Cookie-only profiles persist, and unavailable storage is reported',()=>{
 browser()
 delete globalThis.localStorage
 const a=loadProfile()
 assert(a.persistent&&!a.known)
 assert.equal(loadProfile().token,a.token)
 delete globalThis.document
 assert(!loadProfile().persistent)
})
test('Different devices with matching nicknames get different keys',()=>{
 browser()
 const a=loadProfile()
 rememberProfile({...a,name:'Rex'})
 const entries=browser()
 entries.set('ep.name','Rex')
 entries.set('ep.guest','broken')
 document.cookie='ep.profile=%ZZ'
 const b=loadProfile()
 assert.notEqual(a.token,b.token)
 assert(!b.known)
 assert.equal(loadProfile().token,b.token)
})
