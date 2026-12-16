import { useState } from 'react'
import { Modal } from './ui'
import { formatTimeRange, CalendarEventLike } from './WeekCalendar'
import { RECRUITMENT_EVENT_KIND_LABELS, RecruitmentEventKind } from '../types/recruitment'
import { CheckCircle2, MapPin, User, Users } from 'lucide-react'

export interface EventDetailData extends CalendarEventLike {
  kind?: string
  host?: string
  description?: string
  location?: string
  attendees?: string[]
}

// Click an event → details + who's hosting/attending + an Attend toggle.
// `onToggleAttend` is supplied by the caller (staff write the attendees
// table directly; applicants go through the applicant_event_rsvp RPC).
export default function EventDetailModal({
  event,
  attendees,
  attending,
  onToggleAttend,
  onClose,
}: {
  event: EventDetailData | null
  /** Attendee display names · defaults to event.attendees when omitted. */
  attendees?: string[]
  attending?: boolean
  onToggleAttend?: (attend: boolean) => Promise<void> | void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)

  const toggle = async () => {
    if (!onToggleAttend || busy) return
    setBusy(true)
    try {
      await onToggleAttend(!attending)
    } finally {
      setBusy(false)
    }
  }

  const kind = (event?.kind || '') as RecruitmentEventKind
  const names = attendees ?? event?.attendees ?? []

  return (
    <Modal open={!!event} onClose={onClose} title={event ? RECRUITMENT_EVENT_KIND_LABELS[kind] || event.title || 'Event' : ''}>
      {event && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <span className="font-semibold text-ink">{formatTimeRange(event)}</span>
            {event.host && (
              <span className="inline-flex items-center gap-1"><User size={12} /> Hosted by {event.host}</span>
            )}
            {event.location && (
              <span className="inline-flex items-center gap-1"><MapPin size={12} /> {event.location}</span>
            )}
          </div>

          {event.description && (
            <p className="text-[13.5px] text-inkSoft leading-relaxed whitespace-pre-wrap">{event.description}</p>
          )}

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-2 flex items-center gap-1.5">
              <Users size={12} /> Attending · {names.length}
            </div>
            {names.length === 0 ? (
              <div className="text-[12.5px] text-muted">No one has confirmed yet.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {names.map((name, i) => (
                  <span key={`${name}-${i}`} className="chip bg-ivory border border-lineSoft text-inkSoft">{name}</span>
                ))}
              </div>
            )}
          </div>

          {onToggleAttend && (
            <button
              className={`w-full rounded-md border px-4 py-2.5 text-[13.5px] font-semibold transition-colors ${
                attending
                  ? 'border-sage/50 bg-sageSoft text-sage hover:bg-sageSoft/70'
                  : 'border-accent/40 bg-accentSoft text-accent hover:bg-accentSoft/70'
              }`}
              disabled={busy}
              onClick={() => void toggle()}
            >
              {busy ? 'Updating…' : attending ? (
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={15} /> You&apos;re attending — tap to cancel</span>
              ) : 'Attend'}
            </button>
          )}
        </div>
      )}
    </Modal>
  )
}
