import { ReactNode, useMemo } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

// ─── Shared Mon–Sun week calendar ────────────────────────────────────────────
// Used by the staff recruitment calendar and the applicant dashboard.
// Events may span multiple days (academy sessions); an event renders on every
// day it overlaps.

export interface CalendarEventLike {
  id: string
  starts_at: string
  ends_at?: string | null
  title: string
  kind?: string
}

export function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/** Monday of the ISO week containing `d`. */
export function mondayOf(d: Date): Date {
  const x = startOfDay(d)
  const dow = (x.getDay() + 6) % 7 // Mon=0 … Sun=6
  x.setDate(x.getDate() - dow)
  return x
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function formatTimeRange(e: CalendarEventLike): string {
  const start = formatTime(e.starts_at)
  if (!e.ends_at) return start
  const endD = new Date(e.ends_at)
  const startD = new Date(e.starts_at)
  if (Number.isNaN(endD.getTime())) return start
  // multi-day events show the end date alongside the end time
  if (!sameDay(startD, endD)) {
    return `${start} → ${endD.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${formatTime(e.ends_at)}`
  }
  return `${start} – ${formatTime(e.ends_at)}`
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function WeekCalendar<T extends CalendarEventLike>({
  events,
  weekStart,
  onWeekChange,
  renderEvent,
  minHeight = 'min-h-[420px]',
}: {
  events: T[]
  /** Any date inside the week to display; normalized to its Monday. */
  weekStart: Date
  onWeekChange?: (monday: Date) => void
  /** Custom event chip. Defaults to a compact time + title block. */
  renderEvent?: (event: T, day: Date) => ReactNode
  minHeight?: string
}) {
  const monday = useMemo(() => mondayOf(weekStart), [weekStart])
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday])
  const today = startOfDay(new Date())

  const byDay = useMemo(() => {
    const map = new Map<string, { event: T; day: Date }[]>()
    for (const day of days) {
      const key = day.toDateString()
      const list: { event: T; day: Date }[] = []
      for (const e of events) {
        const s = new Date(e.starts_at)
        if (Number.isNaN(s.getTime())) continue
        const startDay = startOfDay(s)
        // end date is exclusive when ends_at lands exactly on midnight
        let endDay = e.ends_at ? startOfDay(new Date(e.ends_at)) : startDay
        const endTime = e.ends_at ? new Date(e.ends_at).getTime() : NaN
        if (!Number.isNaN(endTime) && new Date(e.ends_at as string).getHours() === 0
            && new Date(e.ends_at as string).getMinutes() === 0
            && new Date(e.ends_at as string).getSeconds() === 0) {
          endDay = addDays(endDay, -1)
        }
        if (startDay <= day && day <= endDay) list.push({ event: e, day })
      }
      list.sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at))
      map.set(key, list)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, events])

  const shift = (n: number) => onWeekChange?.(addDays(monday, n * 7))
  const weekLabel = `${monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(monday, 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="text-[13px] font-semibold text-ink">{weekLabel}</div>
        <div className="flex items-center gap-1.5">
          <button className="btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="Previous week"><ChevronLeft size={14} /></button>
          <button className="btn-ghost btn-sm" onClick={() => onWeekChange?.(mondayOf(new Date()))} disabled={sameDay(monday, mondayOf(new Date()))}>Today</button>
          <button className="btn-ghost btn-sm" onClick={() => shift(1)} aria-label="Next week"><ChevronRight size={14} /></button>
        </div>
      </div>
      <div className={`grid grid-cols-7 gap-1.5 ${minHeight}`}>
        {days.map((day) => {
          const list = byDay.get(day.toDateString()) || []
          const isToday = sameDay(day, today)
          return (
            <div
              key={day.toDateString()}
              className={`rounded-lg border px-2 py-2 flex flex-col gap-1.5 min-w-0 ${
                isToday ? 'border-accent/50 bg-accentSoft/40' : 'border-lineSoft bg-ivory/30'
              }`}
            >
              <div className="flex items-baseline justify-between px-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-micro text-muted">{WEEKDAYS[(day.getDay() + 6) % 7]}</span>
                <span className={`text-[13px] font-semibold ${isToday ? 'text-accent' : 'text-ink'}`}>{day.getDate()}</span>
              </div>
              <div className="flex-1 space-y-1.5 overflow-hidden">
                {list.map(({ event }) =>
                  renderEvent
                    ? <div key={`${event.id}-${day.toDateString()}`}>{renderEvent(event, day)}</div>
                    : (
                      <div key={`${event.id}-${day.toDateString()}`} className="rounded-md border border-lineSoft bg-surface px-1.5 py-1 text-[10.5px] leading-tight">
                        <div className="font-semibold text-inkSoft truncate">{event.title}</div>
                        <div className="text-muted">{formatTimeRange(event)}</div>
                      </div>
                    )
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
