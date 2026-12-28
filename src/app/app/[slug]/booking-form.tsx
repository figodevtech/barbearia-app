"use client"
import { useEffect,useState } from "react"
import { CalendarDays,UserPlus } from "lucide-react"
import { appointmentTimeRange } from "@/lib/appointment-calendar"
import { availableSlots } from "./actions"
import { brl } from "@/lib/format"
import { ServiceMultiselect } from "./service-multiselect"
import { DatePicker } from "./date-picker"
import type { ReactNode } from "react"

type Option={id:string,name:string,price_cents?:number,duration_minutes?:number}
export function BookingForm({slug,selectedDay,today,customers,services,staff,action,context,onSubmit,manual=false,preferredTime,preferredStaff,preferredCustomer,preferredServices}:{slug:string,selectedDay:string,today:string,customers:Option[],services:Option[],staff:Option[],action:(form:FormData)=>Promise<void>,context:ReactNode,onSubmit:()=>void,manual?:boolean,preferredTime?:string,preferredStaff?:string,preferredCustomer?:string,preferredServices?:string[]}){
 const [newCustomer,setNewCustomer]=useState(false)
 const [chosen,setChosen]=useState<string[]>(()=>preferredServices?.filter(id=>services.some(service=>service.id===id))??[])
 const [professional,setProfessional]=useState(staff.find(person=>person.id===preferredStaff)?.id??(staff.length===1?staff[0].id:""))
 const [date,setDate]=useState(selectedDay>=today?selectedDay:today)
 const [availability,setAvailability]=useState<{key:string,slots:string[]}|null>(null)
 const [slot,setSlot]=useState("")
 const [manualDate,setManualDate]=useState(selectedDay<=today?selectedDay:today)
 const [manualTime,setManualTime]=useState(manual&&selectedDay<today?"09:00":"")
 const manualStart=manualDate&&manualTime?manualDate+"T"+manualTime:""
 const [now,setNow]=useState(()=>Date.now())
 const availabilityKey=chosen.join(",")+"|"+professional+"|"+date
 const slots=availability?.key===availabilityKey?availability.slots:[]
 const loading=!manual&&!!chosen.length&&!!professional&&!!date&&availability?.key!==availabilityKey
 const requestedStart=preferredTime&&date===selectedDay?Date.parse(`${date}T${preferredTime}:00-03:00`):NaN
 const preferredSlot=slots.find(value=>Date.parse(value)===requestedStart)
 const selectedSlot=slots.includes(slot)?slot:preferredSlot??""
 useEffect(()=>{
  if(!manual)return
  const timer=setInterval(()=>setNow(Date.now()),30000)
  return()=>clearInterval(timer)
 },[manual])
 useEffect(()=>{
  let current=true
  if(manual||!chosen.length||!professional||!date)return
  availableSlots(slug,chosen,professional,date).then(result=>{if(current)setAvailability({key:availabilityKey,slots:result})}).catch(()=>{if(current)setAvailability({key:availabilityKey,slots:[]})})
  return()=>{current=false}
 },[slug,chosen,professional,date,manual,availabilityKey])
 const selectedServices=services.filter(s=>chosen.includes(s.id))
 const duration=selectedServices.reduce((sum,s)=>sum+(s.duration_minutes??0),0)
 const total=selectedServices.reduce((sum,s)=>sum+(s.price_cents??0),0)
 const manualEnd=manualStart?new Date(manualStart+":00-03:00").getTime()+duration*60000:NaN
 const validPast=manualStart!==""&&Number.isFinite(manualEnd)&&manualEnd<=now
 return <form action={action} onSubmit={onSubmit} className="grid gap-4"><input type="hidden" name="tab" value={manual?"attendance":"agenda"}/>{context}
 {manual&&<p className="notice">Registre um atendimento que já aconteceu. O pagamento informado entra no financeiro e a comissão é contabilizada na data do atendimento.</p>}
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-sm">Cliente</h3><button type="button" className="secondary button-compact" onClick={()=>setNewCustomer(!newCustomer)}><UserPlus size={14}/>{newCustomer?"Selecionar cadastrado":"Novo cliente"}</button></div>
 {newCustomer?<div className="grid gap-3 rounded-xl border p-3"><input type="hidden" name="newCustomer" value="on"/><label>Nome completo<input name="customerName" minLength={2} maxLength={100} required autoComplete="name"/></label><label>Telefone / WhatsApp<input name="customerPhone" type="tel" maxLength={30} autoComplete="tel"/></label><label>E-mail (opcional)<input name="customerEmail" type="email" autoComplete="email"/></label></div>:<label>Cliente cadastrado<select name="customer" defaultValue={preferredCustomer??""} required><option value="">Selecione</option>{customers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
 <fieldset className="grid gap-2"><legend className="font-semibold mb-2">Serviços do atendimento</legend><ServiceMultiselect services={services} value={chosen} onChange={ids=>{setAvailability(null);setSlot("");setChosen(ids)}}/><div className="booking-summary"><span>{chosen.length} serviços · {duration} min</span><strong>{brl(total)}</strong></div></fieldset>
 <label>Profissional<select name="staff" value={professional} onChange={e=>{setAvailability(null);setProfessional(e.target.value);setSlot("")}} required><option value="">Selecione</option>{staff.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 {manual?<><input type="hidden" name="start" value={manualStart}/><div className="grid grid-cols-2 gap-3 items-start"><DatePicker label="Data do atendimento" value={manualDate} today={today} max={today} onChange={setManualDate}/><label>Hora de início<input type="time" value={manualTime} onChange={e=>setManualTime(e.target.value)} required/></label></div>{manualStart&&duration>0&&<p className="text-sm muted">Término estimado: {new Date(manualEnd).toLocaleString("pt-BR",{timeZone:"America/Fortaleza"})}{!validPast&&" · O atendimento precisa já ter terminado."}</p>}<label>Forma de pagamento<select name="payment" required><option value="">Selecione</option><option>PIX</option><option value="CASH">Dinheiro</option><option value="CREDIT">Crédito</option><option value="DEBIT">Débito</option><option value="PACKAGE">Pacote mensal</option><option value="OTHER">Outro</option></select></label><button disabled={!chosen.length||!professional||!validPast}>Registrar atendimento concluído</button></>:<>
 {Number.isFinite(requestedStart)&&<p className="notice" role="status">Horário escolhido na agenda: {preferredTime}.{availability?.key===availabilityKey&&!preferredSlot&&" Esse horário não está disponível para essa seleção. Escolha outra opção abaixo."}</p>}
 <DatePicker value={date} today={today} min={today} onChange={value=>{setAvailability(null);setDate(value);setSlot("")}}/>
 <div className="grid gap-2"><p className="font-semibold flex items-center gap-2"><CalendarDays size={18}/> Horários disponíveis</p>{loading?<p role="status" className="muted text-sm">Consultando agenda...</p>:!chosen.length||!professional?<p className="muted text-sm">Escolha os serviços, profissional e data.</p>:slots.length===0?<p className="muted text-sm">Sem horários livres nesta data. Selecione outro dia ou profissional.</p>:<div className="slot-grid">{slots.map(value=><label className="slot" key={value}><input type="radio" name="start" value={value} checked={selectedSlot===value} onChange={()=>setSlot(value)} required/><span>{appointmentTimeRange(value,duration)}</span></label>)}</div>}</div>
 <button disabled={!selectedSlot||loading}>{newCustomer?"Cadastrar e agendar":"Confirmar agendamento"}</button></>}
 </form>
}
