"use client"
import { useEffect,useId,useRef,useState } from "react"
import { Check,ChevronDown,Search,X } from "lucide-react"
import { brl } from "@/lib/format"

type Service={id:string,name:string,price_cents?:number,duration_minutes?:number}
export function ServiceMultiselect({services,value,onChange}:{services:Service[],value:string[],onChange:(ids:string[])=>void}){
 const [open,setOpen]=useState(false)
 const [search,setSearch]=useState("")
 const root=useRef<HTMLDivElement>(null)
 const trigger=useRef<HTMLButtonElement>(null)
 const searchInput=useRef<HTMLInputElement>(null)
 const panelId=useId()
 const selected=services.filter(service=>value.includes(service.id))
 const filtered=services.filter(service=>service.name.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu,"").includes(search.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu,"")))
 useEffect(()=>{
  if(!open)return
  searchInput.current?.focus()
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false)}
  document.addEventListener("pointerdown",closeOutside)
  return()=>document.removeEventListener("pointerdown",closeOutside)
 },[open])
 const close=()=>{setOpen(false);trigger.current?.focus()}
 const toggle=(id:string)=>onChange(value.includes(id)?value.filter(item=>item!==id):[...value,id])
 return <div ref={root} className="service-multiselect" onKeyDown={event=>{if(open&&event.key==="Escape"){event.preventDefault();event.stopPropagation();close()}}}>
  {value.map(id=><input type="hidden" name="services" value={id} key={id}/>)}
  <button ref={trigger} type="button" className="multiselect-trigger" aria-expanded={open} aria-controls={panelId} aria-label="Selecionar serviços" onClick={()=>{setOpen(!open);setSearch("")}}>
   <span>{selected.length?selected.length+" serviço"+(selected.length===1?" selecionado":"s selecionados"):"Selecione um ou mais serviços"}</span>
   <ChevronDown size={18}/>
  </button>
  {selected.length>0&&<div className="selected-service-chips">{selected.map(service=><button type="button" key={service.id} onClick={()=>toggle(service.id)} aria-label={"Remover "+service.name} className="service-chip">{service.name}<X size={13}/></button>)}</div>}
  {open&&<div id={panelId} className="multiselect-menu"><div className="multiselect-search"><Search size={16}/><input ref={searchInput} type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Buscar serviço..." aria-label="Buscar serviço"/></div>
   <div className="multiselect-options" role="group" aria-label="Serviços disponíveis">{filtered.map(service=><label key={service.id} className="multiselect-option" data-selected={value.includes(service.id)}>
    <input type="checkbox" checked={value.includes(service.id)} onChange={()=>toggle(service.id)}/><span className="multiselect-check" aria-hidden="true">{value.includes(service.id)&&<Check size={14}/>}</span><span className="multiselect-option-name"><strong>{service.name}</strong><small>{service.duration_minutes??0} min</small></span><strong className="multiselect-price">{brl(service.price_cents??0)}</strong>
   </label>)}{!filtered.length&&<p className="muted text-sm p-3">Nenhum serviço encontrado.</p>}</div>
   <div className="multiselect-footer"><button type="button" className="secondary" disabled={!value.length} onClick={()=>onChange([])}>Limpar seleção</button><button type="button" onClick={close}>Concluir</button></div>
  </div>}
 </div>
}
