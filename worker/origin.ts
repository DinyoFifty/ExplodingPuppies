const pagesOrigin='https://dinyofifty.github.io'

export function allowedOrigin(request:Request){
 const origin=request.headers.get('Origin')
 const url=new URL(request.url)
 if(origin===url.origin||origin===pagesOrigin)return origin
 // Separate loopback ports for the static preview and the local Worker.
 if(origin&&/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin))return origin
 return null
}

export function gameResponse(response:Response,origin:string|null){
 const result=new Response(response.body,response)
 result.headers.set('Vary','Origin')
 if(!result.headers.has('Cache-Control'))result.headers.set('Cache-Control','no-store')
 result.headers.set('X-Content-Type-Options','nosniff')
 result.headers.set('Referrer-Policy','no-referrer')
 if(origin)result.headers.set('Access-Control-Allow-Origin',origin)
 if(response.status===204){
  result.headers.set('Access-Control-Allow-Methods','POST, OPTIONS')
  result.headers.set('Access-Control-Allow-Headers','Content-Type')
  result.headers.set('Access-Control-Max-Age','600')
 }
 return result
}
