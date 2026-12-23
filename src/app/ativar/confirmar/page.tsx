import { createHash } from "node:crypto"
import Link from "next/link"
import { redirect } from "next/navigation"
import { db,serviceDB,configured } from "@/lib/db"

export default async function ConfirmOwner({searchParams}:{searchParams:Promise<{token?:string,confirmation?:string,message?:string}>}){
 const {token="",confirmation="",message}=await searchParams
 const valid=configured()&&/^[A-Za-z0-9_-]{32,128}$/.test(token)&&/^[a-f0-9]{56,64}$/i.test(confirmation)
 async function confirm(form:FormData){
  "use server"
  if(!valid)redirect("/ativar?message=invalid")
  const password=String(form.get("password")??"")
  const repeat=String(form.get("repeat")??"")
  const path="/ativar/confirmar?token="+encodeURIComponent(token)+"&confirmation="+encodeURIComponent(confirmation)
  if(password.length<8||password.length>128||password!==repeat)redirect(path+"&message=password")
  const client=await db()
  const {data,error}=await client.auth.verifyOtp({token_hash:confirmation,type:"invite"})
  if(error||!data.user?.email)redirect("/ativar?token="+encodeURIComponent(token)+"&message=invalid")
  const hash=createHash("sha256").update(token).digest("hex")
  const check=await serviceDB().rpc("barber_check_invite",{p_hash:hash,p_email:data.user.email})
  if(check.error||check.data!=="ok"){await client.auth.signOut();redirect("/ativar?token="+encodeURIComponent(token)+"&message=invalid")}
  const updated=await client.auth.updateUser({password})
  if(updated.error)redirect("/ativar?token="+encodeURIComponent(token)+"&message=auth")
  const claimed=await client.rpc("barber_claim",{p_hash:hash})
  if(claimed.error)redirect("/ativar?token="+encodeURIComponent(token)+"&message=auth")
  redirect("/app")
 }
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6"><form action={confirm} className="panel grid gap-4"><h1 className="text-2xl font-bold">Defina sua senha</h1><p className="muted text-sm">Conclua o convite individual de acesso à sua barbearia.</p>{message&&<p className="notice">As senhas precisam ser iguais e ter de 8 a 128 caracteres.</p>}<label>Senha<input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required/></label><label>Confirme a senha<input name="repeat" type="password" minLength={8} maxLength={128} autoComplete="new-password" required/></label><button disabled={!valid}>Ativar acesso</button><Link href="/login" className="text-sm underline">Voltar ao login</Link></form></main>
}
