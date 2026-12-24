import {Component,type ReactNode,type RefObject} from 'react'

type Props={
 scope:RefObject<HTMLElement|null>
 selector:string
 sequence:string
 children:ReactNode
 disabled?:boolean
 depart?:boolean
 gather?:boolean
 appear?:boolean
}
type Snapshot=Map<HTMLElement,DOMRect>|null

// React's pre-commit snapshot includes the displayed position of interrupted
// moves. Measure only when the list changes, never on a clock or socket tick.
export class MovingRows extends Component<Props,unknown,Snapshot>{
 private running=new Map<Animation,HTMLElement|undefined>()
 private rows(){
  return Array.from(this.props.scope.current!.querySelectorAll<HTMLElement>(this.props.selector))
 }
 private skip(){
  const root=this.props.scope.current
  return this.props.disabled||!root?.animate||document.hidden||root.closest('.calm,[data-editing]')||
   matchMedia('(prefers-reduced-motion: reduce)').matches
 }
 getSnapshotBeforeUpdate(previous:Props):Snapshot{
  if(previous.sequence===this.props.sequence||this.skip())return null
  const bounds=this.props.scope.current!.getBoundingClientRect()
  const before=new Map<HTMLElement,DOMRect>()
  for(const el of this.rows()){
   const rect=el.getBoundingClientRect()
   if(rect.width&&rect.bottom>bounds.top&&rect.top<bounds.bottom)before.set(el,rect)
  }
  return before
 }
 private cancel=()=>{
  for(const [animation,copy] of this.running){animation.cancel();copy?.remove()}
  this.running.clear()
  document.removeEventListener('visibilitychange',this.cancel)
  window.removeEventListener('scroll',this.cancel,true)
 }
 private play(el:HTMLElement,frames:Keyframe[],duration:number,exit=false){
  const animation=el.animate(frames,{duration,easing:'cubic-bezier(.2,.75,.25,1)'})
  this.running.set(animation,exit?el:undefined)
  animation.onfinish=animation.oncancel=()=>{
   if(exit)el.remove()
   this.running.delete(animation)
   if(!this.running.size)this.cancel()
  }
 }
 componentDidMount(){
  // The parent ref attaches after its children, before the first paint.
  if(this.props.appear)queueMicrotask(()=>{
   if(!this.running.size&&!this.skip())this.move(new Map())
  })
 }
 componentDidUpdate(_previous:Props,_state:unknown,before?:Snapshot){
  if(!before){
   if(this.running.size&&this.skip())this.cancel()
   return
  }
  this.move(before)
 }
 private move(before:NonNullable<Snapshot>){
  this.cancel()
  const after=this.rows().map(el=>({el,rect:el.getBoundingClientRect()}))
  // After Twins, the solo buttons are gone. Follow each public seat to
  // its new avatar inside the shared chip, without copying a card or hand.
  if(this.props.gather){
   const origins=new Map(Array.from(before,([el,rect])=>[el.dataset.spot,rect]))
   for(const {el} of after)if(!before.has(el)){
    for(const avatar of el.querySelectorAll<HTMLElement>('.teamAvatar[data-spot]')){
     const from=origins.get(avatar.dataset.spot)
     if(!from)continue
     const to=avatar.getBoundingClientRect()
     const x=from.left-to.left+(from.width-to.width)/2
     this.play(avatar,[{translate:x+'px 0'},{translate:'0 0'}],195)
    }
   }
  }
  for(const {el,rect} of after){
   const old=before.get(el)
   before.delete(el)
   if(!rect.width||!rect.height)continue
   if(!old?.width){
    this.play(el,[{opacity:.55,translate:'0 6px'},{opacity:1,translate:'0 0'}],155)
   }else{
    const x=old.left-rect.left,y=old.top-rect.top
    if(Math.abs(x)+Math.abs(y)>.5)this.play(el,[{translate:x+'px '+y+'px'},{translate:'0 0'}],180)
   }
  }
  // Only lobby, saved room and status rows may leave a visual copy.
  // It cannot receive a tap, participate in layout or enter the tab order.
  if(this.props.depart&&!this.props.gather)for(const [el,rect] of before){
   if(el.isConnected)continue
   const copy=el.cloneNode(true) as HTMLElement
   copy.inert=true
   copy.setAttribute('aria-hidden','true')
   copy.removeAttribute('role')
   copy.classList.add('leavingRow')
   copy.querySelectorAll('button.remove,button.circle').forEach(button=>button.remove())
   Object.assign(copy.style,{position:'fixed',pointerEvents:'none',margin:'0',transform:'none',
    top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px',
    zIndex:'11',overflow:'hidden'})
   document.body.appendChild(copy)
   this.play(copy,[{opacity:.64,translate:'0 0'},{opacity:0,translate:'0 -6px'}],110,true)
  }
  if(this.running.size){
   document.addEventListener('visibilitychange',this.cancel)
   window.addEventListener('scroll',this.cancel,{capture:true,passive:true})
  }
 }
 componentWillUnmount(){this.cancel()}
 render(){return this.props.children}
}
