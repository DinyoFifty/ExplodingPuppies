import {globSync,readFileSync} from 'node:fs'
import {releaseId} from './release.mjs'
const expected=releaseId('pages')
const html=readFileSync('out/index.html','utf8')
const styles=globSync('assets/**/*.css',{cwd:'out'})
const head=html.split('</head>')[0]
if(styles.length!==1||!/-[\w-]{8,}\.css$/.test(styles[0])||
   !head.includes('href="/ExplodingPuppies/'+styles[0]+'"')||html.match(/rel="stylesheet"/g)?.length!==1)
 throw Error('Pages must link its single hashed stylesheet in the document head')
if(!html.includes('content="'+expected+'"')||
 !readFileSync('out/sw.js','utf8').includes(expected))throw Error('Pages HTML and service worker must match')
console.log('Pages release',expected)
