// Shared subset of D1 and the synchronous SQLite store inside a room.
type Result={meta:{changes:number}}
export interface Statement{
 bind(...args:unknown[]):Statement
 first<T=Record<string,unknown>>():Promise<T|null>
 all<T>():Promise<{results:T[]}>
 run():Promise<Result>
}
export interface GameDatabase{
 prepare(sql:string):Statement
 batch(statements:Statement[]):Promise<Result[]>
}
