import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadProfile,openProfile,rememberProfile,clearGuestData,ProfileSession,save,nicknameDraft} from '../app/identity.ts'
import {roomLink,retryDelay,clockOffset,remainingMs} from '../app/transport.ts'
import {SavedRooms} from '../app/saved-rooms.ts'
import {readStats} from '../app/guest-stats.ts'

function browser(){
 const entries=new Map()
 let cookie=''
 for(const [key,store] of [['localStorage',entries],['sessionStorage',new Map()]]){
  Object.defineProperty(globalThis,key,{configurable:true,value:{
   getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),
   get length(){return store.size},key:i=>[...store.keys()][i]??null
  }})
 }
 globalThis.location={protocol:'https:'}
 globalThis.document={
  get cookie(){return 'other=1;'+cookie.split(';')[0]},
  set cookie(value){cookie=value},
  get raw(){return cookie}
 }
 return entries
}
const sample=()=>({playerId:crypto.randomUUID(),nickname:'Pup 🐾 + ß',avatarId:9})
const backup=()=>{
 const value=JSON.parse(sessionStorage.getItem('ep.profileBackup'))
 assert.equal(value.schemaVersion,1)
 return value.data
}

test('A nickname bookmark prefills a new tab without adopting a seat or overwriting a saved name',()=>{
 browser()
 const old=sample()
 rememberProfile(old)
 browser() // Safari isolates new private tabs, including both stores.
 const fresh=loadProfile().profile
 const hash='#nickname='+encodeURIComponent('  Maple   🐾  ')+'&playerId='+old.playerId
 assert.equal(nicknameDraft(fresh.nickname,hash),'Maple 🐾')
 assert.equal(nicknameDraft(old.nickname,hash),old.nickname)
 assert.deepEqual(loadProfile().profile,fresh)
 assert.notEqual(fresh.playerId,old.playerId)
 assert.equal(nicknameDraft('','#room=ABCDEFG'),'')
 assert.equal(nicknameDraft('','#nickname=12345678901234567'),'1234567890123456')
 assert.equal(roomLink('',hash),'')
})

test('Legacy guests keep the same ID, name and pup on restart and loss of either store',()=>{
 const entries=browser(),profile=sample()
 entries.set('ep.guest',profile.playerId)
 entries.set('ep.name',profile.nickname)
 entries.set('ep.dog','9')
 const restored={profile,persistent:true,known:true,recovered:false}
 assert.deepEqual(openProfile(),restored) // Returning browsers hydrate synchronously.
 assert.deepEqual(JSON.parse(entries.get('ep.profile.'+profile.playerId)),{schemaVersion:1,data:profile})
 entries.clear()
 assert.deepEqual(loadProfile(),{...restored,recovered:true})
 document.cookie=''
 assert.deepEqual(loadProfile(),restored)
 rememberProfile({...profile,nickname:'New name'})
 entries.clear()
 assert.equal(loadProfile().profile.nickname,'New name')
})
test('Seat recovery is scoped to the room and player, and never enters a public summary or cookie',()=>{
 const data=browser()
 const {profile:{playerId}}=loadProfile()
 const rooms=new SavedRooms(playerId)
 const code='JJWB96E',resumeToken=crypto.randomUUID()
 const seat={code,phase:'play',leaseEpoch:7,resumeToken,players:[{id:'me',name:'Pup',dog:0}],me:'me',turn:1,round:1}
 rooms.bind(seat);rooms.remember(seat)
 const restored=new SavedRooms(playerId)
 assert.equal(restored.active(),code)
 data.delete('ep.guest')
 sessionStorage.removeItem('ep.profileBackup')
 document.cookie=''
 assert.equal(loadProfile(SavedRooms.activePlayer).profile.playerId,playerId)
 const other=crypto.randomUUID()
 data.set('ep.guest',other)
 assert.equal(loadProfile(SavedRooms.activePlayer).profile.playerId,other)
 data.set('ep.guest',playerId)
 assert.deepEqual(restored.credentials(code),{resumeToken,resumeEpoch:7})
 assert.equal(new SavedRooms(crypto.randomUUID()).credentials(code),undefined)
 assert.equal(restored.credentials('2KS538A'),undefined)
 assert(!JSON.stringify(restored.list()).includes(resumeToken))
 assert(!document.raw.includes(resumeToken))
 assert(!JSON.stringify(backup()).includes(resumeToken))
 const key='ep.resume.'+playerId+'.'+code,stored=JSON.parse(data.get(key))
 assert.equal(stored.data.roomCode,code)
 assert.equal(stored.data.playerId,playerId)
 data.set(key,JSON.stringify({...stored,data:{...stored.data,unknown:true}}))
 assert.equal(restored.credentials(code).resumeEpoch,7)
 restored.bind({...seat,spectator:true,phase:'end'})
 assert.equal(restored.active(),code)
 restored.home(code)
 assert.equal(SavedRooms.activePlayer(),undefined)
 assert.equal(restored.active(),'')
 assert.ok(restored.credentials(code))
 restored.bind({...seat,phase:'end'})
 assert(!data.has(key))
 for(const bad of ['{',JSON.stringify({schemaVersion:99,data:stored.data}),
  ...[{roomCode:'2KS538A'},{playerId:crypto.randomUUID()},{resumeToken:3},{leaseEpoch:-1}]
   .map(delta=>JSON.stringify({...stored.data,...delta}))]){
  data.set(key,bad)
  assert.equal(restored.credentials(code),undefined)
  assert(!data.has(key))
 }
 restored.bind(seat);restored.drop(code,true)
 assert(!data.has(key))
 assert.equal(restored.active(),'')
})
test('Migrate the legacy cookie without sending profile, guest or room data on later requests',()=>{
 browser()
 const profile=sample()
 document.cookie='ep.profile='+encodeURIComponent(JSON.stringify({token:profile.playerId,name:profile.nickname,dog:9}))
 assert.deepEqual(loadProfile().profile,profile)
 rememberProfile({...profile,rooms:Array(1000).fill('ABCDEFG'),prefs:{},persistent:true,known:true})
 assert.deepEqual(backup(),profile)
 assert.match(document.raw,/^ep.profile=; Path=\/; SameSite=Lax; Max-Age=0; Secure$/)
 assert(!document.raw.includes(profile.playerId))
 assert(document.raw.length<512)
})
test('When local storage is unavailable the backup lasts only for this tab',()=>{
 browser()
 delete globalThis.localStorage
 const a=loadProfile()
 assert(!a.persistent&&!a.known)
 assert.equal(document.raw,'')
 assert.equal(loadProfile().profile.playerId,a.profile.playerId)
 delete globalThis.document
 delete globalThis.sessionStorage
 assert(!loadProfile().persistent)
})
test('Legacy and stale backup cookies migrate without claiming another guest or discarding unsaved edits',()=>{
 const profile=sample(),other=sample()
 for(const value of [profile,{schemaVersion:0,data:profile},{schemaVersion:0,token:profile.playerId,name:profile.nickname,dog:profile.avatarId}]){
  browser()
  document.cookie='ep.profile='+encodeURIComponent(JSON.stringify(value))
  assert.deepEqual(loadProfile().profile,profile)
  assert.deepEqual(backup(),profile)
 }
 const entries=browser()
 rememberProfile(profile)
 for(const value of ['%ZZ','{',JSON.stringify({schemaVersion:55,data:{...other,unsaved:true}}),
  JSON.stringify({schemaVersion:1,data:{...other,unsaved:true}}),JSON.stringify({...profile,nickname:'Old'})]){
  document.cookie='ep.profile='+encodeURIComponent(value)
  assert.deepEqual(loadProfile().profile,profile)
  assert.deepEqual(backup(),profile)
 }
 const write=localStorage.setItem
 localStorage.setItem=()=>{throw Error('quota')}
 const edit={...profile,nickname:'Latest'}
 rememberProfile(edit)
 assert.deepEqual(backup(),{...edit,unsaved:true})
 localStorage.setItem=write
 assert.deepEqual(loadProfile().profile,edit)
 assert.deepEqual(JSON.parse(entries.get('ep.profile.'+profile.playerId)).data,edit)
 assert.deepEqual(backup(),edit)
})
test('Matching nicknames, mismatched cookies and corrupt data never combine identities',()=>{
 browser()
 const a=sample()
 rememberProfile(a)
 const entries=browser()
 entries.set('ep.name',a.nickname)
 entries.set('ep.guest','broken')
 document.cookie='ep.profile=%ZZ'
 const b=loadProfile()
 assert.notEqual(a.playerId,b.profile.playerId)
 assert(!b.known)
 assert.equal(loadProfile().profile.playerId,b.profile.playerId)
 document.cookie='ep.profile='+encodeURIComponent(JSON.stringify(a))
 entries.set('ep.profile.'+b.profile.playerId,'{')
 assert.deepEqual(loadProfile().profile,{playerId:b.profile.playerId,nickname:'',avatarId:0})
})
test('A damaged profile with a leftover write flag recovers without uploading blank fields',async()=>{
 const profile=sample(),id=profile.playerId
 for(const raw of ['{"schemaVersion":1,',JSON.stringify({schemaVersion:42,data:profile}),JSON.stringify(sample()),'null']){
  const entries=browser(),commands=[]
  entries.set('ep.guest',id)
  entries.set('ep.profile.'+id,raw)
  entries.set('ep.pendingProfile.'+id,'1')
  document.cookie='ep.profile='+encodeURIComponent(JSON.stringify({playerId:id,unsaved:true}))
  const session=new ProfileSession(loadProfile().profile,async cmd=>{commands.push(cmd);return profile})
  await session.sync()
  assert.deepEqual(commands,[{action:'profile'}])
  assert.deepEqual(loadProfile().profile,profile)
  assert(!entries.has('ep.pendingProfile.'+id))
 }
})
test('Foreground recovery repairs a damaged profile only for the current guest',async()=>{
 const entries=browser(),profile=sample(),key='ep.profile.'+profile.playerId
 rememberProfile(profile)
 const session=new ProfileSession(profile,async()=>({...profile,schemaVersion:87,nickname:'wrong'}))
 await assert.rejects(session.sync(),/Invalid profile/)
 entries.set('ep.guest','invalid')
 for(const raw of ['{',JSON.stringify({schemaVersion:12,data:sample()}),'null']){
  entries.set(key,raw)
  session.restoreLocal()
  assert.equal(entries.get('ep.guest'),profile.playerId)
  assert.deepEqual(JSON.parse(entries.get(key)).data,profile)
  document.cookie=''
 }
 entries.delete(key)
 const other=sample()
 rememberProfile(other)
 session.restoreLocal()
 assert(!entries.has(key))
 assert.deepEqual(loadProfile().profile,other)
})
test('Profile sync recovers a server-only profile and seeds a migrated profile without room data',async()=>{
 const entries=browser(),profile=sample()
 entries.set('ep.guest',profile.playerId)
 const calls=[]
 const session=new ProfileSession(loadProfile().profile,async cmd=>{calls.push(cmd);return profile})
 await session.sync()
 assert.deepEqual(calls,[{action:'profile'}])
 assert.deepEqual(session.profile,profile)
 assert.deepEqual(backup(),profile)
 const migrated=new ProfileSession(loadProfile().profile,async cmd=>{calls.push(cmd);return null})
 await migrated.sync()
 assert.deepEqual(calls.slice(1),[{action:'profile'},{action:'saveProfile',nickname:profile.nickname,avatarId:9}])
})
test('Edits survive an immediate tab close, a failed save and an older backend value',async()=>{
 browser()
 const profile=sample()
 const session=new ProfileSession(profile,async()=>{throw Error('offline')})
 session.edit({nickname:'Maple'})
 session.edit({avatarId:5})
 const changed={...profile,nickname:'Maple',avatarId:5}
 assert.deepEqual(backup(),changed)
 assert.deepEqual(loadProfile().profile,changed)
 await session.flush()
 const calls=[]
 const restored=new ProfileSession(loadProfile().profile,async cmd=>{calls.push(cmd);return profile})
 await restored.sync()
 assert.deepEqual(calls,[{action:'saveProfile',nickname:'Maple',avatarId:5}])
 assert.deepEqual(restored.profile,changed)
})
test('A slow response never overwrites newer edits or writes preferences to the profile',async()=>{
 browser()
 const profile=sample(),calls=[]
 let release
 const slow=new Promise(resolve=>{release=resolve})
 const session=new ProfileSession(profile,async cmd=>{calls.push(cmd);await slow;return profile})
 const sync=session.sync()
 session.edit({nickname:'First'})
 const saveFirst=session.flush()
 session.edit({nickname:'Second'})
 save('preferences',JSON.stringify({nickname:'Wrong',avatarId:0,sorted:true}))
 release()
 await Promise.all([sync,saveFirst])
 assert.deepEqual(calls.map(c=>c.nickname),[undefined,'First','Second'])
 assert.deepEqual(loadProfile().profile,{...profile,nickname:'Second'})
})
test('Late recovery cannot undo clearing the nickname or picking the default pup again',async()=>{
 browser()
 const server=sample(),local={...server,nickname:'',avatarId:0}
 rememberProfile(local)
 const session=new ProfileSession(local,async()=>server)
 const sync=session.sync()
 session.edit({nickname:'Poppy',avatarId:2})
 session.edit({nickname:'',avatarId:0})
 await sync
 await session.flush()
 assert.deepEqual(session.latest(),local)
 assert.deepEqual(loadProfile().profile,local)
})
test('Expiry prunes one banner and a per-player dismissal blocks stale lists and other tabs',()=>{
 browser()
 const profile=sample()
 rememberProfile(profile)
 const a={code:'ABCDEFG',phase:'lobby',name:'Old',dog:0,total:3,turn:0,round:0}
 const b={...a,code:'HJKLMNP'}
 const c={...a,code:'QRSTUVW'}
 const cache=new SavedRooms(profile.playerId)
 cache.sync([a,b,c])
 const secondTab=new SavedRooms(profile.playerId)
 assert.deepEqual(secondTab.list(),[a,b,c])
 cache.sync([a,b])
 assert.deepEqual(new SavedRooms(profile.playerId).list(),[a,b])
 cache.drop(a.code,true)
 assert.deepEqual(secondTab.sync([a,b]),[b])
 assert.deepEqual(new SavedRooms(profile.playerId).sync([a,b]),[b])
 const other=new SavedRooms(crypto.randomUUID())
 assert.deepEqual(other.list(),[])
 assert.deepEqual(other.sync([a]),[a])
 assert.deepEqual(loadProfile().profile,profile)
 assert.deepEqual(backup(),profile)
 cache.joined(a.code)
 assert.deepEqual(cache.sync([a,b]),[a,b])
})
test('A room snapshot cannot replace the preferred pup, and a blocked store still honors dismissal',()=>{
 browser()
 const profile=sample()
 rememberProfile(profile)
 const cache=new SavedRooms(profile.playerId)
 cache.remember({code:'ABCDEFG',phase:'play',turn:6,round:1,me:'seat',
  players:[{id:'seat',name:'Old',dog:0}],hand:['private']})
 assert.deepEqual(loadProfile().profile,profile)
 assert.equal(cache.list()[0].dog,0)
 assert(!JSON.stringify(cache.list()).includes('private'))
 const snapshot=cache.list()
 delete globalThis.localStorage
 cache.drop('ABCDEFG',true)
 assert.deepEqual(cache.sync(snapshot),[])
 assert.deepEqual(loadProfile().profile,profile)
})
test('Cookie recovery keeps the last edit even if the tab closed before its network save',async()=>{
 const entries=browser(),older=sample(),profile={...older,nickname:'Last edit',avatarId:2}
 rememberProfile(profile)
 entries.clear()
 const restored=loadProfile(),calls=[]
 const session=new ProfileSession(restored.profile,async cmd=>{calls.push(cmd);return older})
 await session.sync(restored.recovered)
 assert.deepEqual(session.profile,profile)
 assert.deepEqual(backup(),profile)
 assert.deepEqual(calls.at(-1),{action:'saveProfile',nickname:'Last edit',avatarId:2})
})
test('A late profile read and returning from a match respect a newer edit in another tab',async()=>{
 browser()
 const old=sample(),newer={...old,nickname:'Another tab'}
 rememberProfile(old)
 const session=new ProfileSession(old,async()=>old)
 const syncing=session.sync()
 rememberProfile(newer)
 await syncing
 assert.deepEqual(session.profile,newer)
 rememberProfile({...newer,avatarId:3})
 assert.equal(session.latest().avatarId,3)
 assert.equal(backup().nickname,newer.nickname)
})
test('A damaged cookie with a valid player ID can still recover the backend profile',async()=>{
 browser()
 const profile=sample()
 document.cookie='ep.profile='+encodeURIComponent(JSON.stringify({playerId:profile.playerId,avatarId:99}))
 const local=loadProfile()
 assert.equal(local.profile.playerId,profile.playerId)
 const session=new ProfileSession(local.profile,async()=>profile)
 await session.sync(local.recovered)
 assert.deepEqual(backup(),profile)
})
test('Private webviews that throw on every storage or cookie access can still use a session',async()=>{
 browser()
 const deny=()=>{throw new DOMException('Storage disabled','SecurityError')}
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get:deny})
 Object.defineProperty(document,'cookie',{configurable:true,get:deny,set:deny})
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get:deny})
 const local=await openProfile()
 assert(!local.persistent)
 const session=new ProfileSession(local.profile,async()=>null)
 session.edit({nickname:'Pip',avatarId:1})
 await session.flush()
 assert.deepEqual(session.latest(),{...local.profile,nickname:'Pip',avatarId:1})
 const rooms=new SavedRooms(local.profile.playerId)
 rooms.drop(' abcdefg ',true)
 assert(rooms.dismissed('ABCDEFG'))
 browser()
})
test('Corrupted local room entries are isolated and alternate code spellings share one dismissal',()=>{
 const entries=browser(),profile=sample(),key='ep.rooms.'+profile.playerId
 rememberProfile(profile)
 entries.set(key,'[{"code":')
 assert.deepEqual(new SavedRooms(profile.playerId).list(),[])
 assert(!entries.has(key))
 const row={code:'ABCDEFG',phase:'play',name:'Old',dog:2,total:4,turn:10,round:1}
 entries.set(key,JSON.stringify([row,null,{...row,code:'ABCDEFG',turn:{}},{...row,code:'  abcdefg ',deck:['secret']},
  {...row,code:'HJKLMNP',total:{}},{...row,code:'BCDEFGH',turn:-1},{...row,code:'CDEFGHJ',leaseEpoch:-1}]))
 const cache=new SavedRooms(profile.playerId)
 assert.deepEqual(cache.list(),[row])
 cache.drop(' abcdEFg ',true)
 assert.deepEqual(new SavedRooms(profile.playerId).sync([row]),[])
 assert.deepEqual(loadProfile().profile,profile)
})
test('An unreadable room list preserves the last good cache and accepts a later refresh',()=>{
 const entries=browser(),id=sample().playerId,key='ep.rooms.'+id
 const row={code:'ABCDEFG',phase:'play',name:'Pup',dog:2,total:4,turn:10,round:1}
 entries.set(key,JSON.stringify({schemaVersion:14,data:[row]}))
 entries.set('ep.left.'+id+'.ABCDEFG','{')
 const cache=new SavedRooms(id)
 assert(!entries.has(key))
 assert.deepEqual(cache.sync([row]),[row])
 for(const broken of [null,{},[null],[{...row,schemaVersion:10}],[{...row,total:-1}]]){
  assert.throws(()=>cache.sync(broken),/Invalid saved rooms/)
  assert.deepEqual(cache.list(),[row])
  assert.deepEqual(new SavedRooms(id).list(),[row])
 }
 assert.deepEqual(cache.sync([]),[])
 assert.deepEqual(new SavedRooms(id).list(),[])
})
test('Cached guest stats only restore totals and valid match IDs',()=>{
 const entries=browser(),id=sample().playerId,key='ep.stats.'+id
 const stats={games:2,wins:1,saves:1,draws:9,tricks:4,deaths:1}
 entries.set(key,JSON.stringify({...stats,matches:['match',null,{},''],history:[{private:true}]}))
 assert.deepEqual(readStats(id),{...stats,matches:['match']})
 for(const patch of [{wins:3},{draws:-1},{matches:'invalid'}]){
  entries.set(key,JSON.stringify({...stats,matches:[],...patch}))
  assert.equal(readStats(id),null)
 }
})
test('Invite links normalize casing and whitespace before lookup and never substitute a different room',()=>{
 for(const [search,hash] of [['?room=%20aBcDefg+',''],['','#abcdefg'],['','#room=%20abcdefg'],['','#/room/Abcdefg'],['?room=abcdefg','#HJKLMNP']]){
  assert.equal(roomLink(search,hash),'ABCDEFG')
 }
 assert.equal(roomLink('?room=bad',''),'')
 assert.equal(roomLink('?room=ABCDEFG&room=BCDEFGH',''),'')
 assert.equal(roomLink('?room=%2541BCDEFG',''),'')
 assert.equal(roomLink('','#%ZZ'),'')
})
test('Clock offset compensates for a fast or slow device and elapsed deadlines clamp to zero',()=>{
 const server=1_800_000_000_000
 assert.equal(remainingMs(Infinity,0,server),0)
 assert.equal(remainingMs(server,NaN,server),0)
 for(const skew of [3600000,-3600000,0]){
  const local=server+skew
  const offset=clockOffset(server,local-75,local+75)
  assert.equal(local+offset,server)
  assert.equal(remainingMs(server+6000,offset,local+1500),4500)
  assert.equal(remainingMs(server+6000,offset,local+9000),0)
 }
})
test('Reconnect jitter has a lower bound and exponential retries reach a finite cap',()=>{
 for(let i=0;i<=50;i++){
  const ceiling=Math.min(15000,500*2**i)
  assert.equal(retryDelay(i,0),ceiling*.75)
  assert.equal(retryDelay(i,1),ceiling)
 }
})

import {PreferenceStore} from '../app/preference-store.ts'
import {decodeOptions,options} from '../game/preferences.ts'
const settings={sorted:true,tips:false,motion:false,reactions:{rules:{nope:'never',attack:'always'},delay:10}}
test('Preference decoding accepts legacy and current schemas and rejects damaged fields',()=>{
 for(const v of [settings,{schemaVersion:0,...settings},{schemaVersion:0,data:settings},{schemaVersion:1,data:settings}]){
  assert.deepEqual(decodeOptions(JSON.stringify(v)),settings)
 }
 assert.deepEqual(decodeOptions('{"motion":false}'),options({motion:false}))
 for(const v of [null,[],{}, {schemaVersion:2,...settings},{schemaVersion:1,data:null},{tips:'no'},
  {reactions:null},{reactions:{rules:{nope:'sometimes'}}},{reactions:{rules:{},delay:-20}}]){
  assert.equal(decodeOptions(JSON.stringify(v)),undefined)
 }
 assert.equal(decodeOptions('{"sorted":'),undefined)
})
test('Local animation choices survive master sync and reload without changing legacy settings or another guest',async()=>{
 const entries=browser(),{playerId}=sample(),writes=[]
 const open=(id=playerId)=>new PreferenceStore(id,async cmd=>{
  assert.equal(cmd.action,'savePreferences')
  writes.push(cmd.settings)
  return {playerId:id,settings:cmd.settings}
 })
 entries.set('ep.preferences.'+playerId,JSON.stringify(settings))
 const store=open()
 assert.equal(store.value.motion,false)
 assert.deepEqual(store.animations,{cards:true,ui:true})
 assert.ok(save(store.animationKeys.cards,'0'))
 await store.update({...store.value,motion:true})
 assert.deepEqual(open().animations,{cards:false,ui:true})
 assert.ok(save(store.animationKeys.ui,'0'))
 assert.ok(save(store.animationKeys.cards,'1'))
 await store.update({...store.value,motion:false})
 assert.deepEqual(open().animations,{cards:true,ui:false})
 assert.deepEqual(open(sample().playerId).animations,{cards:true,ui:true})
 assert.deepEqual(writes,[{...settings,motion:true},settings])
})

test('Corrupt pending markers and broken snapshots cannot turn a read into a write',async()=>{
 for(const marker of ['0','true','-1','{}',' 1','{','1']){
  const entries=browser(),{playerId}=sample(),calls=[]
  const pending='ep.pendingPreferences.'+playerId
  entries.set(pending,marker)
  entries.set('ep.preferences.'+playerId,marker==='1'?'{"schemaVersion":1,"data":{"motion":false}}':JSON.stringify(settings))
  const store=new PreferenceStore(playerId,async cmd=>{calls.push(cmd.action);return {playerId,settings:options()}})
  assert.equal(store.reactions,undefined)
  await store.flush()
  await store.sync()
  assert.deepEqual(calls,['getPreferences'])
  assert(!entries.has(pending))
  assert.deepEqual(store.value,options())
 }
})
test('A damaged marker cannot seed an empty server or change the current seat',async()=>{
 const entries=browser(),{playerId}=sample(),calls=[]
 entries.set('ep.pendingPreferences.'+playerId,'0')
 entries.set('ep.preferences.'+playerId,JSON.stringify(settings))
 const store=new PreferenceStore(playerId,async cmd=>{calls.push(cmd.action);return null})
 await store.sync()
 await store.flush()
 assert.deepEqual(calls,['getPreferences'])
 assert.equal(store.reactions,undefined)
 assert.deepEqual(store.value,settings)
})
test('A failed local write cannot mark a stale preference snapshot pending',async()=>{
 const entries=browser(),{playerId}=sample()
 const key='ep.preferences.'+playerId
 entries.set(key,JSON.stringify(settings))
 const set=localStorage.setItem
 localStorage.setItem=(k,v)=>{if(k===key)throw Error('quota');set(k,v)}
 const store=new PreferenceStore(playerId,async()=>{throw Error('offline')})
 await store.update(options())
 assert(!entries.has('ep.pendingPreferences.'+playerId))
 assert.deepEqual(JSON.parse(entries.get(key)),settings)
})
test('A stale offline retry never uploads another tab’s settings or consumes its pending edit',async()=>{
 const entries=browser(),{playerId}=sample(),calls=[]
 const stale=new PreferenceStore(playerId,async cmd=>{calls.push(cmd);throw Error('offline')})
 await stale.update(settings)
 const other=new PreferenceStore(playerId,async()=>{throw Error('offline')})
 await other.update(options())
 stale.reload()
 await stale.flush()
 assert.equal(calls.length,1)
 assert(entries.has('ep.pendingPreferences.'+playerId))
})
test('Unsupported remote preferences never replace a valid local snapshot',async()=>{
 const entries=browser(),{playerId}=sample(),key='ep.preferences.'+playerId
 const raw=JSON.stringify({schemaVersion:1,data:settings})
 entries.set(key,raw)
 for(const reply of [{playerId,settings:{schemaVersion:2,data:{}}},{playerId,settings:null},{playerId,settings:{motion:true}},{playerId,settings:{motion:4}},{playerId,settings:options(),schemaVersion:9}]){
  const store=new PreferenceStore(playerId,async cmd=>{assert.equal(cmd.action,'getPreferences');return reply})
  await assert.rejects(store.sync(),/Invalid preferences/)
  assert.deepEqual(store.value,settings)
  assert.equal(entries.get(key),raw)
 }
})
test('Preferences migrate once to the original guest, independently of cookies, rooms and a second guest',async()=>{
 const entries=browser(),profile=sample()
 rememberProfile(profile)
 save('preferences',JSON.stringify({...settings,nickname:'Not a profile'}))
 save('rooms.'+profile.playerId,'saved')
 loadProfile()
 const writes=[]
 const store=new PreferenceStore(profile.playerId,async cmd=>{
  if(cmd.action==='getPreferences')return null
  writes.push(cmd)
  return {playerId:profile.playerId,settings:cmd.settings}
 })
 await store.sync()
 assert.deepEqual(writes,[{action:'savePreferences',settings}])
 assert(!entries.has('ep.preferences'))
 assert.deepEqual(backup(),profile)
 assert.equal(entries.get('ep.rooms.'+profile.playerId),'saved')
 assert.deepEqual(new PreferenceStore(sample().playerId,async()=>null).value,options())
 assert.deepEqual(new PreferenceStore(profile.playerId,async()=>null).value,settings)
})
test('Offline writes survive reload, win over stale reads and recover backend-only settings',async()=>{
 browser()
 const {playerId}=sample()
 const remote={playerId,settings}
 const backend=new PreferenceStore(playerId,async()=>remote)
 await backend.sync()
 assert.deepEqual(backend.value,settings)
 const offline=new PreferenceStore(playerId,async()=>{throw Error('offline')})
 await offline.update(options())
 const calls=[]
 const retry=new PreferenceStore(playerId,async cmd=>{calls.push(cmd);return {playerId,settings:cmd.settings}})
 await retry.sync()
 assert.deepEqual(calls,[{action:'savePreferences',settings:options()}])
 let resolve
 const late=new PreferenceStore(playerId,cmd=>cmd.action==='getPreferences'?new Promise(done=>resolve=done):Promise.resolve({playerId,settings:cmd.settings}))
 const read=late.sync()
 await late.update({...settings,sorted:false})
 resolve(remote)
 await read
 assert.equal(late.value.sorted,false)
 assert.equal(late.value.motion,false)
})

test('Local schemas migrate old rows and ignore unknown payloads without adopting another identity',async()=>{
 const {limitName}=await import('../game/profile.ts')
 const entries=browser(),profile=sample()
 const id=profile.playerId
 const full="🐶🐕🐶🐕🐶🐕🐶🐕!?O'Neill"
 assert.equal(limitName(full),full.slice(0,-1))
 assert.equal(limitName('a'.repeat(15)+'👩‍💻!'),'a'.repeat(15)+'👩‍💻')
 rememberProfile(profile)
 entries.set('ep.rooms.'+id,JSON.stringify({schemaVersion:99,data:[{code:'ABCDEFG'}]}))
 entries.set('ep.preferences.'+id,JSON.stringify({schemaVersion:99,data:{sorted:true}}))
 entries.set('ep.profile.'+id,JSON.stringify({schemaVersion:99,data:sample()}))
 assert.deepEqual(loadProfile().profile,profile)
 assert.deepEqual(new SavedRooms(id).list(),[])
 const store=new PreferenceStore(id,async cmd=>{assert.equal(cmd.action,'getPreferences');return null})
 await store.sync()
 assert.equal(store.value.sorted,false)
})

test('Erasure removes only the current guest and known game keys, including recovery and tab storage',()=>{
 const entries=browser(),a=sample(),b=sample(),id=a.playerId
 rememberProfile(b)
 rememberProfile(a)
 const other='ep.profile.'+b.playerId
 const keep=entries.get(other)
 const keys=['profile','pendingProfile','stats','preferences','pendingPreferences','rooms','active','presets','favoritePup']
 for(const field of keys)entries.set('ep.'+field+'.'+id,'saved')
 for(const field of ['lease','left','resume'])entries.set('ep.'+field+'.'+id+'.AAAAAAA','saved')
 for(const key of ['mute','volume','awake','customSounds','handLayouts','preferences.'+id+'.ui','preferences.'+id+'.cards'])
  entries.set('ep.'+key,'saved')
 entries.set('ep.activeGuest',id)
 entries.set('unrelated','keep')
 entries.set('ep.unrelated','keep')
 sessionStorage.setItem('ep.away','saved')
 sessionStorage.setItem('ep.steal.some.match','saved')
 sessionStorage.setItem('unrelated','keep')
 document.cookie='ep.profile='+encodeURIComponent(JSON.stringify(a))
 assert(clearGuestData(id))
 assert.deepEqual([...entries],[[other,keep],['unrelated','keep'],['ep.unrelated','keep']])
 assert.equal(sessionStorage.length,1)
 assert.equal(sessionStorage.getItem('unrelated'),'keep')
 assert(!document.raw.includes(id))
 assert.match(document.raw,/Max-Age=0/)
 const next=loadProfile(SavedRooms.activePlayer)
 assert(!next.known)
 assert.notEqual(next.profile.playerId,id)
 assert.equal(next.profile.nickname,'')
 assert(!document.raw.includes(next.profile.playerId))
})

test('A late deletion receipt cannot clear a new guest or report successful blocked storage cleanup',()=>{
 const entries=browser(),a=sample(),b=sample()
 rememberProfile(a)
 rememberProfile(b)
 entries.set('ep.volume','0.8')
 assert(clearGuestData(a.playerId))
 assert.equal(entries.get('ep.volume'),'0.8')
 assert.deepEqual(backup(),b)
 assert.deepEqual(loadProfile().profile,b)
 localStorage.removeItem=()=>{throw Error('Denied')}
 assert.equal(clearGuestData(b.playerId),false)
})

test('Lost claim recovery needs explicit fresh evidence and keeps the last acknowledged token',()=>{
 browser()
 const playerId=crypto.randomUUID(),resumeToken=crypto.randomUUID(),code='ABCDEFG'
 const cache=new SavedRooms(playerId)
 const row={code,phase:'play',name:'Pup',dog:0,total:3,round:1,turn:1,leaseEpoch:9}
 assert.equal(cache.reclaim(code,[row]),undefined)
 cache.bind({...row,leaseEpoch:7,resumeToken})
 assert.deepEqual(cache.reclaim(code,[row]),{resumeToken,resumeEpoch:9})
 assert.deepEqual(cache.credentials(code),{resumeToken,resumeEpoch:7})
 for(const delta of [{code:'HJKKLMN'},{leaseEpoch:6},{phase:'end'},{leaseEpoch:undefined}])
  assert.equal(cache.reclaim(code,[{...row,...delta}]),undefined)
 cache.drop(code,true)
 assert.equal(cache.reclaim(code,[row]),undefined)
})
