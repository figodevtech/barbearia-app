import { db } from "@/lib/db"
import { NextResponse } from "next/server"
import { customerReturn,safeCustomerReturn } from "@/lib/customer-return"
import { finishCustomerSignup } from "@/lib/customer-signup"
export async function GET(request:Request){
 const url=new URL(request.url), code=url.searchParams.get("code"), invite=url.searchParams.get("invite")
 const client=await db()
 const next=safeCustomerReturn(url.searchParams.get("next")??"")
 if(next&&!invite){
  const exchange=code?await client.auth.exchangeCodeForSession(code):null
  if(!exchange||exchange.error){
   const login=new URL(`/s/${next.slug}/entrar`,url.origin)
   login.searchParams.set("message","link")
   if(next.packageId)login.searchParams.set("pacote",next.packageId)
   return NextResponse.redirect(login)
  }
  const result=await finishCustomerSignup(client,exchange.data.user,next.slug)
  return NextResponse.redirect(new URL(customerReturn(next.slug,next.packageId,result),url.origin))
 }
 if(code)await client.auth.exchangeCodeForSession(code)
 return NextResponse.redirect(new URL(invite?"/ativar?token="+encodeURIComponent(invite):next?.path??"/app",url.origin))
}
