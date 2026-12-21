// Start the static Pages build and the actual Worker together with local-only
// bindings. Wrangler serves this temporary asset directory only during dev.
import './local-env.mjs'
import {build} from 'vite'
import {mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
const args=process.argv.slice(2)
const arg=(name,defaultValue)=>args.includes(name)?args[args.indexOf(name)+1]:defaultValue
const host=arg('--host','127.0.0.1'),port=arg('--port','4173')
const assets='work/dev-assets'
rmSync(assets,{recursive:true,force:true})
mkdirSync(assets,{recursive:true})
process.env.EP_LOCAL_PREVIEW='1'
await build({configFile:'vite.pages.ts',mode:'development',build:{outDir:assets+'/ExplodingPuppies'}})
writeFileSync(assets+'/index.html','<!doctype html><meta charset="utf-8"><script>location.replace("/ExplodingPuppies/"+location.search+location.hash)</script>')
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config','wrangler.toml','--local','--ip',host,
 '--port',port,'--inspector-port','0','--assets',assets,'--show-interactive-dev-session=false',
 '--persist-to','.wrangler/state'],{stdio:'inherit'})
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal))
child.on('exit',status=>{process.exitCode=status??0})
