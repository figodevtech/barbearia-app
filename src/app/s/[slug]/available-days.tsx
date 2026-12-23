"use client"
import { useEffect,useState } from "react"
import { ChevronLeft,ChevronRight } from "lucide-react"
import { addMonths,dayLabel,monthDays,monthLabel,toDate } from "@/lib/calendar-dates"

export function AvailableDays({days,selected,onSelect}:{days:string[],selected:string,onSelect:(date:string)=>void}){
 const [month,setMonth]=useState((selected||days[0]||"2000-01-01").slice(0,7))
 const available=new Set(days)
 const firstMonth=days[0]?.slice(0,7)??month
 const lastMonth=days.at(-1)?.slice(0,7)??month
 useEffect(()=>{
  if(selected)setMonth(selected.slice(0,7))
 },[selected])
 return <div className="availability-section">
  <h3 className="font-semibold mb-2">Dias disponíveis</h3>
  {days.length?<div className="customer-availability-calendar" aria-label="Calendário de datas disponíveis">
   <div className="customer-calendar-header"><button type="button" className="secondary button-compact icon-button" aria-label="Mês anterior" disabled={month<=firstMonth} onClick={()=>setMonth(addMonths(month,-1))}><ChevronLeft size={18}/></button><strong aria-live="polite">{monthLabel.format(toDate(month+"-01"))}</strong><button type="button" className="secondary button-compact icon-button" aria-label="Próximo mês" disabled={month>=lastMonth} onClick={()=>setMonth(addMonths(month,1))}><ChevronRight size={18}/></button></div>
   <div className="customer-calendar-grid">
    {["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(name=><span className="customer-calendar-weekday" key={name}>{name}</span>)}
    {monthDays(month).map(date=>{
     const inMonth=date.startsWith(month),enabled=inMonth&&available.has(date),active=selected===date
     return enabled?<button type="button" key={date} className="customer-calendar-day available" data-selected={active} aria-current={active?"date":undefined} aria-label={dayLabel.format(toDate(date))+", disponível"} onClick={()=>onSelect(date)}><span>{Number(date.slice(-2))}</span><span className="availability-dot" aria-hidden="true"/></button>:<span key={date} className="customer-calendar-day unavailable" data-outside={!inMonth} aria-label={dayLabel.format(toDate(date))+", indisponível"}>{inMonth?Number(date.slice(-2)):""}</span>
    })}
   </div>
   <div className="customer-calendar-legend"><span><i className="availability-dot"/> Disponível</span><span><i className="unavailable-dot"/> Indisponível</span></div>
  </div>:<p className="muted text-sm">Nenhuma data disponível nos próximos 60 dias para esta seleção.</p>}
 </div>
}
