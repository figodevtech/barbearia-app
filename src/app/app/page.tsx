import { db,configured } from "@/lib/db"
import { redirect } from "next/navigation"
import Link from "next/link"
export default async function SelectShop(){
 if(!configured())redirect("/login")
 const client=await db()
 const {data:{user}}=await client.auth.getUser()
 if(!user)redirect("/login")
 const {data:shops}=await client.from("barbershops").select("slug,name").order("name")
 if(shops?.length===1)redirect("/app/"+shops[0].slug)
 return <main className="mx-auto max-w-lg p-6"><h1 className="mb-5 text-2xl font-bold">Minhas barbearias</h1>{shops?.length?shops.map(shop=><Link className="panel mb-3 block" key={shop.slug} href={"/app/"+shop.slug}>{shop.name}</Link>):<p className="panel">Seu acesso ainda não está vinculado. Use o convite fornecido pela Central.</p>}</main>
}

export const dynamic="force-dynamic"
