import {posix} from 'node:path'
import {globSync,readFileSync} from 'node:fs'
import {releaseId,serverOrigin} from './release.mjs'
import {cleanupScript} from '../worker/cache.ts'
const expected=releaseId('pages')
const html=readFileSync('out/index.html','utf8')
if(!html.includes('<title>Puppy Panic</title>'))throw Error('Incorrect Pages title')
const styles=globSync('assets/**/*.css',{cwd:'out'})
const head=html.split('</head>')[0]
const origin=serverOrigin(process.env.VITE_BACKEND_URL?.trim(),false)
const policy=head.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1].split('; ')
const connections="connect-src 'self'"+(origin?' '+origin+' '+origin.replace(/^https:/,'wss:'):'')
if(!policy?.includes("default-src 'self'")||!policy.includes(connections)||!policy.includes("base-uri 'none'")||
   policy.some(value=>value.startsWith('script-src'))||head.indexOf('Content-Security-Policy')>head.indexOf('<script'))
 throw Error('Pages must restrict scripts and API connections before the first script loads')
if(styles.length!==1||!/-[\w-]{8,}\.css$/.test(styles[0])||
   !head.includes('href="./'+styles[0]+'"')||html.match(/rel="stylesheet"/g)?.length!==1)
 throw Error('Pages must link its single hashed stylesheet in the document head')
const corgi=readFileSync('app/corgi.webp','base64')
if(!readFileSync('out/'+styles[0],'utf8').includes('data:image/webp;base64,'+corgi))
 throw Error('The first Corgi portrait must ship inline with the Pages stylesheet')
const scripts=globSync('assets/*.js',{cwd:'out'})
const entry=scripts.find(file=>head.includes('src="./'+file+'"'))
const home=entry&&readFileSync('out/'+entry,'utf8')
if(!home||!home.includes(expected)||!html.includes('content="'+expected+'"')||
 readFileSync('out/sw.js','utf8')!==cleanupScript(expected))throw Error('Pages HTML, JavaScript and service worker must match')
// Without a backend Vite drops the gameplay entry point from the offline screen.
const table=scripts.find(file=>file.startsWith('assets/play-'))
if(!table||head.includes(table)||head.includes('dogs.webp'))
 throw Error('The table and avatar sheet must stay off the initial Home load')
if((process.env.VITE_BACKEND_URL||!home.includes('Multiplayer is offline'))&&!home.includes(table.slice('assets/'.length)))
 throw Error('The configured client must be able to open the table')
const board=readFileSync('out/'+table,'utf8')
const clips=globSync('assets/*.mp4',{cwd:'out'})
const compact=globSync('assets/compact/*.mp4',{cwd:'out'})
if(compact.length!==54)throw Error('Missing compact card animations')
const motion=scripts.find(file=>file.startsWith('assets/card-motion-'))
if(!motion||head.includes(motion)||clips.length!==54)
 throw Error('Card animation assets must be separate from Home')
const manifest=readFileSync('out/'+motion,'utf8')
const openings=scripts.find(file=>file.startsWith('assets/motion-starts-'))
if(!openings||!manifest.includes(openings.split('/')[1])||head.includes(openings)||home.includes(openings.split('/')[1]))
 throw Error('Only card motion should load the animated openings')
for(const file of [...clips,...compact]){
 // Relative builds resolve each URL from the JS chunk that imports it.
 const clip=posix.relative(posix.dirname(motion),file)
 if(!manifest.includes(clip)||head.includes(clip)||home.includes(clip)||board.includes(clip))
  throw Error('Only the on-demand motion module should reference '+file)
}
for(const file of ['see','see5']){
 const image=readFileSync('public/cards/'+file+'.webp','base64')
 if(home.includes(image)||!board.includes(image))throw Error('Future cards must ship with the table')
}
console.log('Pages release',expected)
