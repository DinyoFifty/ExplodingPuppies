// This game requires live state. The worker never intercepts requests or
// caches HTML, chunks or snapshots. Activation removes only game-owned data.
export function cleanupScript(tag:string){
 return `const build=${JSON.stringify(tag)};
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 try{
  const names=await caches.keys();
  await Promise.all(names.filter(n=>/^(puppy-panic|exploding-puppies|ep)[-:.]/i.test(n)).map(n=>caches.delete(n)));
 }catch{}
 await self.clients.claim();
 for(const client of await self.clients.matchAll({type:'window'}))client.postMessage({type:'ep-build',build});
})()));`
}
