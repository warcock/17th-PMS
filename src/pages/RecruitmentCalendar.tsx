import { useMemo, useState } from 'react'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../lib/toast'
import {
  RecruitmentEventRow, RecruitmentEventKind, RecruitmentEventAttendeeRow,
  RECRUITMENT_EVENT_KIND_LABELS,
  ApplicationRow, APPLICATION_STATUS_LABELS, applicantDisplayName,
} from '../types/recruitment'
import { PageHeader, Modal, Field, GlideSelect } from '../components/ui'
import WeekCalendar, { mondayOf, formatTimeRange } from '../components/WeekCalendar'
import EventDetailModal from '../components/EventDetailModal'
import { Plus, Trash2 } from 'lucide-react'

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

// ─── Page ────────────────────────────────────────────────────────────────────

export default function RecruitmentCalendar() {
  const events = useModuleTable<RecruitmentEventRow>('recruitment_events')
  const attendees = useModuleTable<RecruitmentEventAttendeeRow>('recruitment_event_attendees')
  const apps = useModuleTable<ApplicationRow>('applications')
  const { can } = usePermissions()
  const { user, userProfile } = useAuth()
  const flash = useToast()

  const canManage = can('recruitment_events.manage')
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()))
  const [editing, setEditing] = useState<RecruitmentEventRow | 'new' | null>(null)
  const [viewing, setViewing] = useState<RecruitmentEventRow | null>(null)

  // staff RSVP identity · 'staff:<auth uid>' mirrors the applicant 'app:<discord id>' key
  const myKey = user?.id ? `staff:${user.id}` : ''
  const myName = userProfile?.display_name || 'Staff'

  const sorted = useMemo(
    () => [...events.rows].sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [events.rows],
  )

  const attendeesFor = (eventId: string) =>
    attendees.rows.filter((a) => a.event_id === eventId).map((a) => a.display_name)

  const toggleAttend = async (eventId: string, attend: boolean) => {
    if (!myKey) return
    if (attend) {
      await attendees.insert({ event_id: eventId, attendee_key: myKey, display_name: myName, created_at: new Date().toISOString() })
      flash("You're attending.")
    } else {
      const row = attendees.rows.find((a) => a.event_id === eventId && a.attendee_key === myKey)
      if (row) await attendees.remove(row.id)
      flash('Attendance removed.')
    }
  }

  const renderEvent = (ev: RecruitmentEventRow) => {
    const interview = ev.kind === 'interview'
    const count = attendees.rows.filter((a) => a.event_id === ev.id).length
    return (
      <button
        type="button"
        onClick={() => setViewing(ev)}
        className={`w-full text-left rounded-md border px-1.5 py-1 text-[10.5px] leading-tight transition-colors ${
          interview
            ? 'border-navyDeep/30 bg-navyDeep text-cream'
            : 'border-sage/40 bg-sageSoft text-sage'
        } hover:opacity-85 cursor-pointer`}
        title={`${RECRUITMENT_EVENT_KIND_LABELS[ev.kind]}${ev.host ? ` · ${ev.host}` : ''}\n${formatTimeRange(ev)}${ev.location ? `\n${ev.location}` : ''}${ev.published ? '' : '\n(draft)'}`}
      >
        <div className="font-semibold truncate">{RECRUITMENT_EVENT_KIND_LABELS[ev.kind] || ev.title}</div>
        <div className={interview ? 'text-cream/70' : 'text-sage/80'}>{formatTimeRange(ev)}</div>
        {ev.host && <div className={`truncate ${interview ? 'text-cream/60' : 'text-sage/70'}`}>{ev.host}</div>}
        <div className={`flex items-center justify-between ${interview ? 'text-cream/50' : 'text-sage/60'}`}>
          <span>{count > 0 ? `${count} attending` : ''}</span>
          {!ev.published && <span className="text-amber font-medium">draft</span>}
        </div>
      </button>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Recruitment"
        title="Recruitment Calendar"
        sub="Shared interview & academy schedule · published events are visible to approved applicants on their dashboard."
        actions={canManage ? (
          <button className="btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> New event
          </button>
        ) : undefined}
      />

      <div className="card p-5">
        <WeekCalendar
          events={sorted}
          weekStart={weekStart}
          onWeekChange={setWeekStart}
          renderEvent={renderEvent}
        />
        <div className="mt-4 flex items-center gap-4 text-[11.5px] text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-navyDeep inline-block" /> Interview</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-sageSoft border border-sage/40 inline-block" /> Academy</span>
          <span className="ml-auto">Click an event to RSVP · times shown in your local timezone.</span>
        </div>
      </div>

      <EventDetailModal
        event={viewing}
        attending={!!viewing && attendees.rows.some((a) => a.event_id === viewing.id && a.attendee_key === myKey)}
        attendees={viewing ? attendeesFor(viewing.id) : []}
        onToggleAttend={viewing ? (attend) => toggleAttend(viewing.id, attend) : undefined}
        onClose={() => setViewing(null)}
      />

      <EventModal
        key={editing === 'new' ? 'new' : editing?.id || 'closed'}
        event={editing === 'new' ? null : editing}
        open={!!editing}
        applications={apps.rows.filter((a) => !FINAL_APP_STATUSES.has(a.status))}
        canManage={canManage}
        onClose={() => setEditing(null)}
        onSave={async (row, id) => {
          const now = new Date().toISOString()
          // host is always the signed-in staff member — not free text
          const payload = { ...row, host: editing && editing !== 'new' ? editing.host : myName, title: RECRUITMENT_EVENT_KIND_LABELS[row.kind] || row.kind, updated_at: now }
          if (id) {
            await events.update(id, payload)
            flash('Event updated.')
          } else {
            await events.insert({ ...payload, created_by: myName, created_at: now } as Omit<RecruitmentEventRow, 'id'>)
            flash('Event created.')
          }
          setEditing(null)
        }}
        onDelete={async (id) => {
          await events.remove(id)
          flash('Event deleted.')
          setEditing(null)
        }}
      />
    </div>
  )
}

// ─── Create / edit modal ─────────────────────────────────────────────────────

function EventModal({ event, open, applications, canManage, onClose, onSave, onDelete }: {
  event: RecruitmentEventRow | null
  open: boolean
  applications: ApplicationRow[]
  canManage: boolean
  onClose: () => void
  onSave: (row: Omit<RecruitmentEventRow, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'title' | 'host'>, id: string | null) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [kind, setKind] = useState<RecruitmentEventKind>(event?.kind || 'interview')
  const [applicationId, setApplicationId] = useState(event?.application_id || '')
  const [startsAt, setStartsAt] = useState(toLocalInput(event?.starts_at) || defaultStart())
  const [endsAt, setEndsAt] = useState(toLocalInput(event?.ends_at))
  const [location, setLocation] = useState(event?.location || '')
  const [description, setDescription] = useState(event?.description || '')
  const [published, setPublished] = useState(event?.published ?? true)
  const [saving, setSaving] = useState(false)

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

  const ready = !!fromLocalInput(startsAt)

  const submit = async () => {
    if (!ready || saving) return
    setSaving(true)
    try {
      await onSave({
        kind,
        application_id: kind === 'interview' && applicationId ? applicationId : null,
        starts_at: fromLocalInput(startsAt) as string,
        ends_at: fromLocalInput(endsAt),
        location: location.trim(),
        description: description.trim(),
        published,
      }, event?.id || null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={event ? `Edit ${RECRUITMENT_EVENT_KIND_LABELS[kind].toLowerCase()}` : 'New recruitment event'}>
      <div className="space-y-4">
        <Field label="Type">
          <div className="flex gap-2">
            {(['interview', 'academy'] as RecruitmentEventKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`flex-1 rounded-md border px-3 py-2 text-[13px] font-medium transition-colors ${
                  kind === k
                    ? k === 'interview' ? 'border-navyDeep bg-navyDeep text-cream' : 'border-sage bg-sageSoft text-sage'
                    : 'border-lineSoft bg-ivory/50 text-muted hover:text-ink'
                }`}
              >
                {RECRUITMENT_EVENT_KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </Field>

        {kind === 'interview' && (
          <Field label="Linked application" hint="Optionally tie this interview to an applicant dossier.">
            <GlideSelect searchable options={appOptions} value={applicationId} onChange={setApplicationId} placeholder="Select application…" />
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Starts">
            <input type="datetime-local" className="input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field label="Ends" hint="Optional · multi-day for academy weeks.">
            <input type="datetime-local" className="input" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </Field>
        </div>

        <Field label="Location">
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Discord voice · in-city meetup" />
        </Field>

        <Field label="Notes">
          <textarea className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Visible to approved applicants." />
        </Field>

        <label className="flex items-center gap-2 text-[13px] text-inkSoft cursor-pointer">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="accent-navy" />
          Published · visible on applicant dashboards
        </label>

        <div className="flex items-center justify-end gap-2 pt-1">
          {event && canManage ? (
            <button className="btn-ghost btn-sm text-brick mr-auto" onClick={() => void onDelete(event.id)}>
              <Trash2 size={13} /> Delete
            </button>
          ) : null}
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!ready || saving} onClick={() => void submit()}>
            {saving ? 'Saving…' : event ? 'Save changes' : 'Create event'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
