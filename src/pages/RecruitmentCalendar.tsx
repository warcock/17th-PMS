import { useEffect, useMemo, useRef, useState } from 'react'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { useDatabase } from '../lib/store'
import { useToast } from '../lib/toast'
import {
  RecruitmentEventRow, RecruitmentEventKind, RecruitmentEventAttendeeRow,
  RecruitmentAttendeeStatus, RECRUITMENT_EVENT_KIND_LABELS, RECRUITMENT_EVENT_KINDS,
  ApplicationRow, ApplicationInterviewRow, APPLICATION_STATUS_LABELS, applicantDisplayName,
} from '../types/recruitment'
import { PageHeader, Modal, Field, GlideSelect, SearchInput } from '../components/ui'
import ScheduleCalendar, {
  CalendarView, formatTime, formatTimeRange, kindOf, EVENT_KIND_STYLES,
  eventsBetween, startOfDay,
} from '../components/ScheduleCalendar'
import EventDetailModal, { EventAttendeeView } from '../components/EventDetailModal'
import { Plus, X, SlidersHorizontal } from 'lucide-react'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function fromLocalInput(v: string): string | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function defaultStart(): string {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return toLocalInput(d.toISOString())
}

const FINAL_APP_STATUSES = new Set(['denied', 'withdrawn', 'blacklisted'])

function detectedTimezone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' }
}

function fmtDuration(startsAt: string, endsAt?: string | null): string {
  if (!endsAt) return ''
  const ms = new Date(endsAt).getTime() - new Date(startsAt).getTime()
  if (Number.isNaN(ms) || ms <= 0) return ''
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

function eventEnd(e: { starts_at: string; ends_at?: string | null }): number {
  const s = new Date(e.starts_at).getTime()
  const en = e.ends_at ? new Date(e.ends_at).getTime() : NaN
  return Number.isNaN(en) || en <= s ? s + 60 * 60000 : en
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function RecruitmentCalendar() {
  const events = useModuleTable<RecruitmentEventRow>('recruitment_events')
  const attendees = useModuleTable<RecruitmentEventAttendeeRow>('recruitment_event_attendees')
  const apps = useModuleTable<ApplicationRow>('applications')
  const interviews = useModuleTable<ApplicationInterviewRow>('application_interviews')
  const { db } = useDatabase()
  const { can } = usePermissions()
  const { user, userProfile, personnelId } = useAuth()
  const flash = useToast()

  const canManage = can('recruitment_events.manage')
  const [cursor, setCursor] = useState(() => new Date())
  const [view, setView] = useState<CalendarView>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'week')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<'' | RecruitmentEventKind>('')
  const [statusFilter, setStatusFilter] = useState<'' | 'scheduled' | 'cancelled'>('')
  const [personFilter, setPersonFilter] = useState('')
  const [editing, setEditing] = useState<RecruitmentEventRow | 'new' | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [detailBusy, setDetailBusy] = useState(false)

  // staff RSVP identity · 'staff:<auth uid>' mirrors the applicant 'app:<discord id>' key
  const myKey = user?.id ? `staff:${user.id}` : ''
  const myName = userProfile?.display_name || 'Staff'

  // signature for announcements · rank, name and callsign, same as dossiers
  const reviewer = personnelId ? db?.personnel.find((p) => p.id === personnelId) : null
  const signature = [reviewer?.rank, userProfile?.display_name || myName, reviewer?.callsign ? `#${reviewer.callsign}` : '']
    .filter(Boolean).join(', ')

  const sorted = useMemo(
    () => [...events.rows].sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [events.rows],
  )

  // applicant names for search + linked-application display
  const appById = useMemo(() => new Map(apps.rows.map((a) => [a.id, a])), [apps.rows])
  const appName = (id: string | null | undefined) => {
    const a = id ? appById.get(id) : null
    return a ? applicantDisplayName(a) : ''
  }

  // filters · search covers title, host, location, applicant name & reference
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sorted.filter((e) => {
      if (kindFilter && e.kind !== kindFilter) return false
      if (statusFilter && e.status !== statusFilter) return false
      if (personFilter && e.host !== personFilter && e.assigned_to !== personFilter) return false
      if (!q) return true
      const hay = [
        e.title, e.host, e.assigned_to, e.location, e.description,
        appName(e.application_id),
        e.application_id ? appById.get(e.application_id)?.reference || '' : '',
      ].join(' ').toLowerCase()
      return hay.includes(q)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, query, kindFilter, statusFilter, personFilter, appById])

  const filtersActive = !!query.trim() || !!kindFilter || !!statusFilter || !!personFilter
  const resetFilters = () => { setQuery(''); setKindFilter(''); setStatusFilter(''); setPersonFilter('') }

  // distinct hosts/assignees for the person filter
  const personOptions = useMemo(() => {
    const names = new Set<string>()
    for (const e of sorted) {
      if (e.host) names.add(e.host)
      if (e.assigned_to) names.add(e.assigned_to)
    }
    return [...names].sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n }))
  }, [sorted])

  // compact upcoming list · next scheduled events from today onward
  const upcoming = useMemo(
    () => eventsBetween(sorted.filter((e) => e.status === 'scheduled'), startOfDay(new Date()), addDaysSafe(new Date(), 45)).slice(0, 3),
    [sorted],
  )

  // one-line context for an event · applicant, people, place, attendance
  const metaFor = (ev: RecruitmentEventRow): string => {
    const parts: string[] = []
    const applicant = appName(ev.application_id)
    if (applicant) parts.push(applicant)
    if (ev.host) parts.push(`by ${ev.host}`)
    if (ev.assigned_to && ev.assigned_to !== ev.host) parts.push(`with ${ev.assigned_to}`)
    if (ev.location) parts.push(ev.location)
    const count = attendees.rows.filter((a) => a.event_id === ev.id && ['going', 'attended', 'awaiting'].includes(a.status)).length
    if (ev.max_attendees != null) parts.push(`${count}/${ev.max_attendees} attending`)
    else if (count) parts.push(`${count} attending`)
    return parts.join(' · ')
  }

  const viewing = viewingId ? events.rows.find((e) => e.id === viewingId) || null : null
  const viewingAttendees = useMemo(
    () => viewing ? attendees.rows.filter((a) => a.event_id === viewing.id) : [],
    [viewing, attendees.rows],
  )
  const myAttendee = viewingAttendees.find((a) => a.attendee_key === myKey) || null

  // Discord announcement for academy/interview events · null for other kinds
  const announcement = useMemo(() => {
    if (!viewing || viewing.status === 'cancelled') return null
    const text = buildAnnouncement(viewing, signature || 'Command Staff')
    return text ? { label: 'Copy announcement', text } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewing, signature])

  const attendeeViews: EventAttendeeView[] = viewingAttendees.map((a) => ({
    id: a.id, name: a.display_name, status: a.status, key: a.attendee_key,
  }))

  // RSVP · insert 'going' or update an existing row back to 'going'; withdraw deletes
  const rsvp = async (attend: boolean) => {
    if (!viewing || !myKey) return
    try {
      if (attend) {
        const existing = attendees.rows.find((a) => a.event_id === viewing.id && a.attendee_key === myKey)
        if (existing) {
          if (existing.status !== 'going') await attendees.update(existing.id, { status: 'going', updated_at: new Date().toISOString() } as any)
        } else {
          await attendees.insert({
            event_id: viewing.id, attendee_key: myKey, display_name: myName,
            status: 'going', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          } as any)
        }
        flash("You're attending.")
      } else {
        const row = attendees.rows.find((a) => a.event_id === viewing.id && a.attendee_key === myKey)
        if (row) await attendees.remove(row.id)
        flash('Attendance withdrawn.')
      }
    } catch {
      flash('Could not update attendance. Please try again.')
    }
  }

  const setAttendeeStatus = async (attendeeId: string, status: RecruitmentAttendeeStatus) => {
    await attendees.update(attendeeId, { status, updated_at: new Date().toISOString() } as any)
  }

  // keep the linked application_interviews row + assigned interviewer in sync
  // so the applicant dashboard's interview_scheduled_at stays consistent.
  const syncLinkedInterview = async (
    applicationId: string | null,
    startsAt: string | null,
    interviewer: string,
    cancelled: boolean,
  ) => {
    if (!applicationId) return
    const open = interviews.rows.find((i) => i.application_id === applicationId && !i.completed_at)
    if (cancelled || !startsAt) {
      if (open && open.scheduled_at) await interviews.update(open.id, { scheduled_at: null } as any)
      return
    }
    if (open) {
      await interviews.update(open.id, {
        scheduled_at: startsAt,
        ...(interviewer ? { interviewer_name: interviewer } : {}),
      } as any)
    } else {
      await interviews.insert({
        application_id: applicationId,
        interviewer_name: interviewer,
        scheduled_at: startsAt,
        completed_at: null,
        result: '',
        notes: '',
      } as any)
    }
    const appRow = appById.get(applicationId)
    if (appRow && interviewer && appRow.assigned_interviewer !== interviewer) {
      await apps.update(applicationId, { assigned_interviewer: interviewer, updated_at: new Date().toISOString() })
    }
  }

  const cancelEvent = async () => {
    if (!viewing) return
    setDetailBusy(true)
    try {
      await events.update(viewing.id, {
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_by: myName,
        updated_at: new Date().toISOString(),
      })
      await syncLinkedInterview(viewing.application_id, null, viewing.assigned_to || viewing.host, true)
      flash('Event cancelled.')
      setViewingId(null)
    } finally {
      setDetailBusy(false)
    }
  }

  const reinstateEvent = async () => {
    if (!viewing) return
    setDetailBusy(true)
    try {
      await events.update(viewing.id, {
        status: 'scheduled', cancelled_at: null, cancelled_by: '',
        updated_at: new Date().toISOString(),
      })
      await syncLinkedInterview(viewing.application_id, viewing.starts_at, viewing.assigned_to || viewing.host, false)
      flash('Event marked as scheduled.')
    } finally {
      setDetailBusy(false)
    }
  }

  const deleteEvent = async () => {
    if (!viewing) return
    setDetailBusy(true)
    try {
      await syncLinkedInterview(viewing.application_id, null, '', true)
      await events.remove(viewing.id)
      flash('Event deleted.')
      setViewingId(null)
    } finally {
      setDetailBusy(false)
    }
  }

  const saveEvent = async (row: EventFormRow, id: string | null) => {
    const now = new Date().toISOString()
    const cancelled = row.status === 'cancelled'
    const payload: Partial<RecruitmentEventRow> = {
      ...row,
      host: editing && editing !== 'new' ? editing.host : myName,
      title: row.title.trim() || RECRUITMENT_EVENT_KIND_LABELS[row.kind] || row.kind,
      updated_at: now,
    }
    let savedId = id
    if (id) {
      await events.update(id, payload)
    } else {
      const created = await events.insert({
        ...payload,
        created_by: myName,
        created_at: now,
      } as Omit<RecruitmentEventRow, 'id'>)
      savedId = created.id
    }
    await syncLinkedInterview(
      payload.application_id || null,
      cancelled ? null : payload.starts_at || null,
      payload.assigned_to || payload.host || '',
      cancelled,
    )
    flash(id ? 'Event updated.' : 'Event created.')
    setEditing(null)
    if (savedId) setViewingId(savedId)
  }

  const personnelOptions = useMemo(() => {
    if (!db) return []
    return [...db.personnel]
      .filter((p) => p.status === 'Active' || p.status === 'LOA')
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((p) => ({ value: p.fullName, label: `${p.fullName}${p.callsign ? ` · #${p.callsign}` : ''}` }))
  }, [db])

  return (
    <div>
      <PageHeader
        eyebrow="Recruitment"
        title="Recruitment Calendar"
        sub="Manage interviews, academy sessions and recruitment-related appointments."
        actions={canManage ? (
          <button className="btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> New event
          </button>
        ) : undefined}
      />

      {/* upcoming events · compact schedule preview, click through to details */}
      <section className="card mb-4 overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-lineSoft/60 bg-ivory/50">
          <span className="text-[10.5px] font-semibold uppercase tracking-micro text-muted">Up next</span>
          <span className="text-[11px] text-muted">{upcoming.length} scheduled</span>
        </div>
        {upcoming.length === 0 ? (
          <div className="px-4 py-4 text-[12.5px] text-muted">No upcoming events scheduled.</div>
        ) : (
          <div className="divide-y divide-lineSoft/60">
            {upcoming.map((ev) => {
              const k = kindOf(ev)
              const st = EVENT_KIND_STYLES[k]
              const dur = fmtDuration(ev.starts_at, ev.ends_at)
              const meta = metaFor(ev)
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setViewingId(ev.id)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-ivory/50 transition-colors"
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-ink truncate">{ev.title || RECRUITMENT_EVENT_KIND_LABELS[k]}</span>
                      <span className={`text-[10px] font-medium ${st.chipText} shrink-0`}>{RECRUITMENT_EVENT_KIND_LABELS[k]}</span>
                    </span>
                    {meta && <span className="block text-[11.5px] text-muted truncate mt-0.5">{meta}</span>}
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-[12px] font-medium text-ink whitespace-nowrap">
                      {new Date(ev.starts_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    <span className="block text-[11px] text-muted whitespace-nowrap">
                      {formatTimeRange(ev)}{dur ? ` · ${dur}` : ''}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* filters · search always visible, field filters collapse on mobile */}
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <SearchInput value={query} onChange={setQuery} placeholder="Search title, applicant, host, location…" className="w-full sm:w-[22rem]" />
        <button
          type="button"
          className="btn-ghost btn-sm sm:hidden"
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
        >
          <SlidersHorizontal size={13} /> Filters{filtersActive ? ' ·' : ''}
        </button>
        <div className={filtersOpen ? 'contents' : 'hidden sm:contents'}>
          <GlideSelect
            className="w-44"
            placeholder="All categories"
            options={[{ value: '', label: '· All categories ·' }, ...RECRUITMENT_EVENT_KINDS.map((k) => ({ value: k, label: RECRUITMENT_EVENT_KIND_LABELS[k] }))]}
            value={kindFilter}
            onChange={(v) => setKindFilter(v as '' | RecruitmentEventKind)}
          />
          <GlideSelect
            className="w-36"
            placeholder="All statuses"
            options={[{ value: '', label: '· All statuses ·' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'cancelled', label: 'Cancelled' }]}
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as '' | 'scheduled' | 'cancelled')}
          />
          {personOptions.length > 0 && (
            <GlideSelect
              className="w-44"
              searchable
              placeholder="Anyone"
              options={[{ value: '', label: '· Any organizer / assignee ·' }, ...personOptions]}
              value={personFilter}
              onChange={setPersonFilter}
            />
          )}
          {filtersActive && (
            <button className="btn-ghost btn-sm" onClick={resetFilters}>
              <X size={12} /> Reset
            </button>
          )}
        </div>
        <span className="text-[11.5px] text-muted sm:ml-auto">
          {filtered.length} event{filtered.length === 1 ? '' : 's'}{filtersActive ? ' · filtered' : ''}
        </span>
      </div>

      <div className="card p-4 sm:p-5">
        <ScheduleCalendar
          events={filtered}
          cursor={cursor}
          onCursorChange={setCursor}
          view={view}
          onViewChange={setView}
          onSelectEvent={(ev) => setViewingId(ev.id)}
          eventMeta={(ev) => metaFor(ev)}
        />
      </div>

      <div className="mt-4 flex items-center gap-4 text-[11.5px] text-muted flex-wrap">
        {RECRUITMENT_EVENT_KINDS.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${EVENT_KIND_STYLES[k].dot}`} /> {RECRUITMENT_EVENT_KIND_LABELS[k]}
          </span>
        ))}
        <span className="ml-auto">Times shown in your local timezone · published events are visible to approved applicants.</span>
      </div>

      {/* detail */}
      <EventDetailModal
        event={viewing ? {
          ...viewing,
          application: viewing.application_id
            ? { name: appName(viewing.application_id), reference: appById.get(viewing.application_id)?.reference }
            : null,
        } : null}
        audience="staff"
        attendees={attendeeViews}
        myStatus={myAttendee?.status || null}
        canManage={canManage}
        busy={detailBusy}
        announcement={announcement}
        onRsvp={rsvp}
        onSetAttendeeStatus={setAttendeeStatus}
        onEdit={viewing && canManage ? () => setEditing(viewing) : undefined}
        onCancelEvent={viewing && canManage && viewing.status === 'scheduled' ? cancelEvent : undefined}
        onReinstate={viewing && canManage && viewing.status === 'cancelled' ? reinstateEvent : undefined}
        onDelete={viewing && canManage ? deleteEvent : undefined}
        onClose={() => setViewingId(null)}
      />

      <EventModal
        key={editing === 'new' ? 'new' : editing?.id || 'closed'}
        event={editing === 'new' ? null : editing}
        open={!!editing}
        signature={signature || 'Command Staff'}
        allEvents={sorted}
        hostName={myName}
        applications={apps.rows.filter((a) => !FINAL_APP_STATUSES.has(a.status))}
        personnelOptions={personnelOptions}
        onClose={() => setEditing(null)}
        onSave={saveEvent}
      />
    </div>
  )
}

// ─── Announcement templates ──────────────────────────────────────────────────

/** "Saturday, January 4 at 2:00 PM" in the viewer's locale. */
function announcementTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  return `${day} at ${formatTime(iso)}`
}

const ACADEMY_ANNOUNCEMENT = (time: string, signature: string) => `Congratulations,
Trainee

You passed the interview, but don't get it twisted. that was the easy part. This is where it really begins. The badge isn't handed out it's earned through discipline, consistency, and how you carry yourself under pressure.

**Training begins at ${time}. Be at MRPD at least 15 minutes prior.** (Time displayed in your local time)

We have limited time so it is important that everyone is ready and can stay consistently for a maximum of 3 hours.

***Before attending, you are required to read the Academy Guide and complete all the necessary muscle setup outlined in it. Make sure everything is working beforehand, we do not have the time during the Academy to help everyone set up their muscles. You can find the guide in the pinned messages.***

If you're serious about Law Enforcement be in the city, geared up, and ready to work. No excuses, no delays. Bring enough food and drinks, we will not do pit stops.

This department runs on discipline, teamwork, and top-tier RP and from this point forward, you're expected to meet that standard every time you put on the uniform.

Show me you belong here.

Respond with the checkmark ✅ so we can get a count of who to expect.

Regards,
${signature}`

const INTERVIEW_ANNOUNCEMENT = (time: string, interviewer: string, signature: string) => `Congratulations! Your application has been approved. We're excited to move forward with you as you take the next steps toward joining the SASP team. I look forward to meeting each of you.

I will be conducting interviews in the city from ${time}. If you would like an interview, fly in and text/call me directly. You can find my number under Services → Police → **${interviewer}**. I will then meet you at the front lobby of MRPD.

Requirements:

- Must demonstrate maturity
- Must have a clear, working microphone

Important Information:

- All weapons will be confiscated upon entry.
- Masks of any kind are not permitted inside the station.
- Professional attire is required.
- If you have not completed your interview within two weeks, your application will be denied and you will be required to reapply.

**Please follow the instructions exactly as provided.**

If you are planning on attending, please RSVP on the recruitment calendar so we know who to expect.

Respectfully,
${signature}
SASP`

/** Discord announcement text for kinds that have a template, else null. */
function buildAnnouncement(e: { kind?: string; starts_at: string; assigned_to?: string | null; host?: string }, signature: string): string | null {
  const time = announcementTime(e.starts_at)
  if (!time) return null
  if (e.kind === 'academy') return ACADEMY_ANNOUNCEMENT(time, signature)
  if (e.kind === 'interview') {
    const interviewer = e.assigned_to || e.host || 'Command Staff'
    return INTERVIEW_ANNOUNCEMENT(time, interviewer, signature)
  }
  return null
}

function addDaysSafe(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

// ─── Create / edit modal ─────────────────────────────────────────────────────

export interface EventFormRow {
  kind: RecruitmentEventKind
  title: string
  assigned_to: string
  description: string
  location: string
  starts_at: string
  ends_at: string | null
  timezone: string
  status: 'scheduled' | 'cancelled'
  max_attendees: number | null
  rsvp_enabled: boolean
  application_id: string | null
  published: boolean
}

function EventModal({ event, open, signature, allEvents, hostName, applications, personnelOptions, onClose, onSave }: {
  event: RecruitmentEventRow | null
  open: boolean
  signature: string
  allEvents: RecruitmentEventRow[]
  hostName: string
  applications: ApplicationRow[]
  personnelOptions: { value: string; label: string }[]
  onClose: () => void
  onSave: (row: EventFormRow, id: string | null) => Promise<void>
}) {
  const [kind, setKind] = useState<RecruitmentEventKind>(event?.kind || 'interview')
  const [title, setTitle] = useState(event?.title && event.title !== RECRUITMENT_EVENT_KIND_LABELS[event.kind] ? event.title : '')
  const [applicationId, setApplicationId] = useState(event?.application_id || '')
  const [startsAt, setStartsAt] = useState(toLocalInput(event?.starts_at) || defaultStart())
  const [endsAt, setEndsAt] = useState(toLocalInput(event?.ends_at))
  const [timezone] = useState(event?.timezone || detectedTimezone())
  const [location, setLocation] = useState(event?.location || '')
  const [assignedTo, setAssignedTo] = useState(event?.assigned_to || '')
  const [description, setDescription] = useState(event?.description || '')
  const [maxAttendees, setMaxAttendees] = useState(event?.max_attendees != null ? String(event.max_attendees) : '')
  const [rsvpEnabled, setRsvpEnabled] = useState(event?.rsvp_enabled ?? true)
  const [published, setPublished] = useState(event?.published ?? true)
  const [status, setStatus] = useState<'scheduled' | 'cancelled'>(event?.status || 'scheduled')
  const [saving, setSaving] = useState(false)

  // academy/interview defaults · MRPD location, creator as interviewer/assignee
  useEffect(() => {
    if (event) return
    if (kind === 'interview' || kind === 'academy') {
      setLocation((cur) => (cur.trim() ? cur : 'MRPD'))
      setAssignedTo((cur) => (cur.trim() ? cur : hostName))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind])

  // applicant-facing description · the announcement copy, kept in sync with the
  // form until the user edits it themselves
  const autoDescription = useMemo(() => {
    if (kind !== 'academy' && kind !== 'interview') return ''
    const iso = fromLocalInput(startsAt)
    if (!iso) return ''
    return buildAnnouncement({ kind, starts_at: iso, assigned_to: assignedTo, host: hostName }, signature) || ''
  }, [kind, startsAt, assignedTo, hostName, signature])
  const descAutoRef = useRef('')
  useEffect(() => {
    if (!autoDescription) {
      if (descAutoRef.current && description === descAutoRef.current) setDescription('')
      descAutoRef.current = ''
      return
    }
    setDescription((cur) => (cur.trim() === '' || cur === descAutoRef.current ? autoDescription : cur))
    descAutoRef.current = autoDescription
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDescription])

  const appOptions = useMemo(() => [
    { value: '', label: '· No linked application ·' },
    ...applications
      .slice()
      .sort((a, b) => (b.applied_at || '').localeCompare(a.applied_at || ''))
      .map((a) => ({
        value: a.id,
        label: `${applicantDisplayName(a)} · ${APPLICATION_STATUS_LABELS[a.status]}`,
        hint: a.reference || undefined,
      })),
  ], [applications])

  const startsIso = fromLocalInput(startsAt)
  const endsIso = fromLocalInput(endsAt)
  const endAfterStart = !endsIso || (!!startsIso && endsIso > startsIso!)
  const ready = !!startsIso && endAfterStart

  // scheduling-conflict warning · same host or same linked application overlapping
  const conflicts = useMemo(() => {
    if (!startsIso || !endAfterStart) return [] as RecruitmentEventRow[]
    const s = new Date(startsIso).getTime()
    const en = endsIso ? new Date(endsIso).getTime() : s + 60 * 60000
    return allEvents.filter((e) => {
      if (e.id === event?.id || e.status === 'cancelled') return false
      const es = new Date(e.starts_at).getTime()
      const ee = eventEnd(e)
      const overlaps = s < ee && es < en
      if (!overlaps) return false
      const sameApp = !!(e.application_id && e.application_id === applicationId)
      const host = event ? event.host : hostName
      const sameHost = !!(e.host && host && e.host.toLowerCase() === host.toLowerCase())
      const sameAssignee = !!(e.assigned_to && assignedTo && e.assigned_to.toLowerCase() === assignedTo.toLowerCase())
      return sameApp || sameHost || sameAssignee
    })
  }, [allEvents, startsIso, endsIso, endAfterStart, event, hostName, applicationId, assignedTo])

  const submit = async () => {
    if (!ready || saving) return
    setSaving(true)
    try {
      await onSave({
        kind,
        title: title.trim(),
        assigned_to: assignedTo.trim(),
        description: description.trim(),
        location: location.trim(),
        starts_at: startsIso as string,
        ends_at: endsIso,
        timezone,
        status,
        max_attendees: maxAttendees.trim() ? Math.max(1, parseInt(maxAttendees, 10) || 1) : null,
        rsvp_enabled: rsvpEnabled,
        application_id: applicationId || null,
        published,
      }, event?.id || null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={event ? `Edit ${RECRUITMENT_EVENT_KIND_LABELS[kind].toLowerCase()}` : 'New recruitment event'} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Title" hint="Optional — defaults to the category name.">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={RECRUITMENT_EVENT_KIND_LABELS[kind]} />
          </Field>
          <Field label="Category">
            <GlideSelect
              options={RECRUITMENT_EVENT_KINDS.map((k) => ({ value: k, label: RECRUITMENT_EVENT_KIND_LABELS[k] }))}
              value={kind}
              onChange={(v) => setKind(v as RecruitmentEventKind)}
            />
          </Field>
        </div>

        {kind === 'interview' && (
          <Field label="Linked application" hint="Ties this interview to an applicant dossier and syncs their interview schedule.">
            <GlideSelect searchable options={appOptions} value={applicationId} onChange={setApplicationId} placeholder="Select application…" />
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Starts">
            <input type="datetime-local" className="input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label="Ends" hint="Optional · multi-day for academy weeks.">
            <input type="datetime-local" className="input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </Field>
          <Field label="Timezone">
            <div className="input bg-ivory/50 text-inkSoft text-[12.5px] flex items-center">{timezone || 'Local'} · shown to viewers in their own timezone</div>
          </Field>
        </div>
        {endsAt && !endAfterStart && (
          <div className="text-[12px] text-brick">End time must be after the start time.</div>
        )}
        {conflicts.length > 0 && (
          <div className="rounded-lg border border-amber/30 bg-amberSoft/60 px-3.5 py-2.5 text-[12.5px] text-amber">
            Scheduling conflict — overlaps {conflicts.length} existing event{conflicts.length === 1 ? '' : 's'} for the same host, assignee or applicant:
            <span className="block mt-1 text-inkSoft">{conflicts.slice(0, 3).map((c) => c.title || RECRUITMENT_EVENT_KIND_LABELS[c.kind]).join(' · ')}{conflicts.length > 3 ? ` · +${conflicts.length - 3} more` : ''}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Location">
            <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Discord voice · in-city meetup" />
          </Field>
          <Field label={kind === 'interview' ? 'Interviewer' : 'Assigned staff'}>
            <GlideSelect searchable allowCustom options={personnelOptions} value={assignedTo} onChange={setAssignedTo} placeholder="Select or type a name…" />
          </Field>
        </div>

        <Field label="Description">
          <textarea className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Visible to approved applicants when published." />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <Field label="Max attendees" hint="Optional cap.">
            <input type="number" min={1} className="input" value={maxAttendees} onChange={(e) => setMaxAttendees(e.target.value)} placeholder="Unlimited" />
          </Field>
          {event && (
            <Field label="Status">
              <GlideSelect
                options={[{ value: 'scheduled', label: 'Scheduled' }, { value: 'cancelled', label: 'Cancelled' }]}
                value={status}
                onChange={(v) => setStatus(v as 'scheduled' | 'cancelled')}
              />
            </Field>
          )}
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label className="flex items-center gap-2 text-[13px] text-inkSoft cursor-pointer">
            <input type="checkbox" checked={rsvpEnabled} onChange={(e) => setRsvpEnabled(e.target.checked)} className="accent-navy" />
            RSVPs enabled
          </label>
          <label className="flex items-center gap-2 text-[13px] text-inkSoft cursor-pointer">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="accent-navy" />
            Published · visible on applicant dashboards
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!ready || saving} onClick={() => void submit()}>
            {saving ? 'Saving…' : event ? 'Save changes' : 'Create event'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
