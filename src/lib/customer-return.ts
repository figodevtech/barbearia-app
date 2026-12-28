import { z } from "zod"
export function customerReturn(slug:string,packageId?:string,profileMessage?:string|null){
 const path="/s/"+slug
 const pkg=z.string().uuid().safeParse(packageId)
 const query=new URLSearchParams()
 if(pkg.success)query.set("pacote",pkg.data)
 if(profileMessage)query.set("result",profileMessage)
 return path+(query.size?"?"+query:"")+(profileMessage?"#perfil":pkg.success?"#pacotes":"#agendar")
}
export function safeCustomerReturn(value:string){
 try{
  const url=new URL(value,"http://local.invalid")
  if(url.origin!=="http://local.invalid")return null
  const match=/^\/s\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])$/.exec(url.pathname)
  if(!match)return null
  const packageId=z.string().uuid().safeParse(url.searchParams.get("pacote")).data
  return {slug:match[1],packageId,path:customerReturn(match[1],packageId)}
 }catch{return null}
}
