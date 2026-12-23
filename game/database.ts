// SQLite operations shared by the game service and its in-memory tests.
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
