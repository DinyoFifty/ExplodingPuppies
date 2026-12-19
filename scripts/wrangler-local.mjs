import './sites-env.mjs'
import {spawnSync} from 'node:child_process'
const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...process.argv.slice(2)],{stdio:'inherit'})
if(result.error)throw result.error
process.exitCode=result.status??1
