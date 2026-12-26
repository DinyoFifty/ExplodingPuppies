import {test} from 'node:test'
import assert from 'node:assert/strict'
import {GameAudio} from '../app/audio.ts'
import {diagnostics,RoomSocket,validView} from '../app/transport.ts'
import {bindDialogFocus,containDialogScroll,depthThumb,sliderEvents,guardClicks,showPress,stopRepeat} from '../app/input.ts'
import {switchQueue,pendingToggle} from '../app/setup.ts'
import {bindHomeKeyboard,bindDeleteKeyboard,bindEditor,keyboardFrame} from '../app/home-keyboard.ts'
import {bindPlayerScroll,revealHandPrompt,preserveRoomScroll,revealExtraCards,watchExtraInput} from '../app/room-scroll.ts'

function env(){
 globalThis.document=Object.assign(new EventTarget(),{hidden:false})
 globalThis.window=new EventTarget()
 return async type=>{window.dispatchEvent(new Event(type));await Promise.resolve()}
}
test('A tap can focus the Delete field before the dialog recovers lost focus',async()=>{
 env()
 let frame,active=true
 const field={},box={focus(){document.activeElement=box}}
 const root=Object.assign(new EventTarget(),{firstElementChild:box,contains:el=>el===field||el===box})
 window.requestAnimationFrame=fn=>{frame=fn;return 1}
 window.cancelAnimationFrame=()=>{frame=undefined}
 const release=bindDialogFocus(root,()=>active)
 function blur(){
  document.activeElement=null
  root.dispatchEvent(new Event('focusout'))
 }
 blur()
 await Promise.resolve()
 assert.equal(document.activeElement,null)
 document.activeElement=field
 frame()
 assert.equal(document.activeElement,field)
 blur()
 frame()
 assert.equal(document.activeElement,box)
 blur()
 active=false
 frame()
 assert.equal(document.activeElement,null)
 blur()
 release()
 assert.equal(frame,undefined)
})

test('Pressing away from the thumb selects immediately and tracks one pointer until release',()=>{
 let capture
 const positions=[]
 const slider={min:'0',max:'50',valueAsNumber:0,disabled:false,
  getBoundingClientRect:()=>({left:50,width:200+depthThumb}),
  setPointerCapture:id=>{capture=id},hasPointerCapture:id=>capture===id,
  focus:()=>assert.fail('Touch must not force keyboard focus')}
 const events=sliderEvents(pos=>{positions.push(pos);slider.valueAsNumber=pos},depthThumb)
 function press(type,x,overrides={}){
  const drag=type==='pointerdown'?events.onPointerDown:events.onPointerMove
  drag({currentTarget:slider,pointerType:'touch',type,clientX:50+depthThumb/2+x,pointerId:1,isPrimary:true,
   button:0,preventDefault(){},...overrides})
 }
 press('pointermove',100)
 press('pointerdown',180,{button:2})
 assert.equal(capture,undefined)
 press('pointerdown',180)
 assert.deepEqual(positions,[45])
 press('pointermove',181)
 press('pointermove',40,{pointerId:2,isPrimary:false})
 press('pointermove',101)
 press('pointermove',-100)
 press('pointermove',350)
 capture=undefined
 press('pointermove',80)
 slider.disabled=true
 press('pointerdown',60)
 assert.deepEqual(positions,[45,25,0,50])
 assert.equal(capture,undefined)
})

test('Volume snaps to 5% steps and keeps native keyboard changes',()=>{
 const values=[]
 const events=sliderEvents(value=>values.push(value),24)
 const slider={min:'0',max:'100',step:'5',valueAsNumber:85,
  getBoundingClientRect:()=>({left:0,width:224}),
  setPointerCapture(){},hasPointerCapture:()=>true,
  focus:()=>assert.fail('Touch must not force keyboard focus')}
 const e={currentTarget:slider,pointerType:'touch',pointerId:1,isPrimary:true,button:0,preventDefault(){}}
 events.onPointerDown({...e,type:'pointerdown',clientX:64})
 events.onPointerMove({...e,type:'pointermove',clientX:139})
 events.onPointerMove({...e,type:'pointermove',clientX:229})
 slider.valueAsNumber=95
 events.onChange({currentTarget:slider})
 assert.deepEqual(values,[25,65,100,95])
})

test('Touch drags stay with an enabled placement slider even across the backdrop',t=>{
 env()
 const root={}
 globalThis.HTMLInputElement=class {}
 t.after(()=>{delete globalThis.HTMLInputElement})
 document.elementFromPoint=()=>root
 const slider=Object.assign(new HTMLInputElement(),{type:'range',disabled:false})
 function canceled(target){
  let blocked=false
  containDialogScroll({currentTarget:root,target,cancelable:true,touches:[{clientX:10,clientY:20}],
   preventDefault(){blocked=true}})
  return blocked
 }
 assert.equal(canceled(slider),false)
 slider.disabled=true
 assert.equal(canceled(slider),true)
 assert.equal(canceled(root),true)
})
test('Home reserves keyboard space without following Safari pan or scrolling the form',async()=>{
 const fire=env()
 const viewport=Object.assign(new EventTarget(),{height:635,offsetTop:0,scale:1})
 let focused=false,frame
 Object.assign(window,{innerHeight:635,visualViewport:viewport,matchMedia:()=>({matches:true}),
  requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=undefined}})
 const styles=new Map(),attrs=new Set()
 const panel=Object.assign(new EventTarget(),{offsetTop:60,scrollTop:0,
  style:{setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)},
  querySelector:selector=>selector==='input:focus'&&focused?{}:null,
  setAttribute:key=>attrs.add(key),removeAttribute:key=>attrs.delete(key)})
 const stop=bindHomeKeyboard(panel)
 function focus(){
  focused=true
  panel.dispatchEvent(new Event('focusin'))
  assert.ok(attrs.has('data-editing'))
  viewport.height=364
  viewport.dispatchEvent(new Event('resize'))
  assert.deepEqual([...styles],[['--entry-space','304px']])
 }
 focus()
 viewport.offsetTop=248
 viewport.dispatchEvent(new Event('scroll'))
 assert.deepEqual([...styles],[['--entry-space','304px']])
 assert.equal(panel.scrollTop,0)
 focused=false
 panel.dispatchEvent(new Event('focusout'))
 frame()
 viewport.height=635
 await fire('resize')
 assert.equal(styles.size+attrs.size,0)
 // On a touch-capable browser a mouse can blur the input before release.
 panel.closest=selector=>selector==='button'?panel:null
 for(const event of ['pointerup','pointercancel']){
  focus()
  panel.dispatchEvent(Object.assign(new Event('pointerdown'),{isPrimary:true,button:0,pointerId:7}))
  focused=false
  panel.dispatchEvent(new Event('focusout'))
  frame()
  assert(attrs.has('data-editing'))
  window.dispatchEvent(Object.assign(new Event(event),{pointerId:7}))
  frame()
  assert.equal(styles.size+attrs.size,0)
 }
 // A second dismissal can leave the input focused (Android Back).
 focus()
 viewport.height=635
 viewport.dispatchEvent(new Event('resize'))
 assert.equal(styles.size+attrs.size,0)
 focus()
 stop()
 panel.dispatchEvent(new Event('focusin'))
 assert.equal(styles.size+attrs.size,0)
})
test('iPhone Home tracks pan once, animates both boxes and keeps the header pinned through blur',()=>{
 env()
 const viewport=Object.assign(new EventTarget(),{height:740,offsetTop:0,scale:1})
 let focused=false,frame
 Object.assign(window,{innerHeight:740,innerWidth:393,visualViewport:viewport,
  CSS:{supports:key=>key==='-webkit-touch-callout'},getComputedStyle:()=>({getPropertyValue:()=>'59px'}),
  matchMedia:q=>({matches:q.includes('coarse')}),requestAnimationFrame:f=>{frame=f;return 1},cancelAnimationFrame:()=>{}})
 function element(){
  const attrs=new Set(),styles=new Map()
  return Object.assign(new EventTarget(),{attrs,styles,setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),
   hasAttribute:k=>attrs.has(k),style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}})
 }
 const home=Object.assign(element(),{offsetTop:8,isConnected:true,querySelector:()=>null}),panel=element(),moves=[]
 const scrolls=[]
 window.scrollY=80
 window.scrollTo=options=>{window.scrollY=options.top;scrolls.push(options)}
 const editing=()=>panel.hasAttribute('data-editing')
 function animate(keys){
  const move={keys,cancel(){this.canceled=true}}
  moves.push(move)
  return move
 }
 const box={animate,classList:{contains:()=>false},offsetTop:150,getBoundingClientRect:()=>({left:30,top:editing()?270:510,width:330,height:46})}
 const form={animate,querySelectorAll:()=>[],querySelector:s=>s==='#name'?{parentElement:box}:null,
  getBoundingClientRect:()=>({left:14,top:editing()?120:290,width:365,height:editing()?260:400})}
 Object.assign(panel,{offsetTop:110,closest:s=>s==='main.home'?home:null,
  querySelector:s=>s==='.entry'?form:s==='input:focus'&&focused?box:null})
 const stop=bindHomeKeyboard(panel)
 focused=true
 panel.dispatchEvent(new Event('focusin'))
 assert.equal(home.styles.get('--name-safe'),'59px')
 assert.equal(moves.length,2)
 assert.match(moves[0].keys[0].transform,/170px/)
 assert.match(moves[1].keys[0].transform,/scale/)
 viewport.height=398
 viewport.offsetTop=42
 viewport.dispatchEvent(new Event('resize'))
 assert.equal(home.styles.get('--name-pan'),'42px')
 assert.equal(home.styles.get('--name-height'),'398px')
 assert.equal(panel.styles.get('--entry-space'),'280px')
 viewport.offsetTop=17
 viewport.dispatchEvent(new Event('scroll'))
 assert.equal(home.styles.get('--name-pan'),'17px')
 assert.equal(panel.styles.get('--entry-space'),'280px')
 assert.equal(moves.length,2)
 // Expanding and then retracting the suggestion bar cannot drop the panel.
 for(const height of [350,398,350,398]){
  viewport.height=height
  viewport.dispatchEvent(new Event('resize'))
  assert.equal(panel.styles.get('--entry-space'),'232px')
 }
 focused=false
 panel.dispatchEvent(new Event('focusout'))
 frame()
 assert(!editing()&&moves[0].canceled&&moves[1].canceled)
 assert.match(moves[2].keys[0].transform,/-170px/)
 assert(home.hasAttribute('data-name-keyboard'))
 viewport.height=740
 viewport.dispatchEvent(new Event('resize'))
 assert.equal(home.attrs.size+home.styles.size+panel.styles.size,0)
 // A second tap after typing can leave Safari scrolled to the bottom of
 // the artwork with a non-zero viewport inset even after the keyboard closes.
 const hero={animate,querySelector:()=>({offsetHeight:160})}
 const query=panel.querySelector
 panel.querySelector=s=>s==='.hero'?hero:query(s)
 focused=true
 panel.dispatchEvent(new Event('focusin'))
 assert.equal(panel.styles.get('--mark-height'),'160px')
 assert.equal(moves.at(-1).keys[1].transform,'scale(0)')
 viewport.height=398
 viewport.dispatchEvent(new Event('resize'))
 window.scrollY=260
 focused=false
 panel.dispatchEvent(new Event('focusout'))
 frame()
 assert.equal(moves.at(-1).keys[1].transform,'scale(1)')
 viewport.height=716
 viewport.offsetTop=24
 viewport.dispatchEvent(new Event('resize'))
 viewport.dispatchEvent(new Event('scroll'))
 assert.equal(home.attrs.size+home.styles.size+panel.styles.size,0)
 assert.deepEqual(scrolls,[{top:80,behavior:'instant'}])
 stop()
 assert(moves.every(m=>m.canceled))
})

test('Pick your pup moves as one panel and separates the room buttons before they share a row',()=>{
 env()
 let editing=false,focused=false,frame
 Object.assign(window,{innerWidth:393,innerHeight:740,scrollY:0,
  visualViewport:Object.assign(new EventTarget(),{height:740,offsetTop:0,scale:1}),
  matchMedia:q=>({matches:q.includes('coarse')}),CSS:{supports:()=>true},
  getComputedStyle:()=>({getPropertyValue:()=>''}),requestAnimationFrame:f=>{frame=f;return 1},cancelAnimationFrame(){}})
 const style={setProperty(){},removeProperty(){}}
 const home={style,offsetTop:0,setAttribute(){},removeAttribute(){}}
 function item(classes,rest,small){
  return {classList:{contains:c=>classes.includes(c)},querySelector:()=>null,getAnimations:()=>[],
   getBoundingClientRect(){
    const [left,top,width,height]=editing?small:rest
    return {left,top,width,height,right:left+width}
   },
   animate(keys,timing){this.keys=keys;this.timing=timing;return {cancel(){}}}}
 }
 const form=item([],[10,290,370,410],[10,120,370,280])
 const box=item([],[30,510,330,46],[30,280,330,44])
 const title=item(['pickTitle'],[30,310,330,32],[30,135,330,26])
 const pup=item(['portrait'],[154,360,82,82],[174,170,42,42])
 const create=item(['big','gold'],[30,570,330,48],[30,335,160,44])
 const join=item(['big','mint'],[30,630,330,48],[200,335,160,44])
 form.querySelector=()=>({parentElement:box})
 form.querySelectorAll=()=>[title,pup,create,join]
 const panel=Object.assign(new EventTarget(),{style,offsetTop:110,closest:s=>s==='main.home'?home:null,
  querySelector:s=>s==='.entry'?form:s==='input:focus'&&focused?box:null,hasAttribute:()=>false,
  setAttribute:()=>{editing=true},removeAttribute:()=>{editing=false}})
 const stop=bindHomeKeyboard(panel)
 for(const opening of [true,false]){
  focused=opening
  panel.dispatchEvent(new Event(opening?'focusin':'focusout'))
  if(!opening)frame()
  for(const part of [title,pup,box,create,join]){
   assert.deepEqual(part.timing,form.timing)
   assert(part.keys.every(k=>k.transform&&k.opacity==null))
   assert.notEqual(part.keys[0].transform,part.keys.at(-1).transform)
  }
  const sizes=el=>el.keys.map(k=>el.getBoundingClientRect().width*Number(k.transform.match(/scale\(([^,]+)/)[1]))
  const widths=sizes(create)
  assert.deepEqual(widths,sizes(join))
  assert.equal(widths[0],opening?330:160)
  assert.equal(widths.at(-1),opening?160:330)
  assert(widths.some(w=>w>160&&w<330))
  const folding=opening?widths:widths.slice().reverse()
  const squeeze=folding.indexOf(Math.min(...folding))
  assert(Math.max(...folding.slice(0,squeeze))>330,'small initial stretch')
  assert(folding[squeeze]<155&&folding[squeeze]>140,'compress before settling')
  assert(folding.slice(squeeze).some(w=>w>160),'spring back past the resting width')
  for(let i=0;i<widths.length;i++){
   const x=el=>el.getBoundingClientRect().left+Number(el.keys[i].transform.match(/translate3d\(([^p]+)px/)[1])
   const y=el=>el.getBoundingClientRect().top+Number(el.keys[i].transform.match(/px,([^p]+)px/)[1])
   assert.equal(x(create),30)
   assert(Math.abs(x(join)+widths[i]-360)<.01)
   if(widths[i]>170)assert(y(join)>y(create))
  }
 }
 stop()
})

test('Keyboard geometry clamps stale pan, ignores zoom and counts a resized layout only once',()=>{
 const view={height:400,offsetTop:95,scale:1}
 assert.deepEqual(keyboardFrame(740,view),{height:400,inset:340,pan:95,open:true})
 assert.deepEqual(keyboardFrame(400,view,740),{height:400,inset:0,pan:0,open:true})
 assert.equal(keyboardFrame(740,{...view,offsetTop:-8}).pan,0)
 assert.equal(keyboardFrame(740,{...view,offsetTop:510}).pan,340)
 assert.equal(keyboardFrame(740,{...view,scale:2}),null)
 assert.equal(keyboardFrame(740,{...view,height:0}),null)
})

test('Saved setup keeps the safe header and field aligned through Safari pan and dismissal',t=>{
 env()
 let frame
 const viewport=Object.assign(new EventTarget(),{height:730,offsetTop:0,scale:1})
 Object.assign(window,{innerWidth:393,innerHeight:730,visualViewport:viewport,CSS:{supports:()=>true},
  matchMedia:()=>({matches:true}),requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame(){}})
 globalThis.getComputedStyle=()=>({overflowY:'auto',getPropertyValue:()=>'59px'})
 t.after(()=>{delete globalThis.getComputedStyle})
 const attrs=new Set(),styles=new Map()
 const style={setProperty:(k,v)=>styles.set(k,v),getPropertyValue:k=>styles.get(k),removeProperty:k=>styles.delete(k)}
 const pan=()=>parseFloat(styles.get('--setup-pan'))||0
 const nav={getBoundingClientRect:()=>({bottom:125+pan()})}
 const lobby={style,hasAttribute:k=>attrs.has(k),setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),querySelector:()=>nav}
 const surface=Object.assign(new EventTarget(),{style,closest:()=>lobby,scrollTop:0,
  getBoundingClientRect:()=>({top:pan(),bottom:pan()+730})})
 const field=Object.assign(new EventTarget(),{closest:s=>s==='dialog'?null:surface,
  getBoundingClientRect:()=>({top:610+pan()-surface.scrollTop,bottom:664+pan()-surface.scrollTop})})
 const stop=bindEditor(field)
 document.activeElement=field
 field.dispatchEvent(new Event('focus'));frame()
 assert.equal(styles.get('--setup-safe'),'59px')
 viewport.height=398
 for(const offset of [102,32,0,0]){
  viewport.offsetTop=offset
  viewport.dispatchEvent(new Event(offset===102?'resize':'scroll'))
  viewport.dispatchEvent(new Event('scroll'))
  frame()
  assert.equal(pan(),offset)
  assert.equal(field.getBoundingClientRect().bottom-offset,390)
 }
 surface.scrollTop=540
 viewport.dispatchEvent(new Event('scroll'));frame()
 assert.equal(field.getBoundingClientRect().top,nav.getBoundingClientRect().bottom+8)
 document.activeElement=null
 field.dispatchEvent(new Event('blur'));frame()
 assert(attrs.has('data-setup-keyboard'))
 viewport.offsetTop=24
 viewport.height=706
 viewport.dispatchEvent(new Event('resize'));frame()
 assert.equal(attrs.size+styles.size,0)
 stop()
})

test('Search sheet fits a panned viewport once and clears stale geometry on tab return',()=>{
 env()
 let frame
 const visualViewport=Object.assign(new EventTarget(),{height:345,offsetTop:90,scale:1})
 Object.assign(window,{visualViewport,innerHeight:720,requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame(){}})
 const sheet={style:{}},box=Object.assign(new EventTarget(),{closest:()=>true,scrollTop:20,getBoundingClientRect:()=>({top:90,bottom:435})})
 const field=Object.assign(new EventTarget(),{closest:s=>s==='dialog'?sheet:box,getBoundingClientRect:()=>({top:150,bottom:200})})
 const dispose=bindEditor(field)
 document.activeElement=field
 field.dispatchEvent(new Event('focus'));frame()
 assert.deepEqual(sheet.style,{height:'345px',top:'90px'})
 box.dispatchEvent(Object.assign(new Event('pointerdown'),{pointerId:3,button:0,isPrimary:true}))
 document.activeElement=null
 field.dispatchEvent(new Event('blur'));frame()
 assert.equal(sheet.style.height,'345px','keep search results in place under a held finger')
 window.dispatchEvent(Object.assign(new Event('pointerup'),{pointerId:3}));frame()
 assert.equal(sheet.style.height,'')
 document.activeElement=field
 field.dispatchEvent(new Event('focus'));frame()
 document.hidden=true
 visualViewport.height=0
 visualViewport.dispatchEvent(new Event('resize'));frame()
 assert.equal(sheet.style.height,'345px')
 document.hidden=false
 window.innerHeight=visualViewport.height=360
 document.dispatchEvent(new Event('visibilitychange'));frame()
 assert.deepEqual(sheet.style,{height:'',top:''})
 assert.equal(box.scrollTop,20)
 dispose()
})
test('Delete My Data collapses while typing, survives Safari pan and restores the notice on dismissal',async()=>{
 const fire=env()
 const viewport=Object.assign(new EventTarget(),{height:640,offsetTop:0,scale:1})
 let frame
 Object.assign(window,{innerHeight:640,visualViewport:viewport,requestAnimationFrame:fn=>{frame=fn;return 1},
  cancelAnimationFrame:()=>{frame=undefined}})
 const style={height:'',top:''}
 const attrs=new Set()
 const box=Object.assign(new EventTarget(),{scrollTop:0,closest:()=>({style}),
  toggleAttribute:(name,on)=>on?attrs.add(name):attrs.delete(name),getBoundingClientRect:()=>{
   const top=parseInt(style.top)||0
   return {top:top+12,bottom:top+(parseInt(style.height)||640)-12}
  }})
 const rect=(a,b)=>()=>{
  const y=(parseInt(style.top)||0)-box.scrollTop+(attrs.has('data-typing')?0:348)
  return {top:y+a,bottom:y+b}
 }
 const field=Object.assign(new EventTarget(),{getBoundingClientRect:rect(145,193)})
 box.querySelector=()=>({getBoundingClientRect:rect(193,253)})
 const stop=bindDeleteKeyboard(box,field)
 const paint=()=>{const fn=frame;frame=undefined;fn?.()}
 function change(height,offsetTop,event='resize'){
  Object.assign(viewport,{height,offsetTop})
  viewport.dispatchEvent(new Event(event));paint()
 }
 document.activeElement=field
 assert.equal(field.getBoundingClientRect().top,493)
 box.scrollTop=165
 field.dispatchEvent(new Event('focus'))
 assert(attrs.has('data-typing'))
 paint()
 assert.equal(box.scrollTop,0)
 assert.equal(field.getBoundingClientRect().top,145)
 change(394,246)
 assert.equal(style.top,'246px')
 assert.equal(style.height,'394px')
 change(394,0,'scroll')
 assert.equal(parseInt(style.top)||0,0)
 assert(field.getBoundingClientRect().top>=12)
 assert(box.querySelector().getBoundingClientRect().bottom<=382)
 change(145,0)
 assert(field.getBoundingClientRect().top>=12)
 assert(field.getBoundingClientRect().bottom<=133)
 // Dismissal with stale pan and no blur must restore the full dialog.
 change(640,125)
 assert.deepEqual(style,{height:'',top:''})
 assert(!attrs.has('data-typing'))
 assert.equal(field.getBoundingClientRect().top,493)
 // Android Back may dismiss the keyboard but leave focus on the input.
 field.dispatchEvent(new Event('click'));paint()
 assert(attrs.has('data-typing'))
 const press=type=>Object.assign(new Event(type),{pointerId:5,isPrimary:true,button:0})
 box.dispatchEvent(press('pointerdown'))
 document.activeElement=null
 field.dispatchEvent(new Event('blur'));paint()
 assert(attrs.has('data-typing'),'do not move a button between press and release')
 window.dispatchEvent(press('pointerup'));paint()
 assert(!attrs.has('data-typing'))
 document.activeElement=field
 field.dispatchEvent(new Event('focus'));paint()
 assert(attrs.has('data-typing'))
 field.dispatchEvent(new Event('blur'));document.activeElement=null;paint()
 assert(!attrs.has('data-typing'))
 viewport.scale=2
 change(320,70)
 assert.deepEqual(style,{height:'',top:''})
 viewport.scale=1
 document.activeElement=field
 field.dispatchEvent(new Event('focus'))
 change(380,0)
 assert.equal(style.height,'380px')
 await fire('resize')
 stop();paint()
 change(345,0)
 assert.deepEqual(style,{height:'',top:''})
 assert(!attrs.has('data-typing'))
})

test('Home settles before native focus and never moves the field during keyboard animations',async t=>{
 const fire=env()
 const viewport=Object.assign(new EventTarget(),{height:800,scale:1})
 let focused=false,frame,reduce=false,accept=true
 const attrs=new Set(),moves=[]
 Object.assign(window,{innerHeight:800,visualViewport:viewport,matchMedia:q=>({matches:q.includes('coarse')||reduce}),
  requestAnimationFrame:cb=>{frame=cb;return 1},cancelAnimationFrame:()=>{frame=undefined}})
 const form={
  animate(keys){
   const move={keys,cancel(){this.canceled=true}}
   moves.push(move)
   return move
  }
 }
 class Field extends EventTarget{
  focus(options){
   assert.equal(options.preventScroll,true)
   this.compactAtFocus=attrs.has('data-editing')&&attrs.has('data-focusing')
   if(!accept)return
   focused=true
   this.dispatchEvent(new Event('focusin'))
  }
 }
 globalThis.HTMLInputElement=Field
 t.after(()=>{delete globalThis.HTMLInputElement})
 const panel=Object.assign(new Field(),{offsetTop:60,closest:()=>null,
  style:{setProperty(){},removeProperty(){}},
  querySelector:s=>s==='.entry'?form:focused?panel:null,
  setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k)})
 const stop=bindHomeKeyboard(panel)
 const tap=()=>panel.dispatchEvent(Object.assign(new Event('mousedown'),{button:0}))
 tap()
 assert.equal(panel.compactAtFocus,true)
 assert(focused&&attrs.has('data-editing')&&!attrs.has('data-focusing'))
 assert.equal(moves.length,1)
 viewport.height=360
 viewport.dispatchEvent(new Event('resize'))
 panel.dispatchEvent(new Event('click'))
 assert.equal(moves.length,1)
 focused=false
 panel.dispatchEvent(new Event('focusout'))
 frame()
 assert(!attrs.size&&moves[0].canceled)
 assert.equal(moves.length,2)
 tap()
 assert(moves[1].canceled&&attrs.has('data-editing'))
 for(const move of moves)for(const key of move.keys)assert.deepEqual(Object.keys(key),['opacity'])
 await fire('pagehide')
 assert(moves[2].canceled&&!attrs.size)
 reduce=true
 focused=false
 accept=false
 tap()
 assert(!attrs.size&&!focused)
 accept=true
 tap()
 assert(attrs.has('data-editing')&&focused)
 assert.equal(moves.length,3)
 stop()
 assert(!attrs.size)
})
test('Extra Puppies is in position before the first touch swipe and never follows a swipe during save',()=>{
 env()
 const lobby={scrollTop:200,clientHeight:880,scrollHeight:1500}
 const panel={open:true,closest:s=>s==='.lobbyScroll'?lobby:null,
  getBoundingClientRect:()=>({top:600,bottom:1030})}
 Object.assign(window,{visualViewport:{height:700},matchMedia:q=>({matches:q==='(pointer: coarse)'}),
  requestAnimationFrame:()=>assert.fail('Touch scrolling must not wait for a reveal frame')})
 const pending=watchExtraInput()
 revealExtraCards(panel,pending)
 assert.equal(lobby.scrollTop,620)
 assert(pending.signal.aborted)
 for(const event of ['pointerdown','touchstart','touchmove','wheel','keydown']){
  const saving=watchExtraInput()
  window.dispatchEvent(new Event(event))
  lobby.scrollTop=140
  revealExtraCards(panel,saving)
  assert.equal(lobby.scrollTop,140,event)
 }
})
test('Extra Puppies reveals the panel once, rebounds in bounds and yields to input',()=>{
 env()
 let frame,calm=false
 const reduced=Object.assign(new EventTarget(),{matches:false})
 Object.assign(window,{visualViewport:{height:700},matchMedia:()=>reduced,
  requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=undefined}})
 const page=document.scrollingElement={scrollTop:50,clientHeight:700,scrollHeight:1100}
 const lobby={scrollTop:200,clientHeight:880,scrollHeight:1500}
 const main={querySelector:()=>({getBoundingClientRect:()=>({bottom:66})})}
 const panel={open:true,closest:s=>s==='.lobbyScroll'?lobby:s==='main'?main:calm,
  previousElementSibling:{getBoundingClientRect:()=>({top:510})},
  getBoundingClientRect:()=>({top:600,bottom:1030})}
 revealExtraCards(panel)
 frame(0);frame(220)
 assert(lobby.scrollTop>200&&lobby.scrollTop<620)
 frame(470)
 assert.equal(lobby.scrollTop,620)
 frame(595)
 assert(lobby.scrollTop<620&&lobby.scrollTop>600)
 frame(720)
 assert.equal(lobby.scrollTop,620)
 assert.equal(page.scrollTop,50)
 assert.equal(frame,undefined)
 for(const event of ['pointerdown','touchstart','touchmove','wheel','keydown']){
  lobby.scrollTop=200
  revealExtraCards(panel)
  frame(0);frame(80)
  window.dispatchEvent(new Event(event))
  assert.equal(frame,undefined)
 }
 // Without Safari's separate lobby scrollport, reveal using the page.
 lobby.clientHeight=0
 for(const preference of ['calm','reduced']){
  page.scrollTop=50
  calm=preference==='calm'
  reduced.matches=!calm
  revealExtraCards(panel)
  assert.equal(frame,undefined)
  assert.equal(page.scrollTop,400)
 }
 page.scrollTop=50
 reduced.matches=false
 panel.open=false
 revealExtraCards(panel)
 assert.equal(frame,undefined)
 panel.open=true
 panel.getBoundingClientRect=()=>({top:230,bottom:670})
 revealExtraCards(panel)
 assert.equal(frame,undefined)
 assert.equal(page.scrollTop,50)
})
test('The player row yields through a native pan and follows only the latest turn on release',t=>{
 env()
 t.mock.timers.enable({apis:['setTimeout']})
 const strip=Object.assign(new EventTarget(),{clientWidth:360,scrollWidth:960,scrollLeft:210,
  scrollTo:({left,behavior})=>{assert.equal(left,strip.scrollLeft);assert.equal(behavior,'instant')}})
 let active=1
 const seen=[]
 const {follow,dispose}=bindPlayerScroll(strip,()=>seen.push(active))
 const fire=(target,type,fields={})=>target.dispatchEvent(Object.assign(new Event(type),fields))
 const down={pointerId:1,button:0,isPrimary:true,pointerType:'touch'}
 follow()
 fire(strip,'pointerdown',down)
 fire(strip,'touchstart')
 // Native scrolling cancels pointer events before the finger lifts.
 fire(window,'pointercancel',down)
 active=2;follow()
 strip.scrollLeft=480
 t.mock.timers.tick(1000)
 fire(window,'touchend',{touches:[{}]})
 active=3;follow()
 assert.deepEqual(seen,[1])
 fire(window,'touchend',{touches:[]})
 t.mock.timers.tick(60)
 fire(strip,'scroll')
 t.mock.timers.tick(60)
 active=4;follow()
 assert.deepEqual(seen,[1])
 t.mock.timers.tick(1379)
 assert.deepEqual(seen,[1])
 t.mock.timers.tick(1)
 assert.deepEqual(seen,[1,4])
 fire(strip,'scroll') // centering itself must not loop
 t.mock.timers.tick(1500)
 fire(strip,'touchstart')
 fire(window,'touchcancel',{touches:[]})
 t.mock.timers.tick(1500)
 assert.deepEqual(seen,[1,4,4])
 fire(strip,'pointerdown',{...down,pointerType:'mouse'})
 active=5;follow()
 fire(window,'pointerup',{pointerId:2})
 t.mock.timers.tick(1500)
 assert.equal(seen.at(-1),4)
 fire(window,'pointerup',{pointerId:1})
 t.mock.timers.tick(1500)
 assert.equal(seen.at(-1),5)
 fire(strip,'wheel',{deltaX:40})
 active=6;follow()
 t.mock.timers.tick(80)
 fire(strip,'wheel',{deltaX:30})
 t.mock.timers.tick(1499)
 assert.equal(seen.at(-1),5)
 t.mock.timers.tick(1500)
 assert.equal(seen.at(-1),6)
 fire(strip,'touchstart')
 active=7;follow()
 fire(window,'blur')
 assert.equal(seen.at(-1),7)
 fire(strip,'wheel',{deltaX:20})
 dispose()
 active=8
 t.mock.timers.tick(2000)
 assert.equal(seen.at(-1),7)
})
test('Browsing the player row on my turn holds through updates until the handoff',t=>{
 env()
 t.mock.timers.enable({apis:['setTimeout']})
 const strip=Object.assign(new EventTarget(),{clientWidth:360,scrollWidth:960,scrollLeft:0,scrollTo(){}})
 let centers=0
 const {follow,dispose}=bindPlayerScroll(strip,()=>{centers++;strip.scrollLeft=0})
 follow(true)
 strip.dispatchEvent(new Event('touchstart'))
 strip.scrollLeft=420
 window.dispatchEvent(Object.assign(new Event('touchend'),{touches:[]}))
 t.mock.timers.tick(12000)
 window.dispatchEvent(new Event('blur'))
 follow(true)
 assert.equal(centers,1)
 assert.equal(strip.scrollLeft,420)
 follow(false)
 assert.equal(centers,2)
 assert.equal(strip.scrollLeft,0)
 strip.dispatchEvent(Object.assign(new Event('wheel'),{deltaX:100}))
 t.mock.timers.tick(300)
 follow(true)
 assert.equal(centers,3)
 strip.dispatchEvent(new Event('touchstart'))
 strip.scrollLeft=210
 follow(false)
 t.mock.timers.tick(3000)
 assert.equal(strip.scrollLeft,210)
 window.dispatchEvent(Object.assign(new Event('touchend'),{touches:[]}))
 t.mock.timers.tick(1500)
 assert.equal(centers,4)
 dispose()
})
test('Ending my turn honors the remaining time since the last release on the player row',t=>{
 env()
 t.mock.timers.enable({apis:['setTimeout']})
 const strip=Object.assign(new EventTarget(),{clientWidth:360,scrollWidth:960,scrollLeft:0,scrollTo(){}})
 let active='me'
 const seen=[]
 const {follow,dispose}=bindPlayerScroll(strip,()=>seen.push(active))
 function release(){window.dispatchEvent(Object.assign(new Event('touchend'),{touches:[]}))}
 function pan(){
  strip.dispatchEvent(new Event('touchstart'))
  strip.scrollLeft+=120
  release()
 }
 follow(true)
 pan()
 t.mock.timers.tick(800)
 pan()
 t.mock.timers.tick(1000)
 release() // A tap on Draw also bubbles up to window.
 active='next';follow(false)
 t.mock.timers.tick(499)
 active='latest';follow(false)
 assert.deepEqual(seen,['me'])
 t.mock.timers.tick(1)
 assert.deepEqual(seen,['me','latest'])
 // A wheel gesture on my turn gets the same grace period.
 active='me';follow(true)
 strip.dispatchEvent(Object.assign(new Event('wheel'),{deltaX:90}))
 t.mock.timers.tick(1499)
 active='next';follow(false)
 assert.deepEqual(seen,['me','latest','me'])
 t.mock.timers.tick(1)
 assert.deepEqual(seen,['me','latest','me','next'])
 dispose()
})
test('Card prompts reveal only the clipped portion and never reserve space on close',t=>{
 env()
 t.after(()=>{delete globalThis.getComputedStyle})
 for(const inner of [true,false]){
  const moves=[]
  const scrollBy=move=>moves.push(move)
  let reduced=false,calm=false,tray,dialog=false
  window.visualViewport={offsetTop:0,height:650}
  window.matchMedia=()=>({matches:reduced})
  document.scrollingElement=inner?null:{scrollBy}
  const main={
   classList:{contains:()=>calm},scrollBy:inner?scrollBy:assert.fail,
   getBoundingClientRect:()=>({bottom:810}),
   querySelector:selector=>selector==='.nav'?{getBoundingClientRect:()=>({bottom:70})}:
    selector==='dialog[open]'?dialog:tray
  }
  globalThis.getComputedStyle=()=>({overflowY:inner?'auto':'visible',paddingBottom:'180px'})
  const show=(top,bottom)=>revealHandPrompt({closest:()=>main,getBoundingClientRect:()=>({top,bottom})})
  show(400,600)
  assert.deepEqual(moves,[])
  show(520,720)
  assert.deepEqual(moves.pop(),{top:inner?102:82,behavior:'smooth'})
  show(20,200)
  assert.deepEqual(moves.pop(),{top:-58,behavior:'smooth'})
  show(100,830)
  assert.deepEqual(moves.pop(),{top:22,behavior:'smooth'})
  tray={getBoundingClientRect:()=>({top:530})}
  reduced=true
  show(360,550)
  assert.deepEqual(moves.pop(),{top:32,behavior:'instant'})
  reduced=false
  calm=true
  show(360,550)
  assert.deepEqual(moves.pop(),{top:32,behavior:'instant'})
  dialog=true
  show(360,550)
  revealHandPrompt(null)
  assert.deepEqual(moves,[])
 }
})
test('A temporary capture resize preserves room scroll and yields to a new gesture',async t=>{
 const fire=env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 globalThis.ResizeObserver=class{observe(){} disconnect(){}}
 t.after(()=>{delete globalThis.getComputedStyle;delete globalThis.ResizeObserver})
 const board=Object.assign(new EventTarget(),{clientWidth:393,clientHeight:659,scrollHeight:868,scrollTop:209})
 const dispose=preserveRoomScroll(board)
 // Some engines report the clamped scroll before dispatching resize.
 board.clientHeight=1010
 board.scrollTop=0
 board.dispatchEvent(new Event('scroll'))
 await fire('resize')
 board.clientHeight=740
 await fire('resize')
 assert.equal(board.scrollTop,128)
 board.clientHeight=659
 await fire('resize')
 assert.equal(board.scrollTop,209)
 await fire('touchmove')
 board.scrollTop=0
 board.dispatchEvent(new Event('scroll'))
 await fire('resize')
 assert.equal(board.scrollTop,0)
 board.scrollTop=130
 board.dispatchEvent(new Event('scroll'))
 await fire('pagehide')
 board.scrollTop=0
 board.clientWidth=844
 await fire('orientationchange')
 await fire('pageshow')
 assert.equal(board.scrollTop,130)
 dispose()
 board.scrollTop=0
 await fire('resize')
 assert.equal(board.scrollTop,0)
})
test('Menu sounds decode once without autoplay, replace each other and honor classic, mute and volume',async t=>{
 const gesture=env()
 const {menuClips,menuFile}=await import('../app/sounds.ts')
 const {readFileSync}=await import('node:fs')
 const bytes=readFileSync(new URL(menuFile))
 assert(bytes.length>0&&bytes.length<300000)
 let requests=0,tones=0,finish
 const active=new Set(),starts=[]
 const fetchFile=globalThis.fetch
 t.after(()=>{globalThis.fetch=fetchFile})
 globalThis.fetch=async url=>{
  if(url!==menuFile)return new Response(null,{status:404})
  requests++
  return new Response(bytes)
 }
 window.OfflineAudioContext=class{
  decodeAudioData(){return new Promise(resolve=>{finish=resolve})}
 }
 window.AudioContext=class{
  state='suspended'
  currentTime=1
  async resume(){this.state='running'}
  async close(){this.state='closed'}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},cancelScheduledValues(){},exponentialRampToValueAtTime(){}}}}
  createOscillator(){return {connect(){},disconnect(){},frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},start(){tones++},stop(){}}}
  createBufferSource(){
   return {playbackRate:{value:1},connect(){},disconnect(){active.delete(this)},stop(){active.delete(this)},
    start(_,time,duration){active.add(this);starts.push([Math.round(time*1000),Math.round(duration*1000),this.playbackRate.value])}}
  }
 }
 const audio=new GameAudio()
 t.after(audio.mount(true))
 audio.setCustomSounds(false)
 await audio.prepareMenu()
 assert.equal(requests,0)
 audio.setCustomSounds(true)
 const loading=audio.prepareMenu()
 await new Promise(resolve=>setImmediate(resolve))
 await gesture('pointerdown')
 audio.menuEffect('Corgi','tap',false)
 assert.equal(tones,1)
 finish({duration:21.16})
 await loading
 assert.equal(starts.length,0)
 audio.menuEffect('Husky','tap',false)
 audio.menuEffect('Beagle','tap',false)
 audio.menuEffect('revive','toggle',true)
 assert.deepEqual(starts,[[...menuClips.Husky,1],[...menuClips.Beagle,1],[...menuClips.revive,1.22]])
 assert.equal(active.size,1)
 audio.setCustomSounds(false)
 assert.equal(active.size,0)
 audio.menuEffect('revive','toggle',false)
 assert.equal(tones,3)
 audio.setCustomSounds(true)
 audio.setVolume(0)
 audio.menuEffect('twins','toggle',false)
 audio.setVolume(.5)
 audio.toggle(false)
 audio.menuEffect('twins','toggle',false)
 assert.equal(starts.length,3)
 assert.equal(requests,1)
})
test('Recorded clips share one decode, respect turn boundaries, mute and Ultra, and never replay a late load',async t=>{
 const gesture=env()
 const {clips,soundFile}=await import('../app/sounds.ts')
 const {readFileSync}=await import('node:fs')
 const bytes=readFileSync(new URL(soundFile))
 assert(bytes.length>0&&bytes.length<500000)
 let finish,downloads=0,tones=0,now=1
 const starts=[],live=new Set()
 const fetchFile=globalThis.fetch
 t.after(()=>{globalThis.fetch=fetchFile})
 globalThis.fetch=async url=>{
  assert.equal(url,soundFile)
  downloads++
  return new Response(bytes)
 }
 window.AudioContext=class{
  get currentTime(){return now}
  state='suspended'
  async resume(){this.state='running'}
  async close(){this.state='closed'}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},cancelScheduledValues(){},exponentialRampToValueAtTime(){}}}}
  createOscillator(){return {connect(){},disconnect(){},frequency:{},start(){tones++},stop(){}}}
  decodeAudioData(data){
   assert.equal(data.byteLength,bytes.length)
   return new Promise(resolve=>{finish=resolve})
  }
  createBufferSource(){
   return {connect(){},disconnect(){live.delete(this)},stop(){live.delete(this)},start(time,offset,duration){
    live.add(this);starts.push([time,Math.round(offset*1000),Math.round(duration*1000)])
   }}
  }
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 t.after(unmount)
 assert.equal(audio.customSounds,true)
 const cue=(sounds,fast=false)=>audio.chime([440],fast,{sounds})
 assert.equal(downloads,0)
 await gesture('pointerdown')
 await new Promise(resolve=>setImmediate(resolve))
 cue(['play'])
 assert.equal(tones,1)
 finish({duration:26})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(starts.length,0)
 cue(['draw'],true)
 cue(['skip'],true)
 assert.deepEqual(starts,[[1,...clips.draw]])
 audio.cancel(true,true)
 assert.equal(live.size,1)
 cue(['fuse'])
 cue(['defuse'])
 assert.equal(live.size,2) // Defusing cuts off the fuse, even on a very quick tap.
 now+=.55
 cue(['attack'],true)
 assert.deepEqual(starts.at(-1),[now,...clips.attack])
 for(const key of Object.keys(clips)){
  now+=.001
  cue([key])
  assert(live.size<=3)
 }
 audio.cancel()
 cue(['blast','victory'])
 assert.deepEqual(starts.slice(-2),[[now,...clips.blast],[now+.58,...clips.victory]])
 const count=starts.length
 audio.setVolume(0)
 cue(['turn'])
 assert.equal(live.size,0)
 assert.equal(starts.length,count)
 audio.setVolume(1)
 audio.toggle(false)
 cue(['turn'])
 assert.equal(starts.length,count)
 audio.toggle(true)
 await gesture('touchend')
 cue(['turn'])
 assert.equal(live.size,1)
 assert.equal(downloads,1)
 const recorded=starts.length,original=tones
 audio.setCustomSounds(false)
 assert.equal(live.size,0)
 cue(['turn'])
 assert.equal(starts.length,recorded)
 assert.equal(tones,original+1)
 audio.toggle(false)
 audio.setCustomSounds(true)
 cue(['draw'])
 assert.equal(starts.length,recorded)
 audio.toggle(true)
 await gesture('touchend')
 cue(['draw'])
 assert.equal(starts.length,recorded+1)
 assert.equal(downloads,1)
 await gesture('pagehide')
 assert.equal(live.size,0)
})

test('Gesture recovery retries blocked audio, recovers on visibility, and drops scheduled notes on mute and exit',async()=>{
 const gesture=env()
 let calls=0,closed=0,playing=0,nodes=0
 window.AudioContext=class{
  currentTime=1
  state='suspended'
  async resume(){
   calls++
   if(calls===1)throw Error('blocked')
   this.state='running'
  }
  createGain(){
   nodes++
   return {connect(){},disconnect(){nodes--},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}
  }
  createOscillator(){
   nodes++
   return {frequency:{},connect(){},disconnect(){nodes--},start(){playing++},stop(at){if(!at)playing--}}
  }
  async close(){closed++}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 audio.chime([123])
 assert.equal(calls,0)
 await gesture('pointerdown')
 assert.equal(calls,1)
 audio.chime([123])
 assert.equal(playing,0)
 await gesture('touchstart')
 await gesture('pointerdown')
 assert.equal(calls,2)
 audio.chime([330,440,550],true)
 audio.chime([330,440,550],true)
 assert.equal(playing,2)
 audio.cancel()
 assert.equal(playing,0)
 assert.equal(nodes,1) // Only the shared volume gain remains.
 audio.chime([200,300,400])
 document.hidden=true
 document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(nodes,1)
 document.hidden=false
 document.dispatchEvent(new Event('visibilitychange'))
 await gesture('pointerdown')
 await gesture('touchstart')
 assert.equal(calls,3)
 audio.toggle(false)
 await gesture('keydown')
 assert.equal(calls,3)
 audio.toggle(true)
 assert.equal(calls,4)
 audio.exit()
 assert.equal(closed,2)
 await gesture('keydown')
 audio.chime([100])
 unmount()
 assert.equal(nodes,0)
 assert.equal(closed,3)
 document.dispatchEvent(new Event('visibilitychange'))
 await gesture('pointerdown')
 assert.equal(calls,5)
})
test('Live and scheduled notes share one volume control and include fading tails in the voice limit',async()=>{
 const gesture=env(),gains=[],voices=new Set(),levels=[]
 const destination={}
 let now=1,peak=0
 window.AudioContext=class{
  get currentTime(){return now}
  state='running'
  destination=destination
  async resume(){}
  createGain(){
   const node={connect(dest){this.dest=dest},disconnect(){this.dest=null},gain:{
    setValueAtTime(v){if(node===gains[0])levels.push(v)},
    setTargetAtTime(v){levels.push(v)},cancelScheduledValues(){},cancelAndHoldAtTime(){},
    exponentialRampToValueAtTime(v){peak=Math.max(peak,v)},linearRampToValueAtTime(){}
   }}
   gains.push(node)
   return node
  }
  createOscillator(){
   return {frequency:{},connect(){},disconnect(){voices.delete(this)},start(){voices.add(this)},stop(){}}
  }
  async close(){}
 }
 const audio=new GameAudio(),unmount=audio.mount(true,.4)
 await gesture('touchend')
 audio.chime([196,131,740])
 assert.equal(voices.size,3)
 audio.setVolume(.2)
 assert.deepEqual(levels,[.4,.2])
 assert.equal(gains[0].dest,destination)
 assert(gains.slice(1).every(g=>g.dest===gains[0]))
 for(let i=0;i<100;i++){
  // Exercise both expired tails and a burst inside a single 6 ms fade.
  now+=i<75?.002:.0002
  audio.chime([196+i,131,740],i%3===0)
  audio.effect('react')
  assert(voices.size<=12&&voices.size*peak<1)
 }
 assert.equal(voices.size,12)
 assert.equal(gains.length,13) // One master, twelve reusable voice gains.
 assert([...voices].some(osc=>osc.frequency.value===294))
 audio.setVolume(0)
 assert.equal(levels.at(-1),0)
 assert.equal(voices.size,0)
 audio.setVolume(.8)
 await gesture('pagehide')
 audio.chime([500])
 assert.equal(voices.size,0)
 await gesture('pageshow')
 audio.chime([500])
 assert.equal(voices.size,1)
 audio.toggle(false)
 assert.equal(voices.size,0)
 assert(gains.every(g=>!g.dest))
 unmount()
})
test('Read-only media volume scales the WAV and mute stops the fallback',async t=>{
 const gesture=env()
 const elements=[]
 let plays=0
 globalThis.Audio=class{
  constructor(src){elements.push(this);this.src=src}
  get volume(){return 1}
  async play(){plays++;this.paused=false}
  pause(){this.paused=true}
 }
 t.after(()=>{delete globalThis.Audio})
 const audio=new GameAudio(),unmount=audio.mount(true,.25)
 await gesture('touchend')
 const [media]=elements
 const peak=()=>{
  const data=new DataView(Uint8Array.from(atob(media.src.split(',')[1]),c=>c.charCodeAt(0)).buffer)
  assert.equal(data.getUint16(34,true),16)
  return Math.max(...Array.from({length:800},(_,i)=>Math.abs(data.getInt16(44+2*i,true))))
 }
 const quiet=peak()
 audio.setVolume(1)
 const full=peak()
 assert(full>0&&Math.abs(quiet/full-.25)<.001)
 audio.setVolume(.05)
 assert(Math.abs(peak()/full-.05)<.001)
 audio.chime([500])
 assert.equal(plays,2)
 audio.setVolume(0)
 assert(media.muted&&media.paused)
 assert.equal(peak(),0)
 audio.setVolume(.5)
 audio.chime([500])
 assert.equal(plays,3)
 audio.toggle(false)
 assert(media.muted&&media.paused)
 await gesture('click')
 audio.chime([500])
 assert.equal(plays,3)
 unmount()
})
test('HTML audio fallback uses a local WAV and quietly retries a denied play',async t=>{
 const gesture=env()
 t.after(()=>{delete globalThis.Audio})
 let plays=0
 const elements=[]
 globalThis.Audio=class{
  constructor(src){
   assert.match(src,/^data:audio\/wav;base64,/)
   assert.equal(atob(src.split(',')[1]).slice(36,40),'data')
   elements.push(this)
  }
  async play(){plays++;if(plays===1)throw Error('blocked');this.paused=false}
  pause(){this.paused=true}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 await gesture('touchstart')
 await gesture('pointerdown')
 assert.equal(plays,2)
 assert.equal(elements[0].muted,false)
 audio.setVolume(0)
 audio.chime([123])
 assert.equal(plays,2)
 audio.setVolume(.25)
 audio.chime([123])
 assert.equal(plays,3)
 assert.equal(elements[0].volume,.25)
 unmount()
 assert.equal(elements[0].paused,true)
})
test('A cue during the first gesture waits for unlock and cannot cross a page hide',async()=>{
 const gesture=env()
 let resume,starts=0
 window.AudioContext=class{
  state='suspended'
  currentTime=0
  resume(){return new Promise(done=>{resume=()=>{this.state='running';done()}})}
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},cancelScheduledValues(){},exponentialRampToValueAtTime(){}}}}
  createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){starts++},stop(){}}}
  async close(){}
 }
 const audio=new GameAudio(),unmount=audio.mount(true)
 await gesture('touchend')
 audio.chime([400])
 assert.equal(starts,0)
 resume();await Promise.resolve()
 assert.equal(starts,1)
 audio.setVolume(0)
 audio.chime([300])
 assert.equal(starts,1)
 audio.exit()
 audio.setVolume(.5)
 await gesture('touchend')
 audio.chime([500])
 await gesture('pagehide')
 resume();await Promise.resolve()
 assert.equal(starts,1)
 unmount()
})
test('Repeated mounts, gestures and foreground notifications share one audio unlock',async()=>{
 const gesture=env()
 let opens=0,attempts=0,closes=0,finish
 window.AudioContext=class{
  currentTime=0
  state='suspended'
  constructor(){opens++}
  resume(){
   attempts++
   return new Promise(resolve=>{finish=()=>{this.state='running';resolve()}})
  }
  createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){}}}}
  async close(){closes++}
 }
 const audio=new GameAudio(),dispose=audio.mount(true)
 assert.equal(audio.mount(true),dispose)
 window.navigator={userActivation:{isActive:false}}
 await gesture('touchstart')
 assert.equal(attempts,0)
 await gesture('touchend')
 await gesture('click')
 await gesture('keydown')
 assert.equal(attempts,1)
 finish();await Promise.resolve()
 await gesture('pagehide');await gesture('pagehide')
 await gesture('pageshow');await gesture('pageshow')
 await gesture('pointerdown');await gesture('click')
 assert.equal(attempts,2)
 assert.equal(opens,1)
 finish();await Promise.resolve()
 await gesture('pageshow');await gesture('keydown')
 assert.equal(attempts,2)
 dispose();dispose()
 const again=audio.mount(false)
 dispose()
 audio.toggle(true,false)
 assert.equal(opens,1)
 await gesture('click')
 assert.equal(opens,2)
 again()
 assert.equal(closes,2)
})
test('A visible network swap, pageshow or foreground event rebinds even without a prior hide',async t=>{
 const {onRoomWake,handshake}=await import('../app/transport.ts')
 const first=crypto.randomUUID()
 assert.equal(handshake(first,undefined,undefined),'legacy')
 assert.equal(handshake(first,'1',first),'compatible')
 assert.equal(handshake(first,'1',crypto.randomUUID()),'changed')
 assert.equal(handshake(first,'2',first),'incompatible')
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true})
 t.after(()=>descriptor?Object.defineProperty(globalThis,'navigator',descriptor):delete globalThis.navigator)
 env()
 t.mock.timers.enable({apis:['setTimeout']})
 let count=0
 const off=onRoomWake(()=>count++)
 for(const event of ['online','pageshow','visibilitychange','resume']){
  const target=['online','pageshow'].includes(event)?window:document
  target.dispatchEvent(new Event(event))
  t.mock.timers.tick(50)
 }
 assert.equal(count,4)
 window.dispatchEvent(new Event('pageshow'))
 window.dispatchEvent(new Event('online'))
 document.dispatchEvent(new Event('visibilitychange'))
 t.mock.timers.tick(50)
 assert.equal(count,5)
 document.hidden=true
 document.dispatchEvent(new Event('visibilitychange'))
 t.mock.timers.tick(50)
 document.hidden=false
 window.dispatchEvent(new Event('online'));off()
 t.mock.timers.tick(50)
 assert.equal(count,5)
})
test('Stopping a socket settles the pending read, detaches listeners and closes it exactly once',async()=>{
 globalThis.location={protocol:'https:',host:'test.local'}
 let closed=0
 const sockets=[]
 globalThis.WebSocket=class{
  readyState=1
  constructor(){sockets.push(this)}
  send(){}
  close(){closed++}
 }
 const channel=new RoomSocket()
 const pending=channel.read('view')
 const [ws]=sockets
 assert.equal(typeof ws.onmessage,'function')
 channel.stop()
 channel.stop()
 assert.equal(await pending,undefined)
 assert.equal(closed,1)
 for(const k of ['onopen','onmessage','onclose','onerror'])assert.equal(ws[k],null)
 const ctl=new AbortController()
 const stale=channel.read('old',4500,ctl.signal)
 const late=sockets[1].onmessage
 ctl.abort()
 const fresh=channel.read('new')
 assert.equal(await stale,undefined)
 late({data:JSON.stringify({status:200,data:{version:1}})})
 sockets[2].onmessage({data:JSON.stringify({status:200,data:{version:2}})})
 assert.equal((await fresh).data.version,2)
 channel.rebind()
 assert.equal(closed,3)
 assert.equal(sockets.length,4)
 assert(channel.needsSnapshot())
 assert.equal(sockets[2].onmessage,null)
 channel.stop()
 assert.equal(closed,4)
})
test('Rapid, distinct setup taps preview together and save one at a time using confirmed steps',async()=>{
 let r={phase:'lobby',code:'ABCDE23',me:'a',host:'a',step:9,players:Array(3)}
 const calls=[],updates=[]
 const queue=switchQueue(drafts=>updates.push(drafts))
 const first=Promise.withResolvers()
 const tap=c=>queue.add(c,()=>r,async command=>{
  calls.push(command)
  if(calls.length===1)await first.promise
  r={...r,step:r.step+2}
  return true
 })
 const a={action:'pack',pack:'bark'},b={action:'pack',pack:'good'}
 const card={action:'extraPuppies',target:'flip4',v:'off'}
 const other={...card,target:'hipBat'}
 const saving=tap(a)
 for(const c of [a,b,card,other,card,{...card,target:'all'},{action:'extraPuppies',v:'off'}])await tap(c)
 assert.deepEqual(updates.at(-1),[a,b,card,other])
 assert.deepEqual(calls,[{...a,step:9}])
 first.resolve()
 await saving
 assert.deepEqual(calls,[a,b,card,other].map((c,i)=>({...c,step:9+i*2})))
 assert.deepEqual(updates.at(-1),[])
 assert(pendingToggle([{...card,target:'all'}],other))
 assert(!pendingToggle([card],{action:'quick'}))
})
test('Rapid reversals keep the last switch choice and serialize only necessary saves',async()=>{
 for(const action of ['quick','pack','extraPuppies']){
  for(const count of [2,3]){
   let r={phase:'lobby',code:'A',me:'a',host:'a',step:5,players:Array(4),packs:[],quick:false,
    extraPuppies:{enabled:true,excluded:['flip4']}}
   const sent=[],gate=Promise.withResolvers()
   let drafts
   const queue=switchQueue(d=>{drafts=d})
   const tap=checked=>queue.add({action,checked,...(action==='pack'?{pack:'bark'}:
    action==='extraPuppies'?{target:'flip4',v:checked?'on':'off'}:{})},()=>r,async c=>{
    assert(!('checked' in c))
    sent.push(c)
    if(sent.length===1)await gate.promise
    r={...r,step:r.step+1,quick:!r.quick,packs:r.packs.length?[]:['bark'],
     extraPuppies:{enabled:true,excluded:c.v==='on'?[]:['flip4']}}
    return true
   })
   const saving=tap(true)
   await tap(false)
   assert.equal(drafts[0].checked,false)
   if(count===3)await tap(true)
   assert.equal(drafts[0].checked,count===3)
   assert.equal(sent.length,1)
   gate.resolve()
   await saving
   assert.deepEqual(sent.map(c=>c.step),count===3?[5]:[5,6])
   if(action==='extraPuppies')assert.deepEqual(sent.map(c=>c.v),count===3?['on']:['on','off'])
   assert.deepEqual(drafts,[])
  }
 }
})
test('An unsent reversal cancels itself and stale saves never invert the host choice',async()=>{
 for(const stale of ['cancel','host','conflict','unchanged','ok']){
  let r={phase:'lobby',code:'A',me:'a',host:'a',step:1,meter:false,quick:false}
  const gate=Promise.withResolvers(),sent=[]
  let drafts
  const queue=switchQueue(d=>{drafts=d})
  const tap=(action,checked)=>queue.add({action,checked},()=>r,async c=>{
   sent.push(c.action)
   await gate.promise
   r={...r,step:r.step+1,host:stale==='host'?'b':'a',meter:stale!=='unchanged'}
   return stale!=='conflict'
  })
  const first=tap('meter',true)
  await tap('quick',true)
  await tap('quick',false)
  if(stale!=='ok')await tap('meter',false)
  if(stale==='cancel')queue.cancel()
  gate.resolve()
  await first
  assert.deepEqual(sent,['meter'])
  assert.deepEqual(drafts,[])
 }
})
test('Unconfirmed, canceled and stale lobby saves cannot replay queued switches',async()=>{
 for(const stale of [null,'cancel','reject','ignored',{host:'b'},{me:'b'},{leaseEpoch:2},{phase:'play'},{code:'ZZZZZZZ'},{round:2},{spectator:true}]){
  let r={phase:'lobby',code:'ABCDE23',me:'a',host:'a',leaseEpoch:1,round:1,step:1}
  let drafts,calls=0
  const queue=switchQueue(next=>{drafts=next})
  const gate=Promise.withResolvers()
  const tap=action=>queue.add({action},()=>r,async()=>{calls++;return gate.promise})
  const saving=tap('quick')
  await tap('meter')
  if(stale==='cancel')queue.cancel()
  if(stale!=='ignored')r=stale?{...r,step:2,...stale}:null
  gate.resolve(stale!=='reject')
  await saving
  assert.equal(calls,1)
  assert.deepEqual(drafts,[])
 }
})
test('A ripple starts at the press and respects disabled controls and both motion preferences',t=>{
 const waves=[]
 let reduced=false,calm=false,disabled=false
 globalThis.matchMedia=()=>({matches:reduced})
 t.after(()=>{delete globalThis.matchMedia})
 const button={clientLeft:3,clientTop:3,closest:()=>calm,matches:s=>s==='[data-ripple]'||disabled,
  getBoundingClientRect:()=>({left:10,top:14,width:200,height:50}),
  querySelector:()=>({animate:frames=>waves.push(frames)})}
 const press=()=>showPress({target:{closest:()=>button},isPrimary:true,button:0,clientX:33,clientY:34})
 press()
 assert.match(waves[0][0].transform,/translate\(20px,17px\)/)
 reduced=true;press()
 reduced=false;calm=true;press()
 calm=false;disabled=true;press()
 assert.equal(waves.length,1)
})
test('Card press feedback and interface press feedback use independent switches',t=>{
 globalThis.matchMedia=()=>({matches:false})
 t.after(()=>{delete globalThis.matchMedia})
 for(const cards of [false,true])for(const ui of [false,true])for(const pile of [false,true]){
  let pressed=false
  const button={closest:s=>s==='.calm'?!ui:s==='.stillCards'&&!cards,
   matches:s=>s==='.pile,.pickerSlot'&&pile,animate:()=>{pressed=true}}
  showPress({target:{closest:()=>button},isPrimary:true,button:0})
  assert.equal(pressed,pile?cards:ui)
 }
})
test('Repeat guards stop held keys and double clicks, leaving other buttons available',()=>{
 const guard=guardClicks()
 const button={},other={}
 const event=(el,key,repeat=true)=>({target:{closest:()=>el},key,repeat,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}})
 for(const key of [' ','Enter']){
  const e=event(button,key)
  stopRepeat(e)
  assert(e.prevented&&e.stopped)
  const first=event(button,key,false)
  stopRepeat(first)
  assert(!first.prevented)
 }
 const one=event(button),two=event(button),three=event(other)
 guard(one);guard(two);guard(three)
 assert(!one.prevented&&two.prevented&&two.stopped&&!three.prevented)
})
test('Local controls can repeat immediately without passing a tap to a replacement button',()=>{
 const guard=guardClicks()
 const local={dataset:{repeat:''}}
 function tap(target){
  const e={target:{closest:()=>target},detail:1,clientX:77,clientY:101,
   preventDefault(){this.prevented=true},stopPropagation(){}}
  guard(e)
  return !e.prevented
 }
 for(let i=0;i<12;i++)assert(tap(local))
 assert(!tap({dataset:{repeat:''}}))
 assert(!tap({dataset:{}}))
})
test('Rapid lobby taps can add bots and remove successive bots without hitting the next human or Start',t=>{
 let now=0
 t.mock.method(performance,'now',()=>now)
 const guard=guardClicks()
 const add={dataset:{botAction:'add'}}
 const remove=()=>({dataset:{botAction:'remove'}})
 function tap(button,clientY){
  const e={target:{closest:()=>button},detail:1,clientX:300,clientY,
   preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}}
  guard(e)
  assert.equal(e.stopped,e.prevented)
  return !e.prevented
 }
 for(let i=0;i<9;i++)assert(tap(add,200))
 for(let i=0;i<9;i++)assert(tap(remove(),300))
 const human={dataset:{}},start={dataset:{}}
 for(let i=0;i<5;i++){
  now+=120
  assert(!tap(human,302))
 }
 assert(!tap(start,299))
 now+=300
 assert(tap(human,302))
 now+=300
 assert(tap(human,350))
 assert(!tap(human,350))
 assert(!tap(remove(),350))
 for(let i=0;i<5;i++){
  assert(tap(add,200))
  assert(tap(remove(),300))
 }
})
test('A quick second tap confirms only the same armed room X and protects the row that replaces it',()=>{
 const guard=guardClicks()
 const button={dataset:{}}
 function tap(target){
  const e={target:{closest:()=>target},detail:1,clientX:302,clientY:250,
   preventDefault(){this.prevented=true},stopPropagation(){}}
  guard(e)
  return !e.prevented
 }
 assert(tap(button))
 button.dataset.confirmRemove='true'
 assert(tap(button))
 delete button.dataset.confirmRemove
 assert(!tap(button))
 assert(!tap({dataset:{confirmRemove:'true'}}))
})
test('Scrolling to another lobby switch keeps it tappable without double-submitting a prompt',()=>{
 const guard=guardClicks()
 const list={scrollTop:0}
 const button=(setup=true)=>({matches:()=>setup,closest:s=>s==='.extraList'?list:null})
 function blocked(el,pageY=500){
  const e={target:{closest:()=>el},detail:1,clientX:100,clientY:500,pageY,
   preventDefault(){this.prevented=true},stopPropagation(){}}
  guard(e)
  return !!e.prevented
 }
 const a=button(),b=button()
 assert(!blocked(a))
 assert(!blocked(a)) // Intentional reversal, same control in the same place.
 assert(blocked(a,600))
 assert(blocked(b))
 assert(!blocked(b,600))
 list.scrollTop=110
 assert(!blocked(a,600))
 assert(blocked(button(false),900))
 assert(blocked(button(false),1000))
})
test('A diagnostic loop cannot emit more than once per category in 30 seconds',()=>{
 const output=[],report=diagnostics(k=>output.push(k))
 for(let i=0;i<30000;i++)report('transport',i)
 report('art',1);report('transport',30000)
 assert.deepEqual(output,['transport','art','transport'])
})

test('Room reads reject malformed cards, counters, logs and placement bounds',async()=>{
 const {createRoom,view,apply}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','a',{name:'Test'},123)
 const get=()=>({...view(r,'a',123),version:1})
 assert(validView(get()))
 assert(validView({...get(),extraPuppies:{enabled:true,excluded:['twins']}}))
 for(const extraPuppies of [null,{}, {enabled:'yes',excluded:[]},{enabled:true,excluded:['god']},{enabled:false,excluded:['flip4','flip4']}]){
  assert.equal(validView({...get(),extraPuppies}),false)
 }
 apply(r,'a',{action:'bot'},123)
 apply(r,'a',{action:'start'},123)
 const v=get()
 assert(validView(v))
 assert(validView({...v,schemaVersion:1}))
 assert(validView({...view(r,null,123),version:1}))
 const pending={name:'Clairvoyance NOW',cards:['watch'],who:v.active,n:0,until:500}
 const pausedWatch={kind:'watch',title:'Watch?',desc:'',options:[{v:'pass',label:'Pass'}],until:500}
 assert(validView({...v,watchedBooms:[0,v.pile-1]}))
 for(const watchedBooms of [null,{},[],[0,0],[1,0],[-1],[v.pile],[0.5]]){
  assert(!validView({...v,watchedBooms}))
 }
 assert(!validView({...v,watchedBooms:[0],revealed:[{at:0,k:'boom'}]}))
 assert(!validView({...view(r,null,123),version:1,watchedBooms:[0]}))
 assert(validView({...v,pending,pausedWatch}))
 assert(!validView({...v,pausedWatch}))
 assert(!validView({...v,pending,pausedWatch:{...pausedWatch,options:[null]}}))
 assert(!validView({...view(r,null,123),version:1,pending,pausedWatch}))
 for(const delta of [{pile:-1},{discard:NaN},{debt:Infinity},{botTier:4},{combos:1},{quick:'true'},{packs:['bark','bark']},{cues:[null]},{log:[{}]},
  {schemaVersion:99},{layout:{}},{legal:[]},{legal:v.hand.map(()=>1)},{players:[v.players[0],v.players[0]]},
  {packs:['unknown']},{direction:0},{pending:{n:1,cards:[],until:123}},
  {log:[{seq:1,text:'test',key:'nope',placement:{slot:3,total:2}}]},
  {hand:v.hand.map(c=>({...c,id:'duplicate'}))},{hand:[{k:'constructor'}]},{players:[{...v.players[0],count:-2}]},
  {prompt:{kind:'insert',title:'Place',desc:'',options:[],until:-1}}]){
  assert.equal(validView({...v,...delta}),false)
 }
})
test('Snapshot order, lease and room guards survive reconnects and bound incoming logs',async()=>{
 const {acceptSnapshot,boundedView}=await import('../app/transport.ts')
 const v={me:'a',code:'ABCDEFG',version:10,step:4,leaseEpoch:30}
 assert(acceptSnapshot(null,v,true))
 for(const delta of [{version:9},{step:3},{version:undefined},{version:NaN},{leaseEpoch:29},{leaseEpoch:31},{code:'STUVWXY'},{me:'b'}]){
  assert(!acceptSnapshot(v,{...v,...delta}))
 }
 assert(!acceptSnapshot(v,{...v,version:9},true))
 assert(acceptSnapshot(v,{...v,version:11,leaseEpoch:31},true))
 const list=Array.from({length:1000},(_,i)=>i)
 const clipped=boundedView({...v,log:list,steals:list,cues:list,history:list})
 assert.equal(clipped.log.length,55)
 assert.equal(clipped.steals.length,128)
 assert.equal(clipped.history.length,40)
 assert.deepEqual(clipped.cues,list.slice(-8))
})
test('Room schema upgrades retain the original roster and reject unsupported saves and oversized queues',async()=>{
 const {snapshot}=await import('../game/lifecycle.ts')
 const {createRoom}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','a',{name:'Test'},123)
 delete r.schemaVersion;delete r.palette
 const load=(body,checkpoint=null)=>snapshot({code:r.code,data:JSON.stringify(body),checkpoint})
 const migrated=load(r).room
 assert.equal(migrated.schemaVersion,1)
 assert.deepEqual(migrated.players,r.players)
 assert(migrated.palette)
 assert.equal(load({...r,schemaVersion:99}).room,undefined)
 assert(load({...r,schemaVersion:99},JSON.stringify(migrated)).recovered)
 assert.equal(load({...r,queue:Array(65).fill({type:'end',who:r.host})}).room,undefined)
 const extraPuppies={enabled:false,excluded:['hipBat','flip4']}
 const backup=JSON.stringify({...migrated,extraPuppies})
 const restored=load({...r,extraPuppies:{enabled:true,excluded:['unknown']}},backup)
 assert(restored.recovered)
 assert.deepEqual(restored.room.extraPuppies,extraPuppies)
})
test('A capped attack history keeps all unpaid turns and rejects duplicate card IDs',async()=>{
 const {boundEvents,checkHandIds}=await import('../game/integrity.ts')
 const r={log:Array(120),queue:[],cues:Array(50),steals:Array(500),players:[{hand:[{id:'dup'}]},{hand:[{id:'dup'}]}],
  chain:Array.from({length:100},()=>({to:'a',added:3,remaining:2}))}
 assert.throws(()=>checkHandIds(r),/duplicate/)
 boundEvents(r)
 assert.equal(r.chain.length,64)
 assert.equal(r.chain.reduce((sum,l)=>sum+l.remaining,0),200)
 assert.deepEqual([r.log.length,r.cues.length,r.steals.length],[55,8,128])
})

test('Safari keeps the board scrollable across prompts and both pinned controls in its scrollport',async()=>{
 const {readFileSync}=await import('node:fs')
 const css=readFileSync('app/globals.css','utf8')
 assert.match(css,/main\.play:has\(\.hand\)\s*\{[^}]*overflow-y:\s*auto/)
 assert.doesNotMatch(css,/main\.play:has\(\.hand\):has\([^{}]*dialog[^{}]*\)\s*\{[^}]*overflow-y:\s*hidden/)
 assert.match(css,/main\.play:has\(\.hand\)\s*>\s*\.nav\s*\{[^}]*position:\s*sticky/)
 assert.match(css,/main\.play:has\(\.hand\)>.nav\s*\{[^}]*--hud-glass:var\(--table-edge\);--hud-blur:none/)
 assert.match(css,/main\.play\s*>\s*\.reactionTray\s*\{[^}]*position:\s*sticky/)
 assert.match(css,/\.board\s*\+\s*\.reactionTray\s*\{[^}]*overscroll-behavior-y:\s*auto/)
 // The pull rule must outrank the normal board's overscroll containment.
 assert.match(css,/main\.play:has\(\.board \.hand\):has\(>\.pullPuppy\)\s*\{[^}]*overscroll-behavior-y:\s*none/)
 assert.match(css,/main\.play:has\(\.board \.hand\):has\(>\.pullPuppy\[data-scrolled\]\)\s*\{[^}]*overscroll-behavior-y:\s*contain/)
 assert.match(css,/main\.play:has\(\.hand\)>\.pullPuppy\s*\{[^}]*position:relative[^}]*height:[^;]*var\(--reveal/)
 assert.match(css,/main\.play:has\(\.hand\)>\.pullPuppy \.pullEdge\s*\{[^}]*transform:none/)
})

test('Landing and lobby panels start opaque before room data arrives',async()=>{
 const {readFileSync}=await import('node:fs')
 const html=readFileSync('index.html','utf8')
 const css=readFileSync('app/globals.css','utf8')
 assert.match(html,/<meta name="color-scheme" content="only light">/)
 assert.match(css,/:root\s*\{[^}]*--paper:\s*#fff3d6\b/)
 assert.match(css,/\.paper\s*\{[^}]*background:\s*var\(--paper\)/)
 // The pop animation starts at 22% opacity. It belongs on the artwork only.
 for(const [,body] of css.matchAll(/\.(?:entry|paper|roster|rules)\s*\{([^}]*)\}/g))
  assert.doesNotMatch(body,/(?:^|;)\s*(?:animation(?:-name)?|opacity|filter)\s*:/)
})

test('Visual effects keep existing entrance animations attached and the logo shadow independent of filters',async()=>{
 const {readFileSync}=await import('node:fs')
 const css=readFileSync('app/globals.css','utf8')
 const calm=css.match(/\.calm \*[^{}]*\{([^}]*)\}/)?.[1]
 const reduced=css.match(/@media\(prefers-reduced-motion:reduce\)\s*\{[^{}]*\{([^}]*)\}/)?.[1]
 for(const rule of [calm,reduced]){
  assert.match(rule,/animation-duration:\s*0s!important/)
  assert.match(rule,/animation-delay:\s*0s!important/)
  assert.doesNotMatch(rule,/\banimation(?:-name)?:/)
 }
 assert.match(css,/\.hero \.logoArt::before\s*\{[^}]*mask:url\(\/puppies\.webp\)/)
 assert.doesNotMatch(css,/\.hero[^{]*\{[^}]*filter:\s*drop-shadow/)
})

test('Pages service worker cleans up legacy caches without serving old CSS',async()=>{
 const {cleanupScript}=await import('../worker/cache.ts')
 const {runInNewContext}=await import('node:vm')
 const handlers={},deleted=[],messages=[]
 let installed=false,claimed=false
 runInNewContext(cleanupScript('current'),{
  self:{addEventListener:(event,fn)=>{handlers[event]=fn},skipWaiting:async()=>{installed=true},
   clients:{claim:async()=>{claimed=true},matchAll:async()=>[{postMessage:m=>messages.push([m.type,m.build])}]}},
  caches:{keys:async()=>['ep-v1','exploding-puppies:css','puppy-panic:css','other-app'],delete:async key=>deleted.push(key)}
 })
 assert.equal(handlers.fetch,undefined)
 for(const event of ['install','activate']){
  let task
  handlers[event]({waitUntil:promise=>{task=promise}})
  await task
 }
 assert(installed&&claimed)
 assert.deepEqual(messages,[['ep-build','current']])
 assert.deepEqual(deleted,['ep-v1','exploding-puppies:css','puppy-panic:css'])
})

test('A network handoff cannot rewind the deal via an equal version or a newer lease',async()=>{
 const {acceptSnapshot}=await import('../app/transport.ts')
 const v={code:'ABCDEFG',me:'seat',version:17,step:8,leaseEpoch:7,round:1,pile:44,packs:['bark'],quick:false}
 const seen=[v.pile]
 let current=v
 for(const update of [
  {version:16,step:5,pile:31},{version:17,pile:40},{version:18,step:7,leaseEpoch:8,pile:43},
  {version:18,step:9,leaseEpoch:6,pile:31},{version:17,leaseEpoch:9},{version:18,packs:[]},
  {version:18,quick:true},{version:18,round:0,step:9},{version:19,me:'other'},
  {version:20,step:9,pile:43,leaseEpoch:8},{version:21,step:10,pile:44,leaseEpoch:8}
 ]){
  const incoming={...v,...update}
  if(acceptSnapshot(current,incoming,true)){current=incoming;seen.push(current.pile)}
 }
 assert.deepEqual(seen,[44,43,44])
 assert(acceptSnapshot(current,{...current,version:22,step:11,packs:[]}))
})
test('Touch release can rescue a stalled Safari unlock. Restore and mute fence detached graphs',async t=>{
 const fire=env(),contexts=[],levels=[]
 let attempts=0,starts=0,suspends=0,unblock,now=100
 t.mock.method(performance,'now',()=>now)
 window.AudioContext=class{
  currentTime=0
  state='suspended'
  destination={}
  constructor(){contexts.push(this)}
  resume(){
   attempts++
   if(attempts===1)return new Promise(done=>{unblock=done})
   this.state='running'
   return Promise.resolve()
  }
  async suspend(){suspends++;this.state='suspended'}
  async close(){this.state='closed'}
  createGain(){
   return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}},
    connect(dest){if(dest.detached)throw Error('output detached');this.output=dest},disconnect(){this.output=null}}
  }
  createOscillator(){
   return {frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(g){this.gain=g},
    disconnect(){this.gain=null},start(){assert.equal(this.gain.output.output,contexts.at(-1).destination);starts++},stop(){}}
  }
 }
 const audio=new GameAudio(),done=audio.mount(true,1,r=>levels.push(r))
 window.dispatchEvent(Object.assign(new Event('pointerdown'),{pointerType:'touch'}))
 assert.equal(attempts,1)
 await fire('touchend')
 audio.effect('join')
 audio.effect('join')
 assert.equal(starts,2)
 assert(audio.ready)
 await fire('pagehide')
 assert.equal(suspends,1)
 assert(!audio.ready)
 unblock();await Promise.resolve()
 assert.equal(starts,2)
 await fire('pageshow')
 assert(audio.ready)
 const ctx=contexts[0]
 ctx.state='interrupted';ctx.onstatechange()
 assert(!audio.ready)
 document.dispatchEvent(new Event('visibilitychange'))
 await Promise.resolve()
 assert(audio.ready)
 audio.restore()
 audio.chime([432])
 audio.chime([432])
 assert.equal(starts,3)
 ctx.state='closed';ctx.onstatechange()
 await fire('pointerdown')
 audio.effect('pass')
 assert.equal(contexts.length,2)
 assert.equal(starts,4)
 audio.toggle(false)
 await fire('pageshow')
 await fire('pointerdown')
 assert.equal(contexts.length,2)
 audio.toggle(true)
 audio.effect('toggle')
 await Promise.resolve()
 assert.equal(starts,6)
 assert.equal(levels.at(-1),true)
 // A running context with a frozen render clock needs a new graph.
 now+=600
 assert(!audio.ready)
 await fire('pointerdown')
 assert.equal(contexts.length,4)
 contexts.at(-1).destination.detached=true
 audio.restore()
 await Promise.resolve()
 assert.equal(contexts.length,5)
 audio.effect('join')
 assert.equal(starts,8)
 assert(audio.ready)
 done()
})

test('Lobby counts follow confirmed setup revisions across the 44, 31, 40, 43 handoff',async()=>{
 const {acceptSnapshot}=await import('../app/transport.ts')
 const {tableCounts}=await import('../game/model.ts')
 const {createRoom,view}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','a',{name:'Test'},123)
 const snapshot=(step,packs,curse=false)=>({
  ...view(r,'a',123),packs:['zombie',...packs],curse,version:step+5,step,leaseEpoch:7
 })
 const count=v=>Object.values(tableCounts(v,Math.max(2,v.players.length))).reduce((a,b)=>a+b,0)
 const current=snapshot(8,['good','implode','streak','bark'])
 const old=[snapshot(3,['bark'],true),snapshot(4,['good','implode','streak']),snapshot(5,['implode','streak','bark'])]
 assert.deepEqual([current,...old].map(count),[44,31,40,43])
 for(const v of old){
  assert(!acceptSnapshot(current,v))
  assert(!acceptSnapshot(current,{...v,version:current.version+1,leaseEpoch:8},true))
 }
 const updated={...old[2],step:9,version:current.version+1,leaseEpoch:8}
 assert(acceptSnapshot(current,updated,true))
 assert.equal(count(updated),43)
})

async function teamRoom(){
 const {createRoom,apply}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','guest0',{name:'Pup0'},0)
 for(let i=1;i<6;i++)apply(r,'guest'+i,{action:'join',name:'Pup'+i,dog:i},i)
 const ids=r.players.map(p=>p.id)
 r.players[0].wins=3
 r.players[4].played=2
 r.players[1].hand=[{k:'see',id:'solo'}]
 const pair={id:'pair',members:[ids[0],ids[4]],activeMember:ids[4],rotationIndex:1,
  hand:[{id:'a',k:'defuse'},{id:'b',k:'skip'}],layout:['b','a'],layoutVersion:3,
  protection:['favor'],dead:false,cause:null}
 const trio={id:'trio',members:[ids[2],ids[3],ids[5]],activeMember:ids[2],rotationIndex:0,
  hand:[{id:'c',k:'nope'}],layout:['c'],layoutVersion:0,protection:['attack','skip'],hipBat:2,dead:false,cause:null}
 r.teams=[trio,pair]
 r.phase='play'
 r.match='round1'
 r.active=pair.id
 r.queue=[{type:'insert',who:pair.id,k:'boom',controller:ids[0]},{type:'end',who:trio.id}]
 return r
}
test('Teams own one ordered hand and protection pool each while host and control stay individual',async()=>{
 const {accessFor,entities}=await import('../game/entities.ts')
 const {inventory}=await import('../game/integrity.ts')
 const r=await teamRoom(),[trio,pair]=r.teams
 const [host,solo,other,observer,active,last]=r.players.map(p=>accessFor(r,p.guest))
 assert.deepEqual(entities(r),[pair,r.players[1],trio])
 assert.deepEqual(inventory(r),{see:1,defuse:1,skip:2,nope:1,favor:1,attack:1,boom:1})
 assert.equal(host.entity,active.entity)
 assert.equal(host.entity,pair)
 assert.equal(solo.entity,r.players[1])
 assert.deepEqual([host.isHost,active.isHost,host.player.wins,active.player.played],[true,false,3,2])
 assert.equal(host.pending,r.queue[0])
 assert.equal(host.controls,true)
 assert.equal(active.controls,false)
 const before=structuredClone(trio)
 host.entity.layout.reverse()
 host.entity.layoutVersion++
 host.entity.protection.pop()
 assert.deepEqual(active.entity.layout,['a','b'])
 assert.deepEqual(trio,before)
 for(const peer of [other,observer,last]){
  assert.equal(peer.entity,trio)
  assert.equal(peer.controls,false)
  assert.equal(peer.pending,undefined)
 }
 assert.equal(solo.pending,undefined)
 assert.equal(accessFor(r,pair.id),undefined)
 for(const flag of ['bot','away','removed']){
  const seat=r.players[3]
  seat[flag]=true
  assert.equal(accessFor(r,seat.guest),undefined)
  seat[flag]=false
 }
 r.queue.shift()
 assert.equal(accessFor(r,'guest2').controls,true)
 assert.equal(accessFor(r,'guest0').pending,undefined)
 r.queue.shift()
 assert.equal(accessFor(r,'guest4').controls,true)
 assert.equal(accessFor(r,'guest0').controls,false)
})
test('Team snapshots preserve identities and reject conflicting membership, ownership and private state',async()=>{
 const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
 const r=await teamRoom(),checkpoint=serializeRoom(r)
 const restore=data=>snapshot({code:r.code,data,checkpoint})
 const saved=restore(checkpoint)
 assert.equal(saved.recovered,false)
 assert.deepEqual(saved.room,r)
 assert.equal(serializeRoom(saved.room),checkpoint)
 const aliased=structuredClone(r)
 aliased.teams[0].protection=aliased.teams[1].protection
 assert.throws(()=>serializeRoom(aliased),/Shared team storage/)
 for(const corrupt of [
  (t,p)=>{t.members[1]=p.members[0]},
  t=>{t.members[1]='missing'},
  t=>{t.members[1]=t.members[2]},
  t=>{t.members.push(t.members[0])},
  (t,p)=>{t.id=p.id},
  t=>{t.guest='duplicate'},
  (t,p,bad)=>{bad.players[0].guest=bad.players[4].guest},
  (t,p)=>{t.activeMember=p.activeMember},
  t=>{t.rotationIndex=3},
  (t,p,bad)=>{bad.active=p.activeMember},
  (t,p,bad)=>{bad.host=p.id},
  (t,p,bad)=>{bad.queue[0].controller=t.activeMember},
  (t,p,bad)=>{bad.queue[1].who=t.activeMember},
  (t,p,bad)=>{bad.queue[0].seen=[t.activeMember]},
  (t,p,bad)=>{bad.players[0].cursed=true},
  (t,p,bad)=>{bad.players[4].layout=p.layout},
  (t,p,bad)=>{bad.players[4].hand.push({id:'extra',k:'attack'})},
  (t,p)=>{t.hand[0].id=t.layout[0]=p.hand[0].id},
  t=>{t.protection.push('invalid')},
  t=>{t.layoutVersion=-1},
  (t,p)=>{p.layout=['a','a']}
 ]){
  const bad=structuredClone(r)
  corrupt(...bad.teams,bad)
  assert.throws(()=>serializeRoom(bad),/ownership|duplicate/i,String(corrupt))
  const recovered=restore(JSON.stringify(bad))
  assert(recovered.recovered,String(corrupt))
  assert.deepEqual(recovered.room,r)
 }
})
test('Team queues bind current card IDs, targets and steal slots to independent owners',async()=>{
 const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
 const r=await teamRoom(),[trio,pair]=r.teams
 trio.hand=[{id:'c',k:'feed'},{id:'d',k:'plusPlus'}]
 trio.layout=['d','c']
 const solo=r.players[1]
 solo.dead=true
 solo.cause='boom'
 const play={who:trio.id,cardId:'c',kind:'feed',target:solo.id,plusId:'d'}
 r.shuffles=[play]
 r.queue.push({type:'steal',who:trio.id,to:pair.id,ids:['1']})
 const load=()=>snapshot({code:r.code,data:JSON.stringify(r)}).room
 assert.equal(serializeRoom(load()),serializeRoom(r))
 for(const change of [{who:pair.id},{target:pair.activeMember},{target:'missing'},{cardId:'a'},{plusId:'solo'}]){
  r.shuffles=[{...play,...change}]
  assert.equal(load(),undefined)
 }
 r.shuffles=[play,play]
 assert.equal(load(),undefined)
 r.shuffles=[play]
 r.queue.at(-1).ids=['2']
 assert.equal(load(),undefined)
})
test('Ordinary saved rooms retain their exact payload and independent seat ownership',async()=>{
 const {serializeRoom,snapshot}=await import('../game/lifecycle.ts')
 const {accessFor,entities}=await import('../game/entities.ts')
 const {createRoom,apply}=await import('../game/engine.ts')
 const r=createRoom('ABCDEFG','guest',{name:'Host'},123)
 apply(r,'guest',{action:'bot'},124)
 apply(r,'guest',{action:'start'},125)
 const data=JSON.stringify(r),{room}=snapshot({code:r.code,data})
 assert.equal(serializeRoom(room),data)
 assert.equal(entities(room)[0],room.players[0])
 assert.equal(accessFor(room,'guest').entity,room.players[0])
})

test('Wake locks follow visibility and release even when a request settles after exit',async()=>{
 const fire=env()
 const {keepAwake}=await import('../app/wake.ts')
 const locks=[]
 const stop=keepAwake({async request(kind){
  assert.equal(kind,'screen')
  const lock={released:false,async release(){this.released=true}}
  locks.push(lock)
  return lock
 }})
 await fire('pageshow')
 assert.equal(locks.length,1)
 document.hidden=true
 document.dispatchEvent(new Event('visibilitychange'))
 assert(locks[0].released)
 document.hidden=false
 document.dispatchEvent(new Event('visibilitychange'))
 stop()
 await fire('pageshow')
 assert.equal(locks.length,2)
 assert(locks[1].released)
})

test('Returning to a tab summarizes only public deltas once and never crosses rounds',async t=>{
 const {leavingTable,recap}=await import('../app/recap.ts')
 let raw
 globalThis.sessionStorage={setItem:(_,data)=>raw=data,getItem:()=>raw,removeItem:()=>raw=undefined}
 t.after(()=>{delete globalThis.sessionStorage})
 const p={name:'Luna',dog:3,dead:false,draws:1,saves:0,played:1}
 const r={phase:'play',match:'first',turn:2,players:[p],hand:['boom'],log:[{text:'secret'}],resumeToken:'private'}
 leavingTable(r)
 assert.doesNotMatch(raw,/secret|private|boom|Luna/)
 assert.equal(recap(r),undefined)
 leavingTable(r)
 const next={...r,turn:4,players:[{...p,dead:true,draws:2}]}
 assert.equal(recap(next).text,'Luna is out · 2 turns · 1 draw')
 assert.equal(recap(next),undefined)
 leavingTable(r)
 assert.equal(recap({...next,match:'next'}),undefined)
})

test('Equal versions reject contradictory public or private state but tolerate clock refreshes',async()=>{
 const {acceptSnapshot}=await import('../app/transport.ts')
 const v={code:'ABCDEFG',me:'x',leaseEpoch:4,version:17,round:1,step:6,host:'x',active:'y',turn:2,
  direction:1,debt:1,hand:[{k:'nope',id:'private'}],layout:['private'],now:0}
 for(const delta of [{host:'y'},{active:'x'},{turn:3},{debt:3},{direction:-1},{hand:[]},{layout:[]}]){
  assert(!acceptSnapshot(v,{...v,...delta}))
 }
 assert(acceptSnapshot(v,{...v,now:20}))
 assert(acceptSnapshot(v,{...v,version:18,layout:[]}))
 assert(!acceptSnapshot(v,{...v,version:18,debt:2}))
})

test('An expired recovered decision forces a fresh read before input unlocks',async()=>{
 const {expiredOnReturn}=await import('../app/transport.ts')
 const v={phase:'play',now:500,prompt:{kind:'give',until:500}}
 assert(expiredOnReturn(v))
 assert(!expiredOnReturn({...v,now:499}))
 assert(!expiredOnReturn({...v,untimed:true}))
 assert(!expiredOnReturn({...v,pausedAt:490}))
 assert(!expiredOnReturn({...v,spectator:true}))
 assert(expiredOnReturn({...v,prompt:null,reactionUntil:500}))
 for(const kind of ['claim','watch','block']){
  assert(expiredOnReturn({...v,untimed:true,prompt:{kind,until:500}}))
  assert(expiredOnReturn({...v,prompt:{kind,until:600,passAt:500}}))
 }
})

test('Curse hides marked faces and card IDs only from their owner. Spectators cannot receive a private projection',async()=>{
 const {game}=await import('./team-fixture.mjs')
 const {r,give,show}=game(4,true,false,true)
 give(0,'dog4','dog5')
 const p=r.players[0]
 p.hand[0].mark=true
 const visible={...show(0),version:1}
 assert(validView(visible))
 assert(!validView({...visible,hand:[],legal:[]}))
 p.cursed=true
 const blind={...show(0),version:2}
 assert(validView(blind))
 assert.deepEqual(blind.hand,[])
 assert.deepEqual(blind.players[0].marks,[])
 assert(!validView({...visible,hand:visible.hand.map(c=>({...c,mark:false}))}))
 assert(!validView({...blind,hand:visible.hand,legal:visible.legal}))
 assert(!validView({...blind,layout:[p.hand[0].id]}))
 const {view}=await import('../game/engine.ts')
 const watch={...view(r,null,r.time),version:2}
 assert(validView(watch))
 for(const delta of [{choices:['dog5']},{layout:[]},{hand:visible.hand},{queuedShuffle:p.hand[0].id}])
  assert(!validView({...watch,...delta}))
 for(const publicView of [watch,show(1),show(2),show(3)]){
  assert.deepEqual(publicView.players[0].marks,['dog4'])
  assert(!JSON.stringify(publicView).includes('dog5'))
 }
 for(const v of [blind,watch,show(1)])for(const c of p.hand)assert(!JSON.stringify(v).includes(c.id))
})

test('A touch laptop keeps the Home logo and form until a software keyboard actually takes space',()=>{
 env()
 const viewport=Object.assign(new EventTarget(),{height:900,scale:1})
 Object.assign(window,{innerWidth:1440,innerHeight:900,visualViewport:viewport,
  matchMedia:q=>({matches:q.includes('coarse')}),cancelAnimationFrame(){}})
 const attrs=new Set()
 const panel=Object.assign(new EventTarget(),{offsetTop:60,
  style:{setProperty(){},removeProperty(){}},querySelector:q=>q==='input:focus'?{}:null,
  setAttribute:key=>attrs.add(key),removeAttribute:key=>attrs.delete(key)})
 const stop=bindHomeKeyboard(panel)
 panel.dispatchEvent(new Event('focusin'))
 panel.dispatchEvent(new Event('click'))
 assert.equal(attrs.has('data-editing'),false)
 viewport.height=540
 viewport.dispatchEvent(new Event('resize'))
 assert(attrs.has('data-editing'))
 viewport.height=900
 viewport.dispatchEvent(new Event('resize'))
 assert.equal(attrs.has('data-editing'),false)
 stop()
})

test('Safari hand follows the visible height through toolbar changes and rotation without resizing on zoom',t=>{
 env()
 const viewport=Object.assign(new EventTarget(),{height:848.5,scale:1})
 window.visualViewport=viewport
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 globalThis.ResizeObserver=class{observe(){} disconnect(){}}
 t.after(()=>{delete globalThis.getComputedStyle;delete globalThis.ResizeObserver})
 const styles=new Map()
 const board=Object.assign(new EventTarget(),{clientWidth:440,clientHeight:1136,scrollHeight:1136,scrollTop:0,
  matches:selector=>selector==='main.play:has(.hand)',
  style:{getPropertyValue:key=>styles.get(key)||'',setProperty:(key,v)=>styles.set(key,v),removeProperty:key=>styles.delete(key)}})
 const stop=preserveRoomScroll(board)
 const check=h=>assert.equal(styles.get('--board-viewport'),h+'px')
 check(848)
 for(const height of [956,372,848]){
  viewport.height=height
  viewport.dispatchEvent(new Event('resize'))
  check(height)
 }
 viewport.scale=2
 viewport.height=424
 viewport.dispatchEvent(new Event('resize'))
 check(848)
 stop()
 viewport.scale=1
 viewport.dispatchEvent(new Event('resize'))
 assert.equal(styles.size,0)
})

test('Large animated tables avoid full-screen backdrop blur during a decision',async()=>{
 const {readFileSync}=await import('node:fs')
 const css=readFileSync('app/globals.css','utf8')
 assert.match(css,/main\.play:not\(\.stillCards\) dialog\.shade:has\(\.decision\)\s*\{[^}]*backdrop-filter:none/)
 assert.match(css,/main\.play:has\(\.hand\)\s*\{[^}]*min\(100dvh,var\(--board-viewport,100dvh\)\)/)
})

test('Manual room reads allow docked Nope windows but preserve private decisions and paused seats',async()=>{
 const {allowsBoardPull}=await import('../app/room-scroll.ts')
 const board={phase:'play',prompt:null}
 const reaction={...board,prompt:{kind:'block'},pending:{until:5000}}
 assert(allowsBoardPull(board))
 assert(allowsBoardPull(reaction))
 assert(!allowsBoardPull({...reaction,pending:undefined}))
 assert(!allowsBoardPull({...reaction,prompt:{kind:'dig',draft:{}}}))
 assert(!allowsBoardPull({...reaction,pausedAt:0}))
 assert(!allowsBoardPull({...reaction,spectator:true}))
 assert(!allowsBoardPull({...board,phase:'end'}))
})

test('A board pull tracks the finger through bouncing scroll readings and leaves Nope controls alone',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 const tray={},styles=new Map()
 let onTray=true,reads=0
 const board=Object.assign(new EventTarget(),{
  scrollTop:0,querySelector:s=>s.includes('.reactionTray')?tray:null,
  closest:s=>onTray&&s.includes('.reactionTray')?tray:null
 })
 const puppy={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}}
 t.after(bindBoardPull(board,puppy,()=>{reads++;return new Promise(()=>{})}))
 function touch(type,y){
  const point={identifier:3,clientX:50,clientY:y}
  const event=Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})
  assert(board.dispatchEvent(event))
 }
 touch('start',0);touch('move',200);touch('end',200)
 assert.equal(reads,0)
 onTray=false
 touch('start',0)
 const heights=[]
 for(const [y,offset] of [[92,-62],[128,-24],[160,0],[160,-140],[160,-30],[185,-45],[100,0]]){
  board.scrollTop=offset
  touch('move',y)
  heights.push(parseFloat(styles.get('--stretch')))
 }
 assert.equal(puppy.dataset.pull,'pulling')
 assert(heights[0]<heights[1]&&heights[1]<heights[2])
 assert.equal(heights[2],heights[3])
 assert.equal(heights[3],heights[4])
 assert(heights[4]<heights[5]&&heights[5]>heights[6])
 touch('end',100)
 assert.equal(reads,0)
 touch('start',0);touch('move',180);board.scrollTop=-45;touch('end',180)
 assert.equal(reads,1)
})

test('Board buttons accept a pull without clicking on release, and keep real taps and keyboard activation',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 const timers=new Map()
 window.setTimeout=(fn,ms)=>{timers.set(ms,fn);return ms}
 window.clearTimeout=ms=>timers.delete(ms)
 let reloads=0,area='button'
 const board=Object.assign(new EventTarget(),{isConnected:true,scrollTop:0,querySelector:()=>null,
  matches:()=>true,style:{},closest:s=>s.split(',').includes(area)?board:null})
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}}}
 const stop=bindBoardPull(board,puppy,()=>({reload(){reloads++}}))
 t.after(stop)
 function touch(type,y=0,x=0){
  const point={identifier:1,clientX:x,clientY:y}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})))
 }
 const click=(detail=1)=>window.dispatchEvent(Object.assign(new Event('click',{cancelable:true}),{detail}))
 touch('start');touch('move',6);touch('end',6)
 assert(click())
 for(const dy of [45,190]){
  touch('start');touch('move',dy)
  assert.equal(puppy.dataset.pull,dy===190?'ready':'pulling')
  touch('move',-3);touch('end',-3)
  assert(!click())
  assert.equal(timers.size,0)
 }
 touch('start');touch('move',120);touch('end',120)
 window.dispatchEvent(new Event('pointerdown'))
 assert(click())
 touch('start');touch('move',120);touch('end',120)
 assert(click(0))
 touch('start');touch('move',8,65);touch('end',8,65)
 assert.equal(puppy.dataset.pull,undefined)
 assert(!click())
 for(area of ['.hand','.reactionTray','.actionDock','input','dialog']){
  touch('start');touch('move',195);touch('end',195)
  assert.equal(puppy.dataset.pull,undefined)
  assert(click())
 }
 area='button'
 touch('start');touch('move',176);touch('end',176)
 assert.equal(puppy.dataset.pull,'syncing')
 assert(!click())
 assert.equal(reloads,0)
 timers.get(520)()
 assert.equal(reloads,1)
})

test('Safari toolbar resizing during a flick does not restore the previous offset at the top',async t=>{
 const fire=env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 globalThis.ResizeObserver=class{observe(){} disconnect(){}}
 t.after(()=>{delete globalThis.getComputedStyle;delete globalThis.ResizeObserver})
 const board=Object.assign(new EventTarget(),{clientWidth:393,clientHeight:780,scrollHeight:1060,scrollTop:235})
 t.after(preserveRoomScroll(board))
 await fire('touchmove')
 board.scrollTop=96
 board.dispatchEvent(new Event('scroll'))
 board.clientHeight=714
 await fire('resize')
 board.scrollTop=0
 board.dispatchEvent(new Event('scroll'))
 assert.equal(board.scrollTop,0)
})

test('A flick that coasts to the top peeks once without arming, vibrating or refreshing',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 const fire=env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 let blocked=false,peeks=0,cancels=0,animation,height=19
 window.clearTimeout=()=>{}
 window.matchMedia=()=>({matches:false})
 const unexpected=()=>assert.fail('momentum activated refresh feedback or reload')
 window.navigator={vibrate:unexpected}
 const board=Object.assign(new EventTarget(),{scrollTop:260,scrollHeight:960,clientHeight:700,clientWidth:393,
  closest:s=>s==='.hand'?board:null,matches:()=>false,querySelector:()=>blocked?board:null})
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}},animate(frames){
  assert.deepEqual(frames.map(f=>f.height),['6px',height+6+'px','6px'])
  peeks++
  return animation={cancel(){cancels++}}
 }}
 const stop=bindBoardPull(board,puppy,unexpected,unexpected)
 t.after(stop)
 function event(type,ms,y=0){
  const point={identifier:7,clientX:100,clientY:y}
  const e=Object.assign(new Event(type,{cancelable:true}),{touches:type==='touchend'?[]:[point],changedTouches:[point]})
  Object.defineProperty(e,'timeStamp',{value:ms})
  assert(board.dispatchEvent(e))
 }
 function fling(end=95,at=115){
  board.scrollTop=260
  event('touchstart',0)
  board.scrollTop=178
  event('touchmove',50,95)
  board.scrollTop=at
  event('touchmove',88,166)
  event('touchend',end,166)
 }
 function coast(time=204){
  board.scrollTop=0
  event('scroll',time)
 }
 coast()
 fling(320);coast()
 fling();coast(1300)
 fling();await fire('pointerdown');coast()
 fling();await fire('orientationchange');coast()
 fling();blocked=true;coast();blocked=false
 assert.equal(peeks,0)
 fling()
 assert.equal(peeks,0)
 coast();coast()
 assert.equal(peeks,1)
 assert.equal(puppy.dataset.pull,undefined)
 assert.equal(board.scrollTop,0)
 animation.onfinish()
 assert.deepEqual(puppy.dataset,{})
 fling(95,0)
 assert.equal(peeks,2)
 await fire('touchstart')
 assert.equal(cancels,2)
 for(const [width,h,expected] of [[320,568,16],[440,908,22],[932,390,19],[1024,768,26]]){
  window.visualViewport={width,height:h,scale:1}
  height=expected
  fling();coast()
  assert.equal(puppy.dataset.peek,'')
  animation.onfinish()
 }
 assert.deepEqual(puppy.dataset,{})
})

test('A gentle coast shows only the yellow edge, even when the last move is below the pull threshold',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 const fire=env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 let reduced=false,peeks=0
 window.matchMedia=()=>({matches:reduced})
 const unexpected=()=>assert.fail('light momentum triggered feedback or refresh')
 window.navigator={vibrate:unexpected}
 const board=Object.assign(new EventTarget(),{scrollTop:18,scrollHeight:900,clientHeight:715,clientWidth:393,
  closest:()=>null,matches:()=>false,querySelector:()=>null})
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}},animate(frames){
  assert.equal(puppy.dataset.peek,'light')
  assert.equal(puppy.dataset.pull,undefined)
  assert.deepEqual(frames.map(f=>f.height),['6px','10px','6px'])
  peeks++
  return {cancel(){}}
 }}
 t.after(bindBoardPull(board,puppy,unexpected,unexpected))
 function event(type,ms,y=0){
  const point={identifier:1,clientX:50,clientY:y}
  const e=Object.assign(new Event(type,{cancelable:true}),{touches:type==='touchend'?[]:[point],changedTouches:[point]})
  Object.defineProperty(e,'timeStamp',{value:ms})
  assert(board.dispatchEvent(e))
 }
 function light(end=100,last=16){
  board.scrollTop=18
  event('scroll',0)
  event('touchstart',1)
  event('touchmove',30,5)
  assert.equal(puppy.dataset.scrolled,undefined)
  board.scrollTop=3
  event('touchmove',75,14)
  event('touchmove',90,last)
  assert.equal(puppy.dataset.scrolled,undefined)
  event('touchend',end,last)
  assert.equal(puppy.dataset.peek,undefined)
  board.scrollTop=0
  event('scroll',end+45)
  event('scroll',end+60)
 }
 light(100,13) // A one-pixel reversal cannot turn the native spring back on.
 light(250)
 reduced=true
 light()
 reduced=false
 assert.equal(peeks,0)
 light()
 assert.equal(peeks,1)
 await fire('pointerdown')
 assert.deepEqual(puppy.dataset,{})
})

test('Spring height follows residual velocity and only a held pull can signal or refresh',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 window.matchMedia=()=>({matches:false})
 let animation,pulses=0
 window.navigator={vibrate:()=>{pulses++;return true}}
 const board=Object.assign(new EventTarget(),{scrollTop:100,scrollHeight:925,clientHeight:715,clientWidth:393,
  closest:()=>null,matches:()=>false,querySelector:()=>null})
 const styles=new Map()
 const puppy={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)},
  animate(frames,duration){
   assert.equal(puppy.dataset.pull,undefined)
   assert.equal(frames[0].height,'6px')
   assert.equal(frames.at(-1).height,'6px')
   return animation={cancel(){},duration,height:parseFloat(frames[1].height)-6,kind:puppy.dataset.peek}
  }}
 t.after(bindBoardPull(board,puppy,()=>assert.fail('momentum or reversed pull refreshed')))
 function send(type,time,clientY=0){
  const point={identifier:2,clientX:45,clientY}
  const e=Object.assign(new Event(type,{cancelable:true}),{touches:type==='touchend'?[]:[point],changedTouches:[point]})
  Object.defineProperty(e,'timeStamp',{value:time})
  assert(board.dispatchEvent(e))
  return parseFloat(styles.get('--stretch'))
 }
 function land(speed,delay=40,offset){
  board.scrollTop=100
  send('touchstart',0)
  board.scrollTop=25
  send('touchmove',40,75)
  board.scrollTop=20
  send('touchmove',80,75+40*speed)
  send('touchend',85,75+40*speed)
  if(offset!==undefined){board.scrollTop=offset;send('scroll',105)}
  board.scrollTop=0
  send('scroll',85+delay)
  assert(animation)
  const result=animation
  animation.onfinish()
  animation=undefined
  return result
 }
 const levels=[.1,.25,.45,.75,1,3,10].map(v=>land(v))
 assert.deepEqual(levels.map(a=>a.kind),['light','light','','','','',''])
 for(let i=1;i<6;i++){
  assert(levels[i].height>levels[i-1].height)
  assert(levels[i].duration>levels[i-1].duration)
 }
 assert.equal(levels[5].height,19)
 assert.equal(levels[6].height,19)
 assert(land(.8,300).height<land(.8).height)
 assert(land(.8,40,18).height<land(.8,40,2).height)
 assert.equal(pulses,0)
 send('touchstart',500)
 let previous=0,gain=Infinity
 for(let y=12;y<=432;y+=4){
  const h=send('touchmove',500+y,y)
  if(y>12)assert(h>=previous&&h-previous<=gain+1e-8)
  assert.equal(Number(styles.get('--tension')),Math.min(1,h/105))
  assert.equal(pulses,y>=176?1:0)
  if(y>12)gain=h-previous
  previous=h
 }
 assert.equal(previous,180)
 const halfway=send('touchmove',980,88)
 assert.equal(puppy.dataset.pull,'pulling')
 assert(Number(styles.get('--tension'))<.5)
 send('touchmove',1020,200)
 assert.equal(puppy.dataset.pull,'ready')
 assert.equal(send('touchmove',1060,88),halfway)
 send('touchend',1080,88)
 assert.equal(pulses,1)
 assert.equal(styles.size,0)
})

test('One swipe can scroll from the hand into a pull, counting only travel past the top',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 window.matchMedia=()=>({matches:true})
 let held=false,reads=0,signals=0
 const board=Object.assign(new EventTarget(),{scrollTop:260,scrollHeight:960,clientHeight:700,
  closest:s=>s==='.hand'?board:null,querySelector:s=>held&&s.includes('[data-arranging]')?board:null})
 const styles=new Map()
 const puppy={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}}
 t.after(bindBoardPull(board,puppy,()=>{reads++;return new Promise(()=>{})},()=>signals++))
 function touch(type,y,offset,x=0){
  board.scrollTop=offset
  const point={identifier:7,clientX:x,clientY:y}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})))
 }
 function scroll(){
  touch('start',0,260);touch('move',90,170);touch('move',225,35)
  assert.equal(puppy.dataset.pull,undefined)
 }
 scroll();touch('end',225,35)
 board.scrollTop=0;board.dispatchEvent(new Event('scroll'))
 assert.equal(puppy.dataset.pull,undefined)
 touch('start',0,260);touch('move',15,260,80);touch('move',340,0);touch('move',550,0);touch('end',550,0)
 touch('start',0,260);held=true;touch('move',320,0);held=false;touch('move',550,0);touch('end',550,0)
 assert.equal(signals,0)
 scroll();touch('move',310,0)
 assert.equal(puppy.dataset.pull,'pulling')
 assert.equal(styles.get('--pull'),'0.5')
 touch('move',435,-5)
 assert.equal(signals,0)
 touch('move',436,0)
 assert.equal(puppy.dataset.pull,'ready')
 touch('move',400,0);touch('end',400,0)
 assert.equal(reads,0)
 scroll();touch('move',260,0);touch('move',350,0);touch('move',436,0)
 assert.equal(signals,2)
 assert.equal(reads,0)
 touch('end',436,0)
 assert.equal(reads,1)
})

test('Safari hands the top edge to the puppy before a flick lands and restores bottom bounce on reversal',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 window.matchMedia=()=>({matches:false})
 const board=Object.assign(new EventTarget(),{scrollTop:260,scrollHeight:960,clientHeight:700,clientWidth:393,
  closest:s=>s==='.hand'?board:null,matches:()=>false,querySelector:()=>null})
 let peeks=0
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}},animate(){
  assert.equal(puppy.dataset.scrolled,undefined)
  peeks++
  return {cancel(){}}
 }}
 const unexpected=()=>assert.fail('unexpected refresh or feedback')
 t.after(bindBoardPull(board,puppy,unexpected,unexpected))
 function touch(type,y,ms){
  const point={identifier:1,clientX:100,clientY:y}
  const e=Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})
  Object.defineProperty(e,'timeStamp',{value:ms})
  assert(board.dispatchEvent(e))
 }
 function scroll(y,native,ms){
  board.scrollTop=y
  const e=new Event('scroll')
  Object.defineProperty(e,'timeStamp',{value:ms})
  board.dispatchEvent(e)
  assert.equal('scrolled' in puppy.dataset,native)
  assert.equal(board.scrollTop,y)
 }
 touch('start',100,0)
 touch('move',140,30)
 assert.equal(puppy.dataset.scrolled,undefined)
 scroll(220,false,40)
 touch('move',120,50)
 scroll(240,true,60)
 touch('move',200,80)
 scroll(160,false,82)
 touch('end',200,85)
 scroll(48,false,120)
 scroll(2,false,150)
 assert.equal(peeks,0)
 scroll(0,false,180)
 scroll(0,false,190)
 assert.equal(peeks,1)
 assert.equal(puppy.dataset.pull,undefined)
 scroll(50,true,250)
 touch('start',100,300)
 touch('move',125,320)
 touch('end',125,330)
 scroll(25,false,340)
 touch('start',150,350)
 assert.equal(puppy.dataset.scrolled,'')
 touch('move',110,380)
 scroll(80,true,390)
 assert.equal(peeks,1)
})

test('Safari keeps the native spring through the return from bottom overscroll',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 const board=Object.assign(new EventTarget(),{scrollTop:260,scrollHeight:960,clientHeight:700,
  closest:()=>null,querySelector:()=>null})
 const puppy={dataset:{},style:{removeProperty(){}}}
 t.after(bindBoardPull(board,puppy,()=>assert.fail('unexpected refresh')))
 function touch(type,y){
  const point={identifier:2,clientX:110,clientY:y}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{touches:[point]})))
 }
 function scroll(y){
  board.scrollTop=y
  board.dispatchEvent(new Event('scroll'))
  assert.equal(board.scrollTop,y)
  assert.equal('scrolled' in puppy.dataset,y>260)
 }
 touch('start',430)
 touch('move',290)
 scroll(328)
 touch('move',291)
 assert.equal(puppy.dataset.scrolled,'')
 scroll(327)
 scroll(302)
 scroll(260.5)
 scroll(235)
 touch('cancel',395)
})

test('One finger can repeatedly leave and return to the puppy without carrying a previous pull into release',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 window.matchMedia=()=>({matches:true})
 let signals=0,reads=0
 const board=Object.assign(new EventTarget(),{scrollTop:0,scrollHeight:960,clientHeight:700,
  closest:()=>null,querySelector:()=>null})
 const styles=new Map()
 const puppy={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}}
 t.after(bindBoardPull(board,puppy,()=>{reads++;return new Promise(()=>{})},()=>signals++))
 function touch(type,y,offset=0,x=100){
  board.scrollTop=offset
  const point={identifier:3,clientX:x,clientY:y}
  const e=Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})
  assert(board.dispatchEvent(e))
  return puppy.dataset.pull
 }
 touch('start',300)
 assert.equal(touch('move',480),'ready')
 assert.equal(touch('move',305,0,112),'pulling')
 assert.equal(touch('move',275),undefined)
 assert.equal(styles.size,0)
 for(let i=0;i<3;i++){
  assert.equal(touch('move',110,190),undefined)
  assert.equal(touch('move',255,45),undefined)
  assert.equal(touch('move',350),'pulling')
  assert.equal(styles.get('--pull'),'0.5')
  assert.equal(touch('move',476),'ready')
  assert.equal(touch('move',290,10),undefined)
 }
 touch('end',290,10)
 assert.equal(signals,1)
 assert.equal(reads,0)
 // Native scrolling can trail the touch event by one sample. The last
 // 27px must not be subtracted from the next move a second time.
 touch('start',74,249)
 touch('move',233,90)
 touch('move',265,90)
 touch('move',328,27)
 assert.equal(touch('move',360),'pulling')
 touch('end',360)
 assert.equal(reads,0)
 touch('start',415,120)
 touch('move',245,290)
 touch('move',300,235)
 assert.equal(touch('move',585),'pulling')
 assert.equal(touch('move',711),'ready')
 touch('end',711)
 assert.equal(signals,2)
 assert.equal(reads,1)
})

test('Safari leaves bottom bounce native, including swipes starting on cards and restored scroll offsets',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 const board=Object.assign(new EventTarget(),{scrollTop:260,scrollHeight:960,clientHeight:700,
  closest:()=>board,querySelector:()=>null})
 const puppy={dataset:{},style:{removeProperty(){}}}
 const stop=bindBoardPull(board,puppy,()=>assert.fail('unexpected refresh'))
 assert.equal(puppy.dataset.scrolled,'')
 for(const y of [330,286,260,60,0,-30,0,10]){
  board.scrollTop=y
  board.dispatchEvent(new Event('scroll'))
  assert.equal('scrolled' in puppy.dataset,y>0)
  assert.equal(board.scrollTop,y)
 }
 stop()
 assert.deepEqual(puppy.dataset,{})
})

test('A short board can reverse through the closing puppy strip and pull again before it settles',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 const style={setProperty(){},removeProperty(){}}
 const section={dataset:{},style}
 const board=Object.assign(new EventTarget(),{scrollTop:0,scrollHeight:900,clientHeight:900,
  closest:()=>null,querySelector:s=>s==='.board'?section:null})
 const puppy={dataset:{},style,offsetHeight:6}
 t.after(bindBoardPull(board,puppy,()=>assert.fail('unexpected refresh')))
 function touch(type,y){
  const point={identifier:1,clientX:113,clientY:y}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{touches:[point]})))
 }
 touch('start',320);touch('move',228)
 assert.equal(section.dataset.lifting,'')
 touch('move',450)
 assert.equal(puppy.dataset.pull,'pulling')
 assert.equal(section.dataset.lifting,undefined)
 board.scrollHeight=937;puppy.offsetHeight=82
 touch('move',218);touch('move',193)
 assert.equal(puppy.dataset.pull,undefined)
 assert.equal(section.dataset.lifting,'')
 touch('move',405)
 assert.equal(puppy.dataset.pull,'pulling')
 touch('cancel',405)
 assert.deepEqual(puppy.dataset,{})
 assert.deepEqual(section.dataset,{})
})

test('A short hand yields to upward swipes without refreshing, moving a held card or changing scroll range',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 let dragging=false
 const styles=new Map()
 const section={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}}
 const board=Object.assign(new EventTarget(),{scrollTop:0,scrollHeight:900,clientHeight:900,
  closest:s=>s==='.hand'?section:null,
  querySelector:s=>s==='.board'||dragging&&s.includes('[data-arranging]')?section:null})
 const puppy={dataset:{},style:{removeProperty(){}}}
 const stop=bindBoardPull(board,puppy,()=>assert.fail('hand triggered a refresh'))
 t.after(stop)
 function touch(type,dy=0){
  const point={identifier:1,clientX:120,clientY:440+dy}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})))
 }
 touch('start');touch('move',205);touch('end',205)
 touch('start');dragging=true;touch('move',-120);dragging=false
 assert.equal(styles.size,0)
 touch('start');touch('move',-92)
 assert.equal(styles.get('--lift'),'-32px')
 touch('move',-172)
 assert(parseFloat(styles.get('--lift'))<-32&&parseFloat(styles.get('--lift'))>-64)
 touch('end',-172)
 assert.equal(styles.size,0)
 assert.deepEqual(section.dataset,{})
 touch('start');touch('move',-72);touch('cancel')
 assert.equal(styles.size,0)
 touch('start');touch('move',-72);board.scrollHeight=920;touch('move',-96)
 assert.equal(styles.size,0)
 assert.equal(board.scrollTop,0)
 assert.deepEqual(puppy.dataset,{})
})

test('The puppy signals once at 105px of reveal, disarms on a slow reversal and checks release position',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.clearTimeout=()=>{}
 const signals=[],styles=new Map()
 window.navigator={vibrate:ms=>{signals.push(ms);return true}}
 const board=Object.assign(new EventTarget(),{scrollTop:0,closest:()=>null,querySelector:()=>null})
 const puppy={dataset:{},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}}
 let reads=0
 t.after(bindBoardPull(board,puppy,()=>{reads++;return new Promise(()=>{})},()=>signals.push('tap')))
 function touch(type,dy){
  const point={identifier:7,clientX:90,clientY:200+dy}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})))
 }
 for(const dy of [88,120,160,175]){
  touch('start',0);touch('move',dy)
  assert.equal(puppy.dataset.pull,'pulling')
  touch('end',dy)
 }
 assert.deepEqual(signals,[])
 touch('start',0);touch('move',176)
 assert.equal(styles.get('--stretch'),'105px')
 assert.equal(puppy.dataset.pull,'ready')
 for(let i=177;i<=211;i++)touch('move',i)
 for(let i=210;i>=196;i--)touch('move',i)
 assert.equal(puppy.dataset.pull,'pulling')
 touch('end',196)
 assert.deepEqual(signals,[14])
 delete window.navigator.vibrate
 touch('start',0);touch('move',180);touch('move',175)
 assert.equal(puppy.dataset.pull,'pulling')
 touch('end',175)
 touch('start',0);touch('move',206);touch('end',190)
 touch('start',0);touch('move',176);touch('end',175)
 assert.equal(reads,0)
 window.navigator.vibrate=()=>{throw Error('Blocked')}
 touch('start',0);touch('move',190);touch('move',125);touch('move',180)
 assert.equal(puppy.dataset.pull,'ready')
 touch('end',179)
 assert.equal(reads,1)
 assert.deepEqual(signals,[14,'tap','tap','tap','tap'])
})

test('The puppy reload hint is consumed once without changing the URL or storing a board',async()=>{
 const {reloadBoard,takeBoardReload}=await import('../app/room-scroll.ts')
 env()
 let count=0
 const history=window.history={state:{keep:true},replaceState(state,title,url){
  assert.equal(url,undefined)
  this.state=state
 }}
 window.location={reload(){count++}}
 assert(!takeBoardReload())
 assert(reloadBoard())
 assert.equal(count,1)
 assert.deepEqual(Object.keys(history.state),['keep','puppyReload'])
 assert(takeBoardReload())
 assert.deepEqual(history.state,{keep:true})
 assert(!takeBoardReload())
 history.state.puppyReload=Date.now()-60000
 assert(!takeBoardReload())
 assert.deepEqual(history.state,{keep:true})
 window.location.reload=()=>{throw Error('Navigation disabled')}
 assert(!reloadBoard())
 assert.deepEqual(history.state,{keep:true})
 history.replaceState=()=>{throw Error('History disabled')}
 assert(!reloadBoard())
 assert.equal(count,1)
})

test('A full puppy reload waits for the flight and yields to new input or a changed board',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 const fire=env()
 let timer,blocked=false,reloads=0
 globalThis.getComputedStyle=()=>({overflowY:'visible'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.setTimeout=(fn,ms)=>{assert.equal(ms,520);timer=fn;return 1}
 window.clearTimeout=()=>{timer=undefined}
 const page=document.scrollingElement={scrollTop:0}
 const board=Object.assign(new EventTarget(),{isConnected:true,matches:()=>true,
  closest:()=>null,querySelector:()=>blocked?{}:null})
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}}}
 const stop=bindBoardPull(board,puppy,()=>({reload(){reloads++}}))
 t.after(stop)
 function pull(){
  for(const [type,y] of [['start',0],['move',192],['end',192]]){
   const point={identifier:1,clientX:10,clientY:y}
   assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
    touches:type==='end'?[]:[point],changedTouches:[point]})))
  }
  assert.equal(puppy.dataset.pull,'syncing')
 }
 for(const event of ['pointerdown','touchstart','orientationchange','pagehide']){
  pull();await fire(event);timer()
 }
 pull();blocked=true;timer();blocked=false
 pull();page.scrollTop=90;timer();page.scrollTop=0
 pull();board.isConnected=false;timer();board.isConnected=true
 pull()
 assert.equal(reloads,0)
 timer()
 assert.equal(reloads,1)
 pull();stop()
 assert.equal(timer,undefined)
})

test('Puppy refresh repairs stale Safari board bounds only after an uninterrupted pull',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 const fire=env()
 const viewport=window.visualViewport={scale:1,height:748.5}
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 let timer,resolve,blocked=false
 window.setTimeout=fn=>{timer=fn;return 1}
 window.clearTimeout=()=>{timer=undefined}
 const writes=[],styles=new Map()
 const board=Object.assign(new EventTarget(),{
  isConnected:true,scrollTop:0,matches:s=>s==='main.play:has(.hand)',
  closest:()=>null,querySelector:()=>blocked?{}:null,
  style:{
   getPropertyValue:k=>styles.get(k)||'',
   setProperty(k,v){writes.push([k,v]);styles.set(k,v)},
   removeProperty(k){writes.push([k]);styles.delete(k)},
   get overflowY(){return styles.get('overflow-y')||''}
  }
 })
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}}}
 const stop=bindBoardPull(board,puppy,()=>new Promise(done=>{resolve=done}))
 t.after(stop)
 function pull(){
  for(const [type,y] of [['start',0],['move',192],['end',192]]){
   const point={identifier:1,clientX:10,clientY:y}
   const event=Object.assign(new Event('touch'+type,{cancelable:true}),{
    touches:type==='end'?[]:[point],changedTouches:[point]})
   assert(board.dispatchEvent(event))
  }
  assert.equal(puppy.dataset.pull,'syncing')
 }
 async function finish(){
  resolve()
  await Promise.resolve()
  assert.deepEqual(writes,[])
  timer()
  assert.equal(puppy.dataset.pull,undefined)
 }
 const key='--board-viewport'
 styles.set(key,'956px')
 pull()
 await finish()
 assert.deepEqual(writes.splice(0),[[key,'748px']])
 pull()
 await finish()
 assert.deepEqual(writes,[])
 styles.set('overflow-y','hidden')
 pull()
 await finish()
 assert.deepEqual(writes.splice(0),[['overflow-y']])
 styles.set(key,'956px')
 for(const type of ['pointerdown','touchstart','wheel','keydown','orientationchange','pagehide']){
  pull()
  await fire(type)
  await finish()
  assert.deepEqual(writes,[],type)
 }
 pull();board.scrollTop=85
 await finish()
 assert.equal(board.scrollTop,85)
 board.scrollTop=0
 pull();blocked=true
 await finish()
 blocked=false
 pull();viewport.scale=2
 await finish()
 viewport.scale=1
 pull();stop();resolve()
 await Promise.resolve()
 assert.equal(timer,undefined)
 assert.deepEqual(writes,[])
})

test('Diagonal board pulls tolerate initial drift and follow vertical travel through release',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 window.clearTimeout=clearTimeout
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 let row=true
 const board=Object.assign(new EventTarget(),{scrollTop:0,clientHeight:680,scrollHeight:960,closest:selector=>row&&selector.includes('.tableplayers')?board:null,querySelector:()=>null})
 const puppy={dataset:{},style:{setProperty(){},removeProperty(){}}}
 let reads=0
 t.after(bindBoardPull(board,puppy,()=>{reads++;return undefined}))
 function touch(type,x,y){
  const point={identifier:1,clientX:180+x,clientY:140+y}
  assert(board.dispatchEvent(Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:[point],changedTouches:[point]})))
  return puppy.dataset.pull
 }
 for(const side of [-1,1]){
  touch('start',0,0)
  touch('move',side*32,9)
  assert.equal(touch('move',side*140,190),undefined)
  touch('end',side*140,190)
  touch('start',0,0)
  assert.equal(touch('move',side*80,80),'pulling')
  touch('end',side*160,150)
  assert.equal(reads,0)
 }
 row=false
 for(const side of [-1,1]){
  touch('start',0,0)
  touch('move',side*130,3)
  touch('end',side*160,4)
  assert.equal(reads,0)
 }
 for(const side of [-1,1]){
  const before=reads
  touch('start',0,0)
  touch('move',side*13,10)
  assert.equal(touch('move',side*20,22),'pulling')
  assert.equal(touch('move',side*94,86),'pulling')
  assert.equal(touch('move',side*145,175),'pulling')
  assert.equal(touch('move',side*148,176),'ready')
  assert.equal(reads,before)
  touch('end',side*154,180)
  assert.equal(reads,before+1)
  // Almost horizontal at first, continuing past 45 degrees from vertical.
  touch('start',-side*145,0)
  touch('move',-side*65,15)
  assert.equal(touch('move',side*12,54),'pulling')
  assert.equal(touch('move',side*130,176),'ready')
  touch('end',side*140,179)
  assert.equal(reads,before+2)
 }
})

test('Board pull waits for a deliberate top-edge release, coalesces repeats and leaves native gestures alone',async t=>{
 const {bindBoardPull}=await import('../app/room-scroll.ts')
 env()
 globalThis.getComputedStyle=()=>({overflowY:'auto'})
 t.after(()=>{delete globalThis.getComputedStyle})
 window.visualViewport={scale:1}
 let settle
 Object.assign(window,{setTimeout:fn=>{settle=fn;return 1},clearTimeout:()=>{settle=undefined}})
 let excluded=false,modal=false,reads=0,finish
 const board=Object.assign(new EventTarget(),{scrollTop:0,closest:()=>excluded?board:null,querySelector:()=>modal?{}:null})
 const styles=new Map()
 const puppy={dataset:{},style:{setProperty:(key,v)=>styles.set(key,v),removeProperty:key=>styles.delete(key)}}
 const stop=bindBoardPull(board,puppy,()=>{reads++;return new Promise(resolve=>{finish=resolve})})
 t.after(stop)
 function touch(type,y=0,x=0,count=1){
  const point={identifier:1,clientX:x,clientY:y}
  const event=Object.assign(new Event('touch'+type,{cancelable:true}),{
   touches:type==='end'?[]:Array(count).fill(point),changedTouches:[point]})
  assert(board.dispatchEvent(event))
 }
 function pull(){
  touch('start');touch('move',192);touch('end',192)
 }
 board.scrollTop=20
 touch('start');board.scrollTop=0;touch('move',200);touch('end',200)
 excluded=true;pull();excluded=false
 modal=true;pull();modal=false
 window.visualViewport.scale=2;pull();window.visualViewport.scale=1
 for(const [y,x,count] of [[-40,0,1],[18,55,1],[100,0,2]]){
  touch('start');touch('move',y,x,count);touch('move',200);touch('end',200)
 }
 touch('start');touch('move',11)
 assert.equal(puppy.dataset.pull,undefined)
 touch('move',12)
 assert.equal(styles.get('--pull'),'0')
 touch('move',50)
 assert.equal(styles.get('--pull'),'0.5')
 assert.equal(puppy.dataset.pull,'pulling')
 touch('move',45);touch('end',45)
 assert.equal(styles.has('--pull'),false)
 assert.equal(styles.has('--stretch'),false)
 touch('start');touch('move',88)
 assert.equal(puppy.dataset.pull,'pulling')
 touch('move',176)
 assert.equal(puppy.dataset.pull,'ready')
 window.dispatchEvent(new Event('orientationchange'))
 touch('end',176)
 assert.equal(puppy.dataset.pull,undefined)
 touch('start');board.scrollTop=-95;touch('move',160)
 assert.equal(styles.get('--stretch'),'95px')
 board.scrollTop=-210;touch('move',440)
 assert.equal(styles.get('--stretch'),'180px')
 board.scrollTop=0;touch('move',20)
 assert.equal(puppy.dataset.pull,'pulling')
 touch('end',20)
 touch('start');touch('move',190);touch('cancel');touch('end',190)
 touch('start');touch('move',190);modal=true;touch('end',190);modal=false
 assert.equal(reads,0)
 touch('start');touch('move',190)
 assert.equal(puppy.dataset.pull,'ready')
 assert.equal(reads,0)
 assert.equal(styles.get('--pull'),'1')
 const launchHeight=styles.get('--stretch')
 touch('end',190)
 assert.equal(puppy.dataset.pull,'syncing')
 assert.equal(styles.get('--stretch'),launchHeight)
 pull()
 assert.equal(reads,1)
 finish()
 await Promise.resolve()
 assert.equal(puppy.dataset.pull,'syncing')
 settle()
 assert.equal(styles.size,0)
 assert.equal(puppy.dataset.pull,undefined)
 pull()
 assert.equal(reads,2)
 stop()
 finish()
 await Promise.resolve()
 assert.equal(settle,undefined)
 assert.equal(puppy.dataset.pull,undefined)
 pull()
 assert.equal(reads,2)
})
