import Link from "next/link"
import { redirect } from "next/navigation"
import { CalendarDays,Users,Scissors,Wallet,Settings,LayoutDashboard,LogOut,UserRound,Receipt,Gift,PackageOpen } from "lucide-react"
import { workspace } from "@/lib/session"
import { brl } from "@/lib/billing"
import { logout,mutate } from "./actions"
import { Sidebar } from "./sidebar"
import { Calendar } from "./calendar"
import { CustomerDirectory } from "./customer-directory"
import { Packages } from "./packages"
import { PackageSubscriptions } from "./package-subscriptions"
import { Hours } from "./hours"
import { TeamDirectory } from "./team-directory"
import { BarberAddressField } from "@/components/barber-address-field"
import { FinanceSummary,PayrollPanel,type Payroll } from "./payroll"
import { FinanceWorkspace,type FinanceMovements } from "./finance-workspace"
import { DatePicker } from "./date-picker"
import Image from "next/image"
import type { CSSProperties } from "react"

function local(iso:string){return new Date(iso).toLocaleString("pt-BR",{timeZone:"America/Fortaleza",dateStyle:"short",timeStyle:"short"})}
export default async function ShopPage({params,searchParams}:{params:Promise<{slug:string}>,searchParams:Promise<{tab?:string,result?:string,month?:string,day?:string,view?:string,repeat?:string,busca?:string,pagina?:string,secao?:string,tipo?:string}>}){
 const {slug}=await params
 const query=await searchParams
 const {client,shop,plan,role}=await workspace(slug)
 const manage=["owner","manager"].includes(role)
 const operate=manage||role==="reception"
 const allowed=plan?.access.allowed===true
 const action=mutate.bind(null,slug)
 const navigation: [string,string,typeof Scissors][]=[["dashboard","Visão geral",LayoutDashboard],["agenda","Agenda",CalendarDays],["clientes","Clientes",Users],["servicos","Serviços",Scissors],...(operate?[["pacotes","Pacotes mensais",PackageOpen]] as [string,string,typeof Scissors][]:[]),["equipe","Equipe",UserRound],...(manage?[["financeiro","Financeiro",Wallet],["fidelidade","Fidelidade",Gift],["configuracoes","Configurações",Settings],["plano","Meu plano",Receipt]] as [string,string,typeof Scissors][]:[])]
 const tabs=!allowed?navigation.filter(([key])=>key==="plano"):role==="barber"?navigation.filter(([key])=>key==="agenda"):navigation
 const defaultTab=allowed?(role==="barber"?"agenda":"dashboard"):(manage?"plano":"bloqueado")
 if(allowed&&query.tab&&!tabs.some(([key])=>key===query.tab))redirect("/app/"+slug+"?tab="+defaultTab)
 const tab=allowed?(query.tab??defaultTab):defaultTab
 const current=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit"}).format(new Date())
 const selectedMonth=["agenda","financeiro","dashboard"].includes(tab)&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(query.month??"")?query.month!:current
 const from=new Date(selectedMonth+"-01T00:00:00-03:00");const next=new Date(from);next.setUTCMonth(next.getUTCMonth()+1);const until=next
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza"}).format(new Date())
 const selectedDay=query.day&&/^20\d{2}-\d{2}-\d{2}$/.test(query.day)&&query.day.startsWith(selectedMonth)&&!Number.isNaN(Date.parse(query.day))?query.day:today.startsWith(selectedMonth)?today:selectedMonth+"-01"
 const calendarView=["month","week","day","list"].includes(query.view??"")?query.view!:"day"
 const queryFrom=tab==="agenda"?new Date(from.getTime()-7*86400000):from,queryUntil=tab==="agenda"?new Date(until.getTime()+7*86400000):until
 const sid=shop.id
 const financeKind=typeof query.tipo==="string"&&(["all","in","out","service","package","income","expense","salary","commission"].includes(query.tipo)||/^category:.{2,80}$/u.test(query.tipo))?query.tipo:"all"
 const financePage=typeof query.pagina==="string"&&/^\d{1,5}$/.test(query.pagina)?Math.max(1,Number(query.pagina)):1
 const customerSearch=typeof query.busca==="string"?query.busca.trim().slice(0,100):""
 const customerPage=typeof query.pagina==="string"&&/^\d{1,6}$/.test(query.pagina)?Math.max(1,Number(query.pagina)):1
 const pageSize=25
 const getCustomers=()=>{
  let list=client.from("barber_customers").select("id,name,phone,email",{count:"exact"}).eq("shop_id",sid)
  if(customerSearch){
   const literal=customerSearch.replace(/[\\%_*]/g,char=>"\\"+char)
   const pattern=JSON.stringify("%"+literal+"%")
   const digits=customerSearch.replace(/\D/g,"")
   const phone=/^[\d+().\s-]+$/.test(customerSearch)&&digits?JSON.stringify("%"+digits+"%"):pattern
   list=list.or("name.ilike."+pattern+",email.ilike."+pattern+",phone.ilike."+pattern+",phone_key.ilike."+phone)
  }
  const offset=(customerPage-1)*pageSize
  return list.order("name").order("id").range(offset,offset+pageSize-1)
 }
 const getAppointments=()=>client.from("barber_appointments").select("id,customer_id,staff_id,service_id,service_ids,service_lines,starts_at,ends_at,status,price_cents,payment_method,barber_customers(name),barber_staff(name),barber_services(name)").eq("shop_id",sid).gte("starts_at",queryFrom.toISOString()).lt("starts_at",queryUntil.toISOString()).order("starts_at").limit(1000)
 const empty={data:[]}
 const needDirectory=tab==="agenda"
 const [customerDirectory,a,c,s,t,packagePlans,packageSales,finance,payrollResult,ledger]=await Promise.all([
 allowed&&tab==="clientes"?getCustomers():null,
 allowed&&["dashboard","agenda"].includes(tab)?getAppointments():empty,
 allowed&&(needDirectory||tab==="pacotes"&&operate)?client.from("barber_customers").select("id,name,phone,email").eq("shop_id",sid).order("name").limit(500):empty,
 allowed&&(needDirectory||tab==="servicos"||tab==="pacotes"&&operate)?client.from("barber_services").select("id,name,duration_minutes,price_cents,active").eq("shop_id",sid).order("name").limit(500):empty,
 allowed&&(needDirectory||tab==="equipe")?client.from("barber_staff").select("id,name,commission_percent,active").eq("shop_id",sid).order("name").limit(500):empty,
 allowed&&operate&&tab==="pacotes"?client.from("barber_package_plans").select("*").eq("shop_id",sid).order("name"):empty,
 allowed&&operate&&tab==="pacotes"?client.from("barber_package_sales").select("*").eq("shop_id",sid).order("purchased_at",{ascending:false}).limit(500):allowed&&operate&&tab==="agenda"?client.from("barber_package_sales").select("customer_id,service_ids,credits,used").eq("shop_id",sid).gt("expires_at",new Date().toISOString()).order("expires_at").order("id").limit(500):empty,
 allowed&&manage&&tab==="dashboard"?client.rpc("barber_finance_summary",{p_shop:sid,p_month:selectedMonth+"-01"}):{data:null},
 allowed&&manage&&["dashboard","financeiro"].includes(tab)?client.rpc("barber_payroll_overview",{p_shop:sid,p_month:selectedMonth+"-01"}):{data:null},
 allowed&&manage&&tab==="financeiro"?client.rpc("barber_finance_movements",{p_shop:sid,p_month:selectedMonth+"-01",p_kind:financeKind,p_page:financePage}):null
 ])
 const appointments=a.data??[],customers=c.data??[],services=s.data??[],staff=t.data??[]
 const serviceRevenue=Number(finance.data?.service_revenue??0)
 const packagesRevenue=Number(finance.data?.package_revenue??0)
 const manualRevenue=Number(finance.data?.manual_revenue??0)
 const total=serviceRevenue+packagesRevenue+manualRevenue
 const cost=Number(finance.data?.expenses??0)
 const nameOf=(value:unknown)=>Array.isArray(value)?value[0]?.name??"—":(value as {name?:string}|null)?.name??"—"
 const myStaff:string|null=allowed&&role==="barber"&&tab==="agenda"?(await client.rpc("barber_my_staff",{p_shop:sid})).data??null:null
 const blocksResult=allowed&&tab==="agenda"?await client.from("barber_schedule_blocks").select("id,staff_id,starts_at,ends_at,reason").eq("shop_id",sid).gte("starts_at",queryFrom.toISOString()).lt("starts_at",queryUntil.toISOString()).order("starts_at").limit(1000):null
 const {data:staffLinks}=allowed&&role==="owner"&&tab==="equipe"?await client.rpc("barber_list_staff_links",{p_shop:sid}):{data:[]}
 const {data:members}=allowed&&role==="owner"&&tab==="equipe"?await client.rpc("barber_list_members",{p_shop:sid}):{data:[]}
 const {data:loyalty}=allowed&&manage&&tab==="fidelidade"?await client.rpc("barber_loyalty_overview",{p_shop:sid}):{data:[]}
 const payroll:Payroll=payrollResult.data??{staff:[],cash_paid:0}
 const financeUnavailable=allowed&&manage&&tab==="dashboard"&&(!finance.data||!payrollResult.data)
 const [compensation,staffHours]=allowed&&manage&&tab==="equipe"?await Promise.all([client.rpc("barber_staff_compensation",{p_shop:sid}),client.from("barber_staff_hours").select("*").eq("shop_id",sid)]):[empty,empty]
 const salaries=new Map<string,number>((compensation.data??[]).map((x:{staff_id:string,salary_cents:number})=>[x.staff_id,x.salary_cents]))
 const serviceNames=(lines:unknown,fallback:unknown)=>Array.isArray(lines)?lines.map((x:{name:string})=>x.name).join(" + "):nameOf(fallback)
 const covered=(customerId:string,ids:string[])=>{const candidates=(packageSales.data??[]).filter(p=>p.customer_id===customerId).map(p=>({services:p.service_ids as string[],remaining:p.credits-p.used}));return ids.every(id=>{const entry=candidates.find(p=>p.remaining>0&&p.services.includes(id));if(!entry)return false;entry.remaining--;return true})}
 const [weekly,special]=allowed&&manage&&["configuracoes","equipe"].includes(tab)?await Promise.all([client.from("barber_weekly_hours").select("*").eq("shop_id",sid).order("weekday"),client.from("barber_special_days").select("*").eq("shop_id",sid).order("day")]):[empty,empty]
 const {data:packageSubscriptions}=allowed&&operate&&tab==="pacotes"?await client.rpc("barber_list_package_subscriptions",{p_shop:sid}):{data:[]}
 const title=tabs.find(([key])=>key===tab)?.[1]??"Acesso indisponível"
 return <div className="shell" style={{"--accent":shop.brand_color??"#315e45"} as CSSProperties}><Sidebar name={shop.name}><Link className="brand" href={"/app/"+slug}>{shop.logo_data?<Image src={shop.logo_data} alt="" width={40} height={40} unoptimized className="shop-logo"/>:<Scissors/>}{shop.name}</Link><div><p className="text-sm font-bold">{shop.name}</p><p className="text-xs muted">{({owner:"Proprietário",manager:"Gerente",reception:"Recepção",barber:"Barbeiro"} as Record<string,string>)[role]??role}</p></div><nav>{tabs.map(([key,label,Icon])=><Link key={key} data-active={key===tab} href={"/app/"+slug+"?tab="+key} className="flex items-center gap-2 text-sm"><Icon size={18}/>{label}</Link>)}</nav><form action={logout} className="mt-auto"><button className="secondary w-full"><LogOut size={16}/>Sair</button></form></Sidebar>
 <main className="content self-start"><header className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm muted">{shop.name}</p><h1 className="text-3xl font-bold tracking-tight">{title}</h1></div>{allowed&&<Link className="button secondary" href={"/"+slug} target="_blank">Minha página</Link>}</header>
 {manage&&allowed&&plan?.access.showBanner&&plan.access.message&&<div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{plan.access.message} <Link href={"/app/"+slug+"?tab=plano"} className="font-semibold underline">Ver cobrança</Link></div>}
 {query.result&&<p className={"mb-4 rounded-lg p-3 text-sm "+(query.result==="ok"?"bg-green-100":"bg-red-100")}>{query.result==="ok"?"Registro salvo com sucesso.":query.result==="blockConflict"?"Já existe um agendamento ou bloqueio nesse período. Escolha outro intervalo ou resolva a reserva existente.":query.result==="conflict"?"O horário está ocupado ou o agendamento foi alterado. Escolha outro horário.":query.result==="duplicate"?"Já existe um cliente com este e-mail ou telefone. Selecione o cadastro existente.":"Não foi possível salvar. Confira permissões, dados e disponibilidade do horário."}</p>}
 {tab==="bloqueado"&&<p className="notice">O painel está temporariamente indisponível. Fale com o proprietário da barbearia.</p>}
 {tab==="plano"&&<div className="grid gap-4"><div className="panel"><h2 className="font-bold">Assinatura BarberApp</h2><p className="mt-2 text-3xl font-bold">{brl((plan?.subscription.freeUntil?plan.subscription.regularMonthlyAmountCents:plan?.subscription.monthlyAmountCents)??9900)}<span className="text-sm font-normal muted"> / mês</span></p><p className="mt-2 muted">{plan?.subscription.trialEndsAt?"Teste grátis até "+new Date(plan.subscription.trialEndsAt).toLocaleString("pt-BR",{timeZone:"America/Fortaleza",dateStyle:"short",timeStyle:"short"}):plan?.subscription.freeUntil?"Teste grátis até "+plan.subscription.freeUntil.split("-").reverse().join("/"):plan?.access.allowed?plan.access.message||"Acesso liberado":plan?.access.message??"Não foi possível confirmar a assinatura com a Central."}</p></div>{plan?.charges.map(charge=><div key={charge.id} className="panel flex flex-wrap items-center justify-between gap-4"><div><strong>{brl(charge.amount_cents)}</strong><p className="text-sm muted">{charge.due_date} · {charge.status}</p>{charge.pix_copy_paste&&<details><summary>Pix copia e cola</summary><input readOnly value={charge.pix_copy_paste} className="max-w-60"/></details>}</div>{charge.checkout_url&&["PENDING","OVERDUE"].includes(charge.status)&&<a className="button" href={charge.checkout_url} target="_blank" rel="noreferrer">Pagar pelo Asaas</a>}</div>)}</div>}
 {financeUnavailable&&<p role="alert" className="notice">Não foi possível carregar os dados financeiros. Atualize a página para tentar novamente.</p>}
 {allowed&&manage&&tab==="dashboard"&&<form method="get" className="finance-period mb-5"><input type="hidden" name="tab" value={tab}/><DatePicker key={selectedMonth} mode="month" name="month" label="Competência" defaultValue={selectedMonth} today={today} min="2000-01" max="2099-12"/><button className="secondary">Aplicar</button></form>}
 {allowed&&tab==="dashboard"&&<><div className="dashboard-hero"><div><p className="hero-kicker">Sua barbearia</p><h2>Bem-vindo, {shop.name}.</h2><p>Gerencie sua rotina e acompanhe seus resultados.</p><Link className="button hero-button" href="?tab=agenda">Ver agenda</Link></div></div>{manage&&!financeUnavailable&&<><FinanceSummary revenue={total} serviceRevenue={serviceRevenue} packageRevenue={packagesRevenue} manualRevenue={manualRevenue} expenses={cost} payroll={payroll}/><div className="mt-5 mb-5"><PayrollPanel payroll={payroll} month={selectedMonth} today={today} action={action} editable={false}/></div></>}<div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[["Agendamentos no mês",appointments.length],["Atendimentos concluídos",appointments.filter(x=>x.status==="completed").length],].map(([label,value])=><div className="panel" key={label}><p className="text-sm muted">{label}</p><p className="mt-3 text-3xl font-bold">{value}</p></div>)}</div><div className="panel"><h2 className="mb-3 font-semibold">Próximos horários do mês</h2>{appointments.filter(x=>x.status==="scheduled"&&new Date(x.starts_at)>new Date()).slice(0,8).map(x=><p key={x.id} className="border-b py-3 text-sm">{local(x.starts_at)} · {nameOf(x.barber_customers)} · {serviceNames(x.service_lines,x.barber_services)}</p>)}<Link className="button mt-5" href={"?tab=agenda"}>Abrir agenda</Link></div></>}
 {allowed&&tab==="agenda"&&role==="barber"&&!myStaff&&<p className="notice">O proprietário precisa vincular sua conta ao profissional cadastrado na equipe para você registrar atendimentos.</p>}
 {allowed&&tab==="agenda"&&<Calendar slug={slug} today={today} key={selectedMonth+selectedDay+calendarView+query.result+query.repeat} repeat={query.repeat} blocksReady={!!blocksResult&&!blocksResult.error} blocks={(blocksResult?.data??[]).map(b=>({id:b.id,staffId:b.staff_id,starts_at:b.starts_at,ends_at:b.ends_at,reason:b.reason}))} events={appointments.map(a=>({id:a.id,starts_at:a.starts_at,ends_at:a.ends_at,status:a.status,price_cents:a.price_cents,payment_method:a.payment_method,covered:covered(a.customer_id,a.service_ids),customer:nameOf(a.barber_customers),staff:nameOf(a.barber_staff),staffId:a.staff_id,customerId:a.customer_id,serviceIds:a.service_ids,service:serviceNames(a.service_lines,a.barber_services)}))} month={selectedMonth} day={selectedDay} view={calendarView} customers={customers} services={services.filter(x=>x.active)} staff={staff.filter(x=>x.active)} operate={operate} myStaff={myStaff} action={action}/>}
 {allowed&&operate&&tab==="pacotes"&&<Packages plans={packagePlans.data??[]} sales={packageSales.data??[]} services={services} customers={customers} manage={manage} action={action} subscriptions={<PackageSubscriptions subscriptions={packageSubscriptions??[]} customers={customers} action={action}/>}/>}
 {allowed&&tab==="clientes"&&<CustomerDirectory key={customerSearch} customers={customerDirectory?.data??[]} search={customerSearch} page={customerPage} pageSize={pageSize} total={customerDirectory?.count??0} error={!!customerDirectory?.error} operate={operate} action={action}/>}
 {allowed&&tab==="servicos"&&<div className="grid gap-4">{manage&&<form action={action} className="panel grid gap-3 md:grid-cols-4"><input hidden name="tab" value="servicos" readOnly/><label>Serviço<input name="name" required/></label><label>Duração (min)<input type="number" name="duration" min="5" defaultValue="30" required/></label><label>Preço (R$)<input type="number" step=".01" min="0" name="price" required/></label><div className="flex items-end"><button>Cadastrar serviço</button></div></form>}<div className="panel overflow-auto"><table><thead><tr><th>Serviço</th><th>Duração</th><th>Preço</th></tr></thead><tbody>{services.map(x=><tr key={x.id}><td>{x.name}</td><td>{x.duration_minutes} min</td><td>{brl(x.price_cents)}</td>{manage&&<td><details><summary className="cursor-pointer">{x.active?"Editar":"Inativo"}</summary><form action={action} className="grid gap-2 mt-2"><input hidden name="tab" value="servicos" readOnly/><input hidden name="id" value={x.id} readOnly/><input name="name" defaultValue={x.name} required/><input name="duration" type="number" min="5" defaultValue={x.duration_minutes} required/><input name="price" type="number" min="0" step=".01" defaultValue={x.price_cents/100} required/><label><input type="checkbox" name="inactive" defaultChecked={!x.active}/> Inativo</label><button>Salvar</button></form></details></td>}</tr>)}</tbody></table></div></div>}
 {allowed&&tab==="equipe"&&<TeamDirectory staff={staff.map(person=>({id:person.id,name:person.name,active:person.active,commission_percent:person.commission_percent,salary:manage?salaries.get(person.id)??0:undefined,hours:(staffHours.data??[]).filter(h=>h.staff_id===person.id)}))} members={members??[]} links={staffLinks??[]} businessHours={weekly.data??[]} owner={role==="owner"} manage={manage} action={action}/>}
 {allowed&&manage&&tab==="financeiro"&&<FinanceWorkspace key={selectedMonth+financeKind+financePage+query.result} month={selectedMonth} today={today} kind={financeKind} page={financePage} ledger={(ledger?.data??null) as FinanceMovements|null} ledgerError={!!ledger?.error} payroll={payrollResult.data?payroll:null} action={action}/>}
 {allowed&&manage&&tab==="configuracoes"&&<div className="shop-settings grid gap-4">
  <form action={action} className="panel grid gap-4">
   <input type="hidden" name="tab" value="configuracoes"/>
   <h2 className="text-xl font-bold">Identidade da barbearia</h2>
   <div className="settings-identity">
    <label>Nome da barbearia<input name="name" defaultValue={shop.name} required/></label>
    <label>WhatsApp (com DDI)<input name="phone" type="tel" autoComplete="tel" defaultValue={shop.phone??""}/></label>
    <label>Cor dos destaques<input name="brand_color" type="color" defaultValue={shop.brand_color??"#315e45"}/></label>
   </div>
   <div className="settings-logo">
    {shop.logo_data?<Image src={shop.logo_data} alt="Logo atual" width={42} height={42} unoptimized className="shop-logo"/>:<div className="service-icon"><Scissors size={20}/></div>}
    <label>Logo da barbearia<input name="logo" type="file" accept="image/png,image/jpeg,image/webp"/><span className="muted text-xs">PNG, JPG ou WebP de até 250 KB.</span></label>
    {shop.logo_data&&<label className="toggle-row"><input type="checkbox" name="removeLogo"/> Remover logo atual</label>}
   </div>
   <BarberAddressField name="address" initialAddress={shop.address??""}/>
   <div className="settings-actions">
    <label className="toggle-row"><input type="checkbox" name="booking" defaultChecked={shop.online_booking_enabled}/> Aceitar agendamentos online</label>
    <button>Salvar configurações</button>
   </div>
  </form>
  <Hours weekly={weekly.data??[]} special={special.data??[]} holidays={shop.open_holidays} action={action}/>
 </div>}
 {allowed&&manage&&tab==="fidelidade"&&<div className="grid gap-5"><form action={action} className="panel grid gap-4"><input type="hidden" name="tab" value="fidelidade"/><h2 className="text-xl font-bold">Programa de fidelidade</h2><p className="muted">Cada atendimento concluído gera um ponto enquanto o programa estiver ativo. Defina a quantidade de pontos e a recompensa oferecida.</p><label className="toggle-row"><input type="checkbox" name="enabled" defaultChecked={shop.loyalty_enabled}/> Ativar fidelidade</label><div className="grid gap-3 md:grid-cols-2"><label>Pontos para resgate<input name="goal" type="number" min="2" max="50" defaultValue={shop.loyalty_goal} required/></label><label>Recompensa<input name="reward" maxLength={150} defaultValue={shop.loyalty_reward} required/></label></div><button>Salvar programa</button></form><div className="panel overflow-auto"><h2 className="text-lg font-bold mb-3">Saldo dos clientes</h2><table><thead><tr><th>Cliente</th><th>Pontos</th><th>Recompensa</th></tr></thead><tbody>{loyalty?.map((c:{id:string,name:string,points:number})=><tr key={c.id}><td>{c.name}</td><td>{c.points} / {shop.loyalty_goal}</td><td>{shop.loyalty_enabled&&c.points>=shop.loyalty_goal?<form action={action}><input type="hidden" name="tab" value="redeem"/><input type="hidden" name="customer" value={c.id}/><button>Registrar resgate</button></form>:<span className="muted">Em progresso</span>}</td></tr>)}</tbody></table>{!loyalty?.length&&<p className="muted py-6">Cadastre clientes para acompanhar a fidelidade.</p>}</div></div>}
 </main></div>
}










