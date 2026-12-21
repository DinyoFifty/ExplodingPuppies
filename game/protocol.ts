import {z} from 'zod'
import {Invalid,check} from './engine.ts'
import {normalizeCode,type Command} from './model.ts'
import {type PlayerProfile} from './profile.ts'

export const maxBytes=16384
const short=z.string().max(100)
const number=z.number().int().safe().nonnegative()
const reactions=z.object({rules:z.record(z.enum(['always','never'])).default({}),delay:z.number().int().default(-1)})
const schema=z.object({
 action:z.enum(['getPreferences','savePreferences','profile','saveProfile','stats','rate','report','saved','create','join','rejoin','view','spectate','disconnect','pups','leave','forget','save',
  'pause','resume','bot','kick','pack','start','first','lobby','reaction','preferences','revive','meter','curse','combos','full','quick','untimed',
  'botSpeed','arrange','shuffleNow','feedNow','alterNow','cancelNow','cancelShuffle','play','choose','draw','blind','bark']),
 playerId:short.optional(),token:short.optional(),code:short.optional(),tabId:z.string().uuid().optional(),
 reclaim:z.boolean().optional(),resumeToken:z.string().uuid().optional(),resumeEpoch:number.optional(),
 version:number.optional(),actionSeq:number.positive().optional(),visibilitySeq:number.optional(),leaseEpoch:number.optional(),step:number.optional(),window:number.optional(),
 name:short.optional(),dog:number.optional(),nickname:short.optional(),avatarId:number.optional(),
 v:short.optional(),pack:short.optional(),target:short.optional(),match:short.optional(),cardId:short.optional(),
 botTier:number.max(3).optional(),queuedShuffle:short.optional(),
 slots:z.array(number).max(3).optional(),order:z.array(number).max(5).optional(),layout:z.array(short).max(320).optional(),
 rating:z.object({card:short,tag:short}).nullable().optional(),
 prefs:reactions.optional(),
 settings:z.object({reactions,sorted:z.boolean(),tips:z.boolean(),motion:z.boolean()}).strict().optional()
})
export class Oversize extends Invalid{}
// Bound the stream even if Content-Length is absent or wrong.
export async function readCommand(request:Request){
 if(Number(request.headers.get('content-length'))>maxBytes)throw new Oversize('Request too large.')
 const reader=request.body?.getReader()
 check(reader,'Missing request.')
 const decoder=new TextDecoder()
 let size=0,text=''
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  size+=value.byteLength
  if(size>maxBytes){void reader.cancel().catch(()=>{});throw new Oversize('Request too large.')}
  text+=decoder.decode(value,{stream:true})
 }
 const parsed=schema.safeParse(JSON.parse(text+decoder.decode()))
 check(parsed.success,'Invalid request.')
 const c=parsed.data as Command&Pick<z.infer<typeof schema>,'settings'>&Partial<PlayerProfile>&{token?:string}
 if(c.action!=='arrange'&&size>2048)throw new Oversize('Request too large.')
 c.code=normalizeCode(c.code)
 return c
}
