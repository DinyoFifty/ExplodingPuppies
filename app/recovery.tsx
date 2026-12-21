'use client'
import {Component,type ReactNode} from 'react'
import type {View} from '../game/model'
import {gameBuild} from '../game/build'
import {telemetry} from './telemetry'

// Deliberately omit the URL, seat identifiers, profile, hands, room code,
// user text, stack traces, and private placement information.
export function debugState(r?:View|null){
 return JSON.stringify({build:gameBuild,phase:r?.phase,version:r?.version,step:r?.step,
  turn:r?.turn,players:r?.players?.length,pile:r?.pile,discard:r?.discard,
  decision:r?.prompt?.kind,paused:r?.pausedAt!=null,online:navigator.onLine})
}
export class Recovery extends Component<{room?:View|null;children:ReactNode}>{
 state={failed:false,copied:false,text:''}
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(){void telemetry.report('fallback.render')}
 copy=async()=>{
  const text=debugState(this.props.room)
  try{await navigator.clipboard.writeText(text);this.setState({copied:true})}
  catch{this.setState({text})}
 }
 render(){
  if(!this.state.failed)return this.props.children
  return <section className="paper finish recovery" role="alert">
   <h2>Couldn’t display the room</h2>
   <p>Reload to reconnect to this table.</p>
   <button className="big gold" onClick={()=>location.reload()}>Reload room</button>
   <button className="big plain" onClick={this.copy}>{this.state.copied?'Copied':'Copy debug state'}</button>
   {this.state.text&&<textarea aria-label="Debug state" readOnly value={this.state.text} onFocus={e=>e.currentTarget.select()}/>}
  </section>
 }
}
