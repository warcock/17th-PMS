import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays, List, LayoutGrid } from 'lucide-react'
import { Modal } from './ui'
import RubberSegment from './RubberSegment'

// same segmented-control theme as the queue pages (RS_FILTER_THEME in Pars)
const VIEW_SEGMENT_THEME = {
  size: 'md' as const,
  radius: 8,
  trackColor: 'rgb(var(--c-ivory))',
  thumbColor: 'rgb(var(--c-navyDeep))',
  textColor: 'rgb(var(--c-muted))',
  activeTextColor: 'rgb(var(--c-cream))',
  className: 'rubber-segment--boxed',
}
import {
  RecruitmentEventKind, RECRUITMENT_EVENT_KIND_LABELS,
} from '../types/recruitment'

// ─── Shared recruitment calendar ─────────────────────────────────────────────
// Month / week / agenda views over timed events. Events may span multiple
// days (academy sessions); multi-day events render in the week view's
// all-day strip and on every overlapped day in month/agenda.
// Used by the staff /recruitment-calendar page and the applicant dashboard.

export interface ScheduleEventLike {
  id: string
  starts_at: string
  ends_at?: string | null
  title: string
  kind?: string
  status?: string
}

export type CalendarView = 'month' | 'week' | 'agenda'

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

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function formatTimeRange(e: ScheduleEventLike): string {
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

/** Whole-day span an event covers, honoring the midnight-exclusive end rule. */
function eventDaySpan(e: ScheduleEventLike): { start: Date; end: Date } | null {
  const s = new Date(e.starts_at)
  if (Number.isNaN(s.getTime())) return null
  const start = startOfDay(s)
  let end = start
  if (e.ends_at) {
    const endD = new Date(e.ends_at)
    if (!Number.isNaN(endD.getTime())) {
      end = startOfDay(endD)
      const midnight = endD.getHours() === 0 && endD.getMinutes() === 0 && endD.getSeconds() === 0
      if (midnight) end = addDays(end, -1)
    }
  }
  return { start, end }
}

/** Events overlapping a given day, sorted by start. */
export function eventsOnDay<T extends ScheduleEventLike>(events: T[], day: Date): T[] {
  const d = startOfDay(day)
  return events
    .filter((e) => {
      const span = eventDaySpan(e)
      return !!span && span.start <= d && d <= span.end
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

/** Events starting within [from, to) — used by the agenda window. */
export function eventsBetween<T extends ScheduleEventLike>(events: T[], from: Date, to: Date): T[] {
  const f = from.getTime()
  const t = to.getTime()
  return events
    .filter((e) => {
      const s = new Date(e.starts_at).getTime()
      return !Number.isNaN(s) && s >= f && s < t
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

// ─── Category styling ────────────────────────────────────────────────────────

export const EVENT_KIND_STYLES: Record<RecruitmentEventKind, {
  dot: string
  chip: string
  chipText: string
  bar: string
}> = {
  interview:   { dot: 'bg-slateblue',       chip: 'bg-slateblue/15 border-slateblue/40',   chipText: 'text-slateblue',       bar: 'bg-slateblue' },
  academy:     { dot: 'bg-sage',            chip: 'bg-sage/15 border-sage/40',           chipText: 'text-sage',            bar: 'bg-sage' },
  training:    { dot: 'bg-accent',          chip: 'bg-accent/10 border-accent/30',       chipText: 'text-accent',          bar: 'bg-accent' },
  orientation: { dot: 'bg-amber',           chip: 'bg-amber/15 border-amber/40',         chipText: 'text-amber',           bar: 'bg-amber' },
  meeting:     { dot: 'bg-inkSoft',         chip: 'bg-inkSoft/10 border-inkSoft/25',     chipText: 'text-inkSoft',         bar: 'bg-inkSoft' },
  other:       { dot: 'bg-muted',           chip: 'bg-muted/10 border-muted/30',         chipText: 'text-muted',           bar: 'bg-muted' },
}

export function kindOf(e: ScheduleEventLike): RecruitmentEventKind {
  const k = e.kind as RecruitmentEventKind
  return k in EVENT_KIND_STYLES ? k : 'other'
}

function kindLabel(e: ScheduleEventLike): string {
  return RECRUITMENT_EVENT_KIND_LABELS[kindOf(e)] || e.title
}

// ─── Default event chip (month cells + week all-day strip) ───────────────────

function EventChip<T extends ScheduleEventLike>({ event, compact, onClick }: {
  event: T
  compact?: boolean
  onClick?: () => void
}) {
  const k = kindOf(event)
  const st = EVENT_KIND_STYLES[k]
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick?.() }}
      className={`w-full text-left rounded border px-1.5 py-1 leading-tight transition-colors hover:brightness-95 cursor-pointer ${st.chip}`}
      title={`${kindLabel(event)} · ${event.title}\n${formatTimeRange(event)}`}
    >
      <div className={`flex items-center gap-1 font-semibold truncate ${st.chipText}`}>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
        <span className="truncate">{compact ? formatTime(event.starts_at) : event.title || kindLabel(event)}</span>
      </div>
      {!compact && (
        <div className={`truncate ${st.chipText} opacity-75`}>{formatTimeRange(event)}</div>
      )}
    </button>
  )
}

// ─── Month grid ──────────────────────────────────────────────────────────────

const MONTH_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function MonthGrid<T extends ScheduleEventLike>({ events, cursor, onSelectEvent, onDayClick }: {
  events: T[]
  cursor: Date
  onSelectEvent?: (e: T) => void
  onDayClick?: (d: Date) => void
}) {
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const start = mondayOf(first)
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [cursor])
  const today = startOfDay(new Date())
  const [dayModal, setDayModal] = useState<Date | null>(null)

  const dayEvents = dayModal ? eventsOnDay(events, dayModal) : []

  return (
    <div>
      <div className="grid grid-cols-7 gap-px bg-lineSoft/70 border border-lineSoft rounded-lg overflow-hidden">
        {MONTH_WEEKDAYS.map((d) => (
          <div key={d} className="bg-ivory/60 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-micro text-muted">{d}</div>
        ))}
        {cells.map((day) => {
          const inMonth = day.getMonth() === cursor.getMonth()
          const isToday = sameDay(day, today)
          const list = eventsOnDay(events, day)
          const visible = list.slice(0, 3)
          const overflow = list.length - visible.length
          return (
            <div
              key={day.toDateString()}
              onClick={() => { onDayClick?.(day); setDayModal(day) }}
              className={`bg-surface min-h-[100px] sm:min-h-[116px] p-1.5 flex flex-col gap-1 cursor-pointer transition-colors hover:bg-ivory/50 ${
                inMonth ? '' : 'opacity-45'
              } ${isToday ? 'bg-accentSoft/30' : ''}`}
            >
              <div className="flex justify-end">
                <span className={`text-[11.5px] font-semibold w-6 h-6 flex items-center justify-center rounded-full ${
                  isToday ? 'bg-accent text-white' : inMonth ? 'text-ink' : 'text-muted'
                }`}>
                  {day.getDate()}
                </span>
              </div>
              <div className="flex-1 space-y-1 overflow-hidden">
                {visible.map((ev) => (
                  <EventChip key={ev.id} event={ev} onClick={() => onSelectEvent?.(ev)} />
                ))}
                {overflow > 0 && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setDayModal(day) }}
                    className="w-full text-left text-[10.5px] font-medium text-muted hover:text-ink px-1"
                  >
                    +{overflow} more
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* day sheet · every event scheduled on the clicked date */}
      <Modal open={!!dayModal} onClose={() => setDayModal(null)} title={dayModal ? dayModal.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : ''}>
        {dayEvents.length === 0 ? (
          <div className="text-[13px] text-muted py-4 text-center">No events scheduled.</div>
        ) : (
          <div className="space-y-2">
            {dayEvents.map((ev) => {
              const k = kindOf(ev)
              const st = EVENT_KIND_STYLES[k]
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => { setDayModal(null); onSelectEvent?.(ev) }}
                  className="w-full text-left rounded-lg border border-lineSoft bg-ivory/40 px-3.5 py-2.5 hover:bg-ivory/70 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                    <span className="text-[13px] font-semibold text-ink truncate">{ev.title || kindLabel(ev)}</span>
                    <span className={`chip ${st.chip} ${st.chipText} text-[10px] ml-auto shrink-0`}>{kindLabel(ev)}</span>
                  </div>
                  <div className="text-[11.5px] text-muted mt-1 pl-4">{formatTimeRange(ev)}</div>
                </button>
              )
            })}
          </div>
        )}
      </Modal>
    </div>
  )
}

// ─── Week grid (timed) ───────────────────────────────────────────────────────

const HOUR_PX = 56
const AGENDA_WINDOW_DAYS = 30

function weekRangeEvents<T extends ScheduleEventLike>(events: T[], monday: Date) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const timed: { event: T; day: Date; startMin: number; endMin: number }[] = []
  const allDay: { event: T; from: number; to: number }[] = []

  for (const day of days) {
    for (const ev of eventsOnDay(events, day)) {
      const span = eventDaySpan(ev)!
      // multi-day → all-day strip spanning columns
      if (span.start < startOfDay(day) || span.end > startOfDay(day) || (span.start.getTime() !== span.end.getTime())) {
        if (span.end > span.start) {
          const from = Math.max(0, Math.round((startOfDay(day).getTime() - monday.getTime()) / 86400000))
          const to = Math.min(6, Math.round((span.end.getTime() - monday.getTime()) / 86400000))
          if (!allDay.some((a) => a.event.id === ev.id)) allDay.push({ event: ev, from, to })
          continue
        }
      }
      const s = new Date(ev.starts_at)
      const e = ev.ends_at ? new Date(ev.ends_at) : new Date(s.getTime() + 30 * 60000)
      const startMin = Math.max(0, Math.min(24 * 60 - 1, s.getHours() * 60 + s.getMinutes()))
      let endMin = Number.isNaN(e.getTime()) ? startMin + 30 : e.getHours() * 60 + e.getMinutes()
      if (e && !sameDay(s, e)) endMin = 24 * 60
      if (endMin <= startMin) endMin = Math.min(24 * 60, startMin + 30)
      endMin = Math.min(24 * 60, endMin)
      timed.push({ event: ev, day, startMin, endMin })
    }
  }
  return { days, timed, allDay }
}

interface TimedItem { event: ScheduleEventLike; day: Date; startMin: number; endMin: number }

/**
 * Side-by-side column layout for one day's timed items (Google Calendar style).
 * Transitively overlapping events split the day column into lanes so blocks
 * never cover each other. Returns eventId → { col, cols }.
 */
function layoutDayItems(items: TimedItem[]): Map<string, { col: number; cols: number }> {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)
  const placements = new Map<string, { col: number; cols: number }>()
  let i = 0
  while (i < sorted.length) {
    const cluster = [sorted[i]]
    let clusterEnd = sorted[i].endMin
    let j = i + 1
    while (j < sorted.length && sorted[j].startMin < clusterEnd) {
      cluster.push(sorted[j])
      clusterEnd = Math.max(clusterEnd, sorted[j].endMin)
      j++
    }
    const colEnds: number[] = []
    for (const it of cluster) {
      let col = colEnds.findIndex((end) => end <= it.startMin)
      if (col === -1) {
        col = colEnds.length
        colEnds.push(it.endMin)
      } else {
        colEnds[col] = it.endMin
      }
      placements.set(it.event.id, { col, cols: 0 })
    }
    const n = colEnds.length
    for (const it of cluster) placements.get(it.event.id)!.cols = n
    i = j
  }
  return placements
}

const DAY_START_MIN = 7 * 60   // default visible window · 07:00
const DAY_END_MIN = 22 * 60    //                    22:00

function fmtHour(min: number): string {
  const h = Math.floor(min / 60) % 24
  const m = min % 60
  const ampm = h < 12 ? 'AM' : 'PM'
  const hh = h % 12 === 0 ? 12 : h % 12
  return m ? `${hh}:${String(m).padStart(2, '0')} ${ampm}` : `${hh} ${ampm}`
}

function WeekGrid<T extends ScheduleEventLike>({ events, cursor, onSelectEvent, eventMeta }: {
  events: T[]
  cursor: Date
  onSelectEvent?: (e: T) => void
  eventMeta?: (e: T) => ReactNode
}) {
  const monday = useMemo(() => mondayOf(cursor), [cursor])
  const { days, timed, allDay } = useMemo(() => weekRangeEvents(events, monday), [events, monday])
  const today = startOfDay(new Date())

  // visible scheduling window · full 24h by default (starts at midnight),
  // can be narrowed to waking hours
  const [fullDay, setFullDay] = useState(true)
  const dayStartMin = fullDay ? 0 : DAY_START_MIN
  const dayEndMin = fullDay ? 24 * 60 : DAY_END_MIN
  const hours = (dayEndMin - dayStartMin) / 60
  const gridHeight = hours * HOUR_PX
  const scrollRef = useRef<HTMLDivElement>(null)

  const hours_ = Array.from({ length: hours + 1 }, (_, i) => dayStartMin / 60 + i)
  const now = new Date()
  const weekHasToday = days.some((d) => sameDay(d, today))
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowTop = weekHasToday && nowMin >= dayStartMin && nowMin <= dayEndMin
    ? ((nowMin - dayStartMin) / 60) * HOUR_PX
    : null
  const nowLabel = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

  // events hidden outside the visible window (per week)
  const { earlierCount, laterCount } = useMemo(() => {
    let earlier = 0, later = 0
    for (const t of timed) {
      if (t.startMin < dayStartMin) earlier++
      else if (t.startMin >= dayEndMin) later++
    }
    return { earlierCount: earlier, laterCount: later }
  }, [timed, dayStartMin, dayEndMin])

  // open each week at the top of the schedule (midnight in full-day mode).
  // Runs only when the week or window actually changes — never on re-renders,
  // so the user's scroll position is never snapped back.
  const scrolledWeek = useRef<string | null>(null)
  useEffect(() => {
    const weekKey = `${monday.getTime()}:${fullDay ? 'f' : 'd'}`
    if (scrolledWeek.current === weekKey) return
    scrolledWeek.current = weekKey
    scrollRef.current?.scrollTo({ top: 0 })
  }, [monday, fullDay])

  // jump to the current time · only meaningful when today is on screen
  const scrollToNow = () => {
    const el = scrollRef.current
    if (!el) return
    const target = weekHasToday
      ? Math.min(Math.max(nowMin, dayStartMin), dayEndMin)
      : Math.min(Math.max(8 * 60, dayStartMin), dayEndMin)
    el.scrollTo({ top: Math.max(0, ((target - dayStartMin) / 60) * HOUR_PX - HOUR_PX * 1.5), behavior: 'smooth' })
  }

  const windowLabel = `${fmtHour(dayStartMin)} – ${fmtHour(dayEndMin)}`

  return (
    <div className="border border-lineSoft rounded-lg overflow-hidden bg-surface">
      {/* weekday header */}
      <div className="grid grid-cols-8 border-b border-lineSoft">
        <div className="px-2 py-2 text-[10px] font-semibold uppercase tracking-micro text-muted">{''}</div>
        {days.map((d) => {
          const isToday = sameDay(d, today)
          return (
            <div key={d.toDateString()} className={`px-2 py-2 text-center border-l border-lineSoft/60 ${isToday ? 'bg-accentSoft/40' : ''}`}>
              <div className="text-[10px] font-semibold uppercase tracking-micro text-muted">{MONTH_WEEKDAYS[(d.getDay() + 6) % 7]}</div>
              <div className={`text-[13px] font-semibold mt-0.5 inline-flex w-7 h-7 items-center justify-center rounded-full ${isToday ? 'bg-accent text-white' : 'text-ink'}`}>{d.getDate()}</div>
            </div>
          )
        })}
      </div>

      {/* all-day strip for multi-day events */}
      {allDay.length > 0 && (
        <div className="grid grid-cols-8 border-b border-lineSoft">
          <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-micro text-muted">All day</div>
          {days.map((d, di) => {
            const dayAllDay = allDay.filter((a) => di >= a.from && di <= a.to)
            return (
              <div key={d.toDateString()} className={`px-1 py-1.5 border-l border-lineSoft/60 min-h-[30px] space-y-1 ${sameDay(d, today) ? 'bg-accentSoft/30' : ''}`}>
                {dayAllDay.map((a) => (
                  <EventChip key={a.event.id} event={a.event} onClick={() => onSelectEvent?.(a.event)} />
                ))}
              </div>
            )
          })}
        </div>
      )}

      {/* out-of-window indicator · always visible, expands to full day */}
      {!fullDay && earlierCount > 0 && (
        <button
          type="button"
          onClick={() => setFullDay(true)}
          className="w-full px-3 py-1.5 text-[11px] font-medium text-muted hover:text-ink hover:bg-ivory/60 border-b border-lineSoft/60 transition-colors"
        >
          ↑ {earlierCount} earlier event{earlierCount === 1 ? '' : 's'} before {fmtHour(DAY_START_MIN)} · show full day
        </button>
      )}

      {/* timed grid · visible window, scrolls vertically & horizontally on small screens */}
      <div ref={scrollRef} data-lenis-prevent className="overflow-auto max-h-[68vh] overscroll-contain">
      <div className="grid grid-cols-8 min-w-[720px]">
        {/* hour gutter · sticks to the left edge on horizontal scroll */}
        <div className="relative sticky left-0 z-20 bg-surface" style={{ height: gridHeight }}>
          {hours_.map((h) => {
            const hh = h % 24
            return (
              <div key={h} className="absolute right-2 -translate-y-1/2 text-[9.5px] text-muted font-medium whitespace-nowrap" style={{ top: ((h * 60 - dayStartMin) / 60) * HOUR_PX }}>
                {hh % 12 === 0 ? 12 : hh % 12}{hh < 12 ? 'a' : 'p'}
              </div>
            )
          })}
        </div>
        {days.map((d) => {
          const dayItems = timed.filter((t) => sameDay(t.day, d))
          const layout = layoutDayItems(dayItems)
          return (
            <div key={d.toDateString()} className={`relative border-l border-lineSoft/60 ${sameDay(d, today) ? 'bg-accentSoft/20' : ''}`} style={{ height: gridHeight }}>
              {/* hour lines */}
              {hours_.map((h) => (
                <div key={h} className="absolute left-0 right-0 border-t border-lineSoft/40" style={{ top: ((h * 60 - dayStartMin) / 60) * HOUR_PX }} />
              ))}
              {/* now line · subtle, time-labelled, sits under event blocks */}
              {sameDay(d, today) && nowTop !== null && (
                <div className="absolute left-0 right-0 border-t border-brick/50 z-[5]" style={{ top: nowTop }}>
                  <span className="absolute -left-[3px] -top-[3px] w-1.5 h-1.5 rounded-full bg-brick" />
                  <span className="absolute left-1 -top-[9px] px-1 rounded-sm bg-surface/90 text-[9px] font-semibold text-brick whitespace-nowrap">{nowLabel}</span>
                </div>
              )}
              {dayItems.map((t) => {
                const k = kindOf(t.event)
                const st = EVENT_KIND_STYLES[k]
                const cancelled = t.event.status === 'cancelled'
                // clamp to the visible window · out-of-range events never render
                if (t.endMin <= dayStartMin || t.startMin >= dayEndMin) return null
                const clippedTop = t.startMin < dayStartMin
                const clippedBottom = t.endMin > dayEndMin
                const place = layout.get(t.event.id) || { col: 0, cols: 1 }
                const colW = 100 / place.cols
                const top = Math.max(0, ((t.startMin - dayStartMin) / 60) * HOUR_PX)
                const bottom = Math.min(gridHeight, ((t.endMin - dayStartMin) / 60) * HOUR_PX)
                const height = Math.min(Math.max(20, bottom - top - 2), Math.max(0, gridHeight - top - 2))
                if (height <= 0) return null
                const meta = eventMeta?.(t.event)
                return (
                  <button
                    key={t.event.id}
                    type="button"
                    onClick={() => onSelectEvent?.(t.event)}
                    className={`absolute rounded-[4px] border px-1.5 py-1 text-left overflow-hidden transition-shadow hover:shadow-md hover:z-20 ${st.chip} ${cancelled ? 'opacity-50 line-through' : ''}`}
                    style={{
                      top,
                      height,
                      left: `calc(${place.col * colW}% + 3px)`,
                      width: `calc(${colW}% - 6px)`,
                    }}
                    title={`${t.event.title}\n${formatTimeRange(t.event)}`}
                  >
                    <div className={`text-[10.5px] font-semibold leading-tight truncate ${st.chipText}`}>
                      {clippedTop && <span className="mr-0.5">↑</span>}
                      {formatTime(t.event.starts_at)} {t.event.title || kindLabel(t.event)}
                      {clippedBottom && <span className="ml-0.5">↓</span>}
                    </div>
                    {height > 42 && meta != null && meta !== '' && (
                      <div className={`text-[9.5px] leading-tight truncate mt-0.5 ${st.chipText} opacity-80`}>{meta}</div>
                    )}
                    {height > 58 && t.event.ends_at && (
                      <div className={`text-[9.5px] leading-tight truncate ${st.chipText} opacity-70`}>
                        {formatTime(t.event.ends_at)}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      </div>

      {/* schedule window controls */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-lineSoft/60 text-[11px] text-muted">
        <span className="flex items-center gap-2.5">
          <span className="tabular-nums">{windowLabel}</span>
          {weekHasToday && (
            <button type="button" onClick={scrollToNow} className="font-medium text-accent hover:underline">
              Now
            </button>
          )}
        </span>
        {!fullDay && laterCount > 0 && (
          <button type="button" onClick={() => setFullDay(true)} className="font-medium text-accent hover:underline">
            ↓ {laterCount} later · full day
          </button>
        )}
        {fullDay && (
          <button type="button" onClick={() => setFullDay(false)} className="font-medium text-accent hover:underline">
            Day hours only
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Agenda ──────────────────────────────────────────────────────────────────

function AgendaList<T extends ScheduleEventLike>({ events, cursor, onSelectEvent, meta }: {
  events: T[]
  cursor: Date
  onSelectEvent?: (e: T) => void
  meta?: (e: T) => ReactNode
}) {
  const from = startOfDay(cursor)
  const to = addDays(from, AGENDA_WINDOW_DAYS)
  const list = useMemo(() => eventsBetween(events, from, to), [events, from, to])
  const today = startOfDay(new Date())

  const groups = useMemo(() => {
    const map = new Map<string, T[]>()
    for (const e of list) {
      const key = startOfDay(new Date(e.starts_at)).toDateString()
      const arr = map.get(key) || []
      arr.push(e)
      map.set(key, arr)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [list])

  if (groups.length === 0) {
    return <div className="card p-10 text-center text-[13px] text-muted">No events scheduled in the next {AGENDA_WINDOW_DAYS} days.</div>
  }

  return (
    <div className="card overflow-hidden">
      {groups.map(([key, items]) => {
        const day = new Date(key)
        const isToday = sameDay(day, today)
        return (
          <div key={key}>
            <div className={`px-4 py-2 border-b border-lineSoft/70 flex items-center gap-2 ${isToday ? 'bg-accentSoft/40' : 'bg-ivory/50'}`}>
              <span className="text-[11px] font-semibold uppercase tracking-micro text-muted">
                {day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                {day.getFullYear() !== today.getFullYear() ? `, ${day.getFullYear()}` : ''}
              </span>
              {isToday && <span className="chip bg-accent text-white text-[9.5px]">Today</span>}
            </div>
            <div className="divide-y divide-lineSoft/60">
              {items.map((ev) => {
                const k = kindOf(ev)
                const st = EVENT_KIND_STYLES[k]
                const cancelled = ev.status === 'cancelled'
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3.5 hover:bg-ivory/40 transition-colors ${cancelled ? 'opacity-55' : ''}`}
                  >
                    <div className="w-[76px] shrink-0 pt-0.5">
                      <div className="text-[12px] font-semibold text-ink tabular-nums">{formatTime(ev.starts_at)}</div>
                      {ev.ends_at && <div className="text-[10.5px] text-muted tabular-nums">{formatTime(ev.ends_at)}</div>}
                    </div>
                    <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${st.dot}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13.5px] font-semibold text-ink truncate">{ev.title || kindLabel(ev)}</span>
                        <span className={`chip ${st.chip} ${st.chipText} text-[10px]`}>{kindLabel(ev)}</span>
                        {cancelled && <span className="chip bg-brick/10 text-brick text-[10px]">Cancelled</span>}
                      </div>
                      <div className="text-[11.5px] text-muted mt-0.5 truncate">
                        {meta ? meta(ev) : null}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ─── Public component ────────────────────────────────────────────────────────

const VIEW_ITEMS: { value: CalendarView; label: string; icon: ReactNode }[] = [
  { value: 'month', label: 'Month', icon: <LayoutGrid size={12} /> },
  { value: 'week', label: 'Week', icon: <CalendarDays size={12} /> },
  { value: 'agenda', label: 'Agenda', icon: <List size={12} /> },
]

export default function ScheduleCalendar<T extends ScheduleEventLike>({
  events,
  cursor,
  onCursorChange,
  view,
  onViewChange,
  onSelectEvent,
  eventMeta,
  className = '',
}: {
  events: T[]
  /** Any date inside the period to display. */
  cursor: Date
  onCursorChange?: (d: Date) => void
  view?: CalendarView
  onViewChange?: (v: CalendarView) => void
  onSelectEvent?: (e: T) => void
  /** Extra line rendered under each agenda row (host, location, counts…). */
  eventMeta?: (e: T) => ReactNode
  className?: string
}) {
  const [internalView, setInternalView] = useState<CalendarView>('week')
  const activeView = view ?? internalView
  const setView = (v: CalendarView) => { setInternalView(v); onViewChange?.(v) }

  const shift = (dir: -1 | 1) => {
    if (!onCursorChange) return
    if (activeView === 'month') {
      onCursorChange(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1))
    } else if (activeView === 'week') {
      onCursorChange(addDays(mondayOf(cursor), dir * 7))
    } else {
      onCursorChange(addDays(startOfDay(cursor), dir * AGENDA_WINDOW_DAYS))
    }
  }

  const periodLabel = useMemo(() => {
    if (activeView === 'month') {
      return cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    }
    if (activeView === 'week') {
      const m = mondayOf(cursor)
      return `${m.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(m, 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
    }
    const from = startOfDay(cursor)
    return `${from.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(from, AGENDA_WINDOW_DAYS - 1).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
  }, [activeView, cursor])

  const goToday = () => onCursorChange?.(new Date())

  return (
    <div className={className}>
      {/* toolbar · view selector + period navigation + date jump */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-2.5">
          <RubberSegment
            items={VIEW_ITEMS}
            value={activeView}
            onChange={(v) => setView(v as CalendarView)}
            draggable={false}
            aria-label="Calendar view"
            {...VIEW_SEGMENT_THEME}
          />
          <span className="text-[13px] font-semibold text-ink">{periodLabel}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button className="btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="Previous"><ChevronLeft size={14} /></button>
          <button className="btn-ghost btn-sm" onClick={goToday}>Today</button>
          <button className="btn-ghost btn-sm" onClick={() => shift(1)} aria-label="Next"><ChevronRight size={14} /></button>
          <input
            type="date"
            className="input !w-auto !py-1.5 text-[12px] ml-1"
            value={`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`}
            onChange={(e) => {
              const d = new Date(e.target.value + 'T12:00:00')
              if (!Number.isNaN(d.getTime())) onCursorChange?.(d)
            }}
            aria-label="Jump to date"
          />
        </div>
      </div>

      {activeView === 'month' && <MonthGrid events={events} cursor={cursor} onSelectEvent={onSelectEvent} />}
      {activeView === 'week' && <WeekGrid events={events} cursor={cursor} onSelectEvent={onSelectEvent} eventMeta={eventMeta} />}
      {activeView === 'agenda' && <AgendaList events={events} cursor={cursor} onSelectEvent={onSelectEvent} meta={eventMeta} />}
    </div>
  )
}
