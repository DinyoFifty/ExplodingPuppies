import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {seeded} from './simulation-tools.mjs'

function cli(...args){
 return spawnSync(process.execPath,['tests/stress.mjs','--json',...args],{encoding:'utf8',timeout:30000})
}
test('Replay repeats the handoff and returns machine-readable metrics',()=>{
 const first=cli('--replay','284'),second=cli('--seed','284','--games','1')
 assert.equal(first.status,0)
 assert.equal(second.status,0)
 assert.equal(first.stdout,second.stdout)
 const result=JSON.parse(first.stdout)
 assert.equal(result.games,1)
 assert.equal(result.completed,1)
 assert.deepEqual(result.failures,[])
 assert(result.checks>result.transitionsValidated&&result.transitionsValidated>result.longestGame.moves)
 for(const k of ['outOfTurn','rapid','duplicates','disconnects','reconnects','handoffs','oldLeases'])assert(result.chaos[k]>0,k)
 assert(result.longestTurn.moves>0&&result.mostTurns.turns>0)
 assert.equal(result.longestGame.seed,284)
})
test('Empty ranges and incompatible replay options do not report a pass',()=>{
 for(const args of [['--games','0'],['--seed','-1'],['--replay','0','--edges']]){
  assert.equal(cli(...args).status,1)
 }
})
test('A failed seed restores both random sources',async()=>{
 const {randomUUID,getRandomValues}=crypto
 await assert.rejects(seeded(0,()=>{throw Error('fixture')}),/fixture/)
 assert.equal(crypto.randomUUID,randomUUID)
 assert.equal(crypto.getRandomValues,getRandomValues)
})
