"use client"

import { useState } from "react"
import { Clock, KeyRound, Pencil, Plus, Search, ShieldCheck, Users } from "lucide-react"
import { brl } from "@/lib/format"
import { AgendaDialog } from "./agenda-dialog"
import { StaffHours, type Weekly } from "./staff-hours"

type Professional={id:string;name:string;active:boolean;commission_percent:number;salary?:number;hours:Weekly[]}
type Member={id:string;email:string;role:string;active:boolean}
type StaffLink={user_id:string;staff_id:string}
type Modal={type:"professional";person?:Professional}|{type:"hours";person:Professional}|{type:"access";member?:Member}|{type:"ownerLink";member:Member}|{type:"revoke";member:Member}
const roles:Record<string,string>={owner:"Proprietário",manager:"Gerente",reception:"Recepção",barber:"Barbeiro"}
const assignableRoles={
 barber:"Vê a própria agenda e registra os próprios atendimentos.",
 reception:"Organiza a agenda da equipe, atende clientes e opera pacotes.",
 manager:"Gerencia equipe, configurações, agenda e financeiro. A administração dos acessos fica com o proprietário.",
}
type AssignableRole=keyof typeof assignableRoles

export function TeamDirectory({staff,members,links,businessHours,owner,manage,action}:{
 staff:Professional[];members:Member[];links:StaffLink[];businessHours:Weekly[];owner:boolean;manage:boolean;action:(form:FormData)=>Promise<void>
}){
 const [section,setSection]=useState<"professionals"|"access">("professionals")
 const [search,setSearch]=useState("")
 const [status,setStatus]=useState("all")
 const [modal,setModal]=useState<Modal|null>(null)
 const [selectedRole,setSelectedRole]=useState<AssignableRole>("barber")
 const close=()=>setModal(null)
 const active=staff.filter(person=>person.active)
 const fold=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR")
 const filtered=staff.filter(person=>(status==="all"||person.active===(status==="active"))&&fold(person.name).includes(fold(search.trim())))
 const linkedStaff=(member:Member)=>links.find(link=>link.user_id===member.id)?.staff_id
 const staffOptions=(member?:Member)=>active.filter(person=>!links.some(link=>link.staff_id===person.id&&link.user_id!==member?.id))
 function openAccess(member?:Member){
  setSelectedRole(member?.role==="manager"||member?.role==="reception"?member.role:"barber")
  setModal({type:"access",member})
 }

 return <section className="grid gap-4" aria-label="Equipe da barbearia">
  {owner&&<div className="team-sections" aria-label="Áreas da equipe">
   <button type="button" aria-pressed={section==="professionals"} onClick={()=>setSection("professionals")}><Users size={17}/> Profissionais</button>
   <button type="button" aria-pressed={section==="access"} onClick={()=>setSection("access")}><ShieldCheck size={17}/> Acessos ao painel</button>
  </div>}
  {section==="professionals"?<div className="panel customer-directory team-directory">
   <div className="customer-directory-toolbar">
    <div><h2 className="font-bold text-lg">Profissionais</h2><p className="muted text-sm">{active.length} {active.length===1?"ativo":"ativos"} · {staff.length-active.length} {staff.length-active.length===1?"inativo":"inativos"}</p></div>
    {manage&&<button type="button" onClick={()=>setModal({type:"professional"})}><Plus size={18}/> Novo profissional</button>}
   </div>
   <div className="team-filters"><label><span className="sr-only">Buscar profissional</span><Search size={17}/><input value={search} type="search" placeholder="Buscar pelo nome" onChange={e=>setSearch(e.target.value)}/></label>
    <select aria-label="Situação do profissional" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option></select>
   </div>
   <div className="customer-directory-table"><table><thead><tr><th scope="col">Profissional</th><th scope="col">Situação</th><th scope="col">Comissão</th>{manage&&<><th scope="col">Salário mensal</th><th scope="col" className="text-right">Ações</th></>}</tr></thead>
    <tbody>{filtered.map(person=><tr key={person.id}><td className="font-semibold">{person.name}</td><td><span className="team-status" data-active={person.active}>{person.active?"Ativo":"Inativo"}</span></td><td>{person.commission_percent}%</td>
     {manage&&<><td>{brl(person.salary??0)}</td><td><div className="team-row-actions"><button type="button" className="secondary button-compact" onClick={()=>setModal({type:"hours",person})}><Clock size={15}/> Horários</button><button type="button" className="secondary icon-button" aria-label={`Editar ${person.name}`} onClick={()=>setModal({type:"professional",person})}><Pencil size={15}/></button></div></td></>}
    </tr>)}</tbody></table></div>
   {!filtered.length&&<p className="customer-directory-empty" role="status">{staff.length?"Nenhum profissional encontrado com esses filtros.":"Nenhum profissional cadastrado."}</p>}
  </div>:owner&&<div className="panel customer-directory team-directory">
   <div className="customer-directory-toolbar"><div><h2 className="font-bold text-lg">Acessos ao painel</h2><p className="muted text-sm">Escolha o perfil de cada conta com e-mail confirmado.</p></div><button type="button" onClick={()=>openAccess()}><Plus size={18}/> Conceder acesso</button></div>
   <div className="customer-directory-table"><table><thead><tr><th scope="col">Conta</th><th scope="col">Função</th><th scope="col">Profissional</th><th scope="col">Situação</th><th scope="col" className="text-right">Ações</th></tr></thead><tbody>
    {members.map(member=><tr key={member.id}><td className="break-all font-medium">{member.email}</td><td>{roles[member.role]??member.role}</td><td>{staff.find(person=>person.id===linkedStaff(member))?.name??"—"}</td><td><span className="team-status" data-active={member.active}>{member.active?"Ativo":"Inativo"}</span></td><td><div className="team-row-actions">
     {member.active&&member.role==="owner"&&<button type="button" className="secondary button-compact" onClick={()=>setModal({type:"ownerLink",member})}>Vincular profissional</button>}
     {member.role!=="owner"&&<button type="button" className="secondary button-compact" onClick={()=>openAccess(member)}>{member.active?"Editar acesso":"Reativar acesso"}</button>}
     {member.active&&member.role!=="owner"&&<button type="button" className="secondary button-compact" onClick={()=>setModal({type:"revoke",member})}>Revogar</button>}
    </div></td></tr>)}
   </tbody></table></div>
   {!members.length&&<p className="customer-directory-empty" role="status">Nenhuma conta vinculada ao painel.</p>}
  </div>}

  {modal?.type==="professional"&&manage&&<AgendaDialog title={modal.person?"Editar profissional":"Novo profissional"} onClose={close}>
   <form action={action} onSubmit={close} className="grid gap-4">
    <input type="hidden" name="tab" value="equipe"/>{modal.person&&<input type="hidden" name="id" value={modal.person.id}/>}
    <label>Nome do profissional<input name="name" defaultValue={modal.person?.name} required minLength={2} maxLength={100}/></label>
    <div className="grid gap-3 sm:grid-cols-2"><label>Comissão (%)<input name="commission" type="number" min="0" max="100" step=".01" defaultValue={modal.person?.commission_percent??0} required/></label><label>Salário mensal (R$)<input name="salary" type="number" min="0" max="100000" step=".01" defaultValue={(modal.person?.salary??0)/100} required/></label></div>
    {modal.person&&<label className="toggle-row"><input type="checkbox" name="inactive" defaultChecked={!modal.person.active}/> Profissional inativo</label>}
    <button>Salvar profissional</button>
   </form>
  </AgendaDialog>}
  {modal?.type==="hours"&&manage&&<AgendaDialog title={`Horários · ${modal.person.name}`} onClose={close}><StaffHours staffId={modal.person.id} name={modal.person.name} hours={modal.person.hours} businessHours={businessHours} action={action} embedded onSubmit={close}/></AgendaDialog>}
  {modal?.type==="ownerLink"&&owner&&<AgendaDialog title="Vincular profissional" onClose={close}>
   <form action={action} onSubmit={close} className="grid gap-4">
    <input type="hidden" name="tab" value="linkStaff"/><input type="hidden" name="userId" value={modal.member.id}/>
    <p className="break-all">{modal.member.email}</p>
    <label>Profissional<select name="staff" defaultValue={linkedStaff(modal.member)??""}><option value="">Sem profissional vinculado</option>{staffOptions(modal.member).map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
    <button>Salvar vínculo</button>
   </form>
  </AgendaDialog>}
  {modal?.type==="access"&&owner&&<AgendaDialog title={modal.member?"Editar acesso":"Conceder acesso ao painel"} onClose={close}>
   <form action={action} onSubmit={close} className="grid gap-4">
    <input type="hidden" name="tab" value="member"/>
    {!modal.member&&<p className="muted text-sm">A pessoa precisa criar a conta de equipe e confirmar o e-mail.</p>}
    <label>E-mail confirmado<input type="email" name="email" required autoComplete="email" defaultValue={modal.member?.email} readOnly={!!modal.member}/></label>
    <label>Perfil de acesso<select name="role" value={selectedRole} onChange={event=>setSelectedRole(event.target.value as AssignableRole)}>
     {Object.keys(assignableRoles).map(role=><option key={role} value={role}>{roles[role]}</option>)}
    </select><span className="muted text-xs">{assignableRoles[selectedRole]}</span></label>
    {selectedRole==="barber"&&<label>Profissional<select name="staff" required defaultValue={modal.member?linkedStaff(modal.member)??"":""}>
     <option value="">Selecione na equipe</option>{staffOptions(modal.member).map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
    </select>{!staffOptions(modal.member).length&&<span className="muted text-xs">Cadastre um profissional ativo que ainda não tenha conta vinculada.</span>}</label>}
    <button><KeyRound size={16}/> Salvar acesso</button>
   </form>
  </AgendaDialog>}
  {modal?.type==="revoke"&&owner&&<AgendaDialog title="Revogar acesso ao painel" onClose={close}>
   <p className="mb-4 break-all">A conta <strong>{modal.member.email}</strong> perderá o acesso a esta barbearia.</p>
   <form action={action} onSubmit={close} className="flex flex-wrap gap-2"><input type="hidden" name="tab" value="revoke"/><input type="hidden" name="userId" value={modal.member.id}/><button type="button" className="secondary" onClick={close}>Voltar</button><button>Confirmar revogação</button></form>
  </AgendaDialog>}
 </section>
}
