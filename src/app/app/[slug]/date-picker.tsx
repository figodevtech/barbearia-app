"use client"
import { useId,useLayoutEffect,useRef,useState } from "react"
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
 const panel=useRef<HTMLDivElement>(null)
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
 useLayoutEffect(()=>{
  const anchor=trigger.current
  const popup=panel.current
  if(!open||!anchor||!popup)return
  popup.showPopover()
  const place=()=>{
   const gap=6,edge=8
   const viewport=document.documentElement
   const bounds=anchor.getBoundingClientRect()
   const width=Math.min(monthMode?240:310,viewport.clientWidth-2*edge)
   popup.style.width=`${width}px`
   const above=bounds.top-gap-edge
   const below=viewport.clientHeight-bounds.bottom-gap-edge
   const desiredHeight=popup.scrollHeight+2
   const opensUp=below<desiredHeight&&above>below
   const height=Math.min(desiredHeight,Math.max(0,opensUp?above:below))
   popup.style.maxHeight=`${height}px`
   popup.style.left=`${Math.max(edge,Math.min(bounds.left,viewport.clientWidth-width-edge))}px`
   popup.style.top=`${opensUp?bounds.top-gap-height:bounds.bottom+gap}px`
  }
  place()
  const resize=new ResizeObserver(place)
  resize.observe(anchor)
  resize.observe(popup)
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false)}
  document.addEventListener("pointerdown",closeOutside)
  window.addEventListener("resize",place)
  window.addEventListener("scroll",place,true)
  return()=>{
   resize.disconnect()
   popup.hidePopover()
   document.removeEventListener("pointerdown",closeOutside)
   window.removeEventListener("resize",place)
   window.removeEventListener("scroll",place,true)
  }
 },[open,monthMode])
 return <div ref={root} className="date-picker grid gap-1.5" onKeyDown={event=>{if(open&&event.key==="Escape"){event.preventDefault();event.stopPropagation();close()}}}>
  <span className="text-xs font-semibold">{label}</span>
  {name&&<input type="hidden" name={name} value={value}/>}
  <button ref={trigger} type="button" className="date-picker-trigger" aria-label={label+": "+displayValue} aria-controls={open?panelId:undefined} aria-expanded={open} onClick={()=>{if(!open)setMonth((value||today).slice(0,7));setOpen(!open)}}><CalendarDays size={17}/><span>{displayValue}</span><ChevronDown size={16}/></button>
  {open&&<div ref={panel} id={panelId} popover="manual" className="date-picker-panel">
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
