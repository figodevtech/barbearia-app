import { redirect, notFound } from "next/navigation"
import { cache } from "react"
import { configured,db } from "./db"
import { billing } from "./billing"
export const workspace=cache(async(slug:string)=>{
 if(!configured())redirect("/login")
 const client=await db()
 const {data:{user}}=await client.auth.getUser()
 if(!user)redirect("/login")
 const {data:shop}=await client.from("barbershops").select("*").eq("slug",slug).maybeSingle()
 if(!shop)notFound()
 const {data:member}=await client.from("barber_members").select("role").eq("shop_id",shop.id).eq("user_id",user.id).eq("active",true).maybeSingle()
 if(!member)notFound()
 return {client,user,shop,role:member.role,plan:await billing(shop.id)}
})
