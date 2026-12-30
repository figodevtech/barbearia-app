import { createHash,createHmac,timingSafeEqual } from "node:crypto"
import { redirect } from "next/navigation"
import Link from "next/link"
import { configured,db,serviceDB } from "@/lib/db"
const messages:Record<string,string>={
 confirm:"Confira seu e-mail para confirmar a conta. Depois, entre e use este convite.",
 password:"A senha precisa ter de 8 a 128 caracteres.",
 email:"O e-mail informado é diferente do e-mail cadastrado para este convite na Central.",
 expired:"Este convite expirou. Gere um novo link na Central.",
 claimed:"A barbearia já foi ativada. Entre com sua conta.",
 invalid:"O convite não foi encontrado. Gere um novo link na Central.",
 mail:"O serviço de e-mail não conseguiu enviar a confirmação. Verifique a configuração de e-mail no Supabase.",
 rate:"Muitas tentativas de cadastro. Aguarde e tente novamente.",
 auth:"Não foi possível criar ou confirmar sua conta. Confira os dados.",
 setup:"Não foi possível verificar o convite. Tente novamente."
}
function verifiedEmail(code:string,proof:string){
 const secret=process.env.BARBER_BRIDGE_SECRET
 const [expires,signature]=proof.split(".")
 if(!secret||secret.length<32||!expires||!signature||!/^\d+$/.test(expires)||Number(expires)<=Date.now())return false
 const expected=createHmac("sha256",secret).update("verified-owner:"+code+":"+expires).digest("base64url")
 const actual=Buffer.from(signature),target=Buffer.from(expected)
 return actual.length===target.length&&timingSafeEqual(actual,target)
}
export default async function Activate({searchParams}:{searchParams:Promise<{token?:string,message?:string,verified?:string}>}){
 const {token="",message,verified=""}=await searchParams
 const ready=configured()&&/^[A-Za-z0-9_-]{32,128}$/.test(token)
 const user=ready?(await (await db()).auth.getUser()).data.user:null
 const confirmed=ready&&verifiedEmail(token,verified)
  ?(await serviceDB().rpc("barber_activation_email",{p_hash:createHash("sha256").update(token).digest("hex")})).data as string|null
  :null
 async function activate(form:FormData){
 "use server"
 if(!configured())redirect("/login")
 const code=String(form.get("token")??"")
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(code))redirect("/ativar?message=invalid")
 const client=await db()
 const {data:{user}}=await client.auth.getUser()
 const proof=String(form.get("verified")??"")
 const destination="/ativar?token="+encodeURIComponent(code)+(proof?"&verified="+encodeURIComponent(proof):"")
 const hash=createHash("sha256").update(code).digest("hex")
 const proven=verifiedEmail(code,proof)
 const confirmedEmail=proven?(await serviceDB().rpc("barber_activation_email",{p_hash:hash})).data:null
 const email=(user?.email??confirmedEmail??String(form.get("email")??"")).trim().toLowerCase()
 const check=await serviceDB().rpc("barber_check_invite",{p_hash:hash,p_email:email})
 if(check.error)redirect(destination+"&message=setup")
 if(check.data!=="ok")redirect(destination+"&message="+encodeURIComponent(String(check.data)))
 if(user){
 const {error}=await client.rpc("barber_claim",{p_hash:hash})
 if(error)redirect(destination+"&message=auth")
 redirect("/app")
 }
 const password=String(form.get("password")??"")
 if(password.length<8||password.length>128)redirect("/ativar?token="+encodeURIComponent(code)+"&message=password")
 if(proven&&confirmedEmail){
 const created=await serviceDB().auth.admin.createUser({email,password,email_confirm:true})
 if(created.error){
  if(["email_exists","user_already_exists"].includes(created.error.code??""))redirect("/login?invite="+encodeURIComponent(code))
  redirect(destination+"&message="+(created.error.code==="weak_password"?"password":"auth"))
 }
 const signed=await client.auth.signInWithPassword({email,password})
 if(signed.error)redirect("/login?invite="+encodeURIComponent(code))
 const {error:claimError}=await client.rpc("barber_claim",{p_hash:hash})
 redirect(claimError?destination+"&message=auth":"/app")
 }
 const origin=process.env.NEXT_PUBLIC_APP_URL
 if(!origin)redirect("/ativar?token="+encodeURIComponent(code)+"&message=invalid")
 const callback=new URL("/auth/callback",origin)
 callback.searchParams.set("invite",code)
 const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:callback.href,data:{barber_email_context:"owner"}}})
 if(error){
  const reason=error.code==="over_email_send_rate_limit"||error.status===429?"rate":error.code==="weak_password"?"password":error.code==="email_address_not_authorized"||error.code==="email_address_invalid"||error.status===500?"mail":"auth"
  redirect(destination+"&message="+reason)
 }
 if(data.session){const {error:claimError}=await client.rpc("barber_claim",{p_hash:hash});redirect(claimError?destination+"&message=auth":"/app")}
 redirect(destination+"&message=confirm")
 }
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6"><form action={activate} className="panel grid gap-4"><h1 className="text-2xl font-bold">Ative sua barbearia</h1><p className="muted text-sm">Use o e-mail informado no cadastro da Central.</p>{message&&<p className="rounded-lg bg-amber-50 p-3 text-sm">{messages[message]??messages.auth}</p>}<input type="hidden" name="token" value={token}/><input type="hidden" name="verified" value={verified}/>{!user&&<><label>E-mail de acesso<input type="email" required name="email" defaultValue={confirmed??undefined} readOnly={!!confirmed}/></label><label>Senha<input type="password" minLength={8} maxLength={128} required name="password" autoComplete="new-password"/><span className="text-xs muted">De 8 a 128 caracteres.</span></label></>}<button disabled={!ready}>{user?"Vincular barbearia":"Criar acesso"}</button><Link className="text-sm underline" href={"/login?invite="+encodeURIComponent(token)}>Já tenho conta</Link></form></main>
}

export const dynamic="force-dynamic"


