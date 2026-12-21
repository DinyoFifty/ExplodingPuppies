import type {KeyboardEvent,MouseEvent,PointerEvent} from 'react'

// Keep held keys from activating a new button after a prompt changes.
export function stopRepeat(e:KeyboardEvent){
 if(e.repeat&&['Enter',' ','Escape'].includes(e.key)&&
  (e.key!==' '||(e.target as Element).closest('button,summary,input[type=checkbox]'))){
  e.preventDefault()
  e.stopPropagation()
 }
}
// Give the press instant feedback, but leave the action on native click.
// A scroll, pointercancel or hand drag must never submit a decision.
export function showPress(e:PointerEvent){
 if(!e.isPrimary||e.button!==0)return
 const button=(e.target as Element).closest<HTMLElement>('button,summary')
 if(!button||button.matches(':disabled,[aria-disabled=true],.inhand')||
    button.closest('.calm')||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 button.animate?.([{opacity:.72},{opacity:1}],{duration:120,easing:'ease-out'})
}
export function guardClicks(){
 let last:HTMLButtonElement|undefined,at=-Infinity,x=0,y=0,pointer=false
 return (e:MouseEvent)=>{
  const button=(e.target as Element).closest('button')
  if(!button)return
  const now=performance.now()
  // A draw or choice may replace its button before the second tap lands.
  const sameSpot=pointer&&e.detail>0&&Math.hypot(e.clientX-x,e.clientY-y)<12
  // A completed speed step can immediately be followed by another one.
  // Its separate in-flight lock and displayed tier reject duplicate writes.
  if((button===last||sameSpot)&&now-at<280&&!button.closest?.('.botSpeed')){
   e.preventDefault()
   e.stopPropagation()
   return
  }
  pointer=e.detail>0
  x=e.clientX;y=e.clientY
  last=button
  at=now
 }
}
