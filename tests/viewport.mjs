// Run from the repo root with Playwright available via NODE_PATH, without changing the app dependencies.
// node tests/viewport.mjs [webkit|chromium]
import {createRequire} from 'node:module'
import {build,preview} from 'vite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const playwright=createRequire(import.meta.url)('playwright')
const sizes=[[360,800],[375,667],[390,844],[402,874],[440,956],[768,1024],[768,1366],[1080,1920]]
const outDir=mkdtempSync(join(tmpdir(),'puppy-viewports-'))
const config={configFile:false,logLevel:'warn',build:{outDir,emptyOutDir:true},
 plugins:[{name:'viewport-fixtures',transformIndexHtml:{order:'pre',handler:html=>html.replace('/app/main.tsx','/tests/viewport.jsx')}}]}
const engine=process.argv[2]||'webkit'
let browser,server
const failures=[]
try{
 await build(config)
 server=await preview({...config,preview:{host:'127.0.0.1',port:0}})
 browser=await playwright[engine].launch({executablePath:process.env.BROWSER_PATH})
 for(const mobile of [true,false]){
  const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  page.on('pageerror',error=>{console.error(error.message);failures.push(error.message)})
  page.on('console',msg=>{if(msg.type()==='error')failures.push(msg.text().slice(0,220))})
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(()=>window.renderFixture!==undefined)
  for(const [w,h] of mobile?sizes.slice(0,6):sizes.slice(6)){
   for(const [width,height] of [[w,h],[h,w]]){
    await page.setViewportSize({width,height})
    // Browser emulation has zero hardware insets. Exercise both flat and notched layouts.
    await page.evaluate(notch=>{
     const insets=innerWidth<innerHeight?[59,0,34,0]:[0,59,21,59]
     for(const [i,edge] of ['top','right','bottom','left'].entries()){
      document.documentElement.style.setProperty('--safe-'+edge,(notch?insets[i]:0)+'px')
     }
    },w>=390&&w<=440)
    for(const screen of ['home','join','lobby','settings','stats','board','preview','target','single']){
     const key=engine+' '+width+'x'+height+' '+screen
     try{
      await page.evaluate(async screen=>{
       window.renderFixture(screen)
       await document.fonts.ready
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      },screen)
      if(screen==='preview'||screen==='board')await page.locator('.inhand').first().click()
      if(screen==='board'){
       assert.deepEqual((await page.evaluate(measure,'hand')).errors,[])
       await page.locator('.chooseTarget').click()
      }
      const result=await page.evaluate(measure,screen)
      if(screen==='target')console.log(key,result)
      assert.deepEqual(result.errors,[])
      if(screen==='board'){
       await page.locator('.targets .option').last().click()
       assert.match(await page.locator('.chooseTarget').innerText(),/Puppy 9/)
      }
      if(screen==='target'){
       if(width>=1024){
        const popup=page.locator('.modal')
        await popup.evaluate(el=>el.style.maxWidth='440px')
        const small=await page.evaluate(measure,screen)
        assert.equal(small.cols,1)
        assert.deepEqual(small.errors,[])
        await popup.evaluate(el=>el.style.removeProperty('max-width'))
       }
       const last=page.locator('.targets .option').last()
       if(mobile)await last.tap()
       else await last.click()
       await page.waitForFunction(()=>window.lastChoice?.v==='p9')
      }
     }catch(e){
      failures.push(key+' '+e.message.slice(0,230))
      console.error(failures.at(-1))
     }
    }
   }
  }
  if(mobile&&engine==='chromium'){
   await page.setViewportSize({width:360,height:800})
   // Start the pull at the top, independent of the preceding hand scroll.
   await page.evaluate(()=>{
    window.renderFixture('board')
    window.scrollTo({top:0,behavior:'instant'})
   })
   await page.waitForFunction(()=>window.scrollY===0&&document.querySelector('main').scrollTop===0)
   await gestures(page)
  }
  await page.close()
 }
}finally{
 await browser?.close()
 await server?.close()
 rmSync(outDir,{recursive:true})
}
assert.deepEqual(failures,[])
console.log(engine,'passed',sizes.length*2,'viewports')

function measure(screen){
 const errors=[]
 const required={home:'.entry .mint',join:'#code',lobby:'.extraList',board:'.targets',
  hand:'.actionDock',preview:'.readingCard',stats:'.statgrid',settings:'.effectSettings',target:'.targets',single:'.targets'}
 const find=selector=>document.querySelector(selector)
 const all=selector=>[...document.querySelectorAll(selector)]
 if(!find(required[screen]))errors.push('missing '+required[screen])
 if(document.documentElement.scrollWidth>innerWidth+1)errors.push('page overflow')
 const modal=find('dialog[open] .modal')
 const regions=modal?'dialog[open],.modal,.options,.option,.playerLabel,.statgrid,.effectSettings':
  'main,.entry,.lobbyScroll,.roster,.rules,.extraList,.board,.hand,.rack,.actionDock,.chooseTarget'
 for(const el of all(regions)){
  if(el.scrollWidth>el.clientWidth+1)errors.push(el.className+' overflow '+(el.scrollWidth-el.clientWidth))
 }
 const inset=edge=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-'+edge))
 const visible=modal?'.modal':screen==='lobby'||screen==='hand'?'.nav button':'.nav button,.entry .big,.inbox'
 const bounds=[]
 for(const el of all(visible)){
  const b=el.getBoundingClientRect()
  if(!b.width||!b.height)continue
  if(bounds.some(a=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1))errors.push(el.className+' overlaps')
  bounds.push(b)
  if(b.left<inset('left')-1||b.right>innerWidth-inset('right')+1||b.top<inset('top')-1||b.bottom>innerHeight-inset('bottom')+1)errors.push(el.className+' clipped '+[b.left,b.top,b.right,b.bottom].map(Math.round))
 }
 if(screen==='hand'&&innerWidth<=440){
  const cards=all('.inhand')
  const row=cards.filter(card=>card.offsetTop===cards[0].offsetTop)
  if(row.length!==(innerWidth<=370?3:4))errors.push('card row '+row.length)
 }
 const grid=find('.targets')
 if(!grid)return {errors}
 const choices=all('.targets .option')
 const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length
 const min=Math.min(...choices.map(el=>el.offsetHeight))
 if(choices.length!==(screen==='single'?1:9))errors.push('option count')
 if(cols!==(grid.clientWidth>=480?2:1))errors.push('wrong columns')
 if(innerWidth<=375&&cols!==1)errors.push('compact layout')
 if(choices.some(el=>el.scrollHeight>el.clientHeight+1))errors.push('clipped name')
 if(min<44||choices.some(el=>el.offsetWidth<44))errors.push('small targets')
 if(modal.offsetWidth>590)errors.push('popup too wide')
 if(innerWidth>=650&&!modal.style.maxWidth&&modal.offsetWidth!==590)errors.push('popup cap')
 if(screen==='single'&&choices[0].offsetWidth!==grid.clientWidth)errors.push('single target')
 return {errors,cols,min,width:grid.clientWidth,modal:modal.offsetWidth}
}

// Playwright's cross-browser touchscreen API only taps. Use Chromium's touch
// stream for diagonal pulls, sideways player scrolling and long-press reordering.
async function gestures(page){
 const session=await page.context().newCDPSession(page)
 const send=(type,x,y)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,
  touchPoints:x===undefined?[]:[{x,y,id:1}]})
 try{
  for(const travel of [-150,150,-280,280]){
   const {y,height}=await page.locator('.turnline').boundingBox()
   await page.evaluate(()=>{window.lastChoice=null})
   const x=180-travel/2
   await send('Start',x,y+height/2)
   for(let i=1;i<=10;i++)await send('Move',x+travel*i/10,y+height/2+i*19)
   await page.locator('.pullPuppy[data-pull=ready]').waitFor({state:'attached'})
   assert.equal(await page.evaluate(()=>window.lastChoice),null)
   await send('End')
   await page.waitForFunction(()=>window.lastChoice?.action==='refresh')
  }
  await page.evaluate(()=>{window.lastChoice=null})
  const row=page.locator('.tableplayers')
  const {y}=await row.boundingBox()
  await send('Start',280,y+32)
  for(let i=1;i<=9;i++)await send('Move',280-i*22,y+32+2*i)
  await send('End')
  await page.waitForFunction(()=>document.querySelector('.tableplayers').scrollLeft>20)
  assert.equal(await page.evaluate(()=>window.lastChoice),null)
  const first=page.locator('.inhand').first()
  await first.scrollIntoViewIfNeeded()
  const card=await first.boundingBox()
  await send('Start',card.x+33,card.y+35)
  await page.locator('.handFloat').waitFor()
  await send('Move',card.x+138,card.y+39)
  await send('End')
  await page.waitForFunction(()=>window.lastChoice?.action==='arrange')
  console.log('Touch gestures passed')
 }finally{
  await session.detach()
 }
}
