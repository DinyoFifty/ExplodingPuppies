// Unversioned objects and arrays are the original on-device schema.
export const encodeLocal=(data:unknown)=>JSON.stringify({schemaVersion:1,data})
export function decodeLocal(raw:string){
 const value=JSON.parse(raw)
 if(value&&typeof value==='object'&&'schemaVersion' in value){
  if(value.schemaVersion===1)return value.data
  if(value.schemaVersion!==0)return undefined
  return value.data??value
 }
 return value
}
