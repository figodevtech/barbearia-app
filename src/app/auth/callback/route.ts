import { db } from "@/lib/db"
import { NextResponse } from "next/server"
import { safeCustomerReturn } from "@/lib/customer-return"
export async function GET(request:Request){
 const url=new URL(request.url), code=url.searchParams.get("code"), invite=url.searchParams.get("invite")
 const client=await db()
 const next=safeCustomerReturn(url.searchParams.get("next")??"")
 if(code){
  const {error}=await client.auth.exchangeCodeForSession(code)
  if(!error&&next&&!invite)await client.rpc("barber_link_customer_email",{p_slug:next.slug})
 }
 return NextResponse.redirect(new URL(invite?"/ativar?token="+encodeURIComponent(invite):next?.path??"/app",url.origin))
}
