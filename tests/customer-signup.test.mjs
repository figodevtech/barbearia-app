import assert from "node:assert/strict"
import test from "node:test"
import { customerSignupSchema, finishCustomerSignup } from "../src/lib/customer-signup.ts"
import { customerReturn, safeCustomerReturn } from "../src/lib/customer-return.ts"

const input={firstName:" Ana ",lastName:" Silva ",phone:"(85) 99999-0000",email:" ANA@example.invalid ",password:"teste12345",confirmation:"teste12345"}
const slug="loja-a"
const signup={email_confirmed_at:"2026-12-28T14:00:00Z",user_metadata:{barber_customer_signup:{firstName:input.firstName,lastName:input.lastName,phone:input.phone,slug}}}

test("cadastro exige dados de contato e senhas iguais",()=>{
 const result=customerSignupSchema.parse(input)
 assert.equal(result.phone,"85999990000")
 assert.equal(result.email,"ana@example.invalid")
 assert.equal(customerSignupSchema.safeParse({...input,confirmation:"senhaDiferente"}).success,false)
 assert.equal(customerSignupSchema.safeParse({...input,phone:"sem número"}).success,false)
 assert.equal(customerSignupSchema.safeParse({...input,lastName:" "}).success,false)
})

test("somente e-mail confirmado cria perfil na barbearia do cadastro",async()=>{
 const calls=[]
 const client={rpc:async(...args)=>{calls.push(args);return {error:null}}}
 await finishCustomerSignup(client,{...signup,email_confirmed_at:undefined},slug)
 assert.equal(calls.length,0)
 await finishCustomerSignup(client,signup,slug)
 assert.deepEqual(calls.pop(),["barber_register_customer",{p_slug:slug,p_name:"Ana Silva",p_phone:"85999990000"}])
 await finishCustomerSignup(client,signup,"loja-b")
 assert.deepEqual(calls.pop(),["barber_link_customer_email",{p_slug:"loja-b"}])
 const duplicate=await finishCustomerSignup({rpc:async()=>({error:{code:"23505"}})},signup,slug)
 assert.equal(duplicate,"duplicate")
})

test("retorno de confirmação preserva pacote e rejeita domínio externo",()=>{
 const pkg="11111111-1111-4111-8111-111111111111"
 assert.equal(safeCustomerReturn(customerReturn(slug,pkg)).packageId,pkg)
 assert.equal(customerReturn(slug,pkg,"duplicate"),`/s/${slug}?pacote=${pkg}&result=duplicate#perfil`)
 assert.equal(safeCustomerReturn("https://example.invalid/s/loja-a"),null)
})
