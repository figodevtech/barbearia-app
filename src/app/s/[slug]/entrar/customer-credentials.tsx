"use client"

import { useFormStatus } from "react-dom"

function checkConfirmation(form: HTMLFormElement | null) {
 if(!form)return
 const password=form.elements.namedItem("password")
 const confirmation=form.elements.namedItem("confirmation")
 if(password instanceof HTMLInputElement&&confirmation instanceof HTMLInputElement){
  confirmation.setCustomValidity(confirmation.value&&confirmation.value!==password.value?"As senhas precisam ser iguais.":"")
 }
}

export function CustomerCredentials({register}:{register:boolean}) {
 const {pending}=useFormStatus()
 return <>
  <label>Senha<input type="password" name="password" minLength={register?8:undefined} maxLength={register?128:undefined} required autoComplete={register?"new-password":"current-password"} onInput={register?event=>checkConfirmation(event.currentTarget.form):undefined}/>{register&&<span className="text-xs muted">De 8 a 128 caracteres.</span>}</label>
  {register&&<label>Confirmar senha<input type="password" name="confirmation" required minLength={8} maxLength={128} autoComplete="new-password" onInput={event=>checkConfirmation(event.currentTarget.form)}/></label>}
  <button disabled={pending}>{pending?(register?"Criando conta…":"Entrando…"):register?"Criar conta":"Entrar"}</button>
 </>
}
