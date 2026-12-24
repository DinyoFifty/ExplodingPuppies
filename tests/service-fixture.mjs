import {DatabaseSync} from 'node:sqlite'
import {tsImport} from 'tsx/esm/api'
// Service tests use both Durable Object schemas on one connection. The Worker
// suite exercises their isolation, persisted alarms and cross-object RPCs.
export const {schema}=await tsImport('../worker/sqlite.ts',import.meta.url)
export const database=(rooms=schema.room)=>{
 const connection=new DatabaseSync(':memory:')
 connection.exec(rooms+schema.directory)
 return connection
}
export const adapter=connection=>({
 prepare(sql){const q=connection().prepare(sql);return {bind(...args){return {first:async()=>q.get(...args),all:async()=>({results:q.all(...args)}),run:()=>({meta:q.run(...args)})}}}},
 async batch(ops){const sqlite=connection();sqlite.exec('BEGIN');try{const rows=ops.map(q=>q.run());sqlite.exec('COMMIT');return rows}catch(e){sqlite.exec('ROLLBACK');throw e}}
})

// Match the synchronous SqlStorage cursor methods used by room diagnostics.
export function storage(sqlite){
 return {exec(query,...args){
  const rows=sqlite.prepare(query).all(...args)
  return {toArray:()=>rows,one:()=>rows[0]}
 }}
}
