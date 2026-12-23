import Link from "next/link"
import { redirect } from "next/navigation"
import { Scissors } from "lucide-react"
import { publicShop } from "@/lib/public-shop"
import { customerReturn } from "@/lib/customer-return"
import { z } from "zod"
function loginPath(slug:string,packageId?:string,mode?:string,message?:string){
 const query=new URLSearchParams()
 if(mode)query.set("mode",mode)
 if(message)query.set("message",message)
 if(packageId)query.set("pacote",packageId)
 return "/s/"+slug+"/entrar"+(query.size?"?"+query:"")
}
export default async function CustomerLogin({params,searchParams}:{params:Promise<{slug:string}>,searchParams:Promise<{mode?:string,message?:string,pacote?:string}>}){
 const {slug}=await params
 const {mode,message,pacote}=await searchParams
 const {shop}=await publicShop(slug)
 const path="/s/"+slug
 const register=mode==="cadastro"
 const packageId=z.string().uuid().safeParse(pacote).data
 const destination=customerReturn(slug,packageId)
 async function submit(form:FormData){
  "use server"
  const {client}=await publicShop(slug)
  const email=String(form.get("email")??"").trim().toLowerCase(),password=String(form.get("password")??"")
  if(register){
   if(password.length<8||password.length>128)redirect(loginPath(slug,packageId,"cadastro","password"))
   const origin=process.env.NEXT_PUBLIC_APP_URL
   if(!origin)redirect(loginPath(slug,packageId,"cadastro","error"))
   const callback=new URL("/auth/callback",origin)
   callback.searchParams.set("next",destination)
   const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:callback.href}})
   if(data.session&&!error){await client.rpc("barber_link_customer_email",{p_slug:slug});redirect(destination)}
   const reason=error?.status===429?"rate":error?.code==="email_address_not_authorized"||error?.status===500?"mail":error?"error":"confirm"
   redirect(loginPath(slug,packageId,"cadastro",reason))
  }
  const {error}=await client.auth.signInWithPassword({email,password})
  if(error)redirect(loginPath(slug,packageId,undefined,error.code==="email_not_confirmed"?"unconfirmed":"error"))
  await client.rpc("barber_link_customer_email",{p_slug:slug})
  redirect(destination)
 }
 return <main className="auth-screen"><div className="auth-picture"><div><Scissors size={40}/><h2>Seu próximo corte começa aqui.</h2><p>{shop.name}</p></div></div><section className="auth-form"><Link href={path} className="brand"><Scissors/>{shop.name}</Link><form action={submit} className="grid gap-5"><h1 className="text-3xl font-bold">{register?"Crie sua conta":"Bem-vindo de volta"}</h1><p className="muted">Agende seus horários e acompanhe seus atendimentos.</p>{message&&<p role="status" className="notice">{message==="confirm"?"Confira seu e-mail e confirme a conta. Se já tiver cadastro, entre com sua senha.":message==="password"?"A senha precisa ter de 8 a 128 caracteres.":message==="rate"?"O envio de confirmação está temporariamente limitado. Aguarde e tente novamente.":message==="mail"?"Não foi possível enviar a confirmação agora. Tente novamente mais tarde.":message==="unconfirmed"?"Confirme seu e-mail antes de entrar.":"Confira seu e-mail e senha e tente novamente."}</p>}<label>E-mail<input type="email" name="email" required autoComplete="email"/></label><label>Senha<input type="password" name="password" minLength={register?8:undefined} maxLength={register?128:undefined} required autoComplete={register?"new-password":"current-password"}/>{register&&<span className="text-xs muted">De 8 a 128 caracteres.</span>}</label><button>{register?"Criar conta":"Entrar"}</button><Link className="text-sm underline" href={loginPath(slug,packageId,register?undefined:"cadastro")}>{register?"Já tenho uma conta":"Ainda não tenho conta"}</Link></form><Link href={path} className="text-sm muted">Voltar aos serviços</Link></section></main>
}



