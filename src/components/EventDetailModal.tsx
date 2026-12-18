import { useState } from 'react'
import { Modal, GlideSelect } from './ui'
import { formatTimeRange, kindOf, EVENT_KIND_STYLES, ScheduleEventLike } from './ScheduleCalendar'
import {
  RecruitmentEventKind, RECRUITMENT_EVENT_KIND_LABELS,
  RecruitmentAttendeeStatus, RECRUITMENT_ATTENDEE_STATUS_LABELS,
} from '../types/recruitment'
import { CheckCircle2, Clock, MapPin, User, Users, CalendarClock, Eye, UserCheck } from 'lucide-react'

// ─── Shared event detail modal ───────────────────────────────────────────────
// Staff see the full record + attendance management; applicants see a trimmed
// view (staff attendees + count only — other applicants stay private).

export interface EventAttendeeView {
  id: string
  name: string
  status: RecruitmentAttendeeStatus
  key?: string
}

export interface EventDetailData extends ScheduleEventLike {
  kind?: string
  title: string
  host?: string
  assigned_to?: string
  description?: string
  location?: string
  timezone?: string
  status?: string
  published?: boolean
  rsvp_enabled?: boolean
  max_attendees?: number | null
  attendee_count?: number
  cancelled_by?: string
  my_status?: RecruitmentAttendeeStatus | null
  application?: { name: string; reference?: string } | null
}

const RSVP_STATUSES: RecruitmentAttendeeStatus[] = ['going', 'not_going', 'awaiting', 'attended', 'absent', 'excused']

function CopyAnnouncementButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard unavailable */ }
  }
  return (
    <button type="button" className="btn-ghost btn-sm" onClick={() => void copy()}>
      {copied ? 'Copied ✓' : label}
    </button>
  )
}

function durationLabel(e: ScheduleEventLike): string {
  if (!e.ends_at) return ''
  const ms = new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime()
  if (Number.isNaN(ms) || ms <= 0) return ''
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

function tzLabel(tz?: string): string {
  if (!tz) return ''
  try {
    const off = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || ''
    return off ? `${tz} (${off.replace('GMT', 'UTC')})` : tz
  } catch {
    return tz
  }
}

export default function EventDetailModal({
  event,
  audience = 'staff',
  attendees = [],
  myStatus,
  canManage = false,
  busy = false,
  onRsvp,
  onSetAttendeeStatus,
  onEdit,
  onCancelEvent,
  onReinstate,
  onDelete,
  announcement,
  actionError,
  onClose,
}: {
  event: EventDetailData | null
  audience?: 'staff' | 'applicant'
  attendees?: EventAttendeeView[]
  /** Caller's own attendee row status, when they have one. */
  myStatus?: RecruitmentAttendeeStatus | null
  canManage?: boolean
  busy?: boolean
  /** Applicant/staff RSVP: true = attend, false = withdraw. */
  onRsvp?: (attend: boolean) => Promise<void> | void
  /** Staff: mark an attendee's response/attendance status. */
  onSetAttendeeStatus?: (attendeeId: string, status: RecruitmentAttendeeStatus) => Promise<void> | void
  onEdit?: () => void
  onCancelEvent?: () => void
  onReinstate?: () => void
  onDelete?: () => void
  /** Staff-only Discord announcement template with a copy button. */
  announcement?: { label: string; text: string } | null
  /** Inline error from the last RSVP attempt, if any. */
  actionError?: string | null
  onClose: () => void
}) {
  const [rsvpBusy, setRsvpBusy] = useState(false)

  const rsvp = async (attend: boolean) => {
    if (!onRsvp || rsvpBusy) return
    setRsvpBusy(true)
    try { await onRsvp(attend) } catch { /* parent surfaces the error via actionError */ } finally { setRsvpBusy(false) }
  }

  if (!event) return null

  const k = kindOf(event)
  const kind = k as RecruitmentEventKind
  const st = EVENT_KIND_STYLES[k]
  const cancelled = event.status === 'cancelled'
  const isStaff = audience === 'staff'
  const attending = myStatus === 'going' || myStatus === 'attended' || myStatus === 'awaiting'
  const rsvpAllowed = !!event.rsvp_enabled && !cancelled
  const spotsLeft = event.max_attendees != null
    ? Math.max(0, event.max_attendees - (event.attendee_count ?? attendees.filter((a) => ['going', 'attended', 'awaiting'].includes(a.status)).length))
    : null

  const attendeeRows = attendees

  return (
    <Modal
      open={!!event}
      onClose={onClose}
      title={event.title || RECRUITMENT_EVENT_KIND_LABELS[kind]}
    >
      <div className="space-y-5">
        {/* headline meta */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip ${st.chip} ${st.chipText} border`}>
            <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
            {RECRUITMENT_EVENT_KIND_LABELS[kind]}
          </span>
          {cancelled && <span className="chip bg-brick/10 text-brick border border-brick/20">Cancelled</span>}
          {!event.published && isStaff && <span className="chip bg-amber/10 text-amber border border-amber/20">Draft · staff only</span>}
          {event.published === false && !isStaff && null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-[13px]">
          <div className="flex items-start gap-2.5">
            <CalendarClock size={15} className="text-muted mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-ink">{new Date(event.starts_at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>
              <div className="text-[12px] text-muted mt-0.5">
                {formatTimeRange(event)}
                {durationLabel(event) && <span> · {durationLabel(event)}</span>}
              </div>
              {event.timezone && <div className="text-[11px] text-muted mt-0.5">Scheduled in {tzLabel(event.timezone)}</div>}
            </div>
          </div>
          {event.location && (
            <div className="flex items-start gap-2.5">
              <MapPin size={15} className="text-muted mt-0.5 shrink-0" />
              <div>
                <div className="text-[11px] uppercase tracking-micro text-muted">Location</div>
                <div className="text-ink">{event.location}</div>
              </div>
            </div>
          )}
          {event.host && (
            <div className="flex items-start gap-2.5">
              <User size={15} className="text-muted mt-0.5 shrink-0" />
              <div>
                <div className="text-[11px] uppercase tracking-micro text-muted">{isStaff ? 'Organizer' : 'Hosted by'}</div>
                <div className="text-ink">{event.host}</div>
              </div>
            </div>
          )}
          {event.assigned_to && (
            <div className="flex items-start gap-2.5">
              <UserCheck size={15} className="text-muted mt-0.5 shrink-0" />
              <div>
                <div className="text-[11px] uppercase tracking-micro text-muted">{kind === 'interview' ? 'Interviewer' : 'Assigned'}</div>
                <div className="text-ink">{event.assigned_to}</div>
              </div>
            </div>
          )}
          {event.application && (
            <div className="flex items-start gap-2.5">
              <User size={15} className="text-muted mt-0.5 shrink-0" />
              <div>
                <div className="text-[11px] uppercase tracking-micro text-muted">Applicant</div>
                <div className="text-ink">{event.application.name}{event.application.reference ? <span className="text-muted font-mono text-[11px]"> · {event.application.reference}</span> : null}</div>
              </div>
            </div>
          )}
        </div>

        {cancelled && event.status === 'cancelled' && (
          <div className="rounded-lg border border-brick/20 bg-brickSoft/50 px-4 py-2.5 text-[12.5px] text-brick">
            This event was cancelled{event.cancelled_by ? ` by ${event.cancelled_by}` : ''}.
          </div>
        )}

        {event.description && (
          <p className="text-[13.5px] text-inkSoft leading-relaxed whitespace-pre-wrap">{event.description}</p>
        )}

        {/* attendance */}
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-2 flex items-center gap-1.5">
            <Users size={12} />
            {isStaff ? `Participants · ${attendeeRows.length}` : `Who's attending · ${event.attendee_count ?? attendeeRows.length}`}
            {spotsLeft != null && <span className="normal-case font-normal">· {spotsLeft} spot{spotsLeft === 1 ? '' : 's'} left</span>}
          </div>
          {attendeeRows.length === 0 ? (
            <div className="text-[12.5px] text-muted">No confirmed attendees yet.</div>
          ) : (
            <div className="space-y-1.5">
              {attendeeRows.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-lg border border-lineSoft/70 bg-ivory/40 px-3 py-1.5">
                  <span className="text-[13px] text-ink flex-1 truncate">{a.name}</span>
                  {isStaff && onSetAttendeeStatus ? (
                    <GlideSelect
                      className="w-40 shrink-0"
                      options={RSVP_STATUSES.map((s) => ({ value: s, label: RECRUITMENT_ATTENDEE_STATUS_LABELS[s] }))}
                      value={a.status}
                      onChange={(v) => void onSetAttendeeStatus(a.id, v as RecruitmentAttendeeStatus)}
                    />
                  ) : (
                    <span className="text-[11px] text-muted">{RECRUITMENT_ATTENDEE_STATUS_LABELS[a.status]}</span>
                  )}
                </div>
              ))}
            </div>
          )}
          {!isStaff && event.my_status != null && event.my_status !== 'going' && (
            <div className="text-[11.5px] text-muted mt-1.5">Your response: {RECRUITMENT_ATTENDEE_STATUS_LABELS[event.my_status]}</div>
          )}
        </div>

        {/* actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {actionError && <div className="w-full text-[12px] text-brick">{actionError}</div>}
          {isStaff && announcement && (
            <CopyAnnouncementButton label={announcement.label} text={announcement.text} />
          )}
          {isStaff && canManage && !cancelled && (
            <>
              {onEdit && <button className="btn-primary btn-sm" onClick={onEdit} disabled={busy}>Edit event</button>}
              {onCancelEvent && (
                <button className="btn-ghost btn-sm text-brick" onClick={onCancelEvent} disabled={busy}>
                  <Clock size={12} /> Cancel event
                </button>
              )}
              {onDelete && (
                <button className="btn-ghost btn-sm text-brick ml-auto" onClick={onDelete} disabled={busy}>Delete</button>
              )}
            </>
          )}
          {isStaff && canManage && cancelled && onReinstate && (
            <button className="btn-primary btn-sm" onClick={onReinstate} disabled={busy}>Mark as scheduled</button>
          )}
          {isStaff && onRsvp && rsvpAllowed && (
            <button
              className={`btn-sm rounded-md border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                attending
                  ? 'border-sage/50 bg-sageSoft text-sage hover:bg-sage/20'
                  : 'border-accent/40 bg-accentSoft text-accent hover:bg-accent/15'
              }`}
              disabled={rsvpBusy || busy}
              onClick={() => void rsvp(!attending)}
            >
              {rsvpBusy ? 'Updating…' : attending ? "You're attending — withdraw" : "I'll attend"}
            </button>
          )}
          {!isStaff && onRsvp && rsvpAllowed && (
            <button
              className={`flex-1 rounded-md border px-4 py-2.5 text-[13.5px] font-semibold transition-colors ${
                attending
                  ? 'border-sage/50 bg-sageSoft text-sage hover:bg-sage/20'
                  : 'border-accent/40 bg-accentSoft text-accent hover:bg-accent/15'
              }`}
              disabled={rsvpBusy || busy}
              onClick={() => void rsvp(!attending)}
            >
              {rsvpBusy ? 'Updating…' : attending ? (
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={15} /> You&apos;re attending — tap to withdraw</span>
              ) : 'I&apos;ll attend'}
            </button>
          )}
          {!isStaff && !rsvpAllowed && !cancelled && (
            <div className="text-[12px] text-muted flex items-center gap-1.5"><Eye size={13} /> Responses are closed for this event.</div>
          )}
        </div>
      </div>
    </Modal>
  )
}
