import {globSync,readFileSync} from 'node:fs'
import {releaseId} from './release.mjs'
import {cleanupScript} from '../worker/cache.ts'
const expected=releaseId('pages')
const html=readFileSync('out/index.html','utf8')
const styles=globSync('assets/**/*.css',{cwd:'out'})
const head=html.split('</head>')[0]
if(styles.length!==1||!/-[\w-]{8,}\.css$/.test(styles[0])||
   !head.includes('href="/ExplodingPuppies/'+styles[0]+'"')||html.match(/rel="stylesheet"/g)?.length!==1)
 throw Error('Pages must link its single hashed stylesheet in the document head')
const corgi=readFileSync('app/corgi.webp','base64')
if(!readFileSync('out/'+styles[0],'utf8').includes('data:image/webp;base64,'+corgi))
 throw Error('The first Corgi portrait must ship inline with the Pages stylesheet')
const script=globSync('assets/*.js',{cwd:'out'}).some(file=>
 head.includes('src="/ExplodingPuppies/'+file+'"')&&readFileSync('out/'+file,'utf8').includes(expected))
if(!script||!html.includes('content="'+expected+'"')||
 readFileSync('out/sw.js','utf8')!==cleanupScript(expected))throw Error('Pages HTML, JavaScript and service worker must match')
console.log('Pages release',expected)
