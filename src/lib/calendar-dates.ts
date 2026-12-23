export const monthLabel=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"})
export const dayLabel=new Intl.DateTimeFormat("pt-BR",{dateStyle:"full",timeZone:"UTC"})
export const toDate=(value:string)=>new Date(value+"T12:00:00Z")
export const iso=(date:Date)=>date.toISOString().slice(0,10)

export function addMonths(month:string,amount:number){
 const date=toDate(month+"-01");date.setUTCMonth(date.getUTCMonth()+amount)
 return iso(date).slice(0,7)
}

export function monthDays(month:string){
 const first=toDate(month+"-01"),offset=first.getUTCDay()
 const length=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()
 return Array.from({length:Math.ceil((offset+length)/7)*7},(_,index)=>{
  const date=new Date(first);date.setUTCDate(first.getUTCDate()+index-offset);return iso(date)
 })
}
