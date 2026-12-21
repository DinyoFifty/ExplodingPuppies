import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'

// Each target fingerprints its own inputs. The API protocol is versioned separately.
export function releaseId(target='worker'){
 const hash=createHash('sha256')
 const pages=target==='pages'
 if(pages&&process.env.VITE_TELEMETRY_ENABLED==='1')hash.update('telemetry=1\0')
 const inputs=pages
  ? ['app/**/*.*','public/**/*.*','components/**/*.*','hooks/**/*.*','lib/**/*.*',
     'game/build.ts','game/model.ts','game/preferences.ts','game/profile.ts','game/telemetry.ts','worker/cache.ts',
     'index.html','pages.tsx','vite.pages.ts','postcss.config.mjs','tsconfig.json','package*.json']
  : ['worker/**/*.*','game/**/*.*','app/api/**/*.*','db/**/*.*','drizzle/**/*.*','scripts/write-release.mjs','wrangler.toml']
 const paths=globSync([...inputs,'scripts/release.mjs'],{exclude:pages?['app/api/**']:['game/build.ts']})
 for(const path of paths.sort())hash.update(path+'\0').update(readFileSync(path)).update('\0')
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
