import {globSync,readFileSync} from 'node:fs'
import {releaseId,serverOrigin} from './release.mjs'
const expected=releaseId()
const server=serverOrigin(process.env.VITE_BACKEND_URL?.trim(),false)
if(!server)throw Error('Missing VITE_BACKEND_URL')
const html=readFileSync('out/index.html','utf8')
const styles=globSync('assets/**/*.css',{cwd:'out'})
const head=html.split('</head>')[0]
if(styles.length!==1||!/-[\w-]{8,}\.css$/.test(styles[0])||
   !head.includes('href="/ExplodingPuppies/'+styles[0]+'"')||html.match(/rel="stylesheet"/g)?.length!==1)
 throw Error('Pages must link its single hashed stylesheet in the document head')
const response=await fetch(server+'/health',{headers:{Origin:'https://dinyofifty.github.io'},redirect:'error',signal:AbortSignal.timeout(15000)})
if(!response.ok||response.headers.get('access-control-allow-origin')!=='https://dinyofifty.github.io')throw Error('Worker unreachable or CORS mismatch')
const {ready,build}=await response.json()
if(!ready||build!==expected||!html.includes('content="'+expected+'"')||
 !readFileSync('out/sw.js','utf8').includes(expected))throw Error('Worker, client and service worker must match')
console.log('Worker and Pages release',expected)
