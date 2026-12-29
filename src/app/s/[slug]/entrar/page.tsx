import Link from "next/link"
import { redirect } from "next/navigation"
import { Scissors } from "lucide-react"
import { publicShop } from "@/lib/public-shop"
import { customerReturn } from "@/lib/customer-return"
import { customerSignupSchema,finishCustomerSignup } from "@/lib/customer-signup"
import { z } from "zod"
import { CustomerCredentials } from "./customer-credentials"

const messages:Record<string,string>={
 confirm:"Confira seu e-mail para confirmar a conta. Se já tiver cadastro, entre com sua senha.",
 password:"A senha precisa ter de 8 a 128 caracteres.",
 confirmation:"As senhas precisam ser iguais.",
 profile:"Confira o nome, o sobrenome, o telefone com DDD e o e-mail informado.",
 rate:"O envio de confirmação está temporariamente limitado. Aguarde e tente novamente.",
 mail:"Não foi possível enviar a confirmação agora. Tente novamente mais tarde.",
 unconfirmed:"Confirme seu e-mail antes de entrar.",
 link:"Não foi possível confirmar por esse link. Abra o e-mail no navegador em que criou a conta. Se já confirmou, entre com sua senha.",
 setup:"O cadastro por e-mail está indisponível neste endereço.",
 error:"Confira seus dados e tente novamente.",
}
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
 async function submit(form:FormData){
  "use server"
  const {client,shop:currentShop}=await publicShop(slug)
  const email=String(form.get("email")??"").trim().toLowerCase(),password=String(form.get("password")??"")
  if(register){
   const signup=customerSignupSchema.safeParse(Object.fromEntries(form))
   if(!signup.success){
    const field=signup.error.issues[0]?.path[0]
    redirect(loginPath(slug,packageId,"cadastro",field==="password"||field==="confirmation"?field:"profile"))
   }
   const origin=z.url({protocol:/^https?$/}).safeParse(process.env.NEXT_PUBLIC_APP_URL)
   if(!origin.success)redirect(loginPath(slug,packageId,"cadastro","setup"))
   const callback=new URL("/auth/callback",origin.data)
   callback.searchParams.set("next",customerReturn(slug,packageId))
   const {firstName,lastName,phone}=signup.data
   const {data,error}=await client.auth.signUp({email:signup.data.email,password:signup.data.password,options:{emailRedirectTo:callback.href,data:{barber_customer_signup:{slug,firstName,lastName,phone,shopName:currentShop.name}}}})
   if(data.session&&!error){
    const profileResult=await finishCustomerSignup(client,data.user,slug)
    redirect(customerReturn(slug,packageId,profileResult))
   }
   const reason=error?.status===429?"rate":error?.code==="email_address_not_authorized"||error?.status===500?"mail":error?"error":"confirm"
   redirect(loginPath(slug,packageId,"cadastro",reason))
  }
  const {data,error}=await client.auth.signInWithPassword({email,password})
  if(error)redirect(loginPath(slug,packageId,undefined,error.code==="email_not_confirmed"?"unconfirmed":"error"))
  const profileResult=await finishCustomerSignup(client,data.user,slug)
  redirect(customerReturn(slug,packageId,profileResult))
 }
 return <main className="auth-screen">
  <div className="auth-picture"><div><Scissors size={40}/><h2>Seu próximo corte começa aqui.</h2><p>{shop.name}</p></div></div>
  <section className="auth-form">
   <Link href={path} className="brand"><Scissors/>{shop.name}</Link>
   <form action={submit} className="grid gap-4">
    <h1 className="text-3xl font-bold">{register?"Crie sua conta":"Bem-vindo de volta"}</h1>
    <p className="muted">Agende seus horários e acompanhe seus atendimentos.</p>
    {message&&<p role="status" className="notice">{Object.hasOwn(messages,message)?messages[message]:messages.error}</p>}
    {register&&<>
     <div className="grid gap-3 sm:grid-cols-2">
      <label>Nome<input name="firstName" required maxLength={49} autoComplete="given-name"/></label>
      <label>Sobrenome<input name="lastName" required maxLength={50} autoComplete="family-name"/></label>
     </div>
     <label>Telefone / WhatsApp<input type="tel" name="phone" required minLength={8} maxLength={30} autoComplete="tel"/></label>
    </>}
    <label>E-mail<input type="email" name="email" required maxLength={254} autoComplete="email"/></label>
    <CustomerCredentials register={register}/>
    <Link className="text-sm underline" href={loginPath(slug,packageId,register?undefined:"cadastro")}>{register?"Já tenho uma conta":"Ainda não tenho conta"}</Link>
   </form>
   <Link href="/auth/recuperar" className="text-sm underline">Esqueci minha senha</Link>
   <Link href={path} className="text-sm muted">Voltar aos serviços</Link>
  </section>
 </main>
}



