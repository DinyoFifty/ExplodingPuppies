import {env} from 'cloudflare:workers'
import {handle} from '../../../../../game/service.ts'
export async function POST(request:Request){
 if(!env.DB)return Response.json({error:'Game storage is unavailable.'},{status:503})
 return handle(request,env.DB)
}
