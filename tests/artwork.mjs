import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cards,label} from '../game/model.ts'
import {inks,cardPrint} from '../app/artwork.ts'
test('All 42 illustrated card faces have different files, a color and a readable name',()=>{
 const hashes=new Set()
 for(const k of Object.keys(cards)){
  const bytes=readFileSync('public/cards/'+k+'.webp')
  assert.equal(bytes.toString('ascii',8,12),'WEBP')
  assert(bytes.length>5000)
  hashes.add(createHash('sha256').update(bytes).digest('hex'))
  assert.match(inks[k],/^#[0-9a-f]{6}$/)
  for(const rev of [true,false]){
   const {heading,badge,name}=cardPrint(k,rev)
   assert.equal(name,label(k,rev))
   const join=s=>s.replace(/[\s()]/g,'')
   assert.equal(join(heading+badge.replace('FACE UP','↑')),join(name))
   assert(heading.split('\n').length<=2)
  }
 }
 assert.equal(hashes.size,Object.keys(cards).length)
 assert.equal(cardPrint('zombie',true).name,'Zombie Defuse')
 assert.equal(cardPrint('zombie',true).heading,'Zombie\nDefuse')
 assert.equal(cardPrint('zombie',false).name,'Defuse')
})
