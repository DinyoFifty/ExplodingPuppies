import {gameBuild} from '../game/build.ts'

export const fresh={'Cache-Control':'no-store, max-age=0, must-revalidate','X-Game-Build':gameBuild}
export function entryHeaders(response:Response){
 const type=response.headers.get('Content-Type')||''
 if(!/text\/(html|x-component)/i.test(type))return response
 const result=new Response(response.body,response)
 for(const [key,value] of Object.entries(fresh))result.headers.set(key,value)
 return result
}
// This game requires live state. The worker never intercepts requests or
// caches HTML, chunks or snapshots. Activation removes only game-owned data.
export function cleanupScript(tag:string){
 return `const build=${JSON.stringify(tag)};
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 try{
  const names=await caches.keys();
  await Promise.all(names.filter(n=>/^(exploding-puppies|ep)[-:.]/i.test(n)).map(n=>caches.delete(n)));
 }catch{}
 await self.clients.claim();
 for(const client of await self.clients.matchAll({type:'window'}))client.postMessage({type:'ep-build',build});
})()));`
}
export function cleanupWorker(){
 return new Response(cleanupScript(gameBuild),{headers:{...fresh,'Content-Type':'text/javascript; charset=utf-8','Service-Worker-Allowed':'/'}})
}
