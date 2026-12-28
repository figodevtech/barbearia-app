import { z } from "zod"
import type { User } from "@supabase/supabase-js"
import type { db } from "./db"

const name = z.string().trim().min(1).max(50)
const phone = z.string().trim().max(30).transform(value=>value.replace(/\D/g, "")).pipe(z.string().regex(/^\d{8,15}$/))
const profileSchema = z.object({ firstName:name.max(49), lastName:name, phone })

export const customerSignupSchema = profileSchema.extend({
 email:z.string().trim().toLowerCase().max(254).email(),
 password:z.string().min(8).max(128),
 confirmation:z.string().min(8).max(128),
}).refine(value=>value.password===value.confirmation,{path:["confirmation"]})

export function customerSignupProfile(user: User, slug: string) {
 const signup = user.user_metadata?.barber_customer_signup
 if (!user.email_confirmed_at || signup?.slug !== slug) return null
 const result = profileSchema.safeParse(signup)
 if (!result.success) return null
 return { name:`${result.data.firstName} ${result.data.lastName}`, phone:result.data.phone }
}

export async function finishCustomerSignup(client: Pick<Awaited<ReturnType<typeof db>>, "rpc">, user: User | null, slug: string) {
 if (!user?.email_confirmed_at) return null
 const profile = customerSignupProfile(user,slug)
 // A RPC reaproveita a ficha pelo e-mail confirmado e nunca vincula pelo telefone.
 const result = profile
  ? await client.rpc("barber_register_customer", {p_slug:slug,p_name:profile.name,p_phone:profile.phone})
  : await client.rpc("barber_link_customer_email", {p_slug:slug})
 return result.error?.code==="23505" ? "duplicate" : result.error ? "profile-error" : null
}
