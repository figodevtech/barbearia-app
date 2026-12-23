"use client"
import { useEffect,useState,type ReactNode } from "react"
import { Menu,X,Scissors } from "lucide-react"

export function Sidebar({children,name}:{children:ReactNode,name:string}){
 const [open,setOpen]=useState(false)
 useEffect(()=>{
  if(!open)return
  const close=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(false)}
  window.addEventListener("keydown",close)
  return ()=>window.removeEventListener("keydown",close)
 },[open])
 return <>
  <div className="mobile-topbar"><button className="secondary icon-button" aria-label="Abrir menu" aria-expanded={open} aria-controls="shop-sidebar" onClick={()=>setOpen(true)}><Menu size={22}/></button><span><Scissors size={20}/>{name}</span></div>
  {open&&<button className="sidebar-overlay" aria-label="Fechar menu" onClick={()=>setOpen(false)}/>}
  <aside id="shop-sidebar" className={"sidebar "+(open?"is-open":"")} onClick={event=>{if((event.target as HTMLElement).closest("a"))setOpen(false)}}>
   <button className="mobile-close secondary icon-button" aria-label="Fechar menu" onClick={()=>setOpen(false)}><X size={20}/></button>{children}
  </aside>
 </>
}
