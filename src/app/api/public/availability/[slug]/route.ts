import { NextResponse } from "next/server"
import { z } from "zod"
import { publicShopAccess } from "@/lib/public-shop"

const input=z.object({
 services:z.array(z.string().uuid()).min(1).refine(ids=>new Set(ids).size===ids.length),
 staff:z.string().uuid(),
 day:z.string().date().optional(),
})
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})

export async function GET(request:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params
 if(!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug))return json({error:"Barbearia inválida."},404)
 const query=new URL(request.url).searchParams
 const parsed=input.safeParse({services:query.getAll("servico"),staff:query.get("profissional"),day:query.get("dia")??undefined})
 if(!parsed.success)return json({error:"Seleção inválida."},400)
 try{
  const client=await publicShopAccess(slug)
  const args={p_slug:slug,p_services:parsed.data.services,p_staff:parsed.data.staff}
  if(parsed.data.day){
   const slots=await client.rpc("barber_multi_public_slots",{...args,p_day:parsed.data.day})
   if(slots.error)return json({error:"Não foi possível consultar os horários."},503)
   return json({day:parsed.data.day,slots:slots.data??[]})
  }
  const available=await client.rpc("barber_multi_available_days",args)
  if(available.error)return json({error:"Não foi possível consultar as datas."},503)
  const days=(available.data??[]) as string[],day=days[0]??""
  if(!day)return json({days,day,slots:[]})
  const slots=await client.rpc("barber_multi_public_slots",{...args,p_day:day})
  if(slots.error)return json({error:"Não foi possível consultar os horários."},503)
  return json({days,day,slots:slots.data??[]})
 }catch{return json({error:"Não foi possível consultar a disponibilidade."},503)}
}
export const dynamic="force-dynamic"
