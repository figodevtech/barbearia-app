import Link from "next/link"
import Image from "next/image"
import type { CSSProperties } from "react"
import { redirect } from "next/navigation"
import { CalendarDays,Clock,Gift,MapPin,Scissors,UserRound } from "lucide-react"
import { publicShop } from "@/lib/public-shop"
import { brl } from "@/lib/billing"
import { z } from "zod"
import { BookingSelection } from "./booking-selection"
import { CustomerPlans } from "./customer-plans"
import { customerSignupProfile } from "@/lib/customer-signup"
import { appointmentTimeRange } from "@/lib/appointment-calendar"
import { ReservationCalendar } from "./reservation-calendar"
type Service={id:string,name:string,price_cents:number,duration_minutes:number}
type Staff={id:string,name:string}
type Appointment={id:string,starts_at:string,ends_at:string,status:string,price_cents:number,service:string,staff:string}
const uuid=z.string().uuid()
const statusLabels:Record<string,string>={scheduled:"Agendado",completed:"Concluído",cancelled:"Cancelado",no_show:"Não compareceu"}
export default async function Shop({params,searchParams}:{params:Promise<{slug:string}>,searchParams:Promise<{servico?:string|string[],profissional?:string,dia?:string,result?:string,pacote?:string}>}){
 const {slug}=await params
 const query=await searchParams
 const {client,shop}=await publicShop(slug)
 const path="/s/"+slug
 const services:Service[]=shop.services,staff:Staff[]=shop.staff

 const requested=Array.isArray(query.servico)?query.servico:query.servico?[query.servico]:[]
 const chosen=services.filter(s=>requested.includes(s.id)),serviceIds=chosen.map(s=>s.id),professional=staff.find(s=>s.id===query.profissional)
 const availability=chosen.length&&professional&&shop.online_booking_enabled?await client.rpc("barber_multi_available_days",{p_slug:slug,p_services:serviceIds,p_staff:professional.id}):{data:[]}
 const availableDays=(availability.data??[]) as string[]
 const day=query.dia&&availableDays.includes(query.dia)?query.dia:availableDays[0]??""
 const {data:{user}}=await client.auth.getUser()
 const signupProfile=user?customerSignupProfile(user,slug):null
 const {data:account}=user?await client.rpc("barber_customer_dashboard",{p_slug:slug}):{data:null}
 const [packages,subscriptions]=account?await Promise.all([client.rpc("barber_customer_packages",{p_slug:slug}),client.rpc("barber_customer_subscriptions",{p_slug:slug})]):[{data:[]},{data:[]}]
 const intent=uuid.safeParse(query.pacote).data
 const {data:slots}=chosen.length&&professional&&day&&shop.online_booking_enabled?await client.rpc("barber_multi_public_slots",{p_slug:slug,p_services:serviceIds,p_staff:professional.id,p_day:day}):{data:[]}
 async function act(form:FormData){
  "use server"
  const {client}=await publicShop(slug)
  const type=form.get("action")
  if(type==="logout"){await client.auth.signOut();redirect(path)}
  let failed=false
  let duplicate=false
  try{
   if(type==="profile"){
    const v=z.object({name:z.string().trim().min(2).max(100),phone:z.string().trim().min(8).max(30)}).parse(Object.fromEntries(form))
    const result=await client.rpc("barber_register_customer",{p_slug:slug,p_name:v.name,p_phone:v.phone});failed=!!result.error;duplicate=result.error?.code==="23505"
   }else if(type==="book"){
    const v=z.object({staff:uuid,start:z.string().datetime({offset:true})}).parse(Object.fromEntries(form))
    const selected=z.array(uuid).min(1).parse(form.getAll("services"))
    failed=!!(await client.rpc("barber_customer_book_services",{p_slug:slug,p_services:selected,p_staff:v.staff,p_start:v.start})).error
   }else if(type==="subscribe"){
    failed=!!(await client.rpc("barber_request_package",{p_slug:slug,p_plan:uuid.parse(form.get("plan"))})).error
   }else if(type==="cancelSubscription"){
    failed=!!(await client.rpc("barber_cancel_customer_subscription",{p_slug:slug,p_subscription:uuid.parse(form.get("subscription"))})).error
   }else if(type==="cancel"){
    failed=!!(await client.rpc("barber_customer_cancel",{p_slug:slug,p_appointment:uuid.parse(form.get("id"))})).error
   }else failed=true
  }catch{failed=true}
  const packageIntent=uuid.safeParse(form.get("packageIntent")).data
  const target=type==="subscribe"||type==="cancelSubscription"||type==="profile"&&packageIntent&&!failed?"pacotes":type==="profile"&&failed?"perfil":(type==="book"||type==="cancel")&&!failed?"minha-conta":"agendar"
  redirect(path+"?result="+(duplicate?"duplicate":failed?"error":"ok")+(packageIntent?"&pacote="+packageIntent:"")+"#"+target)
 }
 const phone=String(shop.phone??"").replace(/\D/g,"")
 const address=typeof shop.address==="string"?shop.address.trim():""
 const locationUrl=address?`https://www.google.com/maps/search/?${new URLSearchParams({api:"1",query:address})}`:null
 return <main className="public-shop" style={{"--accent":shop.brand_color??"#315e45"} as CSSProperties}>
 <header className="public-header"><Link href={path} className="brand">{shop.logo_data?<Image src={shop.logo_data} width={40} height={40} className="shop-logo" alt="" unoptimized/>:<Scissors/>}{shop.name}</Link><nav className="customer-header-actions" aria-label="Acesso do cliente">{user?<><a className="button secondary" href={account?"#minha-conta":"#perfil"}><UserRound size={16}/> Minha conta</a><form action={act}><button className="secondary" name="action" value="logout">Sair</button></form></>:<><Link className="button secondary" href={path+"/entrar"}><UserRound size={16}/> Entrar</Link><Link className="button secondary" href={path+"/entrar?mode=cadastro"}>Criar conta</Link></>}<a className="button" href="#agendar">Agendar</a></nav></header>
 <section className="shop-hero"><div><p className="hero-kicker">Bem-vindo à nossa barbearia</p><h1>{shop.name}</h1><p>Escolha seu serviço, encontre um horário e reserve sua próxima visita.</p>{locationUrl&&<p><a className="inline-flex items-start gap-2 underline underline-offset-4" href={locationUrl} target="_blank" rel="noopener noreferrer" aria-label={`Abrir no mapa: ${address}`}><MapPin className="shrink-0" size={18}/>{address}</a></p>}<a className="button hero-button" href="#servicos">Conhecer serviços</a></div></section>
 <section id="servicos" className="shop-section"><div className="section-heading"><div><p className="hero-kicker">Tabela de preços</p><h2>Serviços</h2></div><span className="muted text-sm">{services.length} serviços disponíveis</span></div><div className="service-grid">{services.map(s=><article className="service-card" key={s.id}><div className="service-icon"><Scissors size={23}/></div><h3>{s.name}</h3><p className="muted flex items-center gap-2"><Clock size={15}/>{s.duration_minutes} min</p><div className="service-bottom"><strong>{brl(s.price_cents)}</strong>{shop.online_booking_enabled&&<Link className="button secondary" href={path+"?servico="+s.id+"#agendar"}>Escolher</Link>}</div></article>)}</div>{!services.length&&<p className="panel muted">Os serviços serão publicados em breve.</p>}</section>
 {query.result&&<p role="status" className="notice">{query.result==="ok"?"Registro salvo com sucesso.":query.result==="duplicate"?"Já existe um cadastro com este telefone ou e-mail. Entre com a conta já cadastrada ou peça à equipe para atualizar o e-mail do seu cadastro.":query.result==="profile-error"?"Sua conta foi confirmada. Falta salvar seu cadastro nesta barbearia. Confira os dados abaixo e tente novamente.":"Não foi possível concluir. Confira os dados e tente novamente."}</p>}
 {(shop.packages?.length>0||!!account&&((subscriptions.data?.length??0)>0||(packages.data?.length??0)>0))&&<CustomerPlans path={path} plans={shop.packages??[]} subscriptions={subscriptions.data??[]} sales={packages.data??[]} loggedIn={!!user} hasAccount={!!account} intent={intent} action={act}/>}
 {user&&!account&&<section id="perfil" className="shop-section"><form action={act} className="panel grid gap-4"><h2 className="text-xl font-bold">Complete seu cadastro</h2>{query.result==="duplicate"&&<p className="notice">Já existe um cadastro com este contato. Peça à equipe para atualizar o e-mail do cadastro existente.</p>}<p className="muted text-sm">Se você já é cliente, utilize o e-mail cadastrado na barbearia.</p>{intent&&<input type="hidden" name="packageIntent" value={intent}/>}<label>Nome completo<input name="name" defaultValue={signupProfile?.name} required minLength={2} maxLength={100} autoComplete="name"/></label><label>Telefone / WhatsApp<input name="phone" type="tel" defaultValue={signupProfile?.phone} required minLength={8} maxLength={30} autoComplete="tel"/></label><button name="action" value="profile">Continuar</button></form></section>}
 <section id="agendar" className="shop-section"><div className="section-heading"><div><p className="hero-kicker">Reserve sua visita</p><h2>Agendamento</h2></div><CalendarDays size={28}/></div>
 {!shop.online_booking_enabled?<div className="panel"><p>Agendamento online indisponível no momento.</p>{phone&&<a className="button mt-4" href={"https://wa.me/"+phone}>Falar com a barbearia</a>}</div>:<div className="panel public-booking-card grid gap-5">
 <h3 className="text-xl font-bold">{account?"Olá, "+account.name:"Escolha seu atendimento"}</h3>
 <BookingSelection slug={slug} key={serviceIds.join(",")+"|"+(professional?.id??"")} path={path} services={services} staff={staff} initialServices={serviceIds} initialProfessional={professional?.id??""} initialDays={availableDays} initialDay={day} initialSlots={slots??[]} canBook={!!account} action={act}/>
 {!user?<div className="booking-prompt compact"><h3>Reserve seu horário</h3><p className="muted">Entre ou crie uma conta gratuita para confirmar o agendamento.</p><div className="flex flex-wrap gap-3"><Link className="button" href={path+"/entrar?mode=cadastro"}>Criar conta</Link><Link className="button secondary" href={path+"/entrar"}>Já tenho conta</Link></div></div>:!account?<Link className="button secondary" href="#perfil">Completar cadastro para agendar</Link>:null}
 </div>}
 {account&&<div id="minha-conta" className="grid gap-4 mt-6"><h2 className="text-2xl font-bold">Minha conta</h2>{(subscriptions.data?.length>0||packages.data?.length>0)&&<a className="button secondary w-fit" href="#pacotes"><Gift size={16}/> Meus pacotes</a>}{shop.loyalty_enabled&&<div className="panel loyalty-card"><Gift size={30}/><div><h3>Meu cartão fidelidade</h3><p>{account.points} de {shop.loyalty_goal} pontos · {shop.loyalty_reward}</p><progress value={Math.min(account.points,shop.loyalty_goal)} max={shop.loyalty_goal}/>{account.points>=shop.loyalty_goal&&<p>Você já pode resgatar sua recompensa na barbearia!</p>}</div></div>}<h3 className="text-xl font-bold">Meus agendamentos</h3>{(account.appointments as Appointment[]).map(a=><article className="panel flex flex-wrap items-center justify-between gap-3" key={a.id}><div><strong>{a.service}</strong><p className="muted text-sm">{new Date(a.starts_at).toLocaleDateString("pt-BR",{timeZone:"America/Fortaleza"})} · {appointmentTimeRange(a.starts_at,a.ends_at)} · {a.staff}</p><span className="text-sm">{statusLabels[a.status]} · {brl(a.price_cents)}</span></div>{a.status==="scheduled"&&new Date(a.starts_at)>new Date()&&<div className="flex flex-wrap items-start gap-2"><ReservationCalendar id={a.id} title={(a.service||"Atendimento")+" · "+shop.name} start={a.starts_at} end={a.ends_at} staff={a.staff} location={address||undefined}/><form action={act}><input type="hidden" name="id" value={a.id}/><button className="secondary" name="action" value="cancel">Cancelar</button></form></div>}</article>)}{!account.appointments.length&&<p className="muted">Você ainda não tem agendamentos.</p>}</div>}
 </section><footer className="public-footer">BarberApp · FIGO Softwares <Link href="/login">Acesso da equipe</Link></footer></main>
}
export const dynamic="force-dynamic"









