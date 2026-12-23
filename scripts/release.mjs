import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'

const root=resolve(import.meta.dirname,'..')

// Each build fingerprints its own source files, independent of the caller's directory.
const inputs={
 pages:[
  'app/**/*.*','public/**/*.*','worker/cache.ts','game/build.ts','game/model.ts',
  'game/preferences.ts','game/profile.ts','game/telemetry.ts','index.html',
  'vite.pages.ts','tsconfig.json','package*.json',
 ],
 worker:['worker/**/*.*','game/**/*.*','scripts/write-release.mjs','wrangler.toml'],
}

export function releaseId(target='worker'){
 const hash=createHash('sha256')
 if(target==='pages'&&process.env.VITE_TELEMETRY_ENABLED==='1')hash.update('telemetry=1\0')
 // The Worker bundles Zod with Wrangler. UI and lint updates stay independent.
 if(target==='worker'){
  const {packages}=JSON.parse(readFileSync(resolve(root,'package-lock.json'),'utf8'))
  for(const name of ['zod','wrangler']){
   const {version,integrity}=packages['node_modules/'+name]
   hash.update(name+'\0'+version+'\0'+integrity+'\0')
  }
 }
 const exclude=target==='worker'?['game/build.ts']:[]
 const paths=globSync([...inputs[target],'scripts/release.mjs'],{cwd:root,exclude})
 for(const path of paths.sort())hash.update(path+'\0').update(readFileSync(resolve(root,path))).update('\0')
 const hex=hash.digest('hex').slice(0,32)
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}
export function serverOrigin(raw,preview){
 if(!raw)return ''
 const url=new URL(raw)
 const local=preview&&url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)
 if((!local&&url.protocol!=='https:')||url.username||url.password||url.href!==url.origin+'/'||url.hostname==='dinyofifty.github.io')
  throw Error('VITE_BACKEND_URL must be the HTTPS origin of the external game server')
 return url.origin
}
