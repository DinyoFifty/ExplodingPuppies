// One synchronous engine per process. Never let scheduling or UUID allocation
// change the next deal. Preserve the original Twins xorshift sequence.
export function stream(seed){
 let state=Math.imul(seed+1,2654435761)||0x6d2b79f5
 return ()=>{
  state^=state<<13;state^=state>>>17;state^=state<<5
  return state>>>0
 }
}
export async function seeded(seed,run){
 const next=stream(seed)
 let serial=0
 const saved=['getRandomValues','randomUUID'].map(k=>[k,Object.getOwnPropertyDescriptor(crypto,k)])
 try{
  Object.defineProperties(crypto,{
   getRandomValues:{configurable:true,value(a){
    for(let i=0;i<a.length;i++)a[i]=next()
    return a
   }},
   randomUUID:{configurable:true,value:()=>`00000000-0000-4000-8000-${(++serial).toString(16).padStart(12,'0')}`}
  })
  return await run()
 }finally{
  for(const [k,d] of saved)if(d)Object.defineProperty(crypto,k,d);else delete crypto[k]
 }
}
