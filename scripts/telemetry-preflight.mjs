// Offline, after the local Pages build and Wrangler dry run. Report counts
// and policy names only. Never print matches, environment values or URLs.
import {execFileSync} from 'node:child_process'
import {globSync,readFileSync} from 'node:fs'
import {releaseId} from './release.mjs'

const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'})
 .split('\0').filter(Boolean)
const text=path=>readFileSync(path,'utf8')
const check=(pass,name)=>{
 console.log((pass?'PASS ':'FAIL ')+name)
 if(!pass)process.exitCode=1
}
const token=/(?:gh[pousr]_[a-z\d_]{30,}|github_pat_[a-z\d_]{50,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:_authToken|TELEMETRY_GITHUB_TOKEN|CLOUDFLARE_API_TOKEN|GITHUB_TOKEN)\s*[:=]\s*["']?[a-z\d_+./=-]{20,})/i
const sources=files.filter(p=>!/[.](?:webp|woff2)$/.test(p))
const exposed=sources.filter(p=>/(^|\/)(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|[^/]+\.(?:pem|key))$/.test(p)||token.test(text(p)))
check(!exposed.length,'known credential patterns and private files, '+exposed.length+' hits in '+sources.length+' text files')
const workflows=['pages','worker'].map(name=>text('.github/workflows/'+name+'.yml'))
const grants=body=>[...body.matchAll(/^\s+([\w-]+): (read|write)\s*$/gm)].map(m=>m[1]+':'+m[2]).sort().join(',')
check(grants(workflows[0])==='contents:read,id-token:write,pages:write'&&grants(workflows[1])==='contents:read'&&
 workflows.every(s=>!/(?:write-all|secrets\.|TELEMETRY_GITHUB_TOKEN)/i.test(s)),'Pages and Worker workflow grants')
check(workflows[0].includes("'game/telemetry.ts'")&&workflows[0].includes('vars.VITE_TELEMETRY_ENABLED')&&
 workflows[1].includes("'game/**'"),'shared schema triggers and opt-in Pages flag')
const assets=globSync('out/assets/*.js').map(text).join('\n')
const worker=text('work/worker-bundle/cloudflare.js')
check(assets.length>0&&!token.test(assets)&&!/(?:TELEMETRY_GITHUB_TOKEN|GITHUB_ISSUES_ENABLED|api\.github\.com\/repos)/.test(assets),
 'no issue secret binding or GitHub destination in Pages')
check(!token.test(worker)&&worker.includes('TELEMETRY_GITHUB_TOKEN')&&worker.includes('/telemetry')&&
 worker.includes(releaseId()),'Worker intake and current dry-run release')
const reporting=process.env.VITE_TELEMETRY_ENABLED==='1'
check(assets.includes(releaseId('pages'))&&(!reporting||assets.includes('/telemetry')&&assets.includes(releaseId()))&&
 assets.includes('unhandledrejection'),'Pages release and reporting hooks')
check(!Object.keys(process.env).some(k=>/^VITE_.*(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY)/.test(k)),
 'no sensitive public-build variable names')
console.log('Local only. No live secret scope, routing or delivery checks.')
