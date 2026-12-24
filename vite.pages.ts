import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import sharp from 'sharp'
import {printGrid} from './app/artwork.ts'
import {releaseId,serverOrigin} from './scripts/release.mjs'
import {cleanupScript} from './worker/cache.ts'

export default defineConfig(({mode})=>{
 const preview=mode==='development'&&!process.env.CI
 const base='/ExplodingPuppies/'
 const build=releaseId('pages')
 // UI-only updates shouldn't invalidate every cached card and back.
 const art=createHash('sha256')
 for(const file of globSync('public/{cards,backs,setup}/*.webp').sort())art.update(file).update(readFileSync(file))
 const local=preview&&process.env.EP_LOCAL_PREVIEW==='1'
 // Only the explicit local preview below may use the page's own origin.
 const server=serverOrigin(process.env.VITE_BACKEND_URL?.trim(),preview)
 if(process.env.CI&&!server)throw Error('Configure VITE_BACKEND_URL before publishing Pages.')
 // Keep the preview separate from Home and never inline a full deck into JS.
 const grid=printGrid(),quality=70
 const key=art.copy().update(JSON.stringify({grid,quality})).digest('hex').slice(0,16)
 const sheetFile='assets/prints-'+key+'.webp'
 return {
  // Load one content-hashed stylesheet in the head before React mounts.
  base,build:{outDir:'out',emptyOutDir:true,cssCodeSplit:false},
  define:{
   __EP_PRINT_SHEET__:JSON.stringify(sheetFile),
   __EP_ART__:JSON.stringify(art.digest('hex').slice(0,16)),
   __EP_BASE__:JSON.stringify(base),__EP_BUILD__:JSON.stringify(build),
   __EP_EXPECTED_WORKER__:JSON.stringify(releaseId()),
   __EP_TELEMETRY__:process.env.VITE_TELEMETRY_ENABLED==='1',
   __EP_SERVER__:local?'window.location.origin':JSON.stringify(server),__EP_DEBUG__:preview&&process.env.EP_DEBUG==='1'
  },
  plugins:[react(),{
   name:'pages-release',
   transformIndexHtml(html){return html.replace('EP_RELEASE_TAG',build)},
   async generateBundle(){
    const {cells,w,h,width,height,pad}=grid
    const layers=await Promise.all(cells.map(async ({file,left,top})=>({
     left,top,input:await sharp('public/'+file).resize(w,h)
      .extend({top:pad,bottom:pad,left:pad,right:pad,extendWith:'copy'}).png().toBuffer()
    })))
    const sheet=await sharp({create:{width,height,channels:3,background:'#fff'}})
     .composite(layers).removeAlpha().webp({quality}).toBuffer()
    this.emitFile({type:'asset',fileName:sheetFile,source:sheet})
    this.emitFile({type:'asset',fileName:'sw.js',source:cleanupScript(build)})
    this.emitFile({type:'asset',fileName:'.nojekyll',source:''})
   }
  }]
 }
})
