import Link from "next/link"
import { Gift,CalendarDays } from "lucide-react"
import { brl } from "@/lib/format"

type Plan={id:string,name:string,credits:number,price_cents:number,services:string[]}
type Subscription={id:string,plan_id:string,name:string,price_cents:number,credits:number,status:string,expires_at:string|null,used:number|null,sale_id:string|null}
type Sale={id:string,name:string,credits:number,used:number,expires_at:string}
const statuses:Record<string,string>={pending:"Aguardando pagamento",active:"Ativo",expired:"Período vencido",cancelled:"Cancelado"}
const date=(value:string)=>new Date(value).toLocaleDateString("pt-BR",{timeZone:"America/Fortaleza"})
export function CustomerPlans({path,plans,subscriptions,sales,loggedIn,hasAccount,intent,action}:{path:string,plans:Plan[],subscriptions:Subscription[],sales:Sale[],loggedIn:boolean,hasAccount:boolean,intent?:string,action:(form:FormData)=>Promise<void>}){
 const linkedSales=new Set(subscriptions.map(s=>s.sale_id))
 const legacy=sales.filter(s=>!linkedSales.has(s.id))
 return <section id="pacotes" className="shop-section">
  <div className="section-heading"><div><p className="hero-kicker">Planos mensais</p><h2>Pacotes</h2></div><Gift size={28}/></div>
  <div className="service-grid">{plans.map(plan=>{
   const subscription=subscriptions.find(s=>s.plan_id===plan.id&&s.status!=="cancelled")
   const active=subscription?.status==="active",pending=subscription?.status==="pending"
   return <article key={plan.id} className={"service-card package-card "+(intent===plan.id?"package-highlight":"")}><div className="service-icon"><Gift size={22}/></div><h3>{plan.name}</h3><p className="muted">{plan.credits} atendimentos por mês</p><p className="text-sm mt-2">{plan.services?.join(", ")}</p><div className="service-bottom"><strong>{brl(plan.price_cents)}<span className="text-xs muted">/mês</span></strong></div>
   {active||pending?<p className="package-status" data-status={subscription.status}>{statuses[subscription.status]}</p>:!loggedIn?<Link className="button w-full mt-4" href={path+"/entrar?pacote="+plan.id}>Assinar pacote</Link>:!hasAccount?<Link className="button w-full mt-4" href="#perfil">Completar cadastro para assinar</Link>:<form action={action} className="mt-4"><input type="hidden" name="plan" value={plan.id}/><button className="w-full" name="action" value="subscribe">{subscription?.status==="expired"?"Renovar pacote":"Assinar pacote"}</button></form>}
   {!active&&!pending&&<p className="text-xs muted mt-3">Pagamento na barbearia. Os créditos são liberados após a confirmação da equipe.</p>}</article>
  })}</div>
  {hasAccount&&<div className="grid gap-4 mt-6"><h3 className="text-xl font-bold">Minhas assinaturas</h3>
   {subscriptions.map(s=><article className="panel package-account" key={s.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-bold">{s.name}</h4><p className="text-sm muted">{brl(s.price_cents)} por mês</p></div><span className="package-status" data-status={s.status}>{statuses[s.status]??s.status}</span></div>
    {s.status!=="pending"&&s.expires_at&&s.used!==null&&<div className="grid gap-2"><div className="flex justify-between flex-wrap gap-2 text-sm"><span>{Math.max(0,s.credits-s.used)} de {s.credits} créditos restantes</span><span className="muted">{s.used} utilizados</span></div><progress className="package-progress" max={s.credits} value={s.used}/><p className="muted text-sm flex items-center gap-2"><CalendarDays size={15}/> Validade até {date(s.expires_at)}</p></div>}
    {s.status==="pending"&&<p className="notice">Efetue o pagamento na barbearia para ativar os créditos.</p>}
    {s.status==="cancelled"&&s.expires_at&&new Date(s.expires_at)>new Date()&&<p className="muted text-sm">Os créditos já pagos continuam válidos até a data de vencimento.</p>}
    <div className="flex flex-wrap gap-2">{s.status==="expired"&&plans.some(p=>p.id===s.plan_id)&&<form action={action}><input type="hidden" name="plan" value={s.plan_id}/><button name="action" value="subscribe">Solicitar renovação</button></form>}{s.status!=="cancelled"&&<form action={action}><input type="hidden" name="subscription" value={s.id}/><button name="action" value="cancelSubscription" className="secondary button-compact">Cancelar assinatura</button></form>}</div>
   </article>)}
   {legacy.map(s=><article className="panel package-account" key={s.id}><h4 className="font-bold">{s.name}</h4><p>{s.credits-s.used} de {s.credits} créditos restantes</p><progress className="package-progress" value={s.used} max={s.credits}/><p className="muted text-sm">Válido até {date(s.expires_at)}</p></article>)}
   {!subscriptions.length&&!legacy.length&&<p className="muted">Você ainda não tem pacotes contratados.</p>}
  </div>}
 </section>
}

