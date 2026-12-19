import type {KeyboardEvent,MouseEvent} from 'react'

// Keep held keys from activating a new button after a prompt changes.
export function stopRepeat(e:KeyboardEvent){
 if(e.repeat&&['Enter',' ','Escape'].includes(e.key)&&
  (e.key!==' '||(e.target as Element).closest('button,summary,input[type=checkbox]'))){
  e.preventDefault()
  e.stopPropagation()
 }
}
export function guardClicks(){
 let last:HTMLButtonElement|undefined,at=-Infinity,x=0,y=0,pointer=false
 return (e:MouseEvent)=>{
  const button=(e.target as Element).closest('button')
  if(!button)return
  const now=performance.now()
  // A draw or choice may replace its button before the second tap lands.
  const sameSpot=pointer&&e.detail>0&&Math.hypot(e.clientX-x,e.clientY-y)<12
  if((button===last||sameSpot)&&now-at<280){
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
