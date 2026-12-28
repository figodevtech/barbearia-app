"use client"

import Link from "next/link"
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Users } from "lucide-react"
import { useState } from "react"
import { AgendaDialog } from "./agenda-dialog"

export type DirectoryCustomer = {id:string;name:string;phone:string|null;email:string|null}

export function CustomerDirectory({ customers, search, page, pageSize, total, error, operate, action }: {
 customers:DirectoryCustomer[];search:string;page:number;pageSize:number;total:number;error:boolean;operate:boolean;action:(form:FormData)=>Promise<void>
}) {
 const [editing,setEditing]=useState<DirectoryCustomer|"new"|null>(null)
 const customer=editing&&editing!=="new"?editing:null
 const link=(next:number)=>{
  const params=new URLSearchParams({tab:"clientes"})
  if(search)params.set("busca",search)
  if(next>1)params.set("pagina",String(next))
  return `?${params}`
 }
 const first=(page-1)*pageSize+1

 return <section className="panel customer-directory" aria-label="Cadastro de clientes">
  <div className="customer-directory-toolbar">
   <form className="customer-directory-search" method="get" role="search">
    <input type="hidden" name="tab" value="clientes"/>
    <label><span className="sr-only">Buscar clientes</span><Search size={17} aria-hidden="true"/>
     <input type="search" name="busca" defaultValue={search} maxLength={100} placeholder="Buscar por nome, telefone ou e-mail"/>
    </label>
    <button className="secondary" type="submit">Buscar</button>
    {search&&<Link className="button secondary" href="?tab=clientes">Limpar</Link>}
   </form>
   {operate&&<button type="button" onClick={()=>setEditing("new")}><Plus size={18}/> Novo cliente</button>}
  </div>
  <div className="customer-directory-table">
   <table><thead><tr><th scope="col">Cliente</th><th scope="col">Telefone</th><th scope="col">E-mail</th>{operate&&<th scope="col" className="text-right">Ações</th>}</tr></thead>
    <tbody>{customers.map(row=><tr key={row.id}>
     <td><span className="customer-directory-name"><span className="customer-directory-initial" aria-hidden="true">{row.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join("").toLocaleUpperCase("pt-BR")}</span>{row.name}</span></td>
     <td>{row.phone||<span className="muted">—</span>}</td>
     <td className="break-all">{row.email||<span className="muted">—</span>}</td>
     {operate&&<td className="text-right"><button type="button" className="secondary icon-button" aria-label={`Editar ${row.name}`} onClick={()=>setEditing(row)}><Pencil size={15}/></button></td>}
    </tr>)}</tbody>
   </table>
  </div>
  {!customers.length&&<div className="customer-directory-empty" role="status"><Users size={24}/><p>{error?"Não foi possível carregar os clientes.":search?"Nenhum cliente encontrado para essa busca.":page>1?"Nenhum cliente nesta página.":"Nenhum cliente cadastrado."}</p></div>}
  {(customers.length>0||page>1)&&<footer className="customer-directory-footer">
   <p className="muted text-sm">{customers.length?`${first}–${first+customers.length-1} de ${total} clientes`:"Nenhum resultado nesta página"}</p>
   <nav className="flex items-center gap-2" aria-label="Páginas de clientes">
    {page>1&&<Link className="button secondary icon-button" href={link(page-1)} aria-label="Página anterior"><ChevronLeft size={17}/></Link>}
    <span className="text-sm">Página {page}</span>
    {page*pageSize<total&&<Link className="button secondary icon-button" href={link(page+1)} aria-label="Próxima página"><ChevronRight size={17}/></Link>}
   </nav>
  </footer>}
  {editing&&<AgendaDialog title={customer?"Editar cliente":"Novo cliente"} onClose={()=>setEditing(null)}>
   <form action={action} onSubmit={()=>setEditing(null)} className="grid gap-4">
    <input type="hidden" name="tab" value="clientes"/><input type="hidden" name="busca" value={search}/><input type="hidden" name="pagina" value={page}/>
    {customer&&<input type="hidden" name="id" value={customer.id}/>}
    <label>Nome completo<input name="name" defaultValue={customer?.name} required minLength={2} maxLength={100} autoComplete="name"/></label>
    <label>Telefone / WhatsApp<input name="phone" type="tel" defaultValue={customer?.phone??""} maxLength={30} autoComplete="tel"/></label>
    <label>E-mail<input name="email" type="email" defaultValue={customer?.email??""} maxLength={254} autoComplete="email"/></label>
    {!customer&&<p className="muted text-sm">Para agendar online, o cliente cria a conta na página pública com o mesmo e-mail cadastrado aqui.</p>}
    <div className="flex justify-end gap-2"><button type="button" className="secondary" onClick={()=>setEditing(null)}>Fechar</button><button>Salvar cliente</button></div>
   </form>
  </AgendaDialog>}
 </section>
}
