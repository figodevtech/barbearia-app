"use client"

import { useState, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { PackageCheck, Pencil, Plus } from "lucide-react"
import { brl } from "@/lib/format"
import { AgendaDialog } from "./agenda-dialog"

type Option={id:string;name:string;active?:boolean}
type Plan={id:string;name:string;price_cents:number;credits:number;service_ids:string[];active:boolean}
type Sale={id:string;name:string;price_cents:number;credits:number;used:number;expires_at:string;customer_id:string}
type Action=(form:FormData)=>Promise<void>
type Modal={type:"edit";plan?:Plan}|{type:"sale"}

function PlanForm({plan,services,action,onClose}:{plan?:Plan;services:Option[];action:Action;onClose:()=>void}){
 const available=services.filter(service=>service.active!==false||plan?.service_ids.includes(service.id))
 const [selected,setSelected]=useState(plan?.service_ids??[])
 return <form action={action} onSubmit={onClose} className="grid gap-4">
  <input type="hidden" name="tab" value="pacotes"/>
  {plan&&<input type="hidden" name="id" value={plan.id}/>}
  <label>Nome do pacote<input name="name" defaultValue={plan?.name} required minLength={2} maxLength={100}/></label>
  <div className="grid gap-3 sm:grid-cols-2">
   <label>Mensalidade (R$)<input name="price" type="number" min="0" max="100000" step=".01" defaultValue={plan?plan.price_cents/100:undefined} required/></label>
   <label>Créditos por mês<input type="number" name="credits" min="1" max="100" defaultValue={plan?.credits??4} required/></label>
  </div>
  <fieldset>
   <legend className="mb-2 text-sm font-semibold">Serviços incluídos</legend>
   <div className="flex flex-wrap gap-2">{available.map(service=><label className="toggle-row service-option" key={service.id}>
    <input type="checkbox" name="services" value={service.id} checked={selected.includes(service.id)}
     onChange={event=>setSelected(event.target.checked?[...selected,service.id]:selected.filter(id=>id!==service.id))}/>
    {service.name}{service.active===false?" (inativo)":""}
   </label>)}</div>
   {!available.length&&<p className="muted text-sm">Cadastre um serviço ativo para criar o pacote.</p>}
  </fieldset>
  {plan&&<p className="muted text-sm">As alterações valem para novas compras. Compras e solicitações existentes mantêm as condições originais.</p>}
  <div className="flex justify-end gap-2">
   <button type="button" className="secondary" onClick={onClose}>Voltar</button>
   <button disabled={!available.some(service=>selected.includes(service.id))}>{plan?"Salvar alterações":"Criar pacote"}</button>
  </div>
 </form>
}

export function Packages({plans,sales,services,customers,manage,subscriptions,action}:{
 plans:Plan[];sales:Sale[];services:Option[];customers:Option[];manage:boolean;subscriptions:ReactNode;action:Action
}){
 const [modal,setModal]=useState<Modal|null>(null)
 const [confirmAvailability,setConfirmAvailability]=useState(false)
 const section=useSearchParams().get("secao")==="contratos"?"contratos":"catalogo"
 const close=()=>{setModal(null);setConfirmAvailability(false)}
 const activePlans=plans.filter(plan=>plan.active)
 function switchSection(next:"catalogo"|"contratos"){
  if(next===section)return
  const url=new URL(window.location.href)
  url.searchParams.set("secao",next)
  window.history.pushState(null,"",url)
 }
 return <div className="package-workspace grid gap-4">
  <div className="panel package-toolbar">
   <nav className="package-tabs" aria-label="Áreas de Pacotes">
    <button type="button" aria-pressed={section==="catalogo"} onClick={()=>switchSection("catalogo")}>Catálogo</button>
    <button type="button" aria-pressed={section==="contratos"} onClick={()=>switchSection("contratos")}>Contratos e vendas</button>
   </nav>
   {section==="catalogo"&&manage&&<button type="button" onClick={()=>setModal({type:"edit"})}><Plus size={15}/> Novo pacote</button>}
   {section==="contratos"&&<button type="button" disabled={!activePlans.length} onClick={()=>setModal({type:"sale"})}><PackageCheck size={15}/> Registrar venda</button>}
  </div>

  {section==="catalogo"?<section aria-label="Catálogo de pacotes">
   <div className="package-grid">{plans.map(plan=><article className="package-card" key={plan.id}>
    <div className="package-card-heading">
     <h2>{plan.name}</h2>
     <span className="team-status" data-active={plan.active}>{plan.active?"Ativo":"Inativo"}</span>
    </div>
    <p className="package-card-price">{brl(plan.price_cents)}<span className="muted"> / mês</span></p>
    <p className="muted text-xs">{plan.credits} {plan.credits===1?"crédito":"créditos"} · {services.filter(service=>plan.service_ids.includes(service.id)).map(service=>service.name).join(", ")}</p>
    {manage&&<button type="button" className="secondary button-compact" onClick={()=>setModal({type:"edit",plan})}><Pencil size={13}/> Editar</button>}
   </article>)}</div>
   {!plans.length&&<p className="panel muted text-sm">Nenhum pacote cadastrado.</p>}
  </section>:<>
   {subscriptions}
   <section className="panel overflow-auto">
   <h2 className="mb-4 text-xl font-bold">Pacotes contratados</h2>
   <table>
    <thead><tr><th>Cliente</th><th>Plano</th><th>Créditos usados</th><th>Vencimento</th><th>Valor</th></tr></thead>
    <tbody>{sales.map(sale=><tr key={sale.id}>
     <td>{customers.find(customer=>customer.id===sale.customer_id)?.name??"Cliente"}</td><td>{sale.name}</td>
     <td><progress value={sale.used} max={sale.credits} className="block w-24"/>{sale.used} / {sale.credits}</td>
     <td>{new Date(sale.expires_at).toLocaleDateString("pt-BR",{timeZone:"America/Fortaleza"})}</td><td>{brl(sale.price_cents)}</td>
    </tr>)}</tbody>
   </table>
   {!sales.length&&<p className="empty-state">Nenhum pacote contratado.</p>}
  </section>
  </>}

  {modal?.type==="sale"&&<AgendaDialog title="Registrar venda de pacote" onClose={close}>
   <p className="mb-3 muted text-sm">Registre o pagamento recebido para liberar os créditos por um mês.</p>
   <form action={action} onSubmit={close} className="grid gap-3 sm:grid-cols-2">
    <input type="hidden" name="tab" value="sellPackage"/>
    <label>Cliente<select name="customer" required><option value="">Selecione</option>{customers.map(customer=><option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    <label>Plano<select name="plan" required><option value="">{activePlans.length?"Selecione":"Nenhum pacote ativo"}</option>{activePlans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {brl(plan.price_cents)}</option>)}</select></label>
    <label>Pagamento<select name="payment" required><option value="PIX">Pix</option><option value="CASH">Dinheiro</option><option value="CREDIT">Cartão de crédito</option><option value="DEBIT">Cartão de débito</option><option value="OTHER">Outro</option></select></label>
    <div className="flex justify-end sm:col-span-2"><button disabled={!activePlans.length}><PackageCheck size={17}/> Registrar venda</button></div>
   </form>
  </AgendaDialog>}
  {manage&&modal?.type==="edit"&&<AgendaDialog title={modal.plan?"Editar pacote":"Novo pacote"} onClose={close}>
   <PlanForm plan={modal.plan} services={services} action={action} onClose={close}/>
   {modal.plan&&<div className="package-availability">
    {confirmAvailability?<form action={action} onSubmit={close} className="grid gap-2">
     <input type="hidden" name="tab" value="setPackageActive"/>
     <input type="hidden" name="id" value={modal.plan.id}/>
     <input type="hidden" name="active" value={String(!modal.plan.active)}/>
     <p className="muted text-sm">{modal.plan.active
      ?"O pacote sairá do catálogo. Os créditos contratados e as solicitações pendentes serão preservados."
      :"O pacote voltará ao catálogo para novas compras."}</p>
     <div className="flex flex-wrap gap-2">
      <button type="button" className="secondary button-compact" onClick={()=>setConfirmAvailability(false)}>Voltar</button>
      <button className="button-compact">{modal.plan.active?"Confirmar desativação":"Confirmar reativação"}</button>
     </div>
    </form>:<button type="button" className="secondary button-compact" onClick={()=>setConfirmAvailability(true)}>{modal.plan.active?"Desativar pacote":"Reativar pacote"}</button>}
   </div>}
  </AgendaDialog>}
 </div>
}
