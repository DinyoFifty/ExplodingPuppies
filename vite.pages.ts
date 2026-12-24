import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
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
 return {
  // Load one content-hashed stylesheet in the head before React mounts.
  base,build:{outDir:'out',emptyOutDir:true,cssCodeSplit:false},
  define:{
   __EP_ART__:JSON.stringify(art.digest('hex').slice(0,16)),
   __EP_BASE__:JSON.stringify(base),__EP_BUILD__:JSON.stringify(build),
   __EP_EXPECTED_WORKER__:JSON.stringify(releaseId()),
   __EP_TELEMETRY__:process.env.VITE_TELEMETRY_ENABLED==='1',
   __EP_SERVER__:local?'window.location.origin':JSON.stringify(server),__EP_DEBUG__:preview&&process.env.EP_DEBUG==='1'
  },
  plugins:[react(),{
   name:'pages-release',
   transformIndexHtml(html){return html.replace('EP_RELEASE_TAG',build)},
   generateBundle(){
    this.emitFile({type:'asset',fileName:'sw.js',source:cleanupScript(build)})
    this.emitFile({type:'asset',fileName:'.nojekyll',source:''})
   }
  }]
 }
})
