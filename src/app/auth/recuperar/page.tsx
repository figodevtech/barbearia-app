import Link from "next/link"
import { redirect } from "next/navigation"
import { z } from "zod"
import { configured,db } from "@/lib/db"

export default async function RecoverPassword({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {status}=await searchParams
 async function requestRecovery(form:FormData){
  "use server"
  const email=z.string().trim().email().max(254).safeParse(form.get("email"))
  const origin=process.env.NEXT_PUBLIC_APP_URL
  if(!configured()||!origin||!email.success)redirect("/auth/recuperar?status=error")
  try{
   const callback=new URL("/auth/callback",origin)
   callback.searchParams.set("recovery","1")
   await (await db()).auth.resetPasswordForEmail(email.data.toLowerCase(),{redirectTo:callback.href})
  }catch{}
  redirect("/auth/recuperar?status=sent")
 }
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6">
  <form action={requestRecovery} className="panel grid gap-4">
   <h1 className="text-xl font-bold">Recuperar senha</h1>
   {status==="sent"&&<p role="status" className="notice">Se houver uma conta para esse e-mail, você receberá um link. Abra-o no mesmo navegador em que fez o pedido.</p>}
   {status==="error"&&<p role="alert" className="notice">Não foi possível iniciar a recuperação. Confira o e-mail e tente novamente.</p>}
   {status==="link"&&<p role="alert" className="notice">O link expirou ou já foi usado. Solicite um novo link neste navegador.</p>}
   <label>E-mail<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
   <button>Enviar link</button><Link className="text-sm underline" href="/login">Acessar painel</Link>
  </form>
 </main>
}
