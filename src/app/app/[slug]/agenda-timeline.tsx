import { appointmentTimeRange, scheduleBlockLabel } from "@/lib/appointment-calendar"
import type { CalendarEvent, ScheduleBlock } from "./calendar"

const pixelsPerHour = 76
const dateLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Fortaleza" })
const timeLabel = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

export function AgendaTimeline({ days, events, blocks, professionals, today, now, onDay, onEvent, onBlock, onCreate, onMove }: {
 days: string[]; events: CalendarEvent[]; blocks: ScheduleBlock[]; professionals?: {id:string;name:string}[]; today: string; now: number;
 onDay: (day: string) => void; onEvent: (event: CalendarEvent) => void; onBlock: (block: ScheduleBlock) => void;
 onCreate?: (day: string, time: string, staff?:string) => void; onMove?: (event: CalendarEvent, day: string, time: string, staff?:string) => void
}) {
 const items = [...events.map(event=>({event,block:null, ...event})), ...blocks.map(block=>({event:null,block,...block}))]
 const columns = days.flatMap(day => (professionals?.length ? professionals : [null]).map(person => {
  const midnight = Date.parse(`${day}T00:00:00-03:00`)
  const laneEnds: number[] = []
  const entries = items.flatMap(item => {
   if(person&&person.id!==item.staffId)return []
   const start = Math.max(0, (Date.parse(item.starts_at) - midnight) / 60_000)
   const end = Math.min(1440, (Date.parse(item.ends_at) - midnight) / 60_000)
   return end > start ? [{ item, start, end }] : []
  }).sort((a, b) => a.start - b.start || a.end - b.end).map(entry => {
   const freeLane = laneEnds.findIndex(end => end <= entry.start)
   const lane = freeLane === -1 ? laneEnds.length : freeLane
   laneEnds[lane] = entry.end
   return { ...entry, lane }
  })
  return { key:day+(person?.id??""), day, person, entries, lanes: Math.max(laneEnds.length, 1) }
 }))
 const entries = columns.flatMap(column => column.entries)
 const hourlyEntries=entries.filter(entry=>!(entry.item.block&&entry.start===0&&entry.end===1440))
 const firstHour = hourlyEntries.reduce((hour, entry) => Math.min(hour, Math.floor(entry.start / 60)), 8)
 const lastHour = hourlyEntries.reduce((hour, entry) => Math.max(hour, Math.ceil(entry.end / 60)), 20)
 const hours = Array.from({ length: lastHour - firstHour }, (_, index) => firstHour + index)
 const intervals = Array.from({ length: hours.length * 4 }, (_, index) => firstHour * 60 + index * 15)
 const grid = `3.5rem repeat(${columns.length}, minmax(${columns.length === 1 ? "200px" : "128px"}, 1fr))`

 return <div className="calendar-scroll" aria-label="Agenda por horário">
  <div className="agenda-timeline" style={{ gridTemplateColumns: grid }}>
   <span aria-hidden="true"/>
   {columns.map(({ key, day, person }) => person?<div key={key} className="agenda-timeline-person">{person.name}</div>:<button key={key} type="button" className="agenda-timeline-date" aria-current={day === today ? "date" : undefined} onClick={() => onDay(day)}>{dateLabel.format(new Date(`${day}T12:00:00-03:00`))}</button>)}
   <div className="agenda-timeline-hours">{hours.map(hour => <div key={hour} style={{ height: pixelsPerHour }}>{onCreate && days.length === 1 && days[0] >= today
    ? <button type="button" className="agenda-hour-button" aria-label={`Criar agendamento às ${timeLabel(hour * 60)}`} onClick={() => onCreate(days[0], timeLabel(hour * 60))}>{timeLabel(hour * 60)}</button>
    : timeLabel(hour * 60)}</div>)}</div>
   {columns.map(({ key, day, person, entries, lanes }) => <div key={key} className="agenda-timeline-column" style={{ height: hours.length * pixelsPerHour, backgroundSize: `100% ${pixelsPerHour}px` }}>
    {onCreate && day >= today && <div className="agenda-create-slots">
     {intervals.map((minutes, index) => {
      const time = timeLabel(minutes)
      return <button key={minutes} type="button" tabIndex={index===0?0:-1} aria-label={`Criar agendamento • ${dateLabel.format(new Date(`${day}T12:00:00-03:00`))} às ${time}${person?` com ${person.name}`:""}`} title={`Novo agendamento às ${time}`} onClick={() => onCreate(day, time,person?.id)} onDragOver={onMove?event=>{if(event.dataTransfer.types.includes("application/x-barber-appointment")){event.preventDefault();event.dataTransfer.dropEffect="move"}}:undefined} onDrop={onMove?event=>{
       event.preventDefault()
       const id=event.dataTransfer.getData("application/x-barber-appointment")
       const appointment=events.find(entry=>entry.id===id&&entry.status==="scheduled"&&Date.parse(entry.starts_at)>Date.now())
       if(appointment)onMove(appointment,day,time,person?.id)
      }:undefined} onKeyDown={event=>{
       if(event.key!=="ArrowDown"&&event.key!=="ArrowUp")return
       event.preventDefault()
       const next=event.key==="ArrowDown"?event.currentTarget.nextElementSibling:event.currentTarget.previousElementSibling
       if(next instanceof HTMLButtonElement)next.focus()
      }} style={{ height: pixelsPerHour / 4 }}><span aria-hidden="true">+ {time}</span></button>
     })}
    </div>}
    {entries.map(({ item, start, end, lane }) => {
     const {event,block}=item
     const range = block?scheduleBlockLabel(item.starts_at,item.ends_at):appointmentTimeRange(item.starts_at,item.ends_at)
     const visibleStart=Math.max(start,firstHour*60)
     const visibleEnd=Math.min(end,lastHour*60)
     const label = event?`${range} · ${event.customer} · ${event.service} · ${event.staff}`:`${range} · Bloqueado${block?.reason?` · ${block.reason}`:""}`
     const movable=!!onMove&&event?.status==="scheduled"&&Date.parse(item.starts_at)>now
     return <button key={item.id} type="button" className={`calendar-event agenda-timeline-event ${event?.status??"blocked"}`} title={label} aria-label={label} draggable={movable} onDragStart={movable?e=>{e.dataTransfer.setData("application/x-barber-appointment",item.id);e.dataTransfer.effectAllowed="move"}:undefined} onClick={() => {if(event)onEvent(event);else if(block)onBlock(block)}} style={{
      top: (visibleStart / 60 - firstHour) * pixelsPerHour,
      height: (visibleEnd - visibleStart) / 60 * pixelsPerHour,
      left: `${lane / lanes * 100}%`, width: `${100 / lanes}%`,
     }}><span>{range}</span><strong>{event?.customer??"Bloqueado"}</strong><small>{event?`${event.service} · ${event.staff}`:block?.reason}</small></button>
    })}
   </div>)}
  </div>
  {!entries.length && <p className="empty-state">Nenhum atendimento neste período.</p>}
 </div>
}
