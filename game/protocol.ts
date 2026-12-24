import * as z from 'zod/mini'
import {Invalid,check} from './engine.ts'
import {normalizeCode,twinsEnabled,type Command} from './model.ts'
import {type PlayerProfile} from './profile.ts'

export const maxBytes=16384
export const commandBytes=2048
const short=z.string().check(z.maxLength(100))
const text=z.optional(short)
const number=z.int().check(z.nonnegative())
const counter=z.optional(number)
// Protocol 1 checks the UUID shape without restricting version or variant bits.
const identifier=z.optional(z.guid())
const reactions=z.object({
 rules:z._default(z.record(z.string(),z.enum(['always','never'])),{}),
 delay:z._default(z.number().check(z.refine(Number.isInteger)),-1)
})
// Deletion has exactly one subject, the current guest key. Do not accept a
// room, a second identity, a legacy token or unrelated command fields.
const erasure=z.strictObject({action:z.literal('deleteData'),playerId:z.guid(),v:z.literal('DELETE')})
const schema=z.object({
 action:z.enum(['getPreferences','savePreferences','profile','saveProfile','stats','rate','report','saved','create','join','rejoin','view','spectate','disconnect','pups','leave','forget','save',
  'pause','resume','preset','bot','kick','pack','start','first','lobby','reaction','preferences','revive','meter','curse','extraPuppies','combos','full','quick','untimed',
  'botSpeed','arrange','preview','shuffleNow','feedNow','alterNow','cancelNow','cancelShuffle','play','choose','draw','blind','bark']),
 playerId:text,token:text,code:text,tabId:identifier,
 ordered:z.optional(z.boolean()),windowId:counter,sync:z.optional(z.boolean()),layoutVersion:counter,revision:counter,
 reclaim:z.optional(z.boolean()),resumeToken:identifier,resumeEpoch:counter,
 version:counter,actionSeq:z.optional(z.int().check(z.positive())),visibilitySeq:counter,leaseEpoch:counter,step:counter,window:counter,
 name:text,dog:counter,nickname:text,avatarId:counter,
 v:text,pack:text,target:text,match:text,cardId:text,plusId:text,
 botTier:z.optional(number.check(z.lte(3))),queuedShuffle:text,
 boost:z.optional(z.boolean()),teamSize:z.optional(number.check(z.gte(2),z.lte(5))),
 plusIds:z.optional(z.array(short).check(z.minLength(1),z.maxLength(3))),
 slots:z.optional(z.array(number).check(z.maxLength(twinsEnabled?4:3))),
 order:z.optional(z.array(number).check(z.maxLength(twinsEnabled?8:6))),
 layout:z.optional(z.array(short).check(z.maxLength(320))),
 rating:z.nullish(z.object({card:short,tag:short})),
 preset:z.optional(z.unknown()),
 prefs:z.optional(reactions),
 settings:z.optional(z.strictObject({reactions,sorted:z.boolean(),tips:z.boolean(),motion:z.boolean()}))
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
 const input=JSON.parse(text+decoder.decode())
 const parsed=input?.action==='deleteData'?erasure.safeParse(input):schema.safeParse(input)
 check(parsed.success,'Invalid request.')
 const c=parsed.data as Command&Pick<z.infer<typeof schema>,'settings'>&Partial<PlayerProfile>&{token?:string}
 if(c.action!=='arrange'&&size>commandBytes)throw new Oversize('Request too large.')
 c.code=normalizeCode(c.code)
 return c
}
