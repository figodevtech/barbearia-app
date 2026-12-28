const timeZone = "America/Fortaleza"
const time = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" })
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone })

export function appointmentTimeRange(start: string, end: string | number) {
 const from = new Date(start)
 const to = typeof end === "number" ? new Date(from.getTime() + end * 60_000) : new Date(end)
 if (!Number.isFinite(from.getTime())) return ""
 if (!Number.isFinite(to.getTime()) || to <= from) return time.format(from)
 return `${time.format(from)}–${time.format(to)}${localDate.format(from) === localDate.format(to) ? "" : " (dia seguinte)"}`
}

export function scheduleBlockLabel(start: string, end: string) {
 const from = new Date(start), to = new Date(end)
 const allDay = to.getTime() - from.getTime() === 86_400_000 && time.format(from) === "00:00"
 return allDay ? "Dia inteiro" : appointmentTimeRange(start, end)
}

function escapeText(value: string) {
 return value.replace(/\\/g, "\\\\").replace(/\r\n|[\r\n]/g, "\\n").replace(/[,;]/g, "\\$&")
}

function foldLine(line: string) {
 const encoder = new TextEncoder()
 let result = "", length = 0
 for (const char of line) {
  const size = encoder.encode(char).length
  if (length + size > 75) { result += "\r\n "; length = 1 }
  result += char
  length += size
 }
 return result
}

export function appointmentCalendarFiles(event: { id: string; title: string; start: string; end: string; location?: string; description?: string }) {
 const start = new Date(event.start), end = new Date(event.end)
 if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return null
 const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "")
 const uid = `${event.id.replace(/[^a-zA-Z0-9-]/g, "")}@barbeariapp.figosoftwares.com.br`
 const calendar = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FIGO Softwares//BarberApp//PT-BR", "BEGIN:VEVENT", `UID:${uid}`,
  `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`, `SUMMARY:${escapeText(event.title)}`,
  ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
  ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []), "END:VEVENT", "END:VCALENDAR"].map(foldLine).join("\r\n") + "\r\n"
 const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: `${utc(start)}/${utc(end)}` })
 if (event.description) params.set("details", event.description)
 if (event.location) params.set("location", event.location)
 return { calendar, google: `https://calendar.google.com/calendar/render?${params}` }
}
