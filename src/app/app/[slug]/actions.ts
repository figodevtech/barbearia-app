"use server"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { workspace } from "@/lib/session"
import { db } from "@/lib/db"
import { iso, toDate } from "@/lib/calendar-dates"
const money=z.coerce.number().finite().nonnegative().max(100000)
const uuid=z.string().uuid()
export async function mutate(slug:string,form:FormData){
 const {client,shop,plan,role}=await workspace(slug)
 const tab=String(form.get("tab")??"agenda")
 const path="/app/"+shop.slug
 if(!plan?.access.allowed)redirect(path+"?tab=plano")
 if(role==="barber"&&!["attendance","status","addBlock","removeBlock"].includes(tab))redirect(path+"?tab=agenda&result=error")
 const value=Object.fromEntries(form)
 const sid=shop.id
 let month=typeof value.month==="string"&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(value.month)?value.month:""
 let appointmentDay=""
 let error=false
 let duplicate=false
 let conflict=false
 let repeat=""
 try{
 const recordId=typeof value.id==="string" && value.id ? uuid.parse(value.id) : null
 switch(tab){
 case "servicos":{
 const data=z.object({name:z.string().trim().min(2).max(100),duration:z.coerce.number().int().min(5).max(240),price:money}).parse(value)
 const row={name:data.name,duration_minutes:data.duration,price_cents:Math.round(data.price*100),active:value.inactive!=="on"}
 const result=recordId?await client.from("barber_services").update(row).eq("shop_id",sid).eq("id",recordId).select("id").single():await client.from("barber_services").insert({shop_id:sid,...row})
 error=!!result.error;break}
 case "equipe":{
 const data=z.object({name:z.string().trim().min(2).max(100),commission:z.coerce.number().min(0).max(100),salary:money}).parse(value)
 const result=await client.rpc("barber_save_staff",{p_shop:sid,p_staff:recordId,p_name:data.name,p_commission:data.commission,p_salary:Math.round(data.salary*100),p_active:value.inactive!=="on"})
 error=!!result.error;break}
 case "clientes":{
 const data=z.object({name:z.string().trim().min(2).max(100),phone:z.string().max(30),email:z.union([z.string().email(),z.literal("")])}).parse(value)
 const result=recordId?await client.from("barber_customers").update(data).eq("shop_id",sid).eq("id",recordId).select("id").single():await client.from("barber_customers").insert({shop_id:sid,...data})
 duplicate=result.error?.code==="23505";error=!!result.error;break}
 case "agenda":{
 const data=z.object({staff:uuid,start:z.string().datetime({offset:true})}).parse(value)
 const services=z.array(uuid).min(1).parse(form.getAll("services"))
 appointmentDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza"}).format(new Date(data.start))
 month=appointmentDay.slice(0,7)
 const args={p_shop:sid,p_services:services,p_staff:data.staff,p_start:data.start}
 const result=value.newCustomer==="on"?await client.rpc("barber_book_new_customer_services",{...args,p_name:z.string().trim().min(2).max(100).parse(value.customerName),p_phone:z.string().max(30).parse(value.customerPhone),p_email:z.union([z.string().email(),z.literal("")]).parse(value.customerEmail)}):await client.rpc("barber_book_services",{...args,p_customer:uuid.parse(value.customer)})
 duplicate=value.newCustomer==="on"&&result.error?.code==="23505";error=!!result.error;break}
 case "attendance":{
 const data=z.object({staff:uuid,start:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),payment:z.enum(["PIX","CASH","CREDIT","DEBIT","OTHER","PACKAGE"])}).parse(value)
 const services=z.array(uuid).min(1).parse(form.getAll("services"))
 const start=new Date(data.start+":00-03:00").toISOString()
 appointmentDay=data.start.slice(0,10)
 month=appointmentDay.slice(0,7)
 const newCustomer=value.newCustomer==="on"
 const result=await client.rpc("barber_record_completed",{p_shop:sid,p_staff:data.staff,p_services:services,p_start:start,p_payment:data.payment,
 p_customer:newCustomer?null:uuid.parse(value.customer),p_name:newCustomer?z.string().trim().min(2).max(100).parse(value.customerName):null,p_phone:newCustomer?z.string().max(30).parse(value.customerPhone):null,p_email:newCustomer?z.union([z.string().email(),z.literal("")]).parse(value.customerEmail):null})
 duplicate=newCustomer&&result.error?.code==="23505";error=!!result.error;break}
 case "reschedule":{
 const dateTime=z.string().datetime({offset:true})
 const data=z.object({id:uuid,staff:uuid,start:dateTime,expectedStart:dateTime,expectedStaff:uuid}).parse(value)
 const result=await client.rpc("barber_reschedule",{p_shop:sid,p_appointment:data.id,p_staff:data.staff,p_start:data.start,p_expected_start:data.expectedStart,p_expected_staff:data.expectedStaff})
 conflict=result.error?.code==="23P01";error=!!result.error
 if(!error)appointmentDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza"}).format(new Date(data.start))
 break}
 case "addBlock":{
 const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
 const data=z.object({staff:uuid,blockDay:z.string().date(),reason:z.string().trim().max(120)}).parse(value)
 const allDay=value.allDay==="on"
 const start=allDay?"00:00":time.parse(value.from)
 const end=allDay?"00:00":time.parse(value.to)
 const endDay=allDay?iso(new Date(toDate(data.blockDay).getTime()+86_400_000)):data.blockDay
 const result=await client.rpc("barber_add_schedule_block",{p_shop:sid,p_staff:data.staff,p_start:`${data.blockDay}T${start}:00-03:00`,p_end:`${endDay}T${end}:00-03:00`,p_reason:data.reason})
 conflict=result.error?.code==="23P01";error=!!result.error
 if(!error)appointmentDay=data.blockDay
 break}
 case "removeBlock":{
 const result=await client.rpc("barber_remove_schedule_block",{p_shop:sid,p_block:uuid.parse(value.id)})
 error=!!result.error;break}
 case "member":{
 const v=z.object({email:z.string().email(),role:z.enum(["manager","barber","reception"])}).parse(value)
 const staff=v.role==="barber"?uuid.parse(value.staff):null
 const result=await client.rpc("barber_save_team_access",{p_shop:sid,p_email:v.email,p_role:v.role,p_staff:staff})
 error=!!result.error;break}
 case "revoke":{const v=uuid.parse(value.userId);const result=await client.rpc("barber_revoke_member",{p_shop:sid,p_user:v});error=!!result.error;break}
 case "linkStaff":{
 const result=await client.rpc("barber_link_staff_member",{p_shop:sid,p_user:uuid.parse(value.userId),p_staff:value.staff?uuid.parse(value.staff):null})
 error=!!result.error;break}
 case "status":{
 const data=z.object({id:uuid,status:z.enum(["completed","cancelled","no_show"]),payment:z.enum(["PIX","CASH","CREDIT","DEBIT","OTHER","PACKAGE",""])}).parse(value)
 if(data.status==="completed"&&!data.payment)throw Error("payment")
 const result=await client.rpc("barber_set_appointment_status",{p_shop:sid,p_appointment:data.id,p_status:data.status,p_payment:data.status==="completed"?data.payment:null})
 if(!result.error&&data.status==="completed"&&value.nextAppointment==="on")repeat=data.id
 error=!!result.error;break}
 case "financeiro":{
 const data=z.object({
  description:z.string().trim().min(2).max(120),amount:money.min(.01),date:z.string().date(),
  entryType:z.enum(["expense","income"]),category:z.string().trim().min(2).max(80),
  payment:z.enum(["","PIX","CASH","CREDIT","DEBIT","TRANSFER","OTHER"])
 }).parse({...value,category:value.category==="custom"?value.customCategory:typeof value.category==="string"&&value.category.startsWith("existing:")?value.category.slice(9):undefined})
 month=data.date.slice(0,7)
 const row={description:data.description,amount_cents:Math.round(data.amount*100),expense_date:data.date,category:data.category,payment_method:data.payment||null}
 const result=recordId
  ?await client.from("barber_expenses").update(row).eq("shop_id",sid).eq("id",recordId).eq("entry_type",data.entryType).select("id").single()
  :await client.from("barber_expenses").insert({...row,shop_id:sid,entry_type:data.entryType})
 error=!!result.error;break}
 case "fidelidade":{
 const v=z.object({goal:z.coerce.number().int().min(2).max(50),reward:z.string().trim().min(2).max(150)}).parse(value)
 const result=await client.from("barbershops").update({loyalty_enabled:value.enabled==="on",loyalty_goal:v.goal,loyalty_reward:v.reward}).eq("id",sid).select("id").single()
 error=!!result.error;break}
 case "redeem":{
 const result=await client.rpc("barber_redeem_loyalty",{p_shop:sid,p_customer:uuid.parse(value.customer)})
 error=!!result.error;break}
 case "pacotes":{
 const v=z.object({name:z.string().trim().min(2).max(100),price:money,credits:z.coerce.number().int().min(1).max(100)}).parse(value)
 const services=z.array(uuid).min(1).parse(form.getAll("services"))
 const result=await client.rpc("barber_save_package",{p_shop:sid,p_id:recordId,p_name:v.name,p_price:Math.round(v.price*100),p_credits:v.credits,p_services:services,p_active:recordId?null:true})
 error=!!result.error;break}
 case "setPackageActive":{
 const active=z.enum(["true","false"]).parse(value.active)==="true"
 const result=await client.rpc("barber_set_package_active",{p_shop:sid,p_plan:uuid.parse(value.id),p_active:active})
 error=!!result.error;break}
 case "sellPackage":{
 const v=z.object({plan:uuid,customer:uuid,payment:z.enum(["PIX","CASH","CREDIT","DEBIT","OTHER"])}).parse(value)
 const result=await client.rpc("barber_sell_package",{p_shop:sid,p_plan:v.plan,p_customer:v.customer,p_payment:v.payment})
 error=!!result.error;break}
 case "confirmSubscription":{
 const data=z.object({subscription:uuid,payment:z.enum(["PIX","CASH","CREDIT","DEBIT","OTHER"])}).parse(value)
 const result=await client.rpc("barber_confirm_package_subscription",{p_shop:sid,p_subscription:data.subscription,p_payment:data.payment})
 error=!!result.error;break}
 case "cancelPackageSubscription":{
 const result=await client.rpc("barber_cancel_package_subscription",{p_shop:sid,p_subscription:uuid.parse(value.subscription)})
 error=!!result.error;break}
 case "configuracoes":{
 const data=z.object({name:z.string().min(2).max(120),phone:z.string().max(30),address:z.string().max(300)}).parse(value)
 const brand_color=z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(value.brand_color)
 const file=form.get("logo")
 let logo_data:string|null|undefined
 if(value.removeLogo==="on")logo_data=null
 if(file instanceof File&&file.size){
  if(file.size>250000||!["image/png","image/jpeg","image/webp"].includes(file.type))throw Error("logo")
  const bytes=Buffer.from(await file.arrayBuffer())
  const detected=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"image/jpeg":bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"?"image/webp":null
  if(detected!==file.type)throw Error("logo")
  logo_data="data:"+detected+";base64,"+bytes.toString("base64")
 }
 const result=await client.from("barbershops").update({...data,brand_color,...(logo_data!==undefined?{logo_data}:{}),online_booking_enabled:value.booking==="on"}).eq("id",sid).select("id").single()
 error=!!result.error;break}
 case "horarios":{
 const time=z.string().regex(/^\d{2}:\d{2}$/)
 const hours=Array.from({length:7},(_,day)=>({weekday:day,enabled:value["enabled"+day]==="on",opens_at:time.parse(value["open"+day]),closes_at:time.parse(value["close"+day]),break_start:value["breakStart"+day]?time.parse(value["breakStart"+day]):null,break_end:value["breakEnd"+day]?time.parse(value["breakEnd"+day]):null}))
 const result=await client.rpc("barber_save_hours",{p_shop:sid,p_hours:hours,p_holidays:value.holidays==="on"});error=!!result.error;break}
 case "specialDay":{
 const v=z.object({day:z.string().date(),open:z.string().regex(/^\d{2}:\d{2}$/),close:z.string().regex(/^\d{2}:\d{2}$/),description:z.string().max(150)}).parse(value)
 const result=await client.rpc("barber_save_special_day",{p_shop:sid,p_day:v.day,p_enabled:value.enabled==="on",p_opens:v.open,p_closes:v.close,p_description:v.description});error=!!result.error;break}
 case "removeSpecialDay":{
 const result=await client.rpc("barber_remove_special_day",{p_shop:sid,p_day:z.string().date().parse(value.day)});error=!!result.error;break}
 case "staffHours":{
 const time=z.string().regex(/^\d{2}:\d{2}$/)
 const staff=uuid.parse(value.staff)
 const hours=Array.from({length:7},(_,day)=>day).filter(day=>value["override"+day]==="on").map(day=>({weekday:day,enabled:value["enabled"+day]==="on",opens_at:time.parse(value["open"+day]),closes_at:time.parse(value["close"+day]),break_start:value["breakStart"+day]?time.parse(value["breakStart"+day]):null,break_end:value["breakEnd"+day]?time.parse(value["breakEnd"+day]):null}))
 const result=await client.rpc("barber_save_staff_hours",{p_shop:sid,p_staff:staff,p_hours:hours});error=!!result.error;break}
 case "payrollPayment":{
 const v=z.object({staff:uuid,reference:z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),paid:z.string().date(),kind:z.enum(["salary","commission"]),amount:money.gt(0)}).parse(value)
 month=v.reference
 const result=await client.rpc("barber_record_payroll_payment",{p_shop:sid,p_staff:v.staff,p_month:v.reference+"-01",p_paid:v.paid,p_kind:v.kind,p_amount:Math.round(v.amount*100)});error=!!result.error;break}
 default:error=true
 }
 }catch{error=true}
 revalidatePath(path)
 const calendarContext=new URLSearchParams()
 if(appointmentDay)month=appointmentDay.slice(0,7)
 if(month)calendarContext.set("month",month)
 if(appointmentDay)calendarContext.set("day",appointmentDay)
 else if(typeof value.day==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(value.day))calendarContext.set("day",value.day)
 if(typeof value.view==="string"&&["month","week","day","list"].includes(value.view))calendarContext.set("view",value.view)
 if(tab==="clientes"){
  if(typeof value.busca==="string"&&value.busca.trim())calendarContext.set("busca",value.busca.trim().slice(0,100))
  if(typeof value.pagina==="string"&&/^\d{1,6}$/.test(value.pagina)&&Number(value.pagina)>1)calendarContext.set("pagina",value.pagina)
 }
 if(["sellPackage","confirmSubscription","cancelPackageSubscription"].includes(tab))calendarContext.set("secao","contratos")
 if(repeat)calendarContext.set("repeat",repeat)
 if(tab==="financeiro"||tab==="payrollPayment")calendarContext.set("secao",tab==="payrollPayment"?"folha":"extrato")
 redirect(path+"?tab="+(["status","attendance","reschedule","addBlock","removeBlock"].includes(tab)?"agenda":["member","revoke","staffHours","linkStaff"].includes(tab)?"equipe":tab==="redeem"?"fidelidade":["setPackageActive","sellPackage","confirmSubscription","cancelPackageSubscription"].includes(tab)?"pacotes":tab==="payrollPayment"?"financeiro":["horarios","specialDay","removeSpecialDay"].includes(tab)?"configuracoes":tab)+"&result="+(duplicate?"duplicate":conflict?(tab==="addBlock"?"blockConflict":"conflict"):error?"error":"ok")+(calendarContext.size?"&"+calendarContext.toString():""))
}
export async function rescheduleSlots(slug:string,appointment:string,staff:string,day:string){
 const {client,shop,role,plan}=await workspace(slug)
 if(!plan?.access.allowed||!["owner","manager","reception"].includes(role))return []
 const valid=z.object({appointment:uuid,staff:uuid,day:z.string().date()}).safeParse({appointment,staff,day})
 if(!valid.success)return []
 const {data,error}=await client.rpc("barber_reschedule_slots",{p_shop:shop.id,p_appointment:appointment,p_staff:staff,p_day:day})
 if(error)throw Error("Não foi possível consultar os horários.")
 return (data??[]) as string[]
}
export async function availableSlots(slug:string,services:string[],staff:string,day:string){
 const {client,shop,role,plan}=await workspace(slug)
 if(!plan?.access.allowed||!["owner","manager","reception"].includes(role))return []
 const v=z.object({services:z.array(uuid).min(1),staff:uuid,day:z.string().date()}).safeParse({services,staff,day})
 if(!v.success)return []
 const {data,error}=await client.rpc("barber_multi_staff_slots",{p_shop:shop.id,p_services:v.data.services,p_staff:v.data.staff,p_day:v.data.day})
 return error?[]:data as string[]
}
export async function logout(){
 await (await db()).auth.signOut()
 redirect("/login")
}

