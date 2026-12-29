"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Plus, SlidersHorizontal, Wallet } from "lucide-react"
import { useState } from "react"
import { brl } from "@/lib/format"
import { AgendaDialog } from "./agenda-dialog"
import { DatePicker } from "./date-picker"
import { PayrollPanel, type Payroll } from "./payroll"

export const financePageSize=25
type Movement={id:string;day:string;kind:string;description:string;person:string|null;payment_method:string|null;amount_cents:number;category:string|null}
export type FinanceMovements={total:number;rows:Movement[];daily:{day:string;income:number;expense:number}[];categories?:string[];category_totals?:{category:string;kind:EntryType;amount_cents:number}[]}
type EntryType="expense"|"income"
const kinds:Record<string,string>={service:"Serviços",package:"Pacotes",income:"Receitas avulsas",expense:"Despesas",salary:"Salários",commission:"Comissões"}
const methods:Record<string,string>={PIX:"Pix",CASH:"Dinheiro",CREDIT:"Crédito",DEBIT:"Débito",TRANSFER:"Transferência",OTHER:"Outro"}
const dateText=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeZone:"UTC"})

const defaultCategories:Record<EntryType,string[]>={
 expense:["Energia elétrica","Água e esgoto","Aluguel","Internet e telefone","Produtos e insumos","Manutenção","Equipamentos e melhorias","Marketing","Impostos e taxas"],
 income:["Venda de produtos","Serviços avulsos","Outras receitas"],
}

function CashEntryForm({entryType,row,month,today,categories,action,onSubmit}:{
 entryType:EntryType;row?:Movement;month:string;today:string;categories:string[];action:(data:FormData)=>Promise<void>;onSubmit:()=>void
}){
 const options=[...new Map([...defaultCategories[entryType],...categories,...(row?.category?[row.category]:[])].map(name=>[name.toLowerCase(),name])).values()]
 const [custom,setCustom]=useState(false)
 const isExpense=entryType==="expense"
 return <form action={action} onSubmit={onSubmit} className="grid gap-4">
  <input type="hidden" name="tab" value="financeiro"/>
  <input type="hidden" name="entryType" value={entryType}/>
  {row&&<input type="hidden" name="id" value={row.id}/>}
  <label>Descrição<input name="description" defaultValue={row?.description} required minLength={2} maxLength={120} placeholder={isExpense?"Ex. Compra de ar-condicionado":"Ex. Venda de pomada"}/></label>
  <label>Categoria<select name="category" defaultValue={row?.category?"existing:"+row.category:""} onChange={event=>setCustom(event.target.value==="custom")} required>
   <option value="">Selecione</option>
   {options.map(name=><option key={name} value={"existing:"+name}>{name}</option>)}
   <option value="custom">Nova categoria…</option>
  </select></label>
  {custom&&<label>Nome da categoria<input name="customCategory" minLength={2} maxLength={80} required/></label>}
  <div className="grid items-start gap-3 sm:grid-cols-2">
   <label>Valor (R$)<input name="amount" type="number" min=".01" max="100000" step=".01" defaultValue={row?Math.abs(row.amount_cents)/100:undefined} required/></label>
   <DatePicker name="date" label={isExpense?"Data da despesa":"Data do recebimento"} defaultValue={row?.day??(today.startsWith(month)?today:month+"-01")} today={today}/>
  </div>
  <label>Forma de pagamento<select name="payment" defaultValue={row?.payment_method??""}><option value="">Não informada</option>{Object.entries(methods).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
  <button>{row?"Salvar alterações":isExpense?"Registrar despesa":"Registrar receita"}</button>
 </form>
}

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
 const [entry,setEntry]=useState<{entryType:EntryType;row?:Movement}|null>(null)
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
    <div className="flex flex-wrap gap-2">
     <button type="button" className="secondary" onClick={()=>setEntry({entryType:"income"})}><Plus size={15}/> Receita avulsa</button>
     <button type="button" onClick={()=>setEntry({entryType:"expense"})}><Plus size={15}/> Registrar despesa</button>
    </div>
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
     <label><span><SlidersHorizontal size={15} aria-hidden="true"/> Filtrar movimentações</span><select name="tipo" value={draftKind} onChange={event=>setDraftKind(event.target.value)}><option value="all">Todas</option><optgroup label="Fluxo"><option value="in">Entradas</option><option value="out">Saídas</option></optgroup><optgroup label="Origem">{Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</optgroup>
     {!!ledger?.categories?.length&&<optgroup label="Categoria">{ledger.categories.map(name=><option key={name} value={"category:"+name}>{name}</option>)}</optgroup>}
     </select></label>
     <button type="submit" className="secondary" disabled={draftKind===kind}>Aplicar filtro</button>
     {kind!=="all"&&<Link className="finance-clear-filter" href={url("caixa",1,"all")}>Limpar</Link>}
    </form>
    {!ledgerError&&<p className="muted text-sm">{total} {total===1?"movimentação":"movimentações"}</p>}
   </div>
   <div className="customer-directory-table"><table><thead><tr><th scope="col">Data</th><th scope="col">Descrição</th><th scope="col">Tipo</th><th scope="col">Pagamento</th><th scope="col" className="text-right">Valor</th><th scope="col"><span className="sr-only">Ações</span></th></tr></thead>
    <tbody>{currentRows.map(row=><tr key={row.kind+row.id}><td>{dateText.format(new Date(`${row.day}T12:00:00Z`))}</td><td><strong>{row.description}</strong>{row.person&&<span className="block muted text-xs">{row.person}</span>}</td><td>{row.category??kinds[row.kind]??row.kind}{row.category&&<span className="block muted text-xs">{kinds[row.kind]}</span>}</td><td>{row.payment_method?(methods[row.payment_method]??row.payment_method):"—"}</td><td className={`text-right font-semibold ${row.amount_cents<0?"finance-out":"finance-in"}`}>{brl(row.amount_cents)}</td><td>{(row.kind==="income"||row.kind==="expense")&&<button type="button" className="secondary icon-button" aria-label={"Editar "+row.description} onClick={()=>setEntry({entryType:row.kind==="income"?"income":"expense",row})}><Pencil size={14}/></button>}</td></tr>)}</tbody></table></div>
   {!currentRows.length&&<p role="status" className="customer-directory-empty">{ledgerError?"Não foi possível carregar as movimentações.":"Nenhuma movimentação encontrada neste recorte."}</p>}
   {(total>financePageSize||page>1)&&<footer className="customer-directory-footer"><p className="muted text-sm">{currentRows.length?`${first}–${first+currentRows.length-1} de ${total}`:"Nenhum resultado nesta página"}</p><nav className="flex items-center gap-2" aria-label="Páginas do extrato">
    {page>1&&<Link className="button secondary icon-button" href={url("caixa",page-1)} aria-label="Página anterior"><ChevronLeft size={17}/></Link>}
    <span className="text-sm">Página {page}</span>{page*financePageSize<total&&<Link className="button secondary icon-button" href={url("caixa",page+1)} aria-label="Próxima página"><ChevronRight size={17}/></Link>}
   </nav></footer>}
   </section>
   {!!ledger?.category_totals?.length&&<details className="panel finance-daily">
    <summary>Totais por categoria</summary>
    <div className="overflow-x-auto"><table><thead><tr><th scope="col">Categoria</th><th scope="col">Tipo</th><th scope="col" className="text-right">Total</th></tr></thead>
     <tbody>{ledger.category_totals.map(row=><tr key={row.kind+row.category}><td>{row.category}</td><td>{row.kind==="income"?"Receita avulsa":"Despesa"}</td><td className="text-right">{brl(row.amount_cents)}</td></tr>)}</tbody>
    </table></div>
   </details>}
   {ledger&&<details className="panel finance-daily">
    <summary>Entradas e saídas por dia</summary>
    <CashChart month={month} daily={ledger.daily}/>
   </details>}
  </>}
  {section==="folha"&&(payroll?<PayrollPanel payroll={payroll} month={month} today={today} action={action}/>:<p role="alert" className="notice">Não foi possível carregar a folha do mês.</p>)}
  {entry&&<AgendaDialog title={entry.row?"Editar lançamento":entry.entryType==="expense"?"Registrar despesa":"Registrar receita avulsa"} onClose={()=>setEntry(null)}>
   <CashEntryForm entryType={entry.entryType} row={entry.row} month={month} today={today} categories={ledger?.categories??[]} action={action} onSubmit={()=>setEntry(null)}/>
  </AgendaDialog>}
 </div>
}
