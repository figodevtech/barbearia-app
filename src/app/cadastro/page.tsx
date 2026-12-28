import { configured,db } from "@/lib/db"
import { redirect } from "next/navigation"
export default async function Register({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {status}=await searchParams
 async function register(form:FormData){
 "use server"
 if(!configured()||!process.env.NEXT_PUBLIC_APP_URL)redirect("/cadastro?status=error")
 const password=String(form.get("password")??"")
 if(password.length<8||password.length>128)redirect("/cadastro?status=password")
 const client=await db()
 const {error}=await client.auth.signUp({email:String(form.get("email")),password,options:{emailRedirectTo:new URL("/auth/callback",process.env.NEXT_PUBLIC_APP_URL).href,data:{barber_email_context:"team"}}})
 redirect("/cadastro?status="+(error?"error":"ok"))
 }
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6"><form className="panel grid gap-4" action={register}><h1 className="text-2xl font-bold">Criar acesso de equipe</h1><p className="text-sm muted">Depois de confirmar o e-mail, o proprietário da barbearia poderá vincular seu acesso.</p>{status&&<p className="text-sm">{status==="ok"?"Confira a confirmação no e-mail.":status==="password"?"A senha precisa ter de 8 a 128 caracteres.":"Não foi possível cadastrar."}</p>}<label>E-mail<input type="email" name="email" required/></label><label>Senha<input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password"/><span className="text-xs muted">De 8 a 128 caracteres.</span></label><button disabled={!configured()}>Criar conta</button></form></main>
}

export const dynamic="force-dynamic"

