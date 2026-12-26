import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'
import {cards,label,counts,packList} from '../game/model.ts'
import {inks,cardPrint,faceArt,backArt,explosions,explosionEdition,printGrid} from '../app/artwork.ts'
import {clipPosition,fitsCompact,holdDiscard,motionPath,parkedLimit,visiblePrints,whenPainted} from '../app/card-motion.ts'
import {extendedClip,loopStarts} from '../app/clip-loop.ts'
test('All 52 game keys resolve to a reviewed print, color and readable name',()=>{
 const hashes=new Set()
 for(const k of Object.keys(cards)){
  const bytes=readFileSync('public/'+faceArt(k))
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert(bytes.length>5000)
  hashes.add(createHash('sha256').update(bytes).digest('hex'))
  assert.match(inks[k],/^#[0-9a-f]{6}$/)
  for(const rev of [true,false]){
   const {heading,badge,name}=cardPrint(k,rev)
   assert.equal(name,label(k,rev))
   const join=s=>s.replace(/[\s()]/g,'')
   assert.equal(join(heading+badge.replace('FACE UP','↑')),join(name))
   assert(heading.split('\n').length<=2)
  }
 }
 assert.equal(Object.keys(cards).length,52)
 assert.equal(hashes.size,51) // 'up' is the same physical Imploding Puppy.
 assert.equal(faceArt('twins'),'cards/twins.webp')
 assert.equal(faceArt('up'),faceArt('implode'))
 assert.equal(faceArt('zombie',false),faceArt('defuse'))
 assert.notEqual(faceArt('zombie'),faceArt('defuse'))
 assert.equal(cardPrint('zombie',true).name,'Zombie Defuse')
 assert.equal(cardPrint('zombie',true).heading,'Zombie\nDefuse')
 assert.equal(cardPrint('zombie',false).name,'Defuse')
 assert.equal(cardPrint('dog4',true).name,'Pup-Kin')
 assert.equal(cardPrint('see',true).badge,'3×')
})

test('Every dealt, mat, orientation and saved-game ID has a reviewed illustration',()=>{
 const keys=Object.keys(cards)
 const pool=counts(packList,5,true,true,false,true,undefined,{enabled:true,excluded:[]})
 const dealt=Object.keys(pool).filter(k=>pool[k]>0)
 assert.equal(pool.twins,1)
 assert.deepEqual([...dealt,'god','devil','up','defuse'].sort(),keys.sort())
 const expected=new Set(['dogs.webp','puppies.webp','puppies-small.webp','setup/extra-puppies.webp','favicon.svg','fonts/lilita.woff2','fonts/nunito.woff2',
  ...Object.values(backArt),...explosions,...keys.flatMap(k=>[faceArt(k),faceArt(k,false)])].map(f=>'public/'+f))
 const manifest=readFileSync('tests/card-art.sha256','utf8').trim().split('\n').map(line=>line.split('  '))
 assert.deepEqual(manifest.map(([,file])=>file).sort(),[...expected].sort(),'review changes in docs/cards.md')
 const files=globSync(['public/**/*','assets/**/*'],{withFileTypes:true}).filter(e=>!e.isDirectory())
 assert.deepEqual(files.map(f=>f.parentPath+'/'+f.name).sort(),
  [...expected,'public/fonts/Nunito-OFL.txt','public/fonts/Lilita-OFL.txt','public/licenses/lucide.txt','public/licenses/qrcode.react.txt'].sort(),'missing or orphan asset')
 const qrNotice=readFileSync('public/licenses/qrcode.react.txt','utf8')
 assert(qrNotice.startsWith(readFileSync('node_modules/qrcode.react/LICENSE','utf8')))
 assert(qrNotice.includes('Copyright (c) Project Nayuki.'))
 assert.deepEqual(readFileSync('public/licenses/lucide.txt'),readFileSync('node_modules/lucide-react/LICENSE'))
 for(const [hash,file] of manifest){
  const bytes=readFileSync(file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,'unreviewed asset '+file)
  if(!/^public\/(cards|backs|setup)\//.test(file))continue
  assert.equal(bytes.toString('ascii',8,12),'WEBP',file)
  assert.equal(bytes.toString('ascii',12,16),'VP8 ',file)
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,file)
  assert.deepEqual([bytes.readUInt16LE(26),bytes.readUInt16LE(28)],[500,700],file)
 }
})

test('53 different fronts and two backs, with three stable Exploding Puppy scenes',()=>{
 const faces=new Set([...Object.keys(cards).map(k=>faceArt(k)),...explosions])
 const backs=new Set(Object.values(backArt))
 assert.equal(faces.size,53)
 assert.equal(backs.size,2)
 assert.equal(backArt.god,backArt.devil)
 assert.equal(backArt.duel,backArt.god)
 assert.notEqual(backArt.deck,backArt.duel)
 const hashes=[...faces,...backs].map(file=>createHash('sha256').update(readFileSync('public/'+file)).digest('hex'))
 assert.equal(new Set(hashes).size,55)
 assert.deepEqual(explosions,['cards/boom.webp','cards/boom-house.webp','cards/boom-car.webp'])
 assert.deepEqual(new Set(['a','b','c'].map(id=>faceArt('boom',true,explosionEdition(id)))),new Set(explosions))
 for(let i=0;i<3;i++)assert.equal(faceArt('boom',false,i+3),explosions[i])
})

test('Card motion follows the visible print, including aliases and both blind positions',()=>{
 const fronts=[...new Set([...Object.keys(cards).map(k=>faceArt(k)),...explosions])]
 assert.equal(motionPath(backArt.deck),undefined)
 assert.equal(motionPath('setup/extra-puppies.webp'),undefined)
 assert.equal(motionPath(faceArt('up')),motionPath(faceArt('implode')))
 assert.equal(motionPath(faceArt('zombie',false)),motionPath(faceArt('defuse')))
 for(const kind of ['duel','god','devil'])assert.equal(motionPath(backArt[kind]),'./motion/duel.mp4')
 const files=[...fronts,backArt.duel].map(print=>'app/'+motionPath(print).slice(2))
 assert.deepEqual(files.sort(),globSync('app/motion/**/*').sort())
 const hashes=new Set()
 for(const file of files){
  const bytes=readFileSync(file)
  assert.equal(bytes.toString('ascii',4,8),'ftyp',file)
  assert(bytes.indexOf('moov')>0&&bytes.indexOf('moov')<bytes.indexOf('mdat'),file)
  const header=bytes.subarray(0,bytes.indexOf('mdat'))
  assert(header.includes('avc1')&&header.includes('vide')&&!header.includes('soun'),file)
  assert(bytes.length<270000,file)
  hashes.add(createHash('sha256').update(bytes).digest('hex'))
 }
 assert.equal(hashes.size,54)
})

test('Compact prints never upscale at selection and preserve every source frame and loop point',async()=>{
 assert(fitsCompact(80,112,3))
 assert(fitsCompact(119,167,2))
 for(const [w,h] of [[84,112],[80,117],[0,0]])assert(!fitsCompact(w,h,3))
 const originals=globSync('app/motion/*.mp4')
 assert.equal(globSync('app/compact/*.mp4').length,originals.length)
 for(const file of originals){
  const full=readFileSync(file),small=readFileSync(file.replace('/motion/','/compact/'))
  assert(small.length<full.length&&!small.subarray(0,small.indexOf('mdat')).includes('soun'),file)
  const codec=small.indexOf('avc1',small.indexOf('stsd'))
  assert.equal(small.readUInt16BE(codec+28),250,file)
  assert.equal(small.readUInt16BE(codec+30),350,file)
  const field=(buf,box,offset)=>buf.readUInt32BE(buf.indexOf(box)+offset)
  assert.equal(field(small,'mdhd',16),30*field(small,'stts',16),file)
  assert.equal(field(small,'stsz',12),field(full,'stsz',12),file)
  const mark=loopStarts[file.replace('app/motion/','cards/').replace('.mp4','.webp')]??0
  const source=new Blob([small])
  assert.notEqual(await extendedClip(source,mark),source,file)
 }
})

test('Every loop repeats its timeline without copying the video payload',async()=>{
 const unknown=new Blob(['unsupported layout'])
 assert.equal(await extendedClip(unknown),unknown)
 assert.deepEqual(loopStarts,{'cards/hipBat.webp':4.6})
 for(const file of globSync('app/motion/*.mp4')){
  const bytes=readFileSync(file)
  const mark=loopStarts[file.replace('app/motion/','cards/').replace('.mp4','.webp')]??0
  const movie=await extendedClip(new Blob([bytes]),mark)
  const data=Buffer.from(await movie.arrayBuffer())
  const field=(buf,box,offset)=>buf.readUInt32BE(buf.indexOf(box)+offset)
  const frames=field(bytes,'stsz',12),chunks=field(data,'stco',8)
  const intro=Math.round(mark*field(bytes,'mdhd',16)/field(bytes,'stts',16))
  const repeat=frames-intro,samples=intro+repeat*chunks
  assert(repeat>0,file+' must have frames after its entrance')
  assert.equal(field(bytes,'mdhd',16),30*field(bytes,'stts',16),file+' must stay at 30 fps')
  if(mark)assert.equal(intro,138,'the first frame with a repeatable bite starts at 4.6 s')
  const payload=data.indexOf('mdat')+4
  assert.equal(chunks,16,file)
  assert.equal(field(data,'stsz',12),samples,file)
  assert.equal(field(data,'stts',12),samples,file)
  assert.equal(field(data,'mdhd',20),field(bytes,'mdhd',20)*samples/frames,file)
  let offset=0
  for(let i=0;i<intro;i++)offset+=field(bytes,'stsz',16+4*i)
  assert.equal(field(data,'stsc',8),intro?2:1,file)
  if(intro){
   assert.equal(field(data,'stsc',24),2,file)
   assert.equal(field(data,'stsc',28),repeat,file)
   assert.equal(field(bytes,'stss',16),intro+1,file)
   const raw=new Blob([bytes])
   assert.equal(await extendedClip(raw,mark+.1),raw,'reject a non-keyframe entrance')
  }
  const offsets=buf=>Array.from({length:field(buf,'ctts',8)},(_,i)=>
   Array(field(buf,'ctts',12+8*i)).fill(field(buf,'ctts',16+8*i))).flat()
  const original=offsets(bytes),timeline=offsets(data)
  assert.equal(timeline.length,samples,file)
  assert.deepEqual(timeline.slice(0,intro),original.slice(0,intro),file)
  const keys=field(bytes,'stss',8)
  for(let i=0;i<chunks;i++){
   assert.equal(field(data,'stco',12+4*i),payload+(i?offset:0),file)
   const first=intro+i*repeat
   assert.equal(field(data,'stss',12+4*(intro?i+1:i*keys)),first+1,file)
   assert.deepEqual(timeline.slice(first,first+repeat),original.slice(intro),file)
  }
  assert(payload<72000,file)
  assert(data.subarray(payload).equals(bytes.subarray(bytes.indexOf('mdat')+4)),file)
 }
})

test('Three retained cards match their original prints, clips and opening previews',()=>{
 // One fingerprint per card from the last release before the artwork update (527741d).
 const original={
  flip4:'b825266e4e8e9d78eb9c60149deb3d443b1a8917186195e6977e21c374181728',
  reverse2:'3384bc669901bf8c6c318953dbff068b7cd6b1c0d0a315ae9f781265f9f819be',
  takeOver:'74e6fc30a1534805e4f00dbd1309ce8703cc204eee285870b91c0dcab19f7cae',
 }
 const starts=JSON.parse(readFileSync('app/motion-starts.json','utf8'))
 for(const [key,expected] of Object.entries(original)){
  const file=faceArt(key)
  const hash=createHash('sha256').update(readFileSync('public/'+file))
   .update(readFileSync('app/'+motionPath(file).slice(2))).update(starts[file])
  assert.equal(hash.digest('hex'),expected,file)
 }
})

test('Every animated print has a compact WebP opening, with just one blind back',()=>{
 const starts=JSON.parse(readFileSync('app/motion-starts.json','utf8'))
 const files=printGrid().cells.map(c=>c.file).filter(motionPath)
 assert.deepEqual(Object.keys(starts).sort(),[...files,...Object.keys(loopStarts).map(file=>file+'#loop')].sort())
 let total=0
 for(const [file,src] of Object.entries(starts)){
  assert.match(src,/^data:image\/webp;base64,/)
  const bytes=Buffer.from(src.split(',')[1],'base64')
  assert.equal(bytes.toString('ascii',8,12),'WEBP',file)
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,file)
  assert(bytes.includes('ANMF'),file)
  total+=bytes.length
 }
 assert(total<320000)
})

test('A blind hand reset keeps only a matching public discard in the same commit and seat',async()=>{
 const slot={},otherSeat={},pile={},attached=[]
 let released=0
 const dispose=()=>{released++}
 const attach=node=>{attached.push(node);return dispose}
 const curse=faceArt('curse')
 holdDiscard(slot,curse,attach,dispose)
 const take=slot.take
 assert.equal(otherSeat.take?.(curse,pile),undefined)
 assert.equal(take(faceArt('skip'),pile),undefined)
 assert.equal(take(curse,pile),dispose)
 assert.equal(take(curse,pile),undefined)
 await Promise.resolve()
 assert.deepEqual(attached,[pile])
 assert.equal(released,0)
 // A new print or a closed board must free the old decoder.
 holdDiscard(slot,curse,attach,dispose)
 const stale=slot.take
 assert.equal(stale(faceArt('favor'),pile),undefined)
 await Promise.resolve()
 assert.equal(slot.take,undefined)
 assert.equal(stale(curse,pile),undefined)
 assert.equal(released,1)
})

test('Scroll returns keep one hand warm without displacing visible players',()=>{
 assert.equal(parkedLimit(4),16)
 assert.equal(parkedLimit(12),12)
 assert.equal(parkedLimit(24),0)
 assert.equal(parkedLimit(54),0)
 // A displaced player can resume in either the original or extended movie.
 assert.equal(clipPosition(18.25,136,0,16),1.25)
 assert.equal(clipPosition(3,52,4,16),3)
 assert.equal(clipPosition(41.5,52,4,16),5.5)
 assert.equal(clipPosition(5.5,7,4,1),5.5)
})

test('Playback alone cannot remove the preview before a usable frame arrives',()=>{
 let callback,shown=0,live=true
 const video={readyState:2,paused:false,seeking:false,requestVideoFrameCallback:fn=>{callback=fn}}
 const wait=minimum=>whenPainted(video,minimum,()=>live,()=>shown++)
 function paint(mediaTime){
  const fn=callback
  callback=undefined
  fn(0,{mediaTime})
 }
 wait(0)
 assert.equal(shown,0)
 video.readyState=1
 paint(0)
 video.readyState=2
 video.seeking=true
 paint(.01)
 video.seeking=false
 assert.equal(shown,0)
 paint(.05)
 assert.equal(callback,undefined)
 wait(4)
 paint(0)
 assert.equal(shown,1)
 paint(4)
 assert.equal(shown,2)
 wait(0)
 live=false
 paint(.1)
 assert.equal(shown,2)
 assert.equal(callback,undefined)
})

test('Scroll and open prompts keep every intersecting card active, including duplicates',()=>{
 const row=surface=>({visible:true,node:{isConnected:true,closest:q=>q==='dialog'&&surface==='prompt'?{}:null}})
 const hand=Array.from({length:18},()=>row('hand')),prompt=Array.from({length:5},()=>row('prompt'))
 const active=[...hand,...prompt,row('discard'),row('journal')]
 const hidden=row('hand'),detached=row('prompt'),failed=row('hand')
 hidden.visible=false
 detached.node.isConnected=false
 failed.failed=true
 const all=[...active,hidden,detached,failed]
 assert.deepEqual([...visiblePrints(all)],active)
 hand[0].visible=false
 hidden.visible=true
 const after=visiblePrints(all)
 assert.equal(after.size,active.length)
 assert(!after.has(hand[0])&&after.has(hidden)&&active.slice(1).every(p=>after.has(p)))
})

test('Only cards entirely behind opaque paper park, including during prompt and hand overlap',()=>{
 const row=(left,top,right,bottom)=>({visible:true,node:{isConnected:true,getBoundingClientRect:()=>({left,top,right,bottom})}})
 const covered=row(45,125,130,245),prompt=row(45,125,130,245)
 const edge=row(45,99,130,220),corner=row(12,101,80,196)
 const paper={contains:node=>node===prompt.node,getBoundingClientRect:()=>({left:10,top:100,right:350,bottom:520})}
 const cards=[covered,prompt,edge,corner]
 assert.deepEqual([...visiblePrints(cards,paper)],[prompt,edge,corner])
 assert.deepEqual([...visiblePrints(cards)],cards)
})

test('Preview crops cover every public print exactly once, including the shared blind back',()=>{
 const {w,h,width,height,pad,cells,size}=printGrid()
 const files=globSync('public/{cards,backs,setup}/*.webp').map(file=>file.slice('public/'.length))
 assert.deepEqual(cells.map(c=>c.file).sort(),files.sort())
 assert.equal(cells.filter(c=>c.file===backArt.duel).length,1)
 assert.equal(new Set(cells.map(c=>c.position)).size,cells.length)
 const [sx,sy]=size.split(' ').map(parseFloat)
 assert.equal(Math.round(w*sx/100),width)
 assert.equal(Math.round(h*sy/100),height)
 for(const {file,left,top,position} of cells){
  const [x,y]=position.split(' ').map(parseFloat)
  assert.equal(Math.round(x*(width-w)/100),left+pad,file)
  assert.equal(Math.round(y*(height-h)/100),top+pad,file)
  assert(left>=0&&top>=0&&left+w+2*pad<=width&&top+h+2*pad<=height,file)
 }
})

test('Published text and asset names stay free of external marks and affiliation claims',()=>{
 const banned=/exploding[\W_]*kittens?|here[\W_]*be[\W_]*kittens?|the[\W_]*oatmeal|explodi\.ng|\bofficial(?:ly)?\s+(?:game|app|edition|partner|licensed|endorsed|exploding)|\b(?:affiliated with|endorsed by|licensed by|in partnership with)\b/i
 for(const sample of ['exploding-kittens.png','https://explodi.ng','officially licensed'])assert.match(sample,banned)
 const sources=globSync(['{app,game,worker}/**/*.{ts,tsx,css,js,svg}','public/**/*.svg','index.html','README.md'])
 assert(sources.includes('app/ui.tsx') && sources.includes('app/main.tsx'))
 for(const file of sources)assert(!banned.test(readFileSync(file,'utf8')),'check marks in '+file)
 for(const file of globSync('public/**/*'))assert.doesNotMatch(file,banned)
})

test('Picker text contrasts with both rays of each card back',()=>{
 const css=readFileSync('app/globals.css','utf8')
 function colors(selector){
  const rule=css.split(selector)[1].split('{')[1].split('}')[0]
  return Object.fromEntries(Array.from(rule.matchAll(/--slot-(\w+):#([a-f0-9]{6})/gi),m=>[m[1],m[2]]))
 }
 function luminance(hex){
  const [r,g,b]=hex.match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b
 }
 const base=colors('.option.pickerSlot')
 for(const back of Object.keys(backArt)){
  const scheme=back==='deck'?base:{...base,...colors('.option.pickerSlot[data-back='+back+']')}
  for(const bg of [scheme.ground,scheme.ray]){
   const a=luminance(scheme.ink),b=luminance(bg)
   assert((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,back)
  }
 }
})

test('A decoded print clears its preview only after paint, never after a retry or failed decode',async t=>{
 const {settlePrint}=await import('../app/artwork.ts')
 const frames=[]
 const original=globalThis.requestAnimationFrame
 globalThis.requestAnimationFrame=fn=>frames.push(fn)
 t.after(()=>{globalThis.requestAnimationFrame=original})
 let cleared=0
 const frame={style:{backgroundImage:'url(sheet)'},removeAttribute:()=>cleared++}
 const image={isConnected:true,complete:true,naturalWidth:500,src:'first',parentElement:{parentElement:frame},decode:async()=>{}}
 settlePrint(image)
 await Promise.resolve()
 assert.equal(cleared,0)
 image.src='retry'
 frames.shift()()
 assert.equal(cleared,0)
 settlePrint(image)
 await Promise.resolve()
 frames.shift()()
 assert.equal(cleared,1)
 image.decode=async()=>{throw Error('decode failed')}
 settlePrint(image)
 await Promise.resolve()
 assert.equal(frames.length,0)
})

test('Cards keep a paused frame and fall back to the print during decoder loss or a seek',async()=>{
 const {showFrame}=await import('../app/card-motion.ts')
 let paint
 const classes=new Set()
 const video={isConnected:true,readyState:2,seeking:false,paused:true,
  classList:{add:name=>classes.add(name),contains:name=>classes.has(name),remove:name=>classes.delete(name)},
  requestVideoFrameCallback:fn=>{paint=fn}}
 showFrame(video)
 video.onwaiting()
 assert(classes.has('playing'))
 video.readyState=1
 video.onwaiting()
 assert(!classes.has('playing'))
 video.readyState=2
 video.paused=false
 paint(0,{mediaTime:.2})
 assert(classes.has('playing'))
 video.seeking=true
 video.onseeking()
 assert(!classes.has('playing'))
 video.seeking=false
 video.onwaiting=null
 paint(0,{mediaTime:.3})
 assert(!classes.has('playing'))
})

test('Concurrent card layers follow decoded frames, resize once and retire on failure',async t=>{
 const {projectFrames}=await import('../app/card-motion.ts')
 const original={ResizeObserver:globalThis.ResizeObserver,devicePixelRatio:globalThis.devicePixelRatio}
 t.after(()=>Object.assign(globalThis,original))
 let resize,removed=0,disconnected=0,lose,failed=false,id=0
 const frames=new Map(),draws=[]
 globalThis.devicePixelRatio=2
 globalThis.ResizeObserver=class{
  constructor(callback){resize=(width,height)=>callback([{contentRect:{width,height}}])}
  observe(target){assert.equal(target,video)}
  disconnect(){disconnected++}
 }
 const canvas={
  getContext:()=>({drawImage:(...args)=>{
   if(failed)throw Error('decoder lost')
   draws.push(args)
  }}),
  addEventListener:(type,fn)=>{assert.equal(type,'contextlost');lose=fn},
  remove:()=>{canvas.parentNode=null;removed++}
 }
 const video={
  videoWidth:320,videoHeight:448,ownerDocument:{createElement:()=>canvas},
  parentNode:{insertBefore:(item,node)=>{
   assert.equal(node,video)
   assert.equal(draws.length,1)
   item.parentNode=node.parentNode
  }},
  requestVideoFrameCallback:fn=>{frames.set(++id,fn);return id},
  cancelVideoFrameCallback:key=>frames.delete(key)
 }
 const advance=()=>{
  assert.equal(frames.size,1)
  const [[key,fn]]=frames
  frames.delete(key)
  fn()
 }
 projectFrames(video)
 projectFrames(video)
 resize(0,0)
 assert.equal(frames.size,0)
 resize(100,140)
 assert.deepEqual(draws[0],[video,0,0,200,280])
 advance()
 resize(500,700)
 assert.deepEqual(draws[2],[video,0,0,320,448])
 failed=true
 advance()
 assert.equal(frames.size,0)
 assert.equal(disconnected,1)
 assert.equal(removed,1)
 failed=false
 draws.length=0
 projectFrames(video)
 resize(100,140)
 const late=frames.get(id)
 lose()
 late()
 assert.equal(frames.size,0)
 assert.equal(removed,2)
 assert.equal(draws.length,1)
})
