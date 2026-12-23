"use client"
import {useEffect} from "react"
import {usePathname,useSearchParams} from "next/navigation"
import NProgress from "nprogress"
import "nprogress/nprogress.css"
export function Progress(){
 const path=usePathname(),query=useSearchParams().toString()
 useEffect(()=>{
 NProgress.configure({showSpinner:false});NProgress.done()
 let timer:ReturnType<typeof setTimeout>
 const click=(e:MouseEvent)=>{
 if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 const link=e.target instanceof Element?e.target.closest("a[href]"):null
 if(!(link instanceof HTMLAnchorElement)||link.origin!==location.origin||link.target&&link.target!=="_self"||link.pathname+link.search===location.pathname+location.search)return
 NProgress.start();clearTimeout(timer);timer=setTimeout(()=>NProgress.done(),10000)
 }
 document.addEventListener("click",click,true)
 return()=>{document.removeEventListener("click",click,true);clearTimeout(timer);NProgress.done()}
 },[path,query])
 return null
}
