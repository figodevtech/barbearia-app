import { brl } from "@/lib/format"
type Subscription={id:string,customer_id:string,name:string,price_cents:number,credits:number,status:string,expires_at:string|null,used:number|null}
const labels:Record<string,string>={pending:"Aguardando pagamento",active:"Ativo",expired:"Vencido",cancelled:"Cancelado"}
export function PackageSubscriptions({subscriptions,customers,action}:{subscriptions:Subscription[],customers:{id:string,name:string}[],action:(form:FormData)=>Promise<void>}){
 return <section className="panel grid gap-4">
  <div><h2 className="text-xl font-bold">Assinaturas dos clientes</h2><p className="muted text-sm">Confirme o pagamento recebido na barbearia para liberar os créditos do mês.</p></div>
  {!subscriptions.length?<p className="empty-state">Nenhuma solicitação de assinatura.</p>:<div className="overflow-auto"><table><thead><tr><th>Cliente / plano</th><th>Mensalidade</th><th>Situação</th><th>Créditos</th><th>Vencimento</th><th>Ações</th></tr></thead><tbody>{subscriptions.map(s=><tr key={s.id}>
   <td><strong>{customers.find(c=>c.id===s.customer_id)?.name??"Cliente"}</strong><p className="muted text-sm">{s.name}</p></td>
   <td>{brl(s.price_cents)}</td><td><span className="package-status" data-status={s.status}>{labels[s.status]??s.status}</span></td><td>{s.used!==null?s.used+" / "+s.credits:"—"}</td><td>{s.expires_at?new Date(s.expires_at).toLocaleDateString("pt-BR",{timeZone:"America/Fortaleza"}):"—"}</td>
   <td><div className="grid gap-2">{s.status==="pending"&&<form action={action} className="flex flex-wrap gap-2"><input type="hidden" name="tab" value="confirmSubscription"/><input type="hidden" name="subscription" value={s.id}/><select aria-label="Forma de pagamento" name="payment" required><option value="PIX">Pix</option><option value="CASH">Dinheiro</option><option value="CREDIT">Crédito</option><option value="DEBIT">Débito</option><option value="OTHER">Outro</option></select><button className="button-compact">Confirmar recebimento</button></form>}
    {s.status!=="cancelled"&&<form action={action}><input type="hidden" name="tab" value="cancelPackageSubscription"/><input type="hidden" name="subscription" value={s.id}/><button className="secondary button-compact">Cancelar assinatura</button></form>}</div></td>
  </tr>)}</tbody></table></div>}
 </section>
}
