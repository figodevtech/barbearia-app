import Link from "next/link"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { db } from "@/lib/db"
import { recoveryCookie,validRecovery } from "@/lib/password-recovery"

async function recoverySession(){
 const jar=await cookies()
 const client=await db()
 const {data:{user}}=await client.auth.getUser()
 return {client,jar,valid:!!user&&validRecovery(user.id,jar.get(recoveryCookie)?.value??"")}
}

export default async function NewPassword({searchParams}:{searchParams:Promise<{status?:string}>}){
 if(!(await recoverySession()).valid)redirect("/auth/recuperar?status=link")
 const {status}=await searchParams
 async function save(form:FormData){
  "use server"
  const {client,jar,valid}=await recoverySession()
  if(!valid)redirect("/auth/recuperar?status=link")
  const password=String(form.get("password")??"")
  if(password.length<8||password.length>128||password!==form.get("confirmation"))redirect("/auth/nova-senha?status=password")
  const {error}=await client.auth.updateUser({password})
  if(error)redirect("/auth/nova-senha?status=error")
  jar.delete(recoveryCookie)
  await client.auth.signOut({scope:"local"})
  redirect("/auth/nova-senha/concluida")
 }
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6">
  <form action={save} className="panel grid gap-4">
   <h1 className="text-xl font-bold">Definir nova senha</h1>
   {status&&<p role="alert" className="notice">{status==="password"?"Use de 8 a 128 caracteres e confirme a mesma senha.":"Não foi possível atualizar a senha. Tente uma senha diferente."}</p>}
   <label>Nova senha<input type="password" name="password" minLength={8} maxLength={128} autoComplete="new-password" required/></label>
   <label>Confirme a nova senha<input type="password" name="confirmation" minLength={8} maxLength={128} autoComplete="new-password" required/></label>
   <button>Salvar senha</button><Link className="text-sm underline" href="/auth/recuperar">Pedir novo link</Link>
  </form>
 </main>
}
