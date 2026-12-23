"use client"
import { useEffect,useId,useRef,useState } from "react"
import { CalendarDays,ChevronDown,ChevronLeft,ChevronRight } from "lucide-react"
import { addMonths,dayLabel,iso,monthDays,monthLabel,toDate } from "@/lib/calendar-dates"
export function DatePicker({value,today,onChange,min,max,label="Data"}:{value:string,today:string,onChange:(date:string)=>void,min?:string,max?:string,label?:string}){
 const root=useRef<HTMLDivElement>(null)
 const trigger=useRef<HTMLButtonElement>(null)
 const [open,setOpen]=useState(false)
 const [month,setMonth]=useState((value||today).slice(0,7))
 const panelId=useId()
 const days=monthDays(month)
 const isAllowed=(date:string)=>(!min||date>=min)&&(!max||date<=max)
 const canMove=(amount:number)=>{
  const target=addMonths(month,amount),first=target+"-01"
  const last=iso(new Date(Date.UTC(+target.slice(0,4),+target.slice(5,7),0,12)))
  return (!min||last>=min)&&(!max||first<=max)
 }
 const close=()=>{setOpen(false);trigger.current?.focus()}
 const select=(date:string)=>{if(!isAllowed(date))return;onChange(date);close()}
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false)}
  document.addEventListener("pointerdown",closeOutside)
  return()=>document.removeEventListener("pointerdown",closeOutside)
 },[open])
 return <div ref={root} className="date-picker grid gap-1.5" onKeyDown={event=>{if(open&&event.key==="Escape"){event.preventDefault();event.stopPropagation();close()}}}>
  <span className="text-xs font-semibold">{label}</span>
  <button ref={trigger} type="button" className="date-picker-trigger" aria-label={label} aria-controls={panelId} aria-expanded={open} onClick={()=>{if(!open)setMonth((value||today).slice(0,7));setOpen(!open)}}><CalendarDays size={17}/><span>{value?value.split("-").reverse().join("/"):"Escolha uma data"}</span><ChevronDown size={16}/></button>
  {open&&<div id={panelId} className="date-picker-panel">
   <div className="date-picker-header"><button type="button" className="secondary button-compact icon-button" aria-label="Mês anterior" disabled={!canMove(-1)} onClick={()=>setMonth(addMonths(month,-1))}><ChevronLeft size={17}/></button><strong>{monthLabel.format(toDate(month+"-01"))}</strong><button type="button" className="secondary button-compact icon-button" aria-label="Próximo mês" disabled={!canMove(1)} onClick={()=>setMonth(addMonths(month,1))}><ChevronRight size={17}/></button></div>
   <div className="date-picker-grid">{["D","S","T","Q","Q","S","S"].map((name,index)=><span key={index} className="date-picker-weekday">{name}</span>)}{days.map(date=><button type="button" key={date} aria-label={dayLabel.format(toDate(date))} aria-pressed={date===value} data-outside={!date.startsWith(month)} data-today={date===today} data-selected={date===value} disabled={!isAllowed(date)} onClick={()=>select(date)}>{Number(date.slice(-2))}</button>)}</div>
   <div className="date-picker-footer"><button type="button" className="secondary button-compact" disabled={!isAllowed(today)} onClick={()=>select(today)}>Hoje</button><button type="button" className="button-compact" onClick={close}>Fechar</button></div>
  </div>}
 </div>
}
