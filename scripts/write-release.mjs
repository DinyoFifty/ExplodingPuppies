import {writeFileSync} from 'node:fs'
import {releaseId} from './release.mjs'
writeFileSync('scripts/worker-tag.js','export const tag='+JSON.stringify(releaseId())+'\n')
