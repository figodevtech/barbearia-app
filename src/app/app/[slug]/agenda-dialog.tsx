"use client"
import { useEffect,useId,useRef,type ReactNode } from "react"
import { X } from "lucide-react"

export function AgendaDialog({title,children,onClose}:{title:string,children:ReactNode,onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null)
 const titleId=useId()
 useEffect(()=>{
  const dialog=ref.current
  if(!dialog)return
  if(!dialog.open)dialog.showModal()
  const previousOverflow=document.body.style.overflow
  document.body.style.overflow="hidden"
  return ()=>{
   if(dialog.open)dialog.close()
   document.body.style.overflow=previousOverflow
  }
 },[])
 return <dialog ref={ref} className="app-dialog agenda-dialog" aria-labelledby={titleId}
  onCancel={event=>{event.preventDefault();onClose()}}
  onClick={event=>{
   if(event.target!==event.currentTarget)return
   const rect=event.currentTarget.getBoundingClientRect()
   if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)onClose()
  }}>
  <div className="dialog-title"><h2 id={titleId}>{title}</h2><button type="button" className="secondary icon-button" aria-label="Fechar" onClick={onClose}><X size={20}/></button></div>
  <div className="agenda-dialog-content">{children}</div>
 </dialog>
}
