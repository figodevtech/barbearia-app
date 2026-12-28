import assert from "node:assert/strict"
import test from "node:test"
import { appointmentCalendarFiles } from "../src/lib/appointment-calendar.ts"

test("reserva leva o endereço de atendimento para os dois formatos de calendário",()=>{
 const location="Rua do Teste, 25, Fortaleza - CE"
 const event={id:"reserva",title:"Corte",start:"2026-12-29T10:00:00-03:00",end:"2026-12-29T10:45:00-03:00"}
 const links=appointmentCalendarFiles({...event,location})
 assert.equal(new URL(links.google).searchParams.get("location"),location)
 assert.match(links.calendar,/^LOCATION:Rua do Teste\\, 25\\, Fortaleza - CE\r$/m)
 assert.match(links.calendar,/DTSTART:20261229T130000Z\r\nDTEND:20261229T134500Z/)
 assert.equal(new URL(appointmentCalendarFiles(event).google).searchParams.has("location"),false)
})
