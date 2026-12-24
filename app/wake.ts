// A lock belongs to one visible match. Safari may resolve the request after
// a pagehide or after the user has already gone back to the lobby.
export function keepAwake(api:WakeLock){
 let lock:WakeLockSentinel|undefined, generation=0, pending=false
 function release(){
  generation++
  pending=false
  if(lock)void lock.release().catch(()=>{})
  lock=undefined
 }
 async function acquire(){
  if(document.hidden){release();return}
  if(pending||lock&&!lock.released)return
  const ticket=generation
  pending=true
  try{
   const next=await api.request('screen')
   if(ticket!==generation||document.hidden)await next.release()
   else lock=next
  }catch{
   // Low power mode and browser policy can deny a request. Retry on return.
  }finally{if(ticket===generation)pending=false}
 }
 document.addEventListener('visibilitychange',acquire)
 window.addEventListener('pagehide',release)
 window.addEventListener('pageshow',acquire)
 void acquire()
 return ()=>{
  document.removeEventListener('visibilitychange',acquire)
  window.removeEventListener('pagehide',release)
  window.removeEventListener('pageshow',acquire)
  release()
 }
}
