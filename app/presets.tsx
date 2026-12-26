import {bindEditor} from './home-keyboard'
import {useState} from 'react'
import {Trash2} from 'lucide-react'
import {parsePreset,presetFor,type SetupPreset,type View} from '../game/model'
import {read,save} from './identity'
import {decodeLocal,encodeLocal} from './storage'

type Entry={name:string;setup:SetupPreset}
const limit=10
function load(key:string){
 const rows:Entry[]=[]
 try{
  const data=decodeLocal(read(key))
  if(Array.isArray(data))for(const row of data.slice(0,limit)){
   const setup=parsePreset(row?.setup)
   if(setup&&typeof row.name==='string'&&row.name.trim()&&row.name.length<=24&&!rows.some(p=>p.name===row.name))
    rows.push({name:row.name,setup})
  }
 }catch{/* Leave malformed storage alone until the host saves. */}
 return rows
}
export function Presets({r,apply,locked,applying}:{
 r:View;apply:(preset:SetupPreset)=>Promise<boolean|undefined>;locked:boolean;applying:boolean
}){
 const [key]=useState(()=>'presets.'+read('guest'))
 const [rows,setRows]=useState(()=>load(key))
 const [input,type]=useState(''),[message,notify]=useState(''),[confirm,ask]=useState('')
 const name=input.trim()
 const current=presetFor(r)
 const replacing=rows.some(p=>p.name===name)
 function write(next:Entry[],result:string){
  if(!save(key,encodeLocal(next))){notify('Couldn’t save on this browser.');return}
  setRows(next);notify(result);ask('');type('')
 }
 return <details className="more presets">
  <summary>Saved setups{rows.length?' ('+rows.length+')':''}</summary>
  <div className="setupBody">
  <small>Save the deck, rules and Nope timer on this browser. First player stays with this room.</small>
  <form className="row" data-keyboard-anchor="" onSubmit={e=>{
   e.preventDefault()
   if(!locked&&name&&(replacing||rows.length<limit))
    write([{name,setup:current},...rows.filter(p=>p.name!==name)],'Saved '+name+'.')
  }}>
   <input className="manual" ref={bindEditor} aria-label="Setup name" placeholder="Setup name" maxLength={24} value={input}
    onChange={e=>{type(e.target.value);ask('');notify('')}}/>
   <button className="pill" disabled={locked||!name||(!replacing&&rows.length>=limit)}>{replacing?'Replace':'Save'}</button>
  </form>
  {rows.length===limit&&<small>Replace or delete a setup to save another.</small>}
  {rows.map(({name,setup})=>{
   const active=JSON.stringify(setup)===JSON.stringify(current)
   return <div key={name} className="row">
    <strong>{name}</strong>
    <button className="pill" aria-label={'Apply '+name} disabled={locked||active}
     onClick={async()=>{ask('');notify('');if(await apply(setup))notify('Applied '+name+'.')}}>
     {active?(applying?'Applying…':'Current'):'Apply'}</button>
    <button aria-label={(confirm===name?'Confirm delete ':'Delete ')+name} disabled={locked}
     onClick={()=>confirm===name?write(rows.filter(p=>p.name!==name),'Deleted '+name+'.'):ask(name)}>
     {confirm===name?'Delete?':<Trash2 size={18}/>}</button>
   </div>
  })}
  {message&&<small role="status">{message}</small>}
  </div>
 </details>
}
