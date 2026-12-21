import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {releaseId} from '../scripts/release.mjs'

// Run the actual workflow heredoc. Replace only the network and retry clock
// in an isolated Node process so verification can fail with its real exit code.
const script=readFileSync('.github/workflows/worker.yml','utf8')
 .split("node --input-type=module <<'EOF'\n")[1].split('\n          EOF')[0]
const expected=releaseId()
const stale=crypto.randomUUID()
const probe=mode=>spawnSync(process.execPath,['--input-type=module'],{
 encoding:'utf8',timeout:8000,
 env:{VITE_BACKEND_URL:'https://example.workers.dev',mode,stale},
 input:`
 import {syncBuiltinESMExports} from 'node:module'
 import timers from 'node:timers/promises'
 timers.setTimeout=async()=>{}
 syncBuiltinESMExports()
 let requests=0
 globalThis.fetch=async(url,options)=>{
  const {mode,stale}=process.env
  if(!url.includes('/health?verify=')||options.cache!=='no-store'||options.redirect!=='manual')throw Error('invalid probe')
  if(mode==='timeout')throw new DOMException('private','TimeoutError')
  const build=mode==='stale'?stale:expected
  const headers={'access-control-allow-origin':mode==='cors'?'null':options.headers.Origin,
   'x-game-build':build,'cf-cache-status':'DYNAMIC','cache-control':'no-store','set-cookie':'private'}
  if(mode==='html'||mode==='recover'&&!requests++)return new Response('<html>private',{status:502,headers})
  return Response.json({build,ready:true,secret:'private'},{headers})
 }
 `+script
})
test('Worker verifier accepts a matching release after a transient non-JSON failure',()=>{
 const run=probe('recover')
 assert.equal(run.status,0,run.stderr.slice(-300))
 assert.match(run.stdout,new RegExp(expected))
})
test('Worker verifier fails closed with bounded, redacted HTTP, CORS and release evidence',()=>{
 for(const mode of ['stale','cors','html','timeout']){
  const run=probe(mode)
  assert.equal(run.status,1)
  const line=run.stderr.split('\n').find(s=>s.startsWith('Worker health mismatch '))
  assert(line&&Buffer.byteLength(line)<1024)
  assert(!line.includes('private'))
  const result=JSON.parse(line.slice('Worker health mismatch '.length))
  assert.equal(result.expected,expected)
  assert.equal(result.attempt,30)
  if(mode==='timeout'){assert.equal(result.error,'timeout');continue}
  assert.equal(result.headers['cf-cache-status'],'DYNAMIC')
  assert.equal(result.status,mode==='html'?502:200)
  assert.equal(result.actual,mode==='html'?null:mode==='stale'?stale:expected)
  assert(result.snippet.length<=128)
  if(mode==='cors')assert.equal(result.headers['access-control-allow-origin'],'unexpected')
 }
})
