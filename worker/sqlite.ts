import type {GameDatabase,Statement} from '../game/database.ts'

class Query implements Statement{
 constructor(private sql:SqlStorage,private text:string,private args:unknown[]=[]){}
 bind(...args:unknown[]){return new Query(this.sql,this.text,args)}
 private rows(){return this.sql.exec(this.text,...this.args).toArray()}
 async first<T>(){return (this.rows()[0]??null) as T|null}
 async all<T>(){return {results:this.rows() as T[]}}
 write(){
  this.rows()
  return {meta:this.sql.exec<{changes:number}>('SELECT changes() AS changes').one()}
 }
 async run(){return this.write()}
}

const results=`
 CREATE TABLE IF NOT EXISTS results(
 guest TEXT NOT NULL,match TEXT NOT NULL,win INTEGER NOT NULL,score INTEGER NOT NULL,
 draws INTEGER NOT NULL,blasts INTEGER NOT NULL,tricks INTEGER NOT NULL,
 review TEXT,feedback TEXT,finished INTEGER,PRIMARY KEY(guest,match));
`
const rooms=`
 CREATE TABLE IF NOT EXISTS rooms(
 code TEXT PRIMARY KEY,stamp TEXT NOT NULL,data TEXT NOT NULL,touched INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,checkpoint TEXT,presence TEXT,quarantined INTEGER DEFAULT 0 NOT NULL,
 version INTEGER DEFAULT 1 NOT NULL);
 CREATE TABLE IF NOT EXISTS room_dismissals(
 code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,guest TEXT NOT NULL,PRIMARY KEY(code,guest));
`
const directory=`
 CREATE TABLE IF NOT EXISTS player_profiles(guest TEXT PRIMARY KEY,nickname TEXT NOT NULL,avatar_id INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS player_preferences(guest TEXT PRIMARY KEY,settings TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS retired_guests(guest TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS pending_erasure(guest TEXT NOT NULL,code TEXT NOT NULL,PRIMARY KEY(guest,code));
 CREATE TABLE IF NOT EXISTS game_limits(subject TEXT PRIMARY KEY,bucket INTEGER NOT NULL,hits INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS game_limits_bucket ON game_limits(bucket);
 CREATE INDEX IF NOT EXISTS results_match ON results(match);
 CREATE INDEX IF NOT EXISTS results_recent ON results(guest,finished);
 CREATE TABLE IF NOT EXISTS seats(
 code TEXT NOT NULL, guest TEXT NOT NULL, summary TEXT NOT NULL, touched INTEGER NOT NULL,
 expires INTEGER NOT NULL, PRIMARY KEY(code,guest));
 CREATE INDEX IF NOT EXISTS by_guest ON seats(guest,touched DESC);
`

export const schema={room:results+rooms,directory:results+directory}

export class ObjectDatabase implements GameDatabase{
 readonly sql:SqlStorage
 constructor(private storage:DurableObjectStorage,kind:'room'|'directory'){
  this.sql=storage.sql
  storage.transactionSync(()=>this.sql.exec(schema[kind]))
 }
 prepare(text:string){return new Query(this.sql,text)}
 async batch(ops:Query[]){
  // No await inside transactionSync. A turn, tombstone and results commit together.
  return this.storage.transactionSync(()=>ops.map(op=>op.write()))
 }
}
