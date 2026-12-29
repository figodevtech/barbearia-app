import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"

export const recoveryCookie="barber-password-recovery"
export const recoveryLifetime=600

function signature(userId:string,expires:number){
 const key=process.env.BARBER_BRIDGE_SECRET
 if(!key||key.length<32)throw Error("Recuperação indisponível")
 return createHmac("sha256",key).update(`password-recovery:${userId}:${expires}`).digest()
}

export function issueRecovery(userId:string){
 const expires=Date.now()+recoveryLifetime*1000
 return `${expires}.${signature(userId,expires).toString("base64url")}`
}

export function validRecovery(userId:string,token:string){
 const match=/^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token)
 if(!match||Number(match[1])<=Date.now())return false
 try{return timingSafeEqual(signature(userId,Number(match[1])),Buffer.from(match[2],"base64url"))}
 catch{return false}
}
