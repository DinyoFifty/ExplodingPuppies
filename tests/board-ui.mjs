import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {register,tsImport} from 'tsx/esm/api'
import {apply,createRoom,view} from '../game/engine.ts'
import {botQueue,previewBots} from '../app/lobby-bots.ts'
import {deckPreview,previewSetup,switchQueue} from '../app/setup.ts'
import {cards,label,packList,pups,colors,botPaces,extraCards,presetFor,tableCounts} from '../game/model.ts'

// The board and test provider must share the same React context.
const modules=register({namespace:'board-ui'})
const {Board,Reveals,pileRow,HistoryPanel,ReactionTray,Spectator,Winner,discardContent}=await modules.import('../app/play.tsx',import.meta.url)
const {Pending,ActionButton}=await modules.import('../app/pending.tsx',import.meta.url)
const {landCard}=await modules.import('../app/effects.tsx',import.meta.url)
await modules.unregister()
const {Header,Avatar,DeckList,Help,Modal,Lobby,Switch,CardSet,CardArt}=await tsImport('../app/ui.tsx',import.meta.url)
const render=(component,props)=>renderToStaticMarkup(createElement(component,props))
const human={id:'me',name:'Luna',dog:0,bot:false,dead:true,marks:[],count:0}
const bots=[{...human,id:'a',name:'Scout',dog:1,bot:true,dead:false,count:4},
 {...human,id:'b',name:'Bean',dog:11,bot:true,dead:false,count:6}]
const table={phase:'play',host:'me',me:'me',match:'fixture',active:'a',first:'me',players:[human,...bots],
 packs:packList,revive:true,balanced:true,hand:[],steals:[],log:[],direction:1,debt:1,untimed:true,turn:6,pile:20,discard:3,top:'skip',godFree:true}
const board=props=>render(Board,{r:{...table,...props}})

test('The pile edges track public counts even as a card returns to the deck',()=>{
 for(const [pile,discard,drawDepth,discardDepth] of [[21,0,3,0],[6,5,2,1],[1,21,0,3],[2,20,1,2],[0,22,0,3]]){
  const html=board({pile,discard,top:discard?'skip':undefined})
  assert(html.includes('data-depth="'+drawDepth+'" data-spot="pile"'))
  assert(html.includes('data-depth="'+discardDepth+'" data-spot="discard"'))
 }
})

test('Consecutive matching discards keep the same player while different artwork gets a new entrance',()=>{
 const face=(top,discard,revive=true,botTier=0)=>discardContent({...table,top,discard,revive,botTier},true)
 for(const top of Object.keys(cards)){
  const first=face(top,1)
  for(const next of [face(top,2),face(top,3),face(top,21,true,3)]){
   assert.equal(next.type,first.type,top)
   assert.equal(next.key,first.key,top)
  }
 }
 assert.equal(face('up',1).key,face('implode',2).key)
 assert.equal(face('zombie',1,false).key,face('defuse',2,false).key)
 for(const [a,b] of [['see','see5'],['favor','nope'],['nope','clone'],['zombie','defuse']])
  assert.notEqual(face(a,1).key,face(b,2).key)
 assert.notEqual(face(undefined,0).type,face('nope',1).type)
})

test('Three consecutive Nopes still have separate flights and history entries',()=>{
 const history=['nope','nope','nope']
 const cues=history.map((k,i)=>({seq:i+1,kind:'nope',k,from:i===1?'a':'b',to:'discard'}))
 const r={...table,top:'nope',history,cues,discard:3}
 const html=render(Board,{r})
 assert.deepEqual([...html.matchAll(/class="flyingCard" data-event="(\d+)"/g)].map(m=>m[1]),['1','2','3'])
 const log=render(HistoryPanel,{r,section:'discard'})
 assert.equal(log.match(/class="historyRow"/g)?.length,3)
 assert.match(log,/Top now · Nope/)
})

test('A public card flies on its own painted layer once, with bounded fallback and cleanup',t=>{
 const restore={window:globalThis.window,document:globalThis.document,matchMedia:globalThis.matchMedia}
 t.after(()=>Object.assign(globalThis,restore))
 const reduced=new EventTarget(),document=new EventTarget(),node=new EventTarget()
 let timer,finished=0
 const window={setTimeout:(fn,ms)=>{assert(ms>0&&ms<=500);timer=fn;return 1},clearTimeout:()=>{timer=undefined}}
 Object.assign(globalThis,{window,document,matchMedia:()=>reduced})
 const flights=[]
 Object.assign(node,{
  closest:()=>null,querySelector:()=>null,
  parentElement:{getBoundingClientRect:()=>({left:0,top:0,width:86,height:120})},
  animate(frames,options){
   const flight={frames,options,cancel(){this.cancelled=true}}
   flights.push(flight)
   return flight
  }
 })
 const ready=()=>node.dispatchEvent(new Event('cardpainted'))
 const done=()=>{finished++}
 const release=landCard(node,'hand',false,done)
 assert.equal(flights.length,0)
 ready()
 ready()
 assert.equal(timer,undefined)
 assert.equal(flights.length,1)
 assert.equal(flights[0].options.duration,300)
 assert.equal(flights[0].frames.at(-1).opacity,1)
 assert.match(flights[0].frames.at(-1).transform,/scale\(1\)$/)
 flights[0].onfinish()
 release()
 assert.equal(finished,1)
 assert(flights[0].cancelled)
 const stale=landCard(node,'a',false,done)
 stale()
 ready()
 assert.equal(timer,undefined)
 assert.equal(flights.length,1)
 const slow=landCard(node,'b',true,done)
 timer()
 ready()
 assert.equal(flights.length,2)
 assert.equal(flights[1].options.duration,120)
 document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(finished,2)
 slow()
 reduced.matches=true
 landCard(node,'a',false,done)
 assert.equal(finished,3)
 assert.equal(flights.length,2)
})

test('Only a newly completed win gets one decorative burst, including a shared win',()=>{
 const r={...table,phase:'end',winner:'b',round:3}
 const burst=(value,celebrate)=>render(Winner,{r:value,celebrate}).match(/class="victoryBurst" aria-hidden="true"/g)?.length??0
 assert.equal(burst(r,false),0)
 assert.equal(burst({...r,winner:''},true),0)
 assert.equal(burst(r,true),1)
 assert.equal(burst({...r,teams:[{id:'pair',activeMember:'b',members:['a','b']}]},true),1)
})

test('Round results associate each player with the played, saves and wins columns',()=>{
 const players=[human,...bots].map((p,i)=>({...p,played:i+3,saves:i,wins:i+1}))
 const html=render(Winner,{r:{...table,players,phase:'end',winner:'b',round:3}})
 assert.match(html,/role="table" aria-label="Round results"/)
 assert.deepEqual([...html.matchAll(/role="columnheader">([^<]+)/g)].map(m=>m[1]),['Player','Played','Saves','Wins'])
 const rows=html.split('role="row"').slice(2)
 assert.equal(rows.length,players.length)
 for(const [i,p] of [players[2],players[1],players[0]].entries()){
  assert(rows[i].includes('role="rowheader"')&&rows[i].includes(p.name))
  assert.deepEqual([...rows[i].matchAll(/role="cell">(\d+)/g)].map(m=>Number(m[1])),[p.played,p.saves,p.wins])
 }
})

test('All picker positions share a back and keep public marks without identifying hidden cards',()=>{
 function choices(kind,options){
  const prompt={kind,title:'Choose',desc:'Select one',options}
  const html=board({players:[{...human,dead:false},...bots],active:'me',prompt})
  return html.split('class="options ')[1].split('</div>')[0]
 }
 for(const n of [1,5,8,10,13,21]){
  const options=Array.from({length:n},(_,i)=>({label:'Position '+(i+1),v:String(i)}))
  const hidden=choices('steal',options)
  assert.equal(hidden.match(/class="option pickerSlot"/g).length,n)
  assert.equal(hidden.match(/backs\/deck\.webp/g).length,n)
  assert(!/cards\/|backs\/(god|devil|duel)|puppies\.webp|Marked/.test(hidden))
  if(n<2)continue
  options[n-1]={v:'gold',label:'God Dog',card:'god'}
  options[n-2]={v:'open',label:'Alter the Future NOW (3×)',card:'alterNow'}
  const mixed=choices('steal',options)
  assert.equal(mixed.match(/backs\/deck\.webp/g).length,n-1)
  assert.match(mixed,/data-back="god".*backs\/duel\.webp.*God Dog/)
  assert.match(mixed,/cards\/alterNow\.webp.*Marked.*Alter the Future NOW \(3×\)/)
 }
 const duel=choices('duel',[{v:'keep',label:'Keep my card'},{v:'swap',label:'Swap cards'}])
 assert.equal(duel.match(/backs\/duel\.webp/g).length,2)
 assert.doesNotMatch(duel,/data-back="(god|devil)"|God Dog|Devil Dog|backs\/(god|devil|deck)|cards\//)
})

test('Dealer and guide label both identical special backs without assigning a hidden position',()=>{
 const prompt={kind:'deal',title:'Deal',desc:'Choose',cards:['god','devil'],options:[]}
 const guide=render(DeckList,{r:{...table,phase:'lobby',players:Array(5)}})
 assert.match(guide,/cards\/haunt\.webp/)
 for(const html of [guide,board({active:'me',prompt})]){
  assert.match(html,/duelBacks.*backs\/duel\.webp.*<figcaption>God Dog<\/figcaption>.*backs\/duel\.webp.*<figcaption>Devil Dog<\/figcaption>/s)
 }
})

test('The draw pile only shows a front when Imploding Puppy is face up',()=>{
 const draw=up=>board({up}).split('data-spot="pile"')[1].split('</button>')[0]
 assert.match(draw(false),/backs\/deck\.webp/)
 assert.doesNotMatch(draw(false),/cards\//)
 assert.match(draw(true),/cards\/implode\.webp.*Face up/)
 assert.doesNotMatch(draw(true),/backs\//)
})
test('Clairvoyance shares the position row with face-up cards but keeps the draw pile face down',()=>{
 const watchedBooms=[0,6],revealed=[{at:12,k:'up'}]
 const html=board({watchedBooms,revealed})
 assert.equal(html.match(/class="faceUpStrip"/g).length,1)
 assert.match(html,/Face up.*cards\/implode.*#13.*watchLabel.*Clairvoyance.*cards\/boom.*#1<.*cards\/boom.*#7</)
 assert.match(html.split('data-spot="pile"')[1].split('</button>')[0],/backs\/deck/)
 assert.match(board({watchedBooms}),/watchLabel.*#7</)
 assert.doesNotMatch(board({watchedBooms}),/>Face up</)
 assert.doesNotMatch(board({}),/faceUpStrip/)
 assert.doesNotMatch(render(Spectator,{r:{...table,spectator:true,watchedBooms,revealed}}),/watchLabel/)
})
test('Draws update positions without restarting surviving face-up and Clairvoyance animations',()=>{
 const revealed=[{at:1,k:'boom'},{at:26,k:'up'},{at:29,k:'boom'}]
 let row=pileRow({pile:52,revealed,watchedBooms:[2,33,51]})
 const ids=markers=>markers.map(m=>m.id)
 const faces=ids(row.faces),watched=ids(row.watched)
 assert.equal(new Set(faces).size,3)
 assert.equal(new Set(watched).size,3)
 row=pileRow({pile:51,revealed,watchedBooms:[2,33]},row) // Draw from the Bottom
 assert.deepEqual(ids(row.watched),watched.slice(0,2))
 for(let n=1;n<=3;n++){
  const positions=revealed.filter(c=>c.at>=n).map(({at,k})=>({at:at-n,k}))
  const watchedBooms=[2,33].filter(at=>at>=n).map(at=>at-n)
  row=pileRow({pile:51-n,revealed:positions,watchedBooms},row)
  assert.deepEqual(ids(row.faces),faces.slice(n>=2?1:0))
  assert.deepEqual(ids(row.watched),watched.slice(n>=3?1:0,2))
  assert.deepEqual(row.faces.map(m=>m.at),positions.map(m=>m.at))
  assert.deepEqual(row.watched.map(m=>m.at),watchedBooms)
 }
 assert.deepEqual(pileRow({pile:48,spectator:true,watchedBooms:[30]},row).watched,[])
 const adjacent=pileRow({pile:12,watchedBooms:[0,1]})
 assert.equal(pileRow({pile:11,watchedBooms:[0]},adjacent).watched[0].id,adjacent.watched[1].id)
})
test('Only public God Dog holders have the labeled flame back on their seat',()=>{
 const html=board({players:[human,{...bots[0],god:true},bots[1]]})
 const seat=id=>html.split('data-spot="'+id+'"')[1].split('</button>')[0]
 assert.match(seat('a'),/backs\/duel\.webp.*God Dog/)
 assert.doesNotMatch(seat('b'),/backs\/|God Dog/)
})
test('Future views show one full front per slot for both preview and reorder',()=>{
 for(const k of ['see','see5','share','alter','alter5','alterNow']){
  const prompt={kind:k.startsWith('see')?'peek':'order',title:label(k,true),desc:'',options:[],
   cards:['nope','boom','up','boom','boom'].slice(0,k.endsWith('5')?5:3)}
  const html=board({prompt}).split('class="order"')[1].split('class="options')[0]
  assert.equal(html.match(/<img/g).length,prompt.cards.length)
  assert.match(html,/cards\/nope\.webp.*cards\/boom\.webp.*cards\/implode\.webp/)
  if(prompt.cards.length===5)assert.match(html,/boom-house\.webp.*boom-car\.webp/)
  assert.doesNotMatch(html,/backs\//)
 }
})

test('Spectators see public piles and holder badges without a hand',()=>{
 const r={...table,players:[human,{...bots[0],god:true},bots[1]],hand:[],spectator:true,me:''}
 const html=render(Spectator,{r})
 assert.match(html,/backs\/deck\.webp.*cards\/skip\.webp.*backs\/duel\.webp.*God Dog/)
 assert.doesNotMatch(html,/data-card-id|cards\/god\.webp/)
 assert.match(render(Spectator,{r:{...r,up:true}}),/cards\/implode\.webp.*Face up/)
})
test('The current rules select Defuse artwork even for nested thumbnails',()=>{
 for(const revive of [true,false]){
  const html=render(CardSet,{revive,children:createElement(CardArt,{k:'zombie'})})
  assert.match(html,revive?/cards\/zombie\.webp/:/cards\/defuse\.webp/)
 }
})
test('Cursed hands only render the public count of identical backs',()=>{
 const html=board({players:[{...human,dead:false,cursed:true,count:8},...bots]})
 const hidden=html.split('class="blindBacks"')[1].split('</section>')[0]
 assert.equal(hidden.match(/backs\/deck\.webp/g)?.length,8)
 assert.doesNotMatch(hidden,/backs\/duel|cards\/|data-card-id/)
})
test('Audio follows new public cues, prioritizes decisions and skips replay on reconnect',async t=>{
 const {soundChange,cueSound}=await tsImport('../app/effects.tsx',import.meta.url)
 for(const k of Object.keys(cards)){
  const notes=cueSound({kind:'play',k})
  assert(notes.length&&notes.every(hz=>Number.isFinite(hz)&&hz>0&&hz<20000),k)
 }
 globalThis.document={hidden:false}
 t.after(()=>{delete globalThis.document})
 const heard=[]
 const audio={effect:name=>heard.push(name),chime:notes=>heard.push(notes)}
 const draw={seq:1,kind:'move',from:'pile',to:'a'}
 const play={seq:2,kind:'play',from:'me',to:'discard',k:'see'}
 const before={...table,cues:[draw]}
 const after={...table,cues:[draw,play]}
 soundChange(audio,null,before)
 soundChange(audio,before,before)
 soundChange(audio,before,after)
 soundChange(audio,before,{...after,prompt:{kind:'block',until:1000}})
 soundChange(audio,before,{...after,pausedAt:12})
 assert.deepEqual(heard,['join',cueSound(play),'react'])
 const blast={...after,cues:[play,{seq:3,kind:'out',from:'pile',to:'a'}],phase:'end'}
 soundChange(audio,after,{...blast,winner:'me'})
 soundChange(audio,after,{...blast,winner:'a'})
 assert.notDeepEqual(heard[3],heard[4])
 document.hidden=true
 soundChange(audio,before,after)
 assert.equal(heard.length,5)
 const events=[draw,play,{kind:'move',from:'a',to:'me'},...['save','out','revive','nope','shuffle'].map(kind=>({kind}))]
 assert.equal(new Set(events.map(c=>cueSound(c).join(','))).size,events.length)
})

test('Table sounds track actual saves, hidden draws, counters, boosts and team results',async t=>{
 const {soundChange}=await tsImport('../app/effects.tsx',import.meta.url)
 const {game:fixture}=await import('./team-fixture.mjs')
 // A client receives immutable wire snapshots. The in-memory engine reuses arrays.
 function game(...args){
  const g=fixture(...args)
  return {...g,show:i=>structuredClone(g.show(i))}
 }
 globalThis.document={hidden:false}
 t.after(()=>{delete globalThis.document})
 const heard=(before,after)=>{
  const sounds=[]
  soundChange({effect(){},chime:(_,fast,cue)=>sounds.push(...cue?.sounds??[])},before,after)
  return sounds
 }
 for(const revive of [false,true]){
  const {r,give,take,act,choose,show}=game(5,revive)
  give(0,'zombie')
  r.deck.unshift(take('boom'))
  const before=show(0),other=show(2)
  act(0,'draw')
  const danger=show(0)
  assert.deepEqual(heard(before,danger),['fuse'])
  assert.deepEqual(heard(other,show(2)),['draw'])
  assert.deepEqual(heard(null,danger),[])
  assert.deepEqual(heard(danger,show(0)),[])
  choose(0,'0-zombie')
  assert.deepEqual(heard(danger,show(0)),[revive?'zombie':'defuse'])
  const placing=show(0)
  choose(0,'0')
  assert.deepEqual(heard(placing,show(0)),['draw'])
 }
 {
  const {r,give,take,act,show}=game(5)
  give(0,'streak')
  r.deck.unshift(take('boom'))
  const before=show(0),other=show(1)
  act(0,'draw')
  assert.deepEqual(heard(before,show(0)),['draw'])
  assert.deepEqual(heard(other,show(1)),['draw','turn'])
 }
 {
  const {give,play,choose,show}=game(5)
  give(0,'see','nope')
  give(1,'nope')
  const before=show(0)
  play(0)
  const window=show(0)
  assert.deepEqual(heard(before,window),['play'])
  choose(1,'nope')
  const blocked=show(0)
  assert.deepEqual(heard(window,blocked),['nope'])
  choose(0,'nope')
  assert.deepEqual(heard(blocked,show(0)),['counter','see'])
  assert.deepEqual(heard(show(0),show(0)),[])
 }
 {
  const {give,play,choose,show}=game(5)
  give(0,'attack');give(1,'nope')
  play(0)
  const before=show(0)
  choose(1,'nope')
  assert.deepEqual(heard(before,show(0)),['nope'])
 }
 {
  const {give,play,show}=game(5)
  give(0,'attack','plusPlus')
  const before=show(0)
  play(0,[0,1])
  assert.deepEqual(heard(before,show(0)),['play','boost','attack'])
 }
 {
  const {r,give,act,show}=game(5)
  give(0,'attack')
  r.players[0].hand.push({k:'god',id:crypto.randomUUID()})
  const before=show(1)
  act(0,'play',{slots:[0,1],boost:true})
  assert.deepEqual(heard(before,show(1)),['boost','attack','turn'])
 }
 {
  const {r,id,give,play,show}=game(5)
  give(0,'twins')
  const before=show(0)
  play(0,[0],id(1))
  assert.equal(r.teams.length,1)
  assert(heard(before,show(0)).includes('twins'))
  const playing=show(1)
  assert.deepEqual(heard(playing,{...playing,phase:'end',winner:id(0)}),['victory'])
 }
 {
  const {r,take,act,show}=game(2,false)
  r.deck.unshift(take('boom'))
  const before=show(0),other=show(1)
  act(0,'draw')
  assert.deepEqual(heard(before,show(0)),['blast'])
  assert.deepEqual(heard(other,show(1)),['blast','victory'])
 }
})

test('All recorded sounds are reachable without using private cards or placement values',async t=>{
 const {soundChange}=await tsImport('../app/effects.tsx',import.meta.url)
 const {clips}=await import('../app/sounds.ts')
 globalThis.document={hidden:false}
 t.after(()=>{delete globalThis.document})
 const reached=new Set()
 function check(expected,cue,changes={},before={}){
  const heard=[]
  const v={...table,cues:cue?[{seq:1,from:'a',to:'discard',kind:'play',...cue}]:[],...changes}
  soundChange({effect(){},chime:(_,fast,c)=>heard.push(...c?.sounds??[])},{...table,...before},v)
  assert(heard.includes(expected),expected+' in '+heard)
  for(const key of heard)reached.add(key)
 }
 for(const [k,name] of Object.entries({attack:'attack',reverse:'reverse',skip:'skip',see5:'see',alterNow:'alter',flip4:'flip',
  hipBat:'bat',archaeology:'dig',bark:'bark',mark:'play'}))check(name,{k})
 check('draw',{kind:'move',from:'pile',to:'a'})
 check('snatch',{kind:'move',to:'b'})
 check('shuffle',{kind:'shuffle'})
 check('fuse',null,{prompt:{kind:'danger',cards:['boom']}})
 check('defuse',{kind:'save',k:'defuse'})
 check('zombie',{kind:'save',k:'clone'},{},{top:'zombie'})
 check('blast',{kind:'out',k:'boom'})
 check('implode',{kind:'out',k:'up'})
 check('revive',{kind:'revive',to:'b'})
 check('nope',{kind:'nope'})
 check('counter',{kind:'nope'},{pending:{n:2}})
 check('boost',{k:'attack'},{pending:{cards:['plusPlus','attack'],n:0}})
 check('pair',{k:'bark',to:'b'})
 check('god',{k:'god',from:'discard',to:'a'})
 check('devil',null,{prompt:{kind:'danger',cards:['devil']}})
 check('twins',{k:'twins'},{teams:[{id:'a',members:['a','b']}]})
 check('turn',null,{active:'me',turn:7})
 check('victory',null,{phase:'end',winner:'me'})
 assert.deepEqual([...reached].sort(),Object.keys(clips).sort())
})

test('Recovery diagnostics contain counts and decision type without identifying players or revealing cards',async()=>{
 const {debugState}=await tsImport('../app/recovery.tsx',import.meta.url)
 const state=JSON.parse(debugState({...table,version:7,step:4,code:'private',playerId:'secret',
  hand:[{id:'secret',k:'defuse'}],prompt:{kind:'order',cards:['boom']}}))
 assert.equal(state.version,7)
 assert.equal(state.decision,'order')
 assert.equal(state.players,3)
 assert.equal(state.pile,20)
 assert.doesNotMatch(JSON.stringify(state),/private|secret|Luna|Scout|fixture|defuse|boom/)
})

test('Host sees three speed steps, including both saved Fast tiers, while alive, out or awaiting revival',()=>{
 const alive={...human,dead:false}
 const guest={...alive,id:'guest',dog:7}
 for(const players of [[alive,...bots],[alive,guest,...bots],[human,guest,...bots],[human,...bots],[alive,guest]]){
  for(const [botTier,{name}] of botPaces.entries()){
   const html=board({players,active:players.at(-1).id,botTier})
   const level=[1,2,2,3][botTier]
   const control=html.split('class="botSpeed"')[1].split('</header>')[0]
   assert(control.includes(name+'<span class="speedCount"> '+level+' of 3'))
   assert.doesNotMatch(control,/ disabled/)
   assert(control.includes('aria-label="Decrease bot speed" aria-disabled="'+(level===1)+'"'))
   assert(control.includes('aria-label="Increase bot speed" aria-disabled="'+(level===3)+'"'))
   assert.equal(control.match(/data-level="true"/g).length,1)
   assert.equal(control.match(/scaleX\(/g).length,3)
   assert.equal(control.match(/scaleX\(1\)/g).length,level)
  }
 }
 const own=board({players:[alive,...bots],active:alive.id,revive:false})
 assert.match(own,/Draw &amp; end turn/)
 assert.match(own,/class="botSpeed"/)
 assert(!board({pausedAt:100}).includes('class="botSpeed"'))
 assert(!board({me:guest.id,players:[alive,guest,...bots]}).includes('class="botSpeed"'))
 const group={me:guest.id,players:[human,{...guest,dead:true},...bots]}
 assert.match(board(group),/aria-label="Increase bot speed"[^>]* disabled/)
 assert.doesNotMatch(board({...group,revive:false}),/aria-label="Increase bot speed"[^>]* disabled/)
 assert.match(board({...group,revive:false}),/class="botSpeed"/)
})
test('Saving hand order keeps only otherwise available Draw and speed controls visually active',()=>{
 function controls(change={},action='arrange'){
  const r={...table,active:'me',players:[{...human,dead:false},...bots],botTier:1,...change}
  const html=renderToStaticMarkup(createElement(Pending.Provider,{value:{action}},createElement(Board,{r,busy:true})))
  const buttons=html.match(/<button [^>]*(?:bot speed"|class="big draw )[^>]*>/g)
  assert.equal(buttons.length,3)
  for(const button of buttons)assert.match(button,/ disabled=""/)
  return buttons.map(b=>b.includes('data-order-lock="true"'))
 }
 assert.deepEqual(controls(),[true,true,true])
 assert.deepEqual(controls({botTier:0}),[false,true,true])
 assert.deepEqual(controls({botTier:3}),[true,false,true])
 assert.deepEqual(controls({active:'a'}),[true,true,false])
 assert.deepEqual(controls({waiting:true}),[true,true,false])
 assert.deepEqual(controls({},'draw'),[false,false,false])
})

test('Decision popups keep Close and leave saving to the room header',()=>{
 const players=[{...human,dead:false},...bots]
 const prompt={kind:'give',title:'Potluck',desc:'Choose one card.',options:[{v:'0',label:'Skip',card:'skip'},{v:'1',label:'Dig Deeper',card:'dig'}]}
 for(const host of ['me','a']){
  const html=board({players,host,prompt})
  assert.match(html,host==='me'?/aria-label="Save or leave room"/:/aria-label="Leave room"/)
  const dialog=html.match(/<dialog [^>]*aria-label="Potluck".*?<\/dialog>/s)?.[0]
  assert.ok(dialog)
  assert.match(dialog,/aria-modal="true"/)
  assert.match(dialog,/aria-label="Close"/)
  assert.match(dialog,/Dig Deeper/)
  assert.doesNotMatch(dialog,/Save &amp; exit/)
 }
})
test('Submitting one choice locks the whole list and highlights only the tapped row',()=>{
 const prompt={kind:'give',title:'Potluck',until:100,options:[{v:'0',label:'Skip',card:'skip'},{v:'1',label:'Dig Deeper',card:'dig'}]}
 const rows=(change={},window=100)=>{
  const r={...table,step:7,prompt:{...prompt,...change}}
  const value={action:'choose',step:7,v:'1',window}
  const html=renderToStaticMarkup(createElement(Pending.Provider,{value},createElement(Board,{r,busy:true})))
  return html.match(/<button [^>]*class="option [^>]*>/g)
 }
 const buttons=rows()
 assert.equal(buttons.length,2)
 for(const row of buttons)assert.match(row,/disabled=""/)
 assert.match(buttons[0],/aria-label="Skip".*data-choice-locked="true"/)
 assert.match(buttons[1],/aria-label="Dig Deeper".*aria-busy="true"/)
 assert.doesNotMatch(buttons[0],/aria-busy/)
 assert.doesNotMatch(buttons[1],/data-choice-locked/)
 for(const other of [rows({readOnly:true}),rows({select:1}),rows({},101)]){
  assert.doesNotMatch(other.join(''),/data-choice-locked|aria-busy/)
 }
})
test('The host can still respond to a Nope window at every speed',()=>{
 const until=Date.now()+10000
 const pending={who:'a',name:'Skip',cards:['skip'],n:0,until}
 const prompt={kind:'block',until,options:[{v:'nope',label:'Play a Nope',card:'nope'},{v:'pass',label:'Pass'}]}
 for(const botTier of botPaces.keys()){
  const html=board({players:[{...human,dead:false},...bots],botTier,pending,prompt,now:until-10000,receivedAt:Date.now()})
  assert.match(html,/class="botSpeed"/)
  assert.match(html,/Play a Nope/)
  assert.match(html,/>Pass</)
  assert.match(html,/class="timebar"/)
 }
})
test('Another Clairvoyance keeps the watch sheet open and only the current Nope controls active',()=>{
 const now=Date.now(),until=now+10000
 const pending={who:'a',name:'Clairvoyance NOW',cards:['watch'],n:0,until}
 const watch={kind:'watch',title:'Watch the placement?',desc:'Bean used a Zombie Defuse.',until,
  options:[{v:'watch',label:'Play Clairvoyance',card:'watch'},{v:'pass',label:'Pass'}]}
 const block={kind:'block',title:'Play a Nope?',desc:'Scout played Clairvoyance NOW.',until,
  options:[{v:'nope',label:'Nope',card:'nope'},{v:'pass',label:'Pass'}]}
 for(const prompt of [null,block]){
  const html=board({now,receivedAt:now,pausedWatch:watch,pending,prompt})
  assert.match(html,/class="declared".*Scout.*Clairvoyance NOW/)
  assert.equal(html.match(/<dialog /g)?.length,1)
  assert.match(html,/aria-label="Watch the placement\?"/)
  assert.match(html,/aria-label="Play Clairvoyance" disabled=""/)
  assert.match(html,/aria-label="Pass" disabled=""/)
  assert.equal(html.match(/class="reactionTray"/g)?.length??0,prompt?1:0)
  if(prompt)assert.match(html,/class="reactionTray".*>Nope<\/button>/)
 }
 assert.doesNotMatch(board({now,receivedAt:now,prompt:watch}),/aria-label="Play Clairvoyance" disabled/)
 assert.doesNotMatch(board({now,receivedAt:now,pending,prompt:null}),/Watch the placement/)
})
test('Reading game history keeps one Nope dock and the original auto-pass deadline',()=>{
 const now=Date.now(),until=now+10000
 const pending={who:'a',name:'Skip',cards:['skip'],n:0,until}
 const prompt={kind:'block',title:'Play a Nope?',until,passAt:now+4000,options:[{v:'nope',label:'Nope',card:'nope'},{v:'pass',label:'Pass'}]}
 const r={...table,history:['skip'],players:[{...human,dead:false},...bots],pending,prompt,now,receivedAt:now}
 const covered=render(Board,{r,covered:true,historyReaction:true})
 assert.doesNotMatch(covered,/class="reactionTray"|class="decision"|Resume Play a Nope/)
 const history=render(Modal,{title:'Game history',children:createElement(HistoryPanel,{r}),dock:createElement(ReactionTray,{r})})
 // The board dock must share the main scrollport, outside the turn banner.
 const live=board(r)
 assert.match(live,/<\/section><div class="reactionTray"/)
 for(const html of [live,history]){
  assert.equal(html.match(/class="reactionTray"/g)?.length,1)
  const dock=html.split('class="reactionTray"')[1]
  assert.match(dock,/0:04/)
  assert.match(dock,/cards\/nope\.webp.*>Nope</)
  assert.doesNotMatch(dock.split('data-cue="pass"')[1].split('</button>')[0],/<img/)
  assert.match(dock,/>Pass</)
 }
 assert.match(history,/class="historyScroll"/)
 const otherSheet=render(Board,{r,covered:true})
 assert.match(otherSheet,/class="decision"/)
 assert.doesNotMatch(otherSheet,/class="reactionTray"|Save &amp; exit for everyone/)
})
test('Three of a kind filters stale options by the active packs and rule switches',()=>{
 const options=Object.keys(cards).map((card,i)=>({card,label:label(card,true),v:String(i)}))
 const prompt={kind:'request',title:'Ask Scout',desc:'Choose a card.',options}
 const available=(packs,more={})=>board({packs,players:[{...human,dead:false},...bots],prompt,...more}).split('class="options ')[1]
 const base=available(['zombie'])
 assert.match(base,/aria-label="Nope"/)
 for(const [pack,keys] of Object.entries({bark:['bark','take','alterNow'],good:['god','heck','arm'],implode:['reverse','implode'],streak:['streak','mark']})){
  const enabled=available(['zombie',pack])
  for(const k of keys){
   const attr='aria-label="'+label(k,true)+'"'
   assert(!base.includes(attr))
   assert(enabled.includes(attr))
  }
 }
 const plain=available(packList,{revive:false})
 for(const k of ['feed','grave','haunt','curse','devil','tower'])assert(!plain.includes('aria-label="'+label(k,true)+'"'))
 assert(available(packList,{curse:true}).includes('aria-label="Curse of the Dog Butt"'))
})
test('All breed labels and sprite positions are unique',()=>{
 assert.equal(colors.length,pups.length)
 assert.equal(new Set(pups).size,12)
 const positions=pups.map((breed,dog)=>{
  const html=render(Avatar,{dog})
  assert(html.includes('aria-label="'+breed+'"'))
  return html.match(/background-position:([^"]+)/)[1]
 })
 assert.equal(new Set(positions).size,12)
})
test('Deck breakdown shows pre-deal totals, eight-card hands and Tower reserve',()=>{
 const totals=[45,63,85,103,123,143,163,183,203]
 totals.forEach((total,i)=>{
  const n=i+2
  const html=render(DeckList,{r:{...table,phase:'lobby',players:Array(n),curse:true}})
  assert(html.includes(n+' players · '+total+' cards · '+(total-8*n-(n>=4?6:0))+' in the draw pile'))
 })
})

test('Quick game changes the setup total and draw pile for everyone without changing the card list',()=>{
 const players=Array.from({length:10},(_,i)=>i?{...bots[0],id:String(i),dog:i}:human)
 for(const me of ['me','1']){
  const lobby={...table,me,phase:'lobby',players,curse:true,extraPuppies:{enabled:true,excluded:[]}}
  for(const quick of [false,true,false]){
   const r={...lobby,quick},size=quick?'173–193':'211',pile=quick?'87–107':'125'
   const html=render(Lobby,{r})
   const total=html.split('<span aria-live="polite"><span class="counter">')[1]
   assert(total.startsWith('<span><i aria-hidden="true"></i>'+size+'</span></span> cards</span>'))
   assert(html.includes('Deck · '+size+' cards (+8'+(quick?' before cut':'')+')'))
   const guide=render(DeckList,{r})
   assert(guide.includes('10 players · '+size+' cards · '+pile+' in the draw pile'))
   assert(guide.includes('Twins<b>×3</b>'))
  }
 }
 const base={...table,phase:'lobby',quick:true,packs:['zombie']}
 assert(render(Lobby,{r:base}).includes('>34</span></span> cards</span>'))
 assert(render(DeckList,{r:base}).includes('3 players · 34 cards · 10 in the draw pile'))
 const two={...base,players:[human],extraPuppies:{enabled:true,excluded:[]}}
 assert(render(DeckList,{r:two}).includes('2 players · 27–31 cards · 11–15 in the draw pile'))
})

test('Host setup previews match the actual deal settings and preserve excluded, ineligible Twins',()=>{
 const game=createRoom('ABCDEFG','host',{name:'Host',dog:0},100)
 apply(game,'host',{action:'bot'},101)
 game.extraPuppies={enabled:false,excluded:['twins']}
 const original=view(game,'host',101),snapshot=structuredClone(original)
 const pending=[]
 for(const c of [{action:'pack',pack:'bark',checked:false},{action:'quick',checked:true},
  {action:'revive',checked:false},{action:'extraPuppies',v:'on',checked:true},
  {action:'extraPuppies',target:'all',v:'off'},{action:'extraPuppies',target:'all',v:'on'},
  {action:'extraPuppies',target:'flip4',v:'off',checked:false}]){
  pending.push(c)
  const shown=previewSetup(original,pending)
  const command={...c,step:game.step}
  delete command.checked
  apply(game,'host',command,102+pending.length)
  const confirmed=view(game,'host',102+pending.length)
  assert.deepEqual(presetFor(shown),presetFor(confirmed))
  assert.deepEqual(deckPreview(shown),deckPreview(confirmed))
  assert.deepEqual(deckPreview(previewSetup(confirmed,[c])),deckPreview(confirmed))
  assert(shown.extraPuppies.excluded.includes('twins'))
  assert.deepEqual(original,snapshot)
 }
 for(const r of [{...original,me:'guest'},{...original,spectator:true},{...original,phase:'play'}])
  assert.equal(previewSetup(r,pending),r)
})

test('Timer and first-player changes coalesce during a save and skip a departed player',async()=>{
 for(const leave of [false,true]){
  const game=createRoom('ABCDEFG','host',{name:'Host',dog:0},100)
  apply(game,'guest',{action:'join',name:'Visitor',dog:1},101)
  const room=()=>view(game,'host',110)
  const guest=game.players[1].id
  const first=Promise.withResolvers(),sent=[]
  let drafts
  const queue=switchQueue(next=>{drafts=next})
  const change=c=>queue.add(c,room,async command=>{
   assert.equal(command.step,game.step)
   sent.push(command)
   if(sent.length===1)await first.promise
   apply(game,'host',command,102+sent.length)
   return true
  })
  const run=change({action:'reaction',v:'6'})
  for(const v of ['120','15'])await change({action:'reaction',v})
  for(const target of [guest,game.host,guest])await change({action:'first',target})
  assert.equal(sent.length,1)
  assert.equal(previewSetup(room(),drafts).reaction,15)
  assert.equal(previewSetup(room(),drafts).first,guest)
  if(leave)apply(game,'guest',{action:'leave'},102)
  first.resolve()
  await run
  assert.deepEqual(sent.map(c=>c.v??c.target),leave?['6','15']:['6','15',guest])
  assert.equal(room().first,leave?game.host:guest)
  assert.equal(room().reaction,15)
  assert.deepEqual(drafts,[])
 }
})

test('Applying a saved setup previews one atomic change and rolls back on rejection',async()=>{
 for(const ok of [true,false]){
  const game=createRoom('ABCDEFG','host',{name:'Host',dog:0},100)
  const room=()=>view(game,'host',110),original=room()
  const preset={...presetFor(original),quick:true,revive:false,reaction:6,packs:['zombie']}
  const gate=Promise.withResolvers()
  let drafts
  const queue=switchQueue(next=>{drafts=next})
  const run=queue.add({action:'preset',preset},room,async command=>{
   if(await gate.promise)apply(game,'host',command,105)
   return ok
  })
  await queue.add({action:'quick',checked:false},room,assert.fail)
  const shown=previewSetup(room(),drafts)
  assert.deepEqual(presetFor(shown),preset)
  assert.equal(shown.first,original.first)
  assert.notEqual(deckPreview(shown).size,deckPreview(original).size)
  gate.resolve(ok)
  assert.equal(await run,ok)
  assert.deepEqual(drafts,[])
  assert.deepEqual(presetFor(room()),ok?preset:presetFor(original))
 }
})

test('Multiple placements stay readable together at every speed without replaying expired log entries',()=>{
 const placement={slot:3,total:16,watch:true}
 const log=[{seq:4,key:'boom',placement,revealUntil:4000},
   {seq:3,key:'up',placement:{...placement,slot:1,total:15},revealUntil:3900},
   {seq:2,key:'up',text:'Public summary',revealUntil:3900},
   {seq:1,key:'bark',text:'Old result',revealUntil:999}]
 for(const botTier of botPaces.keys()){
   const html=render(Reveals,{r:{...table,botTier,log,now:1000}})
   assert.match(html,/Clairvoyance NOW/)
   assert.match(html,/#3 of 16 from the top/)
   assert.match(html,/#1 of 15 from the top/)
   assert.doesNotMatch(html,/Public summary|Old result/)
 }
})

test('Manual order keeps unique card identities and printed badges on repeated cards',()=>{
 const hand=[{id:'first',k:'now'},{id:'second',k:'now'},{id:'third',k:'attack'}]
 const html=board({botTier:3,hand,legal:[true,true,false],layout:['second','third','first']})
 assert.deepEqual([...html.matchAll(/data-card-id="([^"]+)"/g)].map(m=>m[1]),['second','third','first'])
 assert.equal(html.match(/class="valueBadge/g)?.length,3)
 assert.match(html,/data-reorder/)
 assert.match(html,/Alt\+ArrowLeft/)
})

test('Cursed hands cannot reorder and a pending decision disables blind play and drawing',()=>{
 const players=[{...human,dead:false,cursed:true,count:3},...bots]
 const input={players,active:'me',step:7}
 const html=board(input)
 assert.match(html,/Draw &amp; end turn/)
 assert.match(html,/Play blind card/)
 assert.match(html,/Optional. You can draw instead/)
 assert.doesNotMatch(html,/data-reorder|data-card-id|Sort hand|Drag to reorder/)
 const until=Date.now()+5000
 const pending={name:'Clone as Attack',who:'a',cards:['clone'],until,n:0}
 for(const kind of ['block','give']){
  const prompt={kind,title:kind==='give'?'Potluck':'Nope?',desc:'Respond',options:[{v:'blind',label:'Random'}],until}
  const next=board({...input,prompt,waiting:'Waiting',pending:kind==='block'?pending:undefined,receivedAt:Date.now(),now:Date.now()})
  assert.match(next,/class="big plain" disabled=""/)
  assert.match(next,/class="big draw plain" disabled=""/)
  assert.equal(next.match(/>Random</g)?.length,1)
 }
})
test('Player pickers stack the public status below a single player name',()=>{
 const name='WWWlongnameWWWWW'
 const players=[{...human,dead:false},{...bots[0],dead:true,name,outTurn:3},bots[1]]
 const prompt={kind:'revive',title:'Revive a pup',desc:'Choose one',options:[{v:'a',dog:1,label:name}]}
 const html=board({players,prompt,active:'me'})
 assert.match(html,/class="options targets"/)
 assert.match(html,/WWWlongnameWWWWW<\/strong><small>Out for 3 turns<\/small>/)
 const target=board({players,prompt:{...prompt,kind:'target',options:[{v:'b',dog:11,label:'Bean'}]},active:'me'})
 assert.match(target,/Bean<\/strong><small>6 cards<\/small>/)
})
test('Turn context follows direction, skips eliminated seats and includes current attack debt',()=>{
 const players=[{...human,dead:false},bots[0],{...bots[1],dead:true},{...bots[1],id:'c',name:'Rex'}]
 for(const [direction,name] of [[1,'Scout'],[-1,'Rex']]){
  for(const kind of ['peek','order','steal','give','watch']){
   const prompt={kind,title:'Choose',desc:'Test',options:[],cards:['attack','skip','now']}
   const html=board({players,active:'me',direction,attacked:true,debt:4,prompt})
   assert(html.includes('aria-label="'+(direction===1?'Clockwise':'Counterclockwise')+'"'))
   const strip=html.split('class="turnStrip"')[1].split('</div>')[0]
   assert(strip.includes('Now <strong>You</strong>'))
   assert(strip.includes('Next <strong>'+name+'</strong>'))
   assert(!strip.includes('Then'))
   assert(strip.includes('4 turns left, including this one'))
  }
 }
})
test('The turn strip follows team positions after the active teammate changes',()=>{
 const players=[{...human,dead:false},...bots,{...human,dead:false,id:'c',name:'Rex'}]
 const prompt={kind:'peek',title:'Look',desc:'Test',options:[],cards:['attack','skip','now']}
 for(const [direction,next] of [[1,'Scout'],[-1,'Bean']]){
  const html=board({players,active:'c',turnSeats:[3,1,2],direction,prompt})
  const strip=html.split('class="turnStrip"')[1].split('</div>')[0]
  assert(strip.includes('Now <strong>Rex</strong>'))
  assert(strip.includes('Next <strong>'+next+'</strong>'))
 }
})
test('Both private steal notices keep the manual close and an entry in history',()=>{
 for(const kind of ['two','three']){
  const steals=[{seq:2,turn:4,kind,by:'a',from:'me',card:'dog4',result:'taken'}]
  const notice=board({steals})
  assert.match(notice,/Dismiss private card notice/)
  assert.match(notice,/View private card history/)
  assert.match(notice,/Scout took your/)
  const history=render(HistoryPanel,{r:{...table,steals,history:[]}})
  assert.match(history,/Scout took your/)
  assert.doesNotMatch(history,/Dismiss private card notice/)
 }
})
test('History shows newest server event IDs first even for identical text and a rolling log',()=>{
 const log=[31,29,28].map(seq=>({seq,text:'Same move'}))
 for(const list of [log,[{seq:35,text:'Same move'},...log.slice(0,2)]]){
  const html=render(HistoryPanel,{r:{...table,history:[],log:list}})
  assert.deepEqual([...html.matchAll(/data-event-id="(\d+)"/g)].map(m=>+m[1]),list.map(l=>l.seq))
  assert(!html.includes('Jump to latest'))
 }
})
test('Ultra coalesces public notices and preserves independent private placements',()=>{
 const log=[{seq:9,text:'Newest event',revealUntil:1500},{seq:8,text:'Older event',revealUntil:1450},
  {seq:7,key:'boom',revealUntil:1400,placement:{slot:4,total:9,watch:true}}]
 const html=render(Reveals,{r:{...table,botTier:3,log,now:1100}})
 assert(html.includes('Newest event')&&html.includes('#4 of 9'))
 assert(!html.includes('Older event'))
})

test('Only Home offers Settings with independent sound and motion switches and the saved volume',async()=>{
 const {SettingsPanel}=await tsImport('../app/preferences.tsx',import.meta.url)
 const {options}=await import('../game/preferences.ts')
 const home=render(Header,{room:null,sound:true})
 assert.match(home,/My stats.*Mute sounds.*aria-label="Settings"/s)
 for(const phase of ['lobby','play','end'])assert.doesNotMatch(render(Header,{room:{...table,phase}}),/aria-label="Settings"/)
 assert.equal(options().motion,true)
 for(const custom of [true,false]){
  const motion=!custom
  const panel=render(SettingsPanel,{custom,motion,animations:{cards:true,ui:true},volume:.65,muted:!custom})
  assert.match(panel,/id="volume"[^>]*step="5"[^>]*value="65"/)
  assert.equal(panel.includes('65% (muted)'),!custom)
  assert(panel.includes('aria-label="Sound volume" aria-valuetext="65 percent'+(custom?'':', muted')+'"'))
  for(const [name,on] of [['Visual Effects',motion],['Custom sounds',custom]]){
   const tag=panel.split('aria-label="'+name+'"')[1].split('>')[0]
   assert(tag.includes('aria-checked="'+on+'"'))
  }
 }
})

test('Home keeps both animation choices in order and disables only the children with the master',async()=>{
 const {SettingsPanel}=await tsImport('../app/preferences.tsx',import.meta.url)
 for(const motion of [false,true])for(const cards of [false,true])for(const ui of [false,true]){
  const html=render(SettingsPanel,{motion,animations:{cards,ui},custom:true,volume:1})
  const buttons=html.match(/<button[^>]+>/g)
  for(const [index,name,checked] of [[0,'Visual Effects',motion],[1,'Card Animation',cards],[2,'UI Animation',ui],[3,'Custom sounds',true]]){
   const button=buttons[index]
   assert(button.includes('role="switch"')&&button.includes('aria-label="'+name+'"'))
   const disabled=!motion&&(index===1||index===2)
   assert.equal(button.includes('disabled='),disabled)
   assert(button.includes('aria-checked="'+(checked&&!disabled)+'"'))
  }
 }
})

test('Turning off card movement omits flights but keeps the public discard and hidden deck',()=>{
 const r={...table,top:'zombie',cues:[{seq:1,from:'pile',to:'me'}]}
 for(const cardMotion of [false,true])for(const uiMotion of [false,true]){
  const html=render(Board,{r,cardMotion,uiMotion})
  assert.equal(html.includes('class="flights"'),cardMotion)
  assert.equal(html.includes('class="arrive"'),cardMotion)
  assert(html.includes('cards/zombie.webp')&&html.includes('backs/deck.webp'))
 }
})

test('Original sounds keep prompt priority, turns and fast bot cues without any recorded clips',async t=>{
 const {soundChange,cueSound}=await tsImport('../app/effects.tsx',import.meta.url)
 globalThis.document={hidden:false}
 t.after(()=>{delete globalThis.document})
 const cues=[]
 const audio={customSounds:false,effect:k=>cues.push(k),chime:(notes,fast=false,options)=>{
  assert.equal(options,undefined)
  cues.push({notes,fast})
 }}
 const draw={seq:1,kind:'move',from:'pile',to:'a'}
 const play={seq:2,kind:'play',from:'a',to:'discard',k:'attack'}
 const before={...table,cues:[]}
 const after={...before,cues:[draw],botTier:3}
 soundChange(audio,before,after)
 soundChange(audio,before,{...after,active:'me',turn:before.turn+1})
 soundChange(audio,before,{...after,prompt:{kind:'danger'}})
 soundChange(audio,before,{...after,cues:[play],prompt:{kind:'block'}})
 soundChange(audio,before,{...after,cues:[{...play,kind:'save'},play]})
 soundChange(audio,before,{...after,pausedAt:123})
 assert.deepEqual(cues,[
  {notes:cueSound(draw),fast:true},{notes:[...cueSound(draw),784],fast:false},
  {notes:[240,170,110],fast:false},'react',{notes:cueSound({kind:'save'}),fast:true}
 ])
})

test('Match preferences default to manual order, and disabled controls cover the active turn',async()=>{
 const {Preferences}=await tsImport('../app/preferences.tsx',import.meta.url)
 const {options}=await import('../game/preferences.ts')
 const html=render(Preferences,{initial:options(),busy:false})
 assert.doesNotMatch(html,/Sound volume|id="volume"/)
 assert.match(html,/type="checkbox"\/>Sort my hand automatically/)
 assert.match(html,/Auto-pass skips the prompt without playing anything/)
 assert.match(html,/Show card tips on tap\/hover/)
 const game=render(Board,{r:{...table,players:[{...human,dead:false},...bots],active:'me'},covered:true,busy:true})
 assert.match(game,/aria-label="Match preferences"/)
 assert.match(game,/aria-label="Increase bot speed"[^>]* disabled/)
 assert.match(game,/class="big draw gold" disabled/)
 assert.match(game,/data-spot="pile" disabled/)
})
test('Discard inspection identifies the live top and limits overlays to two notices',()=>{
 const log=[1,2,3,4].map(seq=>({seq,revealUntil:9999,text:'Card '+seq}))
 const r={...table,now:20,top:'clone',history:['clone','nope','see'],log}
 const html=render(HistoryPanel,{r,section:'discard'})
 assert.match(html,/Top now · Clone/)
 assert.equal(render(Reveals,{r}).match(/class="revealNotice"/g).length,2)
})

test('Expired private placements leave both notification slots available to later events',()=>{
 const log=[{seq:4,revealUntil:5000,text:'New reveal'}, {seq:3,revealUntil:4800,text:'Second reveal'},
  ...[2,1].map(seq=>({seq,placement:{slot:1,total:8,watch:true},key:'boom',revealUntil:200}))]
 const html=render(Reveals,{r:{...table,log,now:4000}})
 assert.match(html,/New reveal/)
 assert.match(html,/Second reveal/)
 assert.doesNotMatch(html,/Clairvoyance NOW/)
})

test('Only the host gets repeatable controls for bots, never for human seats',()=>{
 const guest={...bots[0],id:'guest',bot:false,name:'Visitor'}
 const r={...table,phase:'lobby',players:[human,guest,...bots]}
 const html=render(Lobby,{r})
 assert.equal(html.match(/data-bot-action="add"/g).length,1)
 assert.equal(html.match(/data-bot-action="remove"/g).length,2)
 assert.doesNotMatch(html,/aria-label="Remove Visitor"[^>]*data-bot-action/)
 assert.doesNotMatch(render(Lobby,{r:{...r,me:'guest'}}),/data-bot-action/)
 assert.match(render(Lobby,{r,busy:true,savingBots:true}),/data-bot-action="add" disabled/)
})

function botLobby(){
 const game=createRoom('ABCDEFG','host',{name:'Host',dog:0},100)
 let room=view(game,'host',100),changes=[]
 const queue=botQueue(edits=>{changes=edits})
 const calls=[],first=Promise.withResolvers()
 async function send(command){
  calls.push(command)
  if(calls.length===1&&!await first.promise)return false
  assert.equal(command.step,room.step)
  apply(game,'host',command,200+calls.length)
  room=view(game,'host',200+calls.length)
  return true
 }
 return {game,calls,first,queue,change:(id,seen)=>queue.change(id,()=>room,send,seen),
  confirmed:()=>room,shown:()=>previewBots(room,changes)}
}

test('Fast bot edits paint before the first reply, serialize by seat, and stop at capacity',async()=>{
 const {game,calls,change,confirmed,shown,first}=botLobby()
 const run=change()
 for(let i=0;i<12;i++)await change()
 assert.equal(calls.length,1)
 assert.equal(confirmed().players.length,1)
 const preview=shown().players
 assert.equal(preview.length,10)
 const identity=players=>players.map(p=>[p.name,p.dog])
 assert.equal(new Set(preview.map(p=>p.dog)).size,10)
 assert.equal(new Set(preview.map(p=>p.name)).size,10)
 first.resolve(true)
 await run
 assert.equal(calls.length,9)
 assert.deepEqual(identity(game.players),identity(preview))
 assert.equal(shown(),confirmed())
 assert(game.players.every(p=>!p.id.startsWith('draft-')))
})

test('A quick X cancels an unsent bot and removes an in-flight one by server ID after a human joins',async()=>{
 const {game,calls,change,shown,first}=botLobby()
 const run=change()
 await change()
 const [host,adding,waiting]=shown().players
 await change(host.id)
 await change(waiting.id)
 await change(adding.id)
 await change(adding.id)
 assert.deepEqual(shown().players,[host])
 apply(game,'guest',{action:'join',name:adding.name,dog:adding.dog},150)
 const visitor=game.players[1]
 first.resolve(true)
 await run
 assert.deepEqual(calls.map(c=>c.action),['bot','kick'])
 assert(![visitor.id,host.id,adding.id,waiting.id].includes(calls[1].target))
 assert.deepEqual(game.players.map(p=>p.id),[host.id,visitor.id])
 assert.equal(shown().players.length,2)
})

test('A draft X tapped after confirmation but before repaint removes only the acknowledged bot',async()=>{
 const {game,calls,first,change,shown,queue}=botLobby()
 const run=change()
 const draft=shown().players[1]
 // A guest can claim both visible identifiers before the add arrives.
 apply(game,'visitor',{action:'join',name:draft.name,dog:draft.dog},150)
 first.resolve(true)
 await run
 const [,visitor,bot]=shown().players
 assert.equal(visitor.name,draft.name)
 assert.notEqual(bot.name,draft.name)
 assert.notEqual(bot.id,draft.id)
 await change(draft.id)
 assert.deepEqual(calls.map(c=>[c.action,c.target]),[['bot',undefined],['kick',bot.id]])
 assert.deepEqual(shown().players.map(p=>p.id),[game.host,visitor.id])
 await change()
 await change(draft.id)
 assert.equal(calls.length,3)
 assert.equal(shown().players.length,3)
 assert.equal(queue.key(bot.id),bot.id)
})

test('A bot keeps its row across confirmation, but old X taps cannot cross a lease or cancellation',async()=>{
 const {first,change,shown,calls,queue}=botLobby()
 const run=change()
 const seen=shown(),draft=seen.players[1]
 first.resolve(true)
 await run
 const bot=shown().players[1]
 assert.equal(queue.key(bot.id),queue.key(draft.id))
 await change(draft.id,{...seen,leaseEpoch:12345})
 assert.equal(calls.length,1)
 queue.cancel()
 await change(draft.id)
 assert.equal(calls.length,1)
 assert.equal(queue.key(bot.id),bot.id)
})

test('The server accepts only free bot names and avatars from the preview',()=>{
 const game=createRoom('ABCDEFG','host',{name:'sCoUt',dog:0},100)
 apply(game,'host',{action:'bot',name:'Scout',dog:0},200)
 apply(game,'host',{action:'bot',name:'Unknown',dog:999},300)
 const [,one,two]=game.players
 assert.notEqual(one.name,'Scout')
 assert.notEqual(two.name,'Unknown')
 assert.equal(new Set(game.players.map(p=>p.name.toLowerCase())).size,3)
 assert.equal(new Set(game.players.map(p=>p.dog)).size,3)
 assert(game.players.every(p=>pups[p.dog]))
})

test('Bot previews roll back on failure, cancellation, or loss of the host lease',async()=>{
 for(const reason of ['rejected','cancel','host','leaseEpoch','round','code','phase','stale']){
  let room={...table,phase:'lobby',players:[human],step:1},edits=[],sent=0
  const queue=botQueue(next=>{edits=next})
  const first=Promise.withResolvers()
  const add=()=>queue.change(undefined,()=>room,()=>{sent++;return first.promise})
  const run=add()
  await add()
  assert.equal(edits.length,2)
  if(reason==='cancel')queue.cancel()
  room={...room,players:[human,bots[0]],step:reason==='stale'?1:2}
  if(!['rejected','cancel','stale'].includes(reason))room={...room,[reason]:reason==='phase'?'play':'changed'}
  first.resolve(reason!=='rejected')
  await run
  assert.equal(sent,1,reason)
  assert.deepEqual(edits,[],reason)
 }
})

test('A guest nickname stays literal in the roster and the host’s remove button',()=>{
 const guest={...bots[0],bot:false,name:'<b>"A"&B</b>'}
 const html=render(Lobby,{r:{...table,phase:'lobby',players:[human,guest]}})
 const escaped='&lt;b&gt;&quot;A&quot;&amp;B&lt;/b&gt;'
 assert(html.includes('<strong>'+escaped+'</strong>'))
 assert(html.includes('aria-label="Remove '+escaped+'"'))
 assert(!html.includes(guest.name))
})

test('Start stays locked while saving setup and only keeps its ready style with enough players',()=>{
 const lobby=(players,savingSetup)=>render(Lobby,{r:{...table,phase:'lobby',players,combos:false},busy:true,savingSetup})
 const start=html=>html.match(/<button class="big gold start"[^>]*>/)[0]
 const saving=lobby(table.players,true)
 assert.match(start(saving),/disabled/)
 assert.match(start(saving),/data-saving-setup/)
 assert.doesNotMatch(start(lobby([human],true)),/data-saving-setup/)
 assert.doesNotMatch(start(lobby(table.players,false)),/data-saving-setup/)
 assert.match(saving,/aria-label="Special combos" aria-checked="false"/)
})

test('Expansion and More settings switches share save, offline and non-host guards',()=>{
 for(const [busy,savingSetup,me] of [[false,false,'me'],[true,true,'me'],[true,false,'me'],[false,false,'a']]){
  const html=render(Lobby,{r:{...table,me,phase:'lobby',combos:true,quick:true,meter:true,curse:true,full:true},busy,savingSetup})
  const buttons=html.match(/<button [^>]*role="switch"[^>]*>/g)
  assert.equal(buttons.length,12)
  for(const name of ['Risk meter','Special combos','Quick game','Untimed turns','Curse of the Dog Butt','Extra Puppies']){
   assert(buttons.some(button=>button.includes('aria-label="'+name+'"')))
  }
  for(const button of buttons){
   assert.equal(button.includes('aria-checked="true"'),!button.includes('aria-label="Extra Puppies"'))
   assert.equal(button.includes('aria-disabled="true"'),busy||me!=='me')
   assert.equal(button.includes(' disabled'),!savingSetup&&(busy||me!=='me'))
  }
 }
})

test('Pup arrows and lobby card switches each select their own menu recording',async()=>{
 const {Landing}=await tsImport('../app/ui.tsx',import.meta.url)
 const {menuClips}=await import('../app/sounds.ts')
 const menu=html=>[...html.matchAll(/data-menu-sound="([^"]+)"/g)].map(m=>m[1])
 for(const [i] of pups.entries()){
  const entry=render(Landing,{saved:[],name0:'',dog0:i,initial:''})
  assert.deepEqual(menu(entry),[pups.at(i-1),pups[(i+1)%pups.length],'dice'])
 }
 const r={...table,phase:'lobby',extraPuppies:{enabled:true,excluded:[]}}
 const keys=menu(render(Lobby,{r}))
 assert.deepEqual(keys,['revive','implode','streak','good','bark','curse','extraPuppies','all',
  ...Object.keys(extraCards),'meter','combos','quick','untimed','full'])
 assert.deepEqual([...keys,...pups,'dice'].sort(),Object.keys(menuClips).sort())
 let end=0
 for(const [start,length] of Object.values(menuClips)){
  assert(start>=end&&length>0)
  end=start+length
 }
})
test('Extra Puppies blocks conflicting switches without lighting them up',()=>{
 const master={action:'extraPuppies',v:'off'},card={...master,target:'flip4'}
 const row=(command,pending)=>render(Switch,{name:'Test',hint:'Test',on:true,command,
  setup:{pending:[pending],saving:true,locked:false}})
 for(const [command,pending] of [[master,card],[card,master],[master,{...card,target:'all'}]]){
  const html=row(command,pending)
  assert.match(html,/aria-disabled="true"/)
  assert.match(html,/data-related="true"/)
  assert.doesNotMatch(html,/aria-busy/)
 }
 for(const command of [master,card])assert.match(row(command,command),/aria-busy="true"/)
 const sibling=row({...card,target:'hipBat'},card)
 assert.match(sibling,/aria-disabled="false"/)
 assert.doesNotMatch(sibling,/aria-busy|data-related/)
})

test('Extra Puppies includes all seven cards in the guide and enables Twins at three seats including bots',()=>{
 const lobby=(r,busy=false)=>render(Lobby,{r,busy,savingSetup:busy})
 const r={...table,phase:'lobby'}
 const off=lobby(r)
 assert(off.indexOf('Curse of the Dog Butt')<off.indexOf('Extra Puppies'))
 assert(off.indexOf('Extra Puppies')<off.indexOf('More settings'))
 assert.doesNotMatch(off,/extraList|Include All|Exclude All/)
 r.extraPuppies={enabled:true,excluded:[]}
 const on=lobby(r)
 assert(on.indexOf('Extra Puppies')<on.indexOf('Exclude All')&&on.indexOf('Exclude All')<on.indexOf('Reverse 2x'))
 assert.deepEqual([...on.matchAll(/--row:(\d+)/g)].map(m=>Number(m[1])),Object.keys(extraCards).map((_,i)=>i))
 assert.match(on,/7 of 7 selected/)
 assert.match(on,/aria-label="Twins" aria-checked="true" aria-disabled="false"[^>]*>.*?cards\/twins\.webp.*?<b>1 copy<\/b>/s)
 assert.doesNotMatch(on,/Preview only|Twins is a preview/)
 const live=Object.values(tableCounts(r,3)).reduce((sum,n)=>sum+n,0)
 assert(on.includes(live+' cards')&&on.includes('Deck · '+live+' cards (+7)'))
 const guide=render(DeckList,{r})
 assert.match(guide,/Boosts need at least four players/)
 for(const html of [on,guide])assert.match(html,/Keep at most one Defuse when you join\. Extras return to the pile at random\. Collect more later\./)
 const cover='setup/extra-puppies.webp'
 for(const html of [off,on]){
  assert.equal(html.split(cover).length,2)
  assert(html.split('aria-label="Extra Puppies"')[1].split('</button>')[0].includes(cover))
 }
 assert(!guide.includes(cover))
 assert(!board({}).includes(cover))
 for(const [id,card] of Object.entries(extraCards)){
  assert(on.includes('aria-label="'+card.name+'" aria-checked="true"'))
  assert(guide.includes('cards/'+id+'.webp'))
  assert(on.includes('cards/'+id+'.webp'))
 }
 for(const [me,busy] of [['a',false],['me',true]]){
  const preview=lobby({...r,me},busy).split('extraSetup')[1].split('</details>')[0]
  const buttons=preview.match(/<button [^>]*>/g)
  assert.equal(buttons.length,8)
  for(const button of buttons)assert.match(button,/aria-disabled="true"/)
 }
 const two=lobby({...r,players:r.players.slice(0,2),full:true})
 assert.match(two,/6 of 6 selected/)
 assert.match(two,/aria-label="Twins" aria-checked="false" aria-disabled="true"/)
 assert.match(two,/Needs 3\+ players/)
 r.extraPuppies.excluded=['twins']
 assert.match(lobby(r),/Include All/)
 assert(lobby(r).includes('Deck · '+(live-1)+' cards (+6)'))
 assert.doesNotMatch(render(DeckList,{r}),/cards\/twins\.webp/)
})

test('The lobby shows the net deck change while the guide keeps saved counts until the next deal',()=>{
 const players=Array.from({length:10},(_,i)=>i?{...bots[0],id:String(i),dog:i}:human)
 const r={...table,players,deckVersion:13,curse:true,extraPuppies:{enabled:true,excluded:[]}}
 for(const phase of ['play','end']){
  const saved=render(DeckList,{r:{...r,phase}})
  assert.match(saved,/10 players · 223 cards/)
  assert(saved.includes('Reverse (2×)<b>×4</b>')&&saved.includes('Attack (2×)<b>×8</b>'))
 }
 const lobby={...r,phase:'lobby'}
 const html=render(Lobby,{r:lobby})
 assert(html.includes('Deck · 211 cards (+8)'))
 assert.match(html,/aria-label="Reverse 2x"[^>]*>.*?<b>2 copies<\/b>/s)
 const guide=render(DeckList,{r:lobby})
 assert.match(guide,/10 players · 211 cards · 125 in the draw pile/)
 for(const [id,qty] of [['attack',5],['see',5],['reverse2',2],['flip4',2],['hipBat',2],['archaeology',2]]){
  assert(guide.includes(cards[id].name+'<b>×'+qty+'</b>'))
 }
 for(const id of ['reverse2','flip4']){
  const extraPuppies={enabled:true,excluded:Object.keys(extraCards).filter(k=>k!==id)}
  const single=n=>render(Lobby,{r:{...lobby,players:players.slice(0,n),extraPuppies}})
  assert(single(10).includes('Deck · 202 cards (-1)'))
  assert(single(6).includes('Deck · 123 cards (0)'))
 }
})

test('The guide and hand tips use the saved deck rules until the next lobby',()=>{
 const r={...table,deckVersion:12,players:Array(10),extraPuppies:{enabled:true,excluded:[]}}
 const saved=render(DeckList,{r})
 assert.match(saved,/cards\/plusPlus\.webp/)
 assert.doesNotMatch(saved,/cards\/twins\.webp|This deck supports up to|Stack up to two Plus Plus/)
 for(const room of [{...r,phase:'lobby'},{...r,deckVersion:13}]){
  const guide=render(DeckList,{r:room})
  assert.match(guide,/Twins<b>×3<\/b>/)
  assert.match(guide,/This deck supports up to 3 boosts/)
  assert.match(guide,/Choose 2 to 5 teammates including yourself/)
 }
 const hand=['plusPlus','god'].map(k=>({k,id:k}))
 const tips=deckVersion=>render(Board,{r:{...table,deckVersion,hand,legal:[false,false]},tips:true})
 for(const version of [undefined,12])assert.doesNotMatch(tips(version),/Stack up to two Plus Plus|add one boost/)
 assert.match(tips(13),/Stack up to two Plus Plus/)
 assert.match(tips(13),/add one boost/)
})

test('Help shows the room guide summary without rendering cards before expansion',()=>{
 const home=render(Help,{r:null})
 assert.doesNotMatch(home,/Cards in this room/)
 const art=html=>html.match(/(?:cards|backs)\/[\w-]+\.webp/g)??[]
 for(const phase of ['lobby','play','end']){
  const r={...table,phase,deckVersion:13,players:Array(10),extraPuppies:{enabled:true,excluded:[]}}
  const help=render(Help,{r})
  assert.match(help,/<summary>Cards in this room<\/summary>/)
  assert(!help.includes('class="decklist"'))
  assert.deepEqual(art(help),art(home))
 }
})
test('Help explains whose hand order applies when a team is involved in a steal',()=>{
 const teams=[{id:'pair',members:['me','a'],activeMember:'a',rotationIndex:1}]
 const shared=render(Help,{r:{...table,teams}})
 assert.match(shared,/Any teammate can move or sort cards/)
 assert.match(shared,/team’s shared order/)
 assert.doesNotMatch(shared,/My order/)
 const solo=render(Help,{r:{...table,teams,me:'b'}})
 assert.match(solo,/My order/)
 for(const html of [shared,solo])assert.match(html,/and their teammates/)
 assert.doesNotMatch(render(Help,{r:table}),/and their teammates/)
})

test('The Nope stamp follows accepted blocks and counter-blocks, including Clone',()=>{
 for(const n of [0,1,2,3,4]){
  const pending={who:'a',name:'Reverse',cards:['reverse'],n,until:123,last:n?'b':undefined}
  const html=board({pending,top:n===2?'clone':'nope'})
  assert.equal(html.includes('nopeStamp'),n>0)
  if(!n)continue
  const blocked=n%2===1
  assert(html.includes('data-blocked="'+blocked+'"'))
  assert(html.includes((blocked?'Blocked. ':'Back in play. ')+'Bean played '+(n===2?'Clone as ':'')+'Nope.'))
 }
})

test('Twins uses its own print in hand, selection, reactions, discard and history and the standard hidden back',()=>{
 const r={...table,active:'me',players:[{...human,dead:false,count:1},...bots],
  top:'twins',hand:[{k:'twins',id:'twin-card'}],legal:[true],history:['twins'],log:[{seq:1,key:'twins',text:'Played Twins.'}]}
 const front='cards/twins.webp'
 const html=board(r)
 assert(html.split('data-spot="discard"')[1].split('</button>')[0].includes(front))
 assert(html.split('data-card-id="twin-card"')[1].split('</button>')[0].includes(front))
 assert(html.split('data-spot="pile"')[1].split('</button>')[0].includes('backs/deck.webp'))
 const prompt={kind:'target',title:'Plus Plus + Twins',desc:'Choose your first teammate.',until:123,options:[],cards:['plusPlus','twins']}
 const selection=board({...r,prompt}).split('class="facepair"')[1].split('</div>')[0]
 assert(selection.includes(front)&&selection.includes('cards/plusPlus.webp'))
 const pending={who:'me',name:'Twins',cards:['twins'],n:0,until:123}
 assert(board({...r,pending}).split('class="playedCards"')[1].split('</div>')[0].includes(front))
 assert.match(board({...r,pending:{...pending,cards:['plusPlus','twins'],target:'a',secondTarget:'b'}}),/You → Scout \+ Bean/)
 const history=render(HistoryPanel,{r})
 assert(history.split('class="historyRow"')[1].split('</p>')[0].includes(front))
 assert(history.split('data-event-id="1"')[1].includes(front))
})
test('Four-card stack previews show both copies, God Dog and Twins, then all declared teammates',()=>{
 const players=[{...human,dead:false},...bots,{...bots[0],id:'c',name:'Mo'},{...bots[1],id:'d',name:'Rex'}]
 const r={...table,active:'me',players}
 const cards=['plusPlus','plusPlus','god','twins']
 const prompt={kind:'target',title:'Twins',desc:'Choose your next teammate.',until:123,options:[],cards}
 const selection=board({...r,prompt}).split('class="facepair"')[1].split('</div>')[0]
 assert.equal(selection.split('cards/plusPlus.webp').length-1,2)
 assert(selection.includes('cards/god.webp')&&selection.includes('cards/twins.webp'))
 const pending={who:'me',name:'Twins',cards,n:0,until:123,target:'a',secondTarget:'b',targets:['a','b','c','d']}
 assert.match(board({...r,pending}),/You → Scout \+ Bean \+ Mo \+ Rex/)
 assert.match(render(Spectator,{r:{...r,me:'',pending}}),/Luna → Scout \+ Bean \+ Mo \+ Rex/)
 const give={...prompt,kind:'give',title:'Favor',desc:'Give four cards.',select:4,options:[{label:'Skip',v:'skip',quantity:4}]}
 assert.match(board({...r,prompt:give}),/Give 0 \/ 4/)
})
test('Dead hand brightness follows legal plays, queue constraints and reaction choices',()=>{
 const hand=['skip','nope','watch','feed','alterNow','now','clone','dog4'].map(k=>({k,id:k}))
 const legal=hand.map(c=>['feed','now'].includes(c.k))
 const bright=props=>Array.from(board({hand,legal,...props}).matchAll(/data-card-id="(\w+)" data-available="true"/g),m=>m[1]).sort()
 assert.deepEqual(bright({}),['feed','nope','now'])
 const waiting={waiting:'Waiting',legal:hand.map(()=>false)}
 assert.deepEqual(bright({...waiting,pile:0}),['feed','nope','now'])
 assert.deepEqual(bright({...waiting,queuedShuffle:'now'}),['nope'])
 const prompt={kind:'watch',title:'Watch?',until:Date.now()+10000,options:[{card:'watch',v:'watch',label:'Play Clairvoyance'}]}
 assert.deepEqual(bright({...waiting,prompt}),['alterNow','feed','nope','now','watch'])
 assert.doesNotMatch(board({hand,legal,players:[{...human,dead:false},...bots]}),/data-available=/)
})
test('Attack history shows one completed turn and two owed without a negative count',()=>{
 const r={...table,history:['personal'],attacked:true,debt:2,chain:[{by:'a',to:'a',k:'personal',added:3,remaining:2}]}
 const html=render(HistoryPanel,{r})
 assert.match(html,/Turns completed <b>1<\/b>/)
 assert.match(html,/Turns left<\/strong><b>2<\/b>/)
 assert.match(board(r),/<b>1 completed<\/b>/)
})

test('Invite QR encodes the canonical room URL without private query or seat data',async t=>{
 const {Share}=await tsImport('../app/ui.tsx',import.meta.url)
 const origin='https://invite.test'
 globalThis.location={origin,href:origin+'/?token=private#nickname=secret'}
 t.after(()=>{delete globalThis.location})
 const r={code:'ABC2345',resumeToken:'private'}
 const {renderToReadableStream}=await import('react-dom/server')
 const stream=await renderToReadableStream(createElement(Share,{r,expanded:true}))
 await stream.allReady
 const html=await new Response(stream).text()
 assert.match(html,/Scan to join room ABC2345/)
 assert.doesNotMatch(html,/private|secret/)
 assert.doesNotMatch(render(Share,{r}),/Scan to join room/)
 const {QRCodeSVG}=await import('qrcode.react')
 assert(html.includes(render(QRCodeSVG,{title:'Scan to join room ABC2345',value:origin+'/?room=ABC2345',marginSize:4,level:'M',size:205})))
})

test('Round awards credit all tied leaders by visible seat name',()=>{
 const html=render(Winner,{r:{...table,phase:'end',awards:[{kind:'nopes',ids:['me','a'],score:3}]}})
 assert.match(html,/Professional Hater.*Nopes played · 3.*Luna \+ Scout/s)
})

test('Submission feedback follows only the chosen action, option and physical NOW card',()=>{
 const button=props=>createElement(ActionButton,{disabled:true,...props},'Ready')
 const controls=[
  button({action:'draw',pendingLabel:'Drawing…'}),
  button({action:'choose',choice:'pass'}),
  button({action:'choose',choice:'nope'}),
  button({action:'shuffleNow',cardId:'a'}),
  button({action:'shuffleNow',cardId:'b'}),
 ]
 const active=value=>[...renderToStaticMarkup(createElement(Pending.Provider,{value},...controls))
  .matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].flatMap(([html,attrs,copy],i)=>{
   assert.doesNotMatch(html,/cardId|choice=|action=|slots=/)
   return attrs.includes('aria-busy="true"')?[[i,copy]]:[]
  })
 assert.deepEqual(active(null),[])
 assert.deepEqual(active({action:'draw'}),[[0,'Drawing…']])
 assert.deepEqual(active({action:'choose',v:'nope'}),[[2,'Ready']])
 assert.deepEqual(active({action:'shuffleNow',cardId:'a'}),[[3,'Ready']])
 assert.deepEqual(active({action:'play',slots:[1]}),[])
})

test('The Home-only info button is between sound and settings and lists all five topics without a destructive default',async()=>{
 const {About}=await tsImport('../app/about.tsx',import.meta.url)
 for(const sound of [true,false]){
  const home=render(Header,{room:null,sound})
  assert.match(home,/My stats.*(?:Mute|Enable) sounds.*aria-label="About &amp; Legal".*aria-label="Settings"/s)
 }
 for(const phase of ['lobby','play','end'])assert(!render(Header,{room:{...table,phase}}).includes('About &amp; Legal'))
 const about=render(About,{close:()=>{},erase:()=>assert.fail()})
 const labels=[...about.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(m=>m[1])
 assert.deepEqual(labels,['Close','Privacy Policy','Terms of Use','Copyright &amp; Credits','Delete My Data','Accessibility'])
 assert(!about.includes('Delete permanently'))
})

test('Lobby movement starts at the displayed position and drops stale motion on scroll or reduced motion',async t=>{
 const {MovingRows}=await tsImport('../app/row-motion.tsx',import.meta.url)
 const window=new EventTarget(),document=new EventTarget()
 let reduced=false
 const restore={window:globalThis.window,document:globalThis.document,matchMedia:globalThis.matchMedia}
 t.after(()=>Object.assign(globalThis,restore))
 Object.assign(globalThis,{window,document,matchMedia:()=>({matches:reduced})})
 const rect=top=>({top,left:0,width:300,height:44,bottom:top+44})
 const motions=[]
 const row=top=>({top,getBoundingClientRect(){return rect(this.top)},animate(frames){
  const animation={frames,cancel(){this.cancelled=true}}
  motions.push(animation)
  return animation
 }})
 const a=row(0),b=row(44),c=row(0)
 let rows=[a,b]
 const scope={current:{getBoundingClientRect:()=>({...rect(0),bottom:300}),animate(){},closest:()=>null,querySelectorAll:()=>rows}}
 const list=new MovingRows({scope,selector:'.playerline',sequence:'cb'})
 const previous={sequence:'ab'}
 const before=list.getSnapshotBeforeUpdate(previous)
 b.top=0
 rows=[b,c]
 list.componentDidUpdate(previous,null,before)
 assert.equal(motions[0].frames[0].translate,'0px 44px')
 assert.equal(motions.length,2)
 assert.equal(list.getSnapshotBeforeUpdate(list.props),null)
 window.dispatchEvent(new Event('scroll'))
 assert(motions.every(a=>a.cancelled))
 reduced=true
 assert.equal(list.getSnapshotBeforeUpdate(previous),null)
 list.componentWillUnmount()
})

test('Finished history renders the opening event and offers a shortcut to it',()=>{
 const log=Array.from({length:120},(_,i)=>({seq:120-i,text:i===119?'Luna goes first.':'Move '+i}))
 const html=render(HistoryPanel,{r:{...table,phase:'end',history:[],log}})
 assert.match(html,/Round history · newest first/)
 assert.match(html,/Jump to start/)
 assert.match(html,/Luna goes first/)
 assert.equal(html.match(/data-event-id=/g).length,120)
})
