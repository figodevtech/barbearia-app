"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Plus, SlidersHorizontal, Wallet } from "lucide-react"
import { useState } from "react"
import { brl } from "@/lib/format"
import { AgendaDialog } from "./agenda-dialog"
import { DatePicker } from "./date-picker"
import { PayrollPanel, type Payroll } from "./payroll"

export const financePageSize=25
type Movement={id:string;day:string;kind:string;description:string;person:string|null;payment_method:string|null;amount_cents:number}
export type FinanceMovements={total:number;rows:Movement[];daily:{day:string;income:number;expense:number}[]}
const kinds:Record<string,string>={service:"Serviços",package:"Pacotes",expense:"Despesas",salary:"Salários",commission:"Comissões"}
const methods:Record<string,string>={PIX:"Pix",CASH:"Dinheiro",CREDIT:"Crédito",DEBIT:"Débito",OTHER:"Outro"}
const dateText=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeZone:"UTC"})

function CashChart({month,daily}:{month:string;daily:FinanceMovements["daily"]}){
 const [year,num]=month.split("-").map(Number)
 const count=new Date(Date.UTC(year,num,0)).getUTCDate()
 const highest=Math.max(1,...daily.flatMap(row=>[row.income,row.expense]))
 const byDay=new Map(daily.map(row=>[Number(row.day.slice(-2)),row]))
 return <section className="grid gap-3" aria-label="Entradas e saídas por dia">
  <div className="flex flex-wrap items-center justify-between gap-3"><div className="finance-chart-legend"><span>Entradas</span><span>Saídas</span></div></div>
  {!daily.length?<p className="empty-state">Nenhuma movimentação registrada neste mês.</p>:<div className="overflow-x-auto"><div className="finance-chart">
   {Array.from({length:count},(_,index)=>{
    const day=index+1,row=byDay.get(day),income=row?.income??0,expense=row?.expense??0
    const label=`Dia ${day}: entradas ${brl(income)}, saídas ${brl(expense)}`
    return <div key={day} className="finance-chart-day" title={label} aria-label={label} role="img"><div className="finance-bars"><span style={{height:`${income/highest*100}%`}}/><span style={{height:`${expense/highest*100}%`}}/></div><small>{day}</small></div>
   })}
  </div></div>}
 </section>
}

function CashTotals({daily}:{daily:FinanceMovements["daily"]}){
 const income=daily.reduce((total,day)=>total+day.income,0)
 const expense=daily.reduce((total,day)=>total+day.expense,0)
 const balance=income-expense
 const totals=[
  {label:"Entradas do mês",value:income,Icon:ArrowDownLeft,tone:"finance-in"},
  {label:"Saídas do mês",value:expense,Icon:ArrowUpRight,tone:"finance-out"},
  {label:"Resultado do mês",value:balance,Icon:Wallet,tone:balance<0?"finance-out":"finance-in"},
 ]
 return <section className="finance-cash-totals" aria-label="Totais do mês, considerando todos os lançamentos">
  {totals.map(({label,value,Icon,tone})=><article className="panel finance-cash-card" key={label}>
   <p className="muted text-sm"><Icon size={16} aria-hidden="true"/> {label}</p>
   <strong className={tone}>{brl(value)}</strong>
  </article>)}
 </section>
}

export function FinanceWorkspace({month,today,kind,page,ledger,ledgerError,payroll,action}:{
 month:string;today:string;kind:string;page:number;ledger:FinanceMovements|null;ledgerError:boolean;
 payroll:Payroll|null;action:(form:FormData)=>Promise<void>
}){
 const [expenseOpen,setExpenseOpen]=useState(false)
 const [draftMonth,setDraftMonth]=useState(month)
 const [draftKind,setDraftKind]=useState(kind)
 const requestedSection=useSearchParams().get("secao")
 const section=requestedSection==="folha"?"folha":"caixa"
 const url=(nextSection:string,nextPage=1,nextKind=kind)=>`?${new URLSearchParams({tab:"financeiro",month,secao:nextSection,...(nextSection==="caixa"&&nextKind!=="all"?{tipo:nextKind}:{}),...(nextPage>1?{pagina:String(nextPage)}:{})})}`
 function switchSection(value:string){
  if(value===section)return
  const next=new URL(window.location.href)
  next.searchParams.set("secao",value)
  window.history.pushState(null,"",next)
 }
 const total=ledger?.total??0,currentRows=ledger?.rows??[],first=(page-1)*financePageSize+1
 return <div className="finance-workspace grid gap-4">
  <div className="panel finance-workspace-header">
   <div className="finance-toolbar">
    <form method="get" className="finance-period"><input type="hidden" name="tab" value="financeiro"/><input type="hidden" name="secao" value={section}/>{kind!=="all"&&<input type="hidden" name="tipo" value={kind}/>}
     <DatePicker mode="month" name="month" label="Mês de referência" value={draftMonth} today={today} min="2000-01" max="2099-12" onChange={setDraftMonth}/>
     <button type="submit" className="secondary" disabled={!draftMonth||draftMonth===month}>Consultar mês</button>
    </form>
    <button type="button" onClick={()=>setExpenseOpen(true)}><Plus size={15}/> Registrar despesa</button>
   </div>
   <nav className="finance-tabs" aria-label="Áreas do Financeiro">
    {[["caixa","Fluxo de caixa"],["folha","Folha e comissões"]].map(([value,label])=><button key={value} type="button" onClick={()=>switchSection(value)} aria-pressed={section===value}>{label}</button>)}
   </nav>
  </div>
  {section==="caixa"&&<>
   {ledger&&<CashTotals daily={ledger.daily}/>}
   <section className="panel customer-directory" aria-label="Movimentações de caixa">
   <div className="finance-extract-toolbar">
    <form method="get" className="finance-period"><input type="hidden" name="tab" value="financeiro"/><input type="hidden" name="month" value={month}/><input type="hidden" name="secao" value="caixa"/>
     <label><span><SlidersHorizontal size={15} aria-hidden="true"/> Tipo de movimentação</span><select name="tipo" value={draftKind} onChange={event=>setDraftKind(event.target.value)}><option value="all">Todas</option><optgroup label="Fluxo"><option value="in">Entradas</option><option value="out">Saídas</option></optgroup><optgroup label="Origem">{Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</optgroup></select></label>
     <button type="submit" className="secondary" disabled={draftKind===kind}>Aplicar filtro</button>
     {kind!=="all"&&<Link className="finance-clear-filter" href={url("caixa",1,"all")}>Limpar</Link>}
    </form>
    {!ledgerError&&<p className="muted text-sm">{total} {total===1?"movimentação":"movimentações"}</p>}
   </div>
   <div className="customer-directory-table"><table><thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col">Tipo</th><th scope="col">Pagamento</th><th scope="col" className="text-right">Valor</th></tr></thead>
    <tbody>{currentRows.map(row=><tr key={row.kind+row.id}><td>{dateText.format(new Date(`${row.day}T12:00:00Z`))}</td><td><strong>{row.description}</strong>{row.person&&<span className="block muted text-xs">{row.person}</span>}</td><td>{kinds[row.kind]??row.kind}</td><td>{row.payment_method?(methods[row.payment_method]??row.payment_method):"—"}</td><td className={`text-right font-semibold ${row.amount_cents<0?"finance-out":"finance-in"}`}>{brl(row.amount_cents)}</td></tr>)}</tbody></table></div>
   {!currentRows.length&&<p role="status" className="customer-directory-empty">{ledgerError?"Não foi possível carregar as movimentações.":"Nenhuma movimentação encontrada neste recorte."}</p>}
   {(total>financePageSize||page>1)&&<footer className="customer-directory-footer"><p className="muted text-sm">{currentRows.length?`${first}–${first+currentRows.length-1} de ${total}`:"Nenhum resultado nesta página"}</p><nav className="flex items-center gap-2" aria-label="Páginas do extrato">
    {page>1&&<Link className="button secondary icon-button" href={url("caixa",page-1)} aria-label="Página anterior"><ChevronLeft size={17}/></Link>}
    <span className="text-sm">Página {page}</span>{page*financePageSize<total&&<Link className="button secondary icon-button" href={url("caixa",page+1)} aria-label="Próxima página"><ChevronRight size={17}/></Link>}
   </nav></footer>}
   </section>
   {ledger&&<details className="panel finance-daily">
    <summary>Entradas e saídas por dia</summary>
    <CashChart month={month} daily={ledger.daily}/>
   </details>}
  </>}
  {section==="folha"&&(payroll?<PayrollPanel payroll={payroll} month={month} today={today} action={action}/>:<p role="alert" className="notice">Não foi possível carregar a folha do mês.</p>)}
  {expenseOpen&&<AgendaDialog title="Registrar despesa" onClose={()=>setExpenseOpen(false)}><form action={action} onSubmit={()=>setExpenseOpen(false)} className="grid gap-4">
   <input type="hidden" name="tab" value="financeiro"/>
   <label>Descrição<input name="description" required minLength={2} maxLength={120} placeholder="Ex. compra de produtos"/></label>
   <div className="grid items-start gap-3 sm:grid-cols-2"><label>Valor (R$)<input name="amount" type="number" min=".01" max="100000" step=".01" required/></label><DatePicker name="date" label="Data da despesa" defaultValue={today.startsWith(month)?today:`${month}-01`} today={today}/></div>
   <button>Registrar despesa</button>
  </form></AgendaDialog>}
 </div>
}
