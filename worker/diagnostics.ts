import {pack,unpack,type RoomTrace} from '../game/diagnostics.ts'

// This table is deliberately absent from the room schema and all saves.
// No connection, timer, alarm or directory entry belongs to the recorder.
export const capacity=64
export function clearEvents(sql:SqlStorage){
 try{sql.exec('DROP TABLE IF EXISTS room_events')}catch{/* Independent of game recovery. */}
}
export class EventRing{
 private sequence?:number
 private rejected=new Map<string,number>()
 dropped=0
 reset(){
  this.sequence=undefined
  this.rejected.clear()
  this.dropped=0
 }
 record(sql:SqlStorage,trace:RoomTrace,now:number,from:number,to:number,outcome:string){
  try{
   if(outcome==='rejected'){
    const last=this.rejected.get(trace.reason)
    if(last!==undefined&&now-last<30000){this.dropped++;return}
    this.rejected.set(trace.reason,now)
   }else if(!trace.changes&&(!trace.after||['view','preview','arrange'].includes(trace.action)&&
    trace.before[0]===trace.after[0]))return
   if(this.sequence===undefined){
    sql.exec(`CREATE TABLE IF NOT EXISTS room_events(
     slot INTEGER PRIMARY KEY CHECK(slot BETWEEN 0 AND 63),seq INTEGER NOT NULL,
     data TEXT NOT NULL CHECK(length(CAST(data AS BLOB))<=256))`)
    this.sequence=Number(sql.exec('SELECT COALESCE(MAX(seq),0) AS seq FROM room_events').one().seq)
   }
   const seq=this.sequence+1
   const data=pack(trace,seq,now,from,to,outcome)
   sql.exec('INSERT OR REPLACE INTO room_events(slot,seq,data) VALUES(?,?,?)',(seq-1)%capacity,seq,data)
   this.sequence=seq
  }catch{this.dropped++;this.sequence=undefined}
 }
 // Only used by the local debugger and the test-only Miniflare subclass.
 inspect(sql:SqlStorage){
  const events=sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='room_events'").toArray().length?
   sql.exec('SELECT data FROM room_events ORDER BY seq').toArray().map(row=>unpack(String(row.data))):[]
  return {events,dropped:this.dropped}
 }
}
