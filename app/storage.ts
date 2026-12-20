// Unversioned objects and arrays are the original on-device schema.
export const encodeLocal=(data:unknown)=>JSON.stringify({schemaVersion:1,data})
export function supportedSchema(value:unknown){
 if(!value||typeof value!=='object')return false
 return !('schemaVersion' in value)||value.schemaVersion===0||value.schemaVersion===1
}
export function decodeLocal(raw:string){
 if(!raw)return
 const value=JSON.parse(raw)
 if(!supportedSchema(value))return
 if('schemaVersion' in value){
  if(value.schemaVersion===1)return value.data
  return value.data??value
 }
 return value
}
