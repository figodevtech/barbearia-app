import { z } from "zod"
export function customerReturn(slug:string,packageId?:string){
 const path="/s/"+slug
 const pkg=z.string().uuid().safeParse(packageId)
 return pkg.success?path+"?pacote="+pkg.data+"#pacotes":path+"#agendar"
}
export function safeCustomerReturn(value:string){
 try{
  const url=new URL(value,"http://local.invalid")
  if(url.origin!=="http://local.invalid")return null
  const match=/^\/s\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])$/.exec(url.pathname)
  if(!match)return null
  return {slug:match[1],path:customerReturn(match[1],url.searchParams.get("pacote")??undefined)}
 }catch{return null}
}
