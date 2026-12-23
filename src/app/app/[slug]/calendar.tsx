"use client"
import { useState } from "react"
import { CalendarDays,ChevronLeft,ChevronRight,Clock,LayoutList,Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { brl } from "@/lib/format"
import { BookingForm } from "./booking-form"
import { AgendaDialog } from "./agenda-dialog"

export type CalendarEvent={id:string,starts_at:string,ends_at:string,status:string,price_cents:number,customer:string,service:string,staff:string,staffId:string,payment_method:string|null,covered:boolean}
type Option={id:string,name:string}
const fmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza"})
const hr=(iso:string)=>new Date(iso).toLocaleTimeString("pt-BR",{timeZone:"America/Fortaleza",hour:"2-digit",minute:"2-digit"})
const labels:Record<string,string>={scheduled:"Agendado",completed:"Concluído",cancelled:"Cancelado",no_show:"Não compareceu"}
function addDays(day:string,amount:number){const date=new Date(day+"T12:00:00-03:00");date.setUTCDate(date.getUTCDate()+amount);return fmt.format(date)}
function weekday(day:string){return new Date(day+"T12:00:00-03:00").getUTCDay()}
export function Calendar({slug,today,events,month,day:initialDay,view:initialView,customers,services,staff,operate,myStaff,action}:{slug:string,today:string,events:CalendarEvent[],month:string,day:string,view:string,customers:Option[],services:Option[],staff:Option[],operate:boolean,myStaff:string|null,action:(form:FormData)=>Promise<void>}){
 const [selected,setSelected]=useState<CalendarEvent|null>(null)
 const [create,setCreate]=useState<"schedule"|"attendance"|null>(null)
 const [day,setDay]=useState(initialDay)
 const [view,setView]=useState(initialView)
 const router=useRouter()
 const canRecord=operate||!!myStaff
 const [professional,setProfessional]=useState("")

 const first=month+"-01"
 const daysInMonth=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate()
 const start=view==="month"?addDays(first,-weekday(first)):view==="week"?addDays(day,-weekday(day)):day
 const length=view==="month"?Math.ceil((weekday(first)+daysInMonth)/7)*7:view==="week"?7:1
 const days=Array.from({length},(_,i)=>addDays(start,i))
 const visible=events.filter(event=>!professional||event.staff===professional)
 const byDay=(date:string)=>visible.filter(event=>fmt.format(new Date(event.starts_at))===date)
 const href=(date:string,mode=view)=>"?tab=agenda&month="+date.slice(0,7)+"&day="+date+"&view="+mode
 const navigate=(date:string,mode=view)=>{if(!date.startsWith(month)){router.push(href(date,mode));return}setDay(date);setView(mode);window.history.replaceState(null,"",href(date,mode))}
 const move=(amount:number)=>view==="month"||view==="list"?fmt.format(new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7)-1+amount,1,15))):addDays(day,amount*(view==="week"?7:1))
 const title=new Date(day+"T12:00:00-03:00").toLocaleDateString("pt-BR",{month:"long",year:"numeric",timeZone:"America/Fortaleza",...(view==="day"?{day:"numeric"}:{})})
 const context=<><input type="hidden" name="month" value={month}/><input type="hidden" name="day" value={day}/><input type="hidden" name="view" value={view}/></>
 const eventButton=(event:CalendarEvent)=><button key={event.id} type="button" className={"calendar-event "+event.status} onClick={()=>setSelected(event)}><span>{hr(event.starts_at)} · {event.service}</span><strong>{event.customer}</strong><small>{event.staff}</small></button>
 return <section className="calendar-panel panel">
 <div className="calendar-toolbar"><div className="calendar-navigation"><button type="button" className="secondary icon-button" onClick={()=>navigate(move(-1))} aria-label="Anterior"><ChevronLeft size={18}/></button><button type="button" className="secondary icon-button" onClick={()=>navigate(move(1))} aria-label="Próximo"><ChevronRight size={18}/></button><h2>{title}</h2><button type="button" className="secondary" onClick={()=>navigate(today)}>Hoje</button></div><div className="calendar-controls"><div className="calendar-modes">{[["month","Mês"],["week","Semana"],["day","Dia"],["list","Lista"]].map(([key,label])=><button key={key} type="button" onClick={()=>navigate(day,key)} data-active={view===key} aria-pressed={view===key}>{label}</button>)}</div>{operate&&<button onClick={()=>setCreate("schedule")}><Plus size={18}/> Novo horário</button>}{canRecord&&<button className="secondary" onClick={()=>setCreate("attendance")}><Clock size={18}/> Registrar atendimento</button>}</div></div>
 <div className="calendar-filter"><label>Profissional<select value={professional} onChange={e=>setProfessional(e.target.value)}><option value="">Todos os profissionais</option>{staff.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}</select></label><div className="calendar-legend"><span>● Agendado</span><span>● Concluído</span><span>● Cancelado</span></div></div>
 {view==="list"?<div className="calendar-list">{visible.filter(event=>fmt.format(new Date(event.starts_at)).startsWith(month)).map(event=><div key={event.id} className="calendar-list-row"><CalendarDays size={18}/><span>{fmt.format(new Date(event.starts_at))}</span>{eventButton(event)}</div>)}{!visible.some(event=>fmt.format(new Date(event.starts_at)).startsWith(month))&&<p className="empty-state"><LayoutList/>Nenhum horário cadastrado.</p>}</div>:<div className="calendar-scroll"><div className={"calendar-grid "+(view==="day"?"single-day":"")}>{(view==="day"?[day]:["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"]).map((name,i)=><div className="calendar-weekday" key={i}>{name}</div>)}{days.map(date=><article key={date} className={"calendar-cell "+(!date.startsWith(month)?"outside-month":"")+(date===today?" today":"")}><button type="button" className="calendar-date" onClick={()=>navigate(date,"day")}>{Number(date.slice(-2))}</button>{byDay(date).map(eventButton)}{view==="day"&&!byDay(date).length&&<p className="empty-state"><Clock/>Nenhum horário para este dia.</p>}</article>)}</div></div>}
 {(selected||create)&&<AgendaDialog title={create==="attendance"?"Registrar atendimento realizado":create?"Novo agendamento":"Detalhes do horário"} onClose={()=>{setSelected(null);setCreate(null)}}>{create?<BookingForm manual={create==="attendance"} slug={slug} selectedDay={day} today={today} customers={customers} services={services} staff={operate?staff:staff.filter(s=>s.id===myStaff)} action={action} context={context} onSubmit={()=>setCreate(null)}/>:selected&&<div className="grid gap-4"><div><p className="text-xl font-bold">{selected.customer}</p><p className="muted">{selected.service} · {selected.staff}</p><p>{fmt.format(new Date(selected.starts_at))} · {hr(selected.starts_at)}–{hr(selected.ends_at)}</p><p className="font-semibold">{brl(selected.price_cents)} · {labels[selected.status]}</p></div>{selected.status==="scheduled"&&(operate||myStaff===selected.staffId)&&<form action={action} onSubmit={()=>setSelected(null)} className="grid gap-3"><input type="hidden" name="tab" value="status"/><input type="hidden" name="id" value={selected.id}/>{context}<label>Status<select name="status" defaultValue={new Date(selected.starts_at)<=new Date()?"completed":"cancelled"}><option value="completed" disabled={new Date(selected.starts_at)>new Date()}>Concluir</option><option value="cancelled">Cancelar</option><option value="no_show" disabled={new Date(selected.starts_at)>new Date()}>Faltou</option></select></label><label>Pagamento<select name="payment" defaultValue={selected.covered?"PACKAGE":""}><option value="">Selecione</option><option>PIX</option><option value="CASH">Dinheiro</option><option value="CREDIT">Crédito</option><option value="DEBIT">Débito</option><option value="PACKAGE">Pacote mensal</option><option value="OTHER">Outro</option></select></label>{selected.covered&&<p className="text-sm muted">O cliente tem crédito disponível neste pacote. Um crédito será descontado ao concluir.</p>}<button>Salvar atendimento</button></form>}</div>}</AgendaDialog>}
 </section>
}





