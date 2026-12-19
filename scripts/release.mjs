import {createHash} from 'node:crypto'
import {globSync,readFileSync} from 'node:fs'

// Both builds must agree even when built in separate jobs or outside Git.
export function releaseId(){
 const hash=createHash('sha256')
 const paths=globSync(['app/**/*.*','game/**/*.*','worker/**/*.*','public/**/*.*',
  'db/**/*.*','drizzle/**/*.*','package*.json','index.html','pages.tsx','vite*.ts','scripts/release.mjs','wrangler.toml'])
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
