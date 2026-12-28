"use client"

import { useEffect, useState, type ReactNode } from "react"
import { appointmentTimeRange } from "@/lib/appointment-calendar"
import { rescheduleSlots } from "./actions"
import { DatePicker } from "./date-picker"
import type { CalendarEvent } from "./calendar"

type Staff = { id: string; name: string }
type Action = (data: FormData) => Promise<void>

export function RescheduleForm({ slug, event, day, time, staffId, today, staff, context, action, onSubmit }: {
 slug: string; event: CalendarEvent; day: string; time?: string; staffId?: string; today: string; staff: Staff[]; context: ReactNode; action: Action; onSubmit:()=>void
}) {
 const [date, setDate] = useState(day >= today ? day : today)
 const [person, setPerson] = useState(staff.find(item => item.id === (staffId || event.staffId))?.id ?? "")
 const [slot, setSlot] = useState("")
 const [result, setResult] = useState<{ key: string; slots: string[]; error?: boolean } | null>(null)
 const key = `${date}|${person}`
 const current = result?.key === key ? result : null
 const duration = (Date.parse(event.ends_at) - Date.parse(event.starts_at)) / 60_000
 const preferred = time && date === day ? Date.parse(`${date}T${time}:00-03:00`) : Date.parse(event.starts_at)
 const selected = current?.slots.includes(slot) ? slot : current?.slots.find(value => Date.parse(value) === preferred) ?? ""
 useEffect(() => {
  if (!person || !date) return
  let active = true
  rescheduleSlots(slug,event.id,person,date).then(slots=>{if(active)setResult({key,slots})}).catch(()=>{if(active)setResult({key,slots:[],error:true})})
  return ()=>{active=false}
 },[slug,event.id,person,date,key])
 return <form action={action} onSubmit={onSubmit} className="grid gap-4">
  <input type="hidden" name="tab" value="reschedule"/><input type="hidden" name="id" value={event.id}/>
  <input type="hidden" name="expectedStart" value={new Date(event.starts_at).toISOString()}/><input type="hidden" name="expectedStaff" value={event.staffId}/>{context}
  <p>{event.customer} · {event.service} · {duration} min</p>
  <DatePicker value={date} today={today} min={today} onChange={value=>{if(value!==date){setResult(null);setDate(value);setSlot("")}}}/>
  <label>Profissional<select name="staff" required value={person} onChange={e=>{setResult(null);setPerson(e.target.value);setSlot("")}}><option value="">Selecione</option>{staff.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
  {person&&(!current?<p role="status">Consultando horários…</p>:current.error?<p role="alert">Não foi possível consultar os horários.</p>:!current.slots.length?<p>Sem horários livres nesta data.</p>:<label>Horário<select name="start" required value={selected} onChange={e=>setSlot(e.target.value)}><option value="">Selecione</option>{current.slots.map(value=><option key={value} value={value}>{appointmentTimeRange(value,duration)}</option>)}</select></label>)}
  {time&&current&&!current.error&&date===day&&!current.slots.some(value=>Date.parse(value)===preferred)&&<p className="notice">O horário {time} não está disponível. Escolha outro horário.</p>}
  <button disabled={!selected}>Confirmar reagendamento</button>
 </form>
}

export function ScheduleBlockForm({ day, time, staffId, lockedStaff, today, staff, context, action, onSubmit }: {
 day: string; time?: string; staffId?: string; lockedStaff?: string; today: string; staff: Staff[]; context: ReactNode; action: Action; onSubmit:()=>void
}) {
 const [date,setDate]=useState(day>=today?day:today)
 const [allDay,setAllDay]=useState(!!lockedStaff&&!time)
 const [from,setFrom]=useState(time||"09:00")
 const initialMinutes=Number(from.slice(0,2))*60+Number(from.slice(3))+30
 const [to,setTo]=useState(`${String(Math.floor(Math.min(initialMinutes,1439)/60)).padStart(2,"0")}:${String(Math.min(initialMinutes,1439)%60).padStart(2,"0")}`)
 return <form action={action} onSubmit={onSubmit} className="grid gap-4">
  <input type="hidden" name="tab" value="addBlock"/><input type="hidden" name="blockDay" value={date}/>{context}
  <DatePicker value={date} today={today} min={today} onChange={setDate}/>
  {lockedStaff?<input type="hidden" name="staff" value={lockedStaff}/>:<label>Profissional<select name="staff" defaultValue={staffId|| (staff.length===1?staff[0].id:"")} required><option value="">Selecione</option>{staff.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
  <label className="toggle-row"><input name="allDay" type="checkbox" checked={allDay} onChange={event=>setAllDay(event.target.checked)}/> Dia inteiro</label>
  {!allDay&&<div className="grid grid-cols-2 gap-3"><label>Início<input name="from" type="time" value={from} onChange={e=>setFrom(e.target.value)} required/></label><label>Fim<input name="to" type="time" value={to} onChange={e=>setTo(e.target.value)} required/></label></div>}
  <label>Motivo (opcional)<input name="reason" maxLength={120}/></label>
  <p className="muted text-sm">O período ficará indisponível para novos agendamentos. Se houver reservas nele, resolva-as antes de bloquear.</p>
  <button disabled={!allDay&&(!from||!to||to<=from)}>Confirmar bloqueio</button>
 </form>
}
