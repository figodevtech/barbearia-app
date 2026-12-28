import { createHash,timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { configured,serviceDB } from "@/lib/db"

export async function POST(request:Request){
 const secret=process.env.BARBER_BRIDGE_SECRET
 const supplied=Buffer.from(request.headers.get("authorization")??"")
 const expected=Buffer.from("Bearer "+secret)
 if(!secret||secret.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return new Response(null,{status:401})
 if(!configured())return new Response(null,{status:503})
 const body=await request.json().catch(()=>null)
 if(body?.action==="capacity"){const {data,error}=await serviceDB().rpc("barber_capacity");return error?new Response(null,{status:503}):Response.json(data)}
 const input=z.object({slug:z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),name:z.string().min(2).max(120),email:z.string().email(),installation:z.string().uuid(),secret:z.string().min(32),invite:z.string().min(32),address:z.string().trim().min(8).max(300).optional()}).safeParse(body)
 if(!input.success)return new Response(null,{status:400})
 const p=input.data
 const args={p_slug:p.slug,p_name:p.name,p_email:p.email,p_installation:p.installation,p_secret:p.secret,p_invite_hash:createHash("sha256").update(p.invite).digest("hex")}
 const {data,error}=await (p.address?serviceDB().rpc("barber_provision_with_address",{...args,p_address:p.address}):serviceDB().rpc("barber_provision",args))
 return error?new Response(null,{status:409}):Response.json({id:data})
}
