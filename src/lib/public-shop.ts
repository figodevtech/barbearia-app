import { cache } from "react"
import { notFound } from "next/navigation"
import { configured,db,serviceDB } from "@/lib/db"
import { billing } from "@/lib/billing"
export const publicShopAccess=cache(async(slug:string)=>{
 if(!configured())notFound()
 const {data:id}=await serviceDB().rpc("barber_public_shop_id",{p_slug:slug})
 if(!id||!(await billing(id))?.access.allowed)notFound()
 return db()
})
export const publicShop=cache(async(slug:string)=>{
 const client=await publicShopAccess(slug)
 const {data:shop}=await client.rpc("barber_public_menu",{p_slug:slug})
 if(!shop)notFound()
 return {client,shop}
})
