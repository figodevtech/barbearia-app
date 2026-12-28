"use client"
import { useEffect,useRef,useState } from "react"
import { brl } from "@/lib/format"
import { appointmentTimeRange } from "@/lib/appointment-calendar"
import { AvailableDays } from "./available-days"

type Service={id:string,name:string,price_cents:number,duration_minutes:number}
type Staff={id:string,name:string}
type Availability={services:string[],professional:string,days:string[],day:string,slots:string[]}
type SlotResponse={days?:string[],day:string,slots:string[]}
type CachedSlots={slots:string[],checkedAt:number}
const cacheLifetime=30_000
function rememberSlots(cache:Map<string,CachedSlots>,day:string,slots:string[]){
 cache.set(day,{slots,checkedAt:Date.now()})
}
function freshSlots(cache:Map<string,CachedSlots>,day:string){
 const entry=cache.get(day),now=Date.now()
 return entry&&now-entry.checkedAt<cacheLifetime?entry.slots.filter(value=>new Date(value).getTime()>now):undefined
}
const dayLabel=(day:string)=>new Date(day+"T12:00:00-03:00").toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",timeZone:"America/Fortaleza"})
function selectionQuery(services:string[],professional:string,day?:string){
 const query=new URLSearchParams()
 services.forEach(id=>query.append("servico",id))
 query.set("profissional",professional)
 if(day)query.set("dia",day)
 return query
}

export function BookingSelection({slug,path,services,staff,initialServices,initialProfessional,initialDays,initialDay,initialSlots,canBook,action}:{slug:string,path:string,services:Service[],staff:Staff[],initialServices:string[],initialProfessional:string,initialDays:string[],initialDay:string,initialSlots:string[],canBook:boolean,action:(form:FormData)=>Promise<void>}){
 const [selected,setSelected]=useState(initialServices)
 const [professional,setProfessional]=useState(initialProfessional)
 const [result,setResult]=useState<Availability|null>(initialServices.length&&initialProfessional?{services:initialServices,professional:initialProfessional,days:initialDays,day:initialDay,slots:initialSlots}:null)
 const [loading,setLoading]=useState<"search"|"slots"|null>(null)
 const [error,setError]=useState<{scope:"search"|"slots",message:string}|null>(null)
 const [slot,setSlot]=useState("")
 const request=useRef(0)
 const searchTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const pending=useRef(new Map<string,Promise<SlotResponse>>())
 const cached=useRef(new Map<string,CachedSlots>())
 useEffect(()=>{if(initialDay)rememberSlots(cached.current,initialDay,initialSlots)},[initialDay,initialSlots])
 useEffect(()=>()=>{request.current++;if(searchTimer.current)clearTimeout(searchTimer.current)},[])
 const chosen=services.filter(service=>selected.includes(service.id))
 const duration=chosen.reduce((sum,service)=>sum+service.duration_minutes,0)
 const total=chosen.reduce((sum,service)=>sum+service.price_cents,0)
 const changed=!!result&&(professional!==result.professional||selected.length!==result.services.length||selected.some(id=>!result.services.includes(id)))
 const stopRequest=()=>{request.current++;if(searchTimer.current)clearTimeout(searchTimer.current);searchTimer.current=null;setLoading(null);setError(null);setSlot("")}
 const syncAddress=(services:string[],person:string,day?:string)=>window.history.replaceState(null,"",path+"?"+selectionQuery(services,person,day)+"#agendar")
 function fetchAvailability(query:URLSearchParams):Promise<SlotResponse>{
  const key=query.toString()
  const existing=pending.current.get(key)
  if(existing)return existing
  const promise=(async()=>{
   const response=await fetch("/api/public/availability/"+encodeURIComponent(slug)+"?"+key,{cache:"no-store"})
   if(!response.ok)throw Error("Não foi possível consultar a disponibilidade.")
   return response.json() as Promise<SlotResponse>
  })().finally(()=>pending.current.delete(key))
  pending.current.set(key,promise)
  return promise
 }
 async function search(serviceIds:string[],person:string){
  if(!serviceIds.length||!person)return
  stopRequest()
  const sequence=request.current
  setLoading("search")
  try{
   const data=await fetchAvailability(selectionQuery(serviceIds,person))
   if(request.current!==sequence)return
   cached.current.clear()
   if(data.day)rememberSlots(cached.current,data.day,data.slots)
   setResult({services:[...serviceIds],professional:person,days:data.days??[],day:data.day,slots:data.slots})
   syncAddress(serviceIds,person,data.day)
  }catch{if(request.current===sequence)setError({scope:"search",message:"Não foi possível consultar a disponibilidade. Tente novamente."})}
  finally{if(request.current===sequence)setLoading(null)}
 }
 function scheduleSearch(serviceIds:string[],person:string){
  stopRequest()
  if(!serviceIds.length||!person)return
  setLoading("search")
  searchTimer.current=setTimeout(()=>{searchTimer.current=null;void search(serviceIds,person)},180)
 }
 async function selectDate(day:string,force=false){
  if(!result||changed||!result.days.includes(day)||loading==="search")return
  if(result.day===day&&loading==="slots"&&!force)return
  stopRequest()
  const fresh=force?undefined:freshSlots(cached.current,day)
  setResult({...result,day,slots:fresh??[]})
  syncAddress(result.services,result.professional,day)
  if(fresh)return
  const sequence=request.current
  setLoading("slots")
  try{
   const data=await fetchAvailability(selectionQuery(result.services,result.professional,day))
   if(request.current!==sequence)return
   rememberSlots(cached.current,day,data.slots)
   setResult(previous=>previous?.day===day?{...previous,slots:data.slots}:previous)
  }catch{if(request.current===sequence)setError({scope:"slots",message:"Não foi possível consultar os horários desta data."})}
  finally{if(request.current===sequence)setLoading(null)}
 }
 return <>
  <form action={path+"#agendar"} method="get" className="public-booking-form" onSubmit={event=>{event.preventDefault();void search(selected,professional)}}>
   <fieldset className="public-service-fieldset"><legend className="font-semibold mb-2">Escolha um ou mais serviços</legend>
    <div className="booking-services public-choices">{services.map(service=><label className="service-choice" key={service.id}><input type="checkbox" name="servico" value={service.id} checked={selected.includes(service.id)} onChange={()=>{const next=selected.includes(service.id)?selected.filter(id=>id!==service.id):[...selected,service.id];setSelected(next);scheduleSearch(next,professional)}}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span><strong>{brl(service.price_cents)}</strong></label>)}</div>
    <div className="booking-summary" aria-live="polite"><span>{chosen.length} {chosen.length===1?"serviço":"serviços"} · {duration} min</span><strong>{brl(total)}</strong></div>
   </fieldset>
   <div className="public-booking-professional"><label>Profissional<select name="profissional" value={professional} onChange={event=>{const person=event.target.value;setProfessional(person);scheduleSearch(selected,person)}} required><option value="">Selecione</option>{staff.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label></div>
   <noscript><button>Ver disponibilidade</button></noscript>
  </form>
  {!staff.length&&<p className="muted">A barbearia ainda está configurando os horários e profissionais.</p>}
  {loading==="search"&&<p role="status" className="muted text-sm">Consultando disponibilidade...</p>}
  {staff.length>0&&(!selected.length||!professional)&&<p className="muted text-sm">Selecione pelo menos um serviço e um profissional para visualizar os horários.</p>}
  {error?.scope==="search"&&<div className="grid gap-2"><p role="alert" className="notice">{error.message}</p><button className="secondary button-compact w-fit" type="button" onClick={()=>void search(selected,professional)}>Tentar novamente</button></div>}
  {result&&!changed&&<div className="public-availability-layout" aria-busy={loading==="search"}>
   <AvailableDays key={result.services.join(",")+"|"+result.professional} days={result.days} selected={result.day} onSelect={day=>void selectDate(day)}/>
   {result.day&&<form action={action} className="availability-slots grid gap-3" aria-busy={loading==="slots"}>
    {result.services.map(id=><input key={id} type="hidden" name="services" value={id}/>)}<input type="hidden" name="staff" value={result.professional}/>
    <div><p className="font-semibold">Horários livres</p><p className="muted text-sm">{dayLabel(result.day)} · {duration} min de atendimento</p></div>
    {loading==="slots"?<p className="muted text-sm" role="status">Consultando horários...</p>:error?.scope==="slots"?<><p className="muted text-sm" role="alert">{error.message}</p><button type="button" className="secondary button-compact" onClick={()=>void selectDate(result.day,true)}>Tentar novamente</button></>:<><div className="slot-grid">{result.slots.map(value=>canBook?<label key={value} className="slot"><input type="radio" name="start" value={value} checked={slot===value} onChange={()=>setSlot(value)} required/><span>{appointmentTimeRange(value,duration)}</span></label>:<span key={value} className="free-slot">{appointmentTimeRange(value,duration)}</span>)}</div>{result.slots.length&&canBook?<button name="action" value="book" disabled={!slot||loading==="search"}>Confirmar {slot?appointmentTimeRange(slot,duration):"agendamento"} · {brl(total)}</button>:!result.slots.length?<p className="muted">Os horários deste dia foram preenchidos. Escolha outra data.</p>:null}</>}
   </form>}
  </div>}
 </>
}
