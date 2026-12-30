import { redirect } from "next/navigation"
import Link from "next/link"
import { EmployeeRegister } from "./register"
import { Scissors } from "lucide-react"
import { configured,db } from "@/lib/db"

export const metadata={referrer:"no-referrer" as const}

export default async function Login({searchParams}:{searchParams:Promise<{invite?:string,error?:string,verified?:string}>}){
 const {invite,error,verified}=await searchParams
 const firstAccess=!!invite&&/^[A-Za-z0-9_-]{32,128}$/.test(invite)&&typeof verified==="string"&&/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(verified)
 const activation=invite?"/ativar?"+new URLSearchParams({token:invite,...(firstAccess?{verified}:{})}):null
 async function login(form:FormData){
 "use server"
 if(!configured())redirect("/login?error=setup")
 const client=await db()
 const email=String(form.get("email")??""),password=String(form.get("password")??"")
 const token=String(form.get("invite")??"")
 const result=await client.auth.signInWithPassword({email,password})
 if(result.error)redirect("/login?"+new URLSearchParams({error:"credentials",...(token?{invite:token}:{}),...(firstAccess&&token===invite?{verified}:{})}))
 redirect(token?"/ativar?token="+encodeURIComponent(token):"/app")
 }
 return <main className="auth-screen"><div className="auth-picture"><div><Scissors size={42}/><h2>O seu negócio em boas mãos.</h2><p>Agenda, clientes, serviços e financeiro.</p></div></div><section className="auth-form"><Link href="/" className="brand"><Scissors/>BarberApp</Link><form action={login} className="grid gap-5"><h1 className="text-2xl font-bold">Acesse sua barbearia</h1>{firstAccess&&activation&&<div className="grid gap-2"><p className="muted text-sm">Primeiro acesso? Crie uma senha para o e-mail que você confirmou.</p><Link className="button secondary" href={activation}>Criar senha de acesso</Link></div>}{!configured()&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Configure o Supabase no ambiente local para habilitar o acesso.</p>}{error&&<p className="text-sm text-red-700">Não foi possível entrar. Confira o e-mail e a senha.</p>}<input type="hidden" name="invite" value={invite??""}/><label>E-mail<input name="email" type="email" autoComplete="email" required/></label><label>Senha<input name="password" type="password" autoComplete="current-password" required/></label><button disabled={!configured()}>Entrar</button><Link href="/auth/recuperar" className="text-sm underline">Esqueci minha senha</Link>{!firstAccess&&<EmployeeRegister/>}{!firstAccess&&activation&&<Link className="text-sm underline" href={activation}>Ativar meu cadastro</Link>}</form></section></main>
}

export const dynamic="force-dynamic"

