import "server-only"
import { serviceDB } from "./db"
import { z } from "zod"
const schema=z.object({access:z.object({allowed:z.boolean(),showBanner:z.boolean().optional(),message:z.string().nullable()}),
 subscription:z.object({status:z.string(),monthlyAmountCents:z.number(),billingDay:z.number(),freeUntil:z.string().nullable().optional(),trialEndsAt:z.string().nullable().optional(),regularMonthlyAmountCents:z.number().optional()}),
 charges:z.array(z.object({id:z.string(),status:z.string(),amount_cents:z.number(),due_date:z.string(),checkout_url:z.string().nullable(),pix_copy_paste:z.string().nullable()}))})
type Billing=z.infer<typeof schema>
const cache=new Map<string,{data:Billing,expires:number}>()
const pending=new Map<string,Promise<Billing|null>>()
export async function billing(shop:string):Promise<Billing|null>{
 const prior=cache.get(shop)
 if(prior && prior.expires>Date.now())return prior.data
 const existing=pending.get(shop)
 if(existing)return existing
 const request=(async()=>{
  try{
   const admin=serviceDB()
   const {data:connection,error}=await admin.rpc("barber_connection",{p_shop:shop})
   if(error||!connection)return null
   const url=new URL("/api/v1/subscription",process.env.PLATFORM_API_URL)
   if(url.protocol!=="https:" && url.hostname!=="localhost" && url.hostname!=="127.0.0.1")return null
   const headers:Record<string,string>={"X-Installation-Id":connection.installation,Authorization:"Bearer "+connection.secret}
   if(connection.claimed)headers["X-Barber-Owner-Activated"]="1"
   const response=await fetch(url,{headers,cache:"no-store",signal:AbortSignal.timeout(5000)})
   if(!response.ok){await admin.rpc("barber_sync",{p_shop:shop,p_allowed:false});return null}
   const data=schema.parse(await response.json())
   const synced=await admin.rpc("barber_sync",{p_shop:shop,p_allowed:data.access.allowed})
   if(synced.error)return null
   if(cache.size>=256)cache.delete(cache.keys().next().value!)
  const trialEnd=data.subscription.monthlyAmountCents===0?data.subscription.freeUntil:null
  const exactEnd=data.subscription.trialEndsAt
  const trialExpires=exactEnd?Date.parse(exactEnd):trialEnd?Date.parse(trialEnd+"T00:00:00-03:00")+86_400_000:Infinity
  cache.set(shop,{data,expires:Math.min(Date.now()+60_000,trialExpires)})
   return data
  }catch{return null}
 })()
 pending.set(shop,request)
 try{return await request}finally{pending.delete(shop)}
}
export { brl } from "./format"
