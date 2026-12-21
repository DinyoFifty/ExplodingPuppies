import './local-env.mjs'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'

const {entries}=JSON.parse(readFileSync('tests/d1/drizzle/meta/_journal.json','utf8'))
const selected=process.argv[2]
if(selected&&!entries.some(({tag})=>tag===selected))throw Error('Unknown migration')
for(const {tag} of entries){
 if(selected&&tag!==selected)continue
 const result=spawnSync(process.execPath,[
  'node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local',
  '--config','tests/d1/dist/server/wrangler.json','--persist-to','.wrangler/state',
  '--file','tests/d1/drizzle/'+tag+'.sql',
 ],{stdio:'inherit'})
 if(result.error)throw result.error
 if(result.status!==0)process.exit(result.status??1)
}
