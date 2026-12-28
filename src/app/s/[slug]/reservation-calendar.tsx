"use client"

import { CalendarPlus, Download } from "lucide-react"
import { appointmentCalendarFiles } from "@/lib/appointment-calendar"

export function ReservationCalendar({ id, title, start, end, staff, location }: {
 id: string; title: string; start: string; end: string; staff: string; location?: string
}) {
 function links() {
  return appointmentCalendarFiles({ id, title, start, end, location, description: `Profissional: ${staff}` })
 }
 function download() {
  const event = links()
  if (!event) return
  const url = URL.createObjectURL(new Blob([event.calendar], { type: "text/calendar;charset=utf-8" }))
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "agendamento-barberapp.ics"
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
 }
 const event = links()
 if (!event) return null
 return <details className="reservation-calendar">
  <summary><CalendarPlus size={16}/> Adicionar ao calendário</summary>
  <div className="mt-2 flex flex-wrap gap-2">
   <a className="button secondary button-compact" href={event.google} target="_blank" rel="noopener noreferrer">Google Agenda</a>
   <button className="secondary button-compact" type="button" onClick={download}><Download size={15}/> Baixar .ics</button>
  </div>
 </details>
}
