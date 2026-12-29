import { timingSafeEqual } from "node:crypto"
import { configured,serviceDB } from "@/lib/db"

export const maxDuration=60
export const dynamic="force-dynamic"
const dateTime=new Intl.DateTimeFormat("pt-BR",{
 timeZone:"America/Fortaleza",dateStyle:"full",timeStyle:"short",
})
type Reminder={id:string;starts_at:string;email:string;shop_name:string;slug:string;address:string|null}

export async function GET(request:Request){
 const secret=process.env.CRON_SECRET
 const supplied=Buffer.from(request.headers.get("authorization")??"")
 const expected=Buffer.from("Bearer "+secret)
 if(!secret||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){
  return new Response(null,{status:401})
 }
 const apiKey=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL
 const origin=process.env.NEXT_PUBLIC_APP_URL
 if(!configured()||!apiKey||!from||!origin)return new Response(null,{status:503})
 const client=serviceDB()
 const {data,error}=await client.rpc("barber_due_appointment_reminders")
 if(error)return new Response(null,{status:503})
 const reminders=(data??[]) as Reminder[]
 let sent=0,failed=0
 for(let index=0;index<reminders.length;index+=10){
  await Promise.all(reminders.slice(index,index+10).map(async reminder=>{
   try{
    const start=new Date(reminder.starts_at)
    const link=new URL("/"+encodeURIComponent(reminder.slug),origin)
    link.hash="minha-conta"
    const text=[
     `Você tem um horário com ${reminder.shop_name} em ${dateTime.format(start)}.`,
     reminder.address?`Endereço: ${reminder.address}`:"",
     `Veja sua reserva em ${link.href}`,
    ].filter(Boolean).join("\n\n")
    const response=await fetch("https://api.resend.com/emails",{
     method:"POST",signal:AbortSignal.timeout(4000),
     headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",
      "idempotency-key":`barber-reminder/${reminder.id}/${start.toISOString()}`},
     body:JSON.stringify({from,to:[reminder.email],subject:"BarberApp | Lembrete de agendamento",text}),
    })
    if(!response.ok)throw Error("Envio não aceito")
    const marked=await client.rpc("barber_mark_appointment_reminded",{p_id:reminder.id,p_starts_at:reminder.starts_at})
    if(marked.error)throw Error("Envio não registrado")
    sent++
   }catch{failed++}
  }))
 }
 return Response.json({sent,failed},{status:failed?503:200})
}
