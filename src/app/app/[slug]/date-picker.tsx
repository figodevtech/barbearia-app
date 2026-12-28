"use client"
import { useEffect,useId,useRef,useState } from "react"
import { CalendarDays,ChevronDown,ChevronLeft,ChevronRight } from "lucide-react"
import { addMonths,dayLabel,iso,monthDays,monthLabel,toDate } from "@/lib/calendar-dates"
type DatePickerProps={
 value?:string;defaultValue?:string;today:string;onChange?:(date:string)=>void
 min?:string;max?:string;label?:string;name?:string;mode?:"day"|"month"
}
const monthName=new Intl.DateTimeFormat("pt-BR",{month:"short",timeZone:"UTC"})

export function DatePicker({value:controlledValue,defaultValue="",today,onChange,min,max,label="Data",name,mode="day"}:DatePickerProps){
 const root=useRef<HTMLDivElement>(null)
 const trigger=useRef<HTMLButtonElement>(null)
 const [open,setOpen]=useState(false)
 const [localValue,setLocalValue]=useState(defaultValue)
 const value=controlledValue??localValue
 const [month,setMonth]=useState((value||today).slice(0,7))
 const panelId=useId()
 const monthMode=mode==="month"
 const year=month.slice(0,4)
 const step=monthMode?12:1
 const options=monthMode?Array.from({length:12},(_,index)=>year+"-"+String(index+1).padStart(2,"0")):monthDays(month)
 const isAllowed=(date:string)=>(!min||date>=min)&&(!max||date<=max)
 const canMove=(amount:number)=>{
  const target=addMonths(month,amount),first=target+"-01"
  if(monthMode){
   const targetYear=target.slice(0,4)
   return (!min||targetYear+"-12">=min)&&(!max||targetYear+"-01"<=max)
  }
  const last=iso(new Date(Date.UTC(+target.slice(0,4),+target.slice(5,7),0,12)))
  return (!min||last>=min)&&(!max||first<=max)
 }
 const close=()=>{setOpen(false);trigger.current?.focus()}
 const select=(date:string)=>{
  if(!isAllowed(date))return
  if(controlledValue===undefined)setLocalValue(date)
  onChange?.(date)
  close()
 }
 const current=monthMode?today.slice(0,7):today
 const displayValue=value?(monthMode?monthLabel.format(toDate(value+"-01")):value.split("-").reverse().join("/")):(monthMode?"Escolha um mês":"Escolha uma data")
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false)}
  document.addEventListener("pointerdown",closeOutside)
  return()=>document.removeEventListener("pointerdown",closeOutside)
 },[open])
 return <div ref={root} className="date-picker grid gap-1.5" onKeyDown={event=>{if(open&&event.key==="Escape"){event.preventDefault();event.stopPropagation();close()}}}>
  <span className="text-xs font-semibold">{label}</span>
  {name&&<input type="hidden" name={name} value={value}/>}
  <button ref={trigger} type="button" className="date-picker-trigger" aria-label={label+": "+displayValue} aria-controls={open?panelId:undefined} aria-expanded={open} onClick={()=>{if(!open)setMonth((value||today).slice(0,7));setOpen(!open)}}><CalendarDays size={17}/><span>{displayValue}</span><ChevronDown size={16}/></button>
  {open&&<div id={panelId} className="date-picker-panel">
   <div className="date-picker-header">
    <button type="button" className="secondary button-compact icon-button" aria-label={monthMode?"Ano anterior":"Mês anterior"} disabled={!canMove(-step)} onClick={()=>setMonth(addMonths(month,-step))}><ChevronLeft size={17}/></button>
    <strong aria-live="polite">{monthMode?year:monthLabel.format(toDate(month+"-01"))}</strong>
    <button type="button" className="secondary button-compact icon-button" aria-label={monthMode?"Próximo ano":"Próximo mês"} disabled={!canMove(step)} onClick={()=>setMonth(addMonths(month,step))}><ChevronRight size={17}/></button>
   </div>
   <div className={monthMode?"date-picker-grid date-picker-months":"date-picker-grid"}>
    {!monthMode&&["D","S","T","Q","Q","S","S"].map((name,index)=><span key={index} className="date-picker-weekday">{name}</span>)}
    {options.map(date=><button type="button" key={date} aria-label={monthMode?monthLabel.format(toDate(date+"-01")):dayLabel.format(toDate(date))} aria-pressed={date===value} data-outside={!monthMode&&!date.startsWith(month)} data-today={date===current} data-selected={date===value} disabled={!isAllowed(date)} onClick={()=>select(date)}>{monthMode?monthName.format(toDate(date+"-01")):Number(date.slice(-2))}</button>)}
   </div>
   <div className="date-picker-footer"><button type="button" className="secondary button-compact" disabled={!isAllowed(current)} onClick={()=>select(current)}>{monthMode?"Mês atual":"Hoje"}</button><button type="button" className="button-compact" onClick={close}>Fechar</button></div>
  </div>}
 </div>
}
