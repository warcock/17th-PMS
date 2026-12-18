import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { usePermissions } from '../lib/permissions'
import { PageHeader, StatusChip, SectionLabel, EmptyState, SearchInput, GlideSelect } from '../components/ui'
import { formatDate, personById, personnelPath } from '../lib/seed'
import { parCounts } from '../lib/actions'
import { PAR_TYPE_LABELS, CAREER_EVENT_LABELS, CareerEvent, CareerEventType, Personnel, PersonnelActionRequest, Subdivision } from '../types'
import { useModuleTable } from '../lib/moduleDb'
import type { TrooperHoursRow, LoaHistoryRow } from '../types/records'
import { ApplicationRow, ApplicationInterviewRow, TraineeQueueRow, applicantDisplayName } from '../types/recruitment'
import {
  ArrowUpRight, ArrowRight, ChevronLeft, ChevronRight, ChevronDown,
  ClipboardList, Users, CalendarClock, UserCheck,
} from 'lucide-react'

// ─── Date helpers ────────────────────────────────────────────────────────────

function currentWeekKey() {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // Monday of this ISO week
  return d.toISOString().slice(0, 10)
}

/** Monday of the ISO week `offset` weeks from the current one (same key format as trooper_hours.week_start). */
function weekKey(offset: number) {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7)
  return d.toISOString().slice(0, 10)
}

function entryMinutes(e: TrooperHoursRow) {
  return (e.hours || 0) * 60 + (e.minutes || 0)
}

function fmtMinutes(total: number) {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}

function startOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

const OPEN_PAR_STATUSES = ['submitted', 'under_review', 'info_requested']
const ATTENTION_PAR_STATUSES = [...OPEN_PAR_STATUSES, 'approved']

// ─── Searchable officer picker · type to filter, click or Enter to select ────

interface OfficerOption {
  id: string
  fullName: string
  rank: string
  callsign: string
}

function OfficerPicker({
  officers,
  value,
  onChange,
}: {
  officers: OfficerOption[]
  value: string // personnel id
  onChange: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const selected = officers.find((o) => o.id === value)

  const q = query.trim().toLowerCase()
  const matches = q
    ? officers.filter((o) =>
        `${o.fullName} ${o.rank} ${o.callsign}`.toLowerCase().includes(q),
      )
    : officers

  const choose = (id: string) => {
    onChange(id)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="relative flex-1 min-w-0">
      <input
        className="input w-full"
        placeholder={selected ? `${selected.fullName} (${selected.rank})` : 'Type a name…'}
        value={open ? query : (selected ? `${selected.fullName} (${selected.rank})` : query)}
        onFocus={() => { setOpen(true); setQuery('') }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches.length === 1) choose(matches[0].id)
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && (
        <ul className="absolute z-30 left-0 right-0 top-full mt-1 card !p-1 max-h-56 overflow-y-auto data-lenis-prevent overscroll-contain">
          {matches.length === 0 && (
            <li className="px-3 py-2 text-[12px] text-muted">No matching officers</li>
          )}
          {matches.map((o) => (
            <li key={o.id} data-lenis-prevent>
              <button
                type="button"
                className={`w-full text-left px-3 py-2 rounded-md text-[13px] hover:bg-ivory/70 transition-colors ${o.id === value ? 'text-accent font-medium' : 'text-ink'}`}
                onMouseDown={(e) => { e.preventDefault(); choose(o.id) }}
              >
                {o.fullName}
                <span className="text-muted"> · {o.rank}{o.callsign ? ` · #${o.callsign}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ─── Command attention ───────────────────────────────────────────────────────

interface AttentionItem {
  id: string
  category: string
  title: string
  sub: string
  date: string
  status: string
  to: string
  tone?: 'amber' | 'brick'
}

function attentionItems({
  pars, overdueReturns, pendingApps, unscheduledInterviews, waitingTrainees, nameOf,
}: {
  pars: PersonnelActionRequest[]
  overdueReturns: { p: Personnel; until: string }[]
  pendingApps: ApplicationRow[]
  unscheduledInterviews: ApplicationRow[]
  waitingTrainees: TraineeQueueRow[]
  nameOf: (personnelId: string) => string
}): AttentionItem[] {
  const items: AttentionItem[] = []
  for (const par of pars) {
    const subject = nameOf(par.subjectId)
    items.push({
      id: `par-${par.id}`,
      category: par.status === 'approved' ? 'PAR approved' : 'PAR review',
      title: `${PAR_TYPE_LABELS[par.type]}${subject ? ` · ${subject}` : ''}`,
      sub: `${par.requesterName} · ${par.ref}`,
      date: par.submittedAt || par.createdAt || '',
      status: par.status,
      to: `/pars/${par.id}`,
      tone: par.type === 'termination' || par.type === 'suspension' ? 'brick' : undefined,
    })
  }
  for (const r of overdueReturns) {
    items.push({
      id: `loa-${r.p.id}`,
      category: 'Leave overdue',
      title: r.p.fullName,
      sub: `Expected return ${formatDate(r.until)}`,
      date: r.until,
      status: 'Overdue',
      to: personnelPath(r.p),
      tone: 'brick',
    })
  }
  for (const a of pendingApps) {
    items.push({
      id: `app-${a.id}`,
      category: 'Application',
      title: applicantDisplayName(a),
      sub: `Applied ${formatDate(a.applied_at?.slice(0, 10))}`,
      date: a.applied_at || '',
      status: a.status,
      to: `/applications/${a.id}`,
    })
  }
  for (const a of unscheduledInterviews) {
    items.push({
      id: `iv-${a.id}`,
      category: 'Interview',
      title: applicantDisplayName(a),
      sub: 'Accepted · no interview scheduled',
      date: a.decided_at || a.applied_at || '',
      status: 'interviewee',
      to: `/applications/${a.id}`,
    })
  }
  for (const t of waitingTrainees) {
    items.push({
      id: `tr-${t.id}`,
      category: 'Trainee',
      title: nameOf(t.personnel_id),
      sub: 'Waiting for field training assignment',
      date: t.added_at,
      status: t.status,
      to: '/trainees',
    })
  }
  return items.sort((a, b) => a.date.localeCompare(b.date))
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { db, loading } = useDatabase()
  const { userProfile } = useAuth()
  const { can } = usePermissions()

  const hoursTable = useModuleTable<TrooperHoursRow>('trooper_hours')
  const loaRows = useModuleTable<LoaHistoryRow>('personnel_loa_history')
  const applications = useModuleTable<ApplicationRow>('applications')
  const interviews = useModuleTable<ApplicationInterviewRow>('application_interviews')
  const traineeQueue = useModuleTable<TraineeQueueRow>('trainee_queue')

  const [actForm, setActForm] = useState({ personnelId: '', hours: '', minutes: '', note: '' })
  const [weekOffset, setWeekOffset] = useState(0)
  const [actType, setActType] = useState('')
  const [actPerson, setActPerson] = useState('')
  const [actRange, setActRange] = useState('')
  const [actShown, setActShown] = useState(8)

  // ── Personnel statistics · consistent counting rules, no double-counting ──
  const stats = useMemo(() => {
    if (!db) return null
    const countable = db.personnel.filter((p) => p.status !== 'Resigned' && p.status !== 'Terminated')
    const activeSworn = db.personnel.filter((p) => p.kind === 'officer' && p.status === 'Active')
    const activeCadets = db.personnel.filter((p) =>
      p.kind === 'cadet' && p.status === 'Active' && !db.cadetRecords.find((c) => c.personnelId === p.id)?.graduated)
    const suspended = countable.filter((p) => p.status === 'Suspended')
    const pars = parCounts(db)
    const openPars = db.pars.filter((p) => ATTENTION_PAR_STATUSES.includes(p.status))
    const approvedPars = db.pars.filter((p) => p.status === 'approved').length
    const vacant = db.vacantPositions.filter((v) => /vacant/i.test(v.status))
    return { activeSworn, activeCadets, suspended, pars, openPars, approvedPars, vacant, countable }
  }, [db])

  // ── Personnel on leave · LOA history rows + PAR fallback for older records ─
  const leaveData = useMemo(() => {
    if (!db) return []
    const today = startOfDay(new Date())
    return db.personnel
      .filter((p) => (p.kind === 'officer' || p.kind === 'trainee'))
      .map((p) => {
        const loa = loaRows.rows
          .filter((l) => l.personnel_id === p.id && (l.status === 'active' || l.status === 'approved') && !l.actual_return)
          .sort((a, b) => (b.request_date || '').localeCompare(a.request_date || ''))[0]
        const par = db.pars
          .filter((x) => x.type === 'loa' && x.subjectId === p.id && (x.status === 'completed' || x.status === 'approved'))
          .sort((a, b) => (b.completedAt || b.decidedAt || '').localeCompare(a.completedAt || a.decidedAt || ''))[0]
        if (!(p.status === 'LOA' || loa)) return null
        const since = loa?.start_date || par?.fields.startDate || ''
        const until = loa?.expected_return || par?.fields.returnDate || ''
        const start = since ? startOfDay(new Date(since + 'T00:00:00')) : null
        const ret = until ? startOfDay(new Date(until + 'T00:00:00')) : null
        let state: 'scheduled' | 'on_leave' | 'return_due' | 'overdue' | 'indefinite' = 'on_leave'
        if (!ret) state = 'indefinite'
        else if (ret < today) state = 'overdue'
        else if (start && start > today) state = 'scheduled'
        else if ((ret.getTime() - today.getTime()) / 86400000 <= 14) state = 'return_due'
        const rank = { overdue: 0, return_due: 1, on_leave: 2, scheduled: 3, indefinite: 4 }[state]
        const when = state === 'overdue' || state === 'return_due' ? ret!.getTime() : state === 'scheduled' ? (start?.getTime() ?? 0) : 0
        return { p, since, until, state, rank, when }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.rank - b.rank || a.when - b.when || a.p.fullName.localeCompare(b.p.fullName))
  }, [db, loaRows.rows])

  const overdueReturns = useMemo(
    () => leaveData.filter((l) => l.state === 'overdue').map((l) => ({ p: l.p, until: l.until })),
    [leaveData],
  )

  // ── Recent personnel activity · deduped, filtered, incrementally loaded ──
  const actEvents = useMemo(() => {
    if (!db) return [] as CareerEvent[]
    const seen = new Set<string>()
    const events = [...db.careerEvents]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .filter((e) => {
        const key = `${e.personnelId}|${e.type}|${e.title}|${e.date}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    const q = actPerson.trim().toLowerCase()
    const people = q
      ? db.personnel.filter((p) => `${p.fullName} ${p.callsign} ${p.rank}`.toLowerCase().includes(q))
      : db.personnel
    const cutoff = actRange === '30' ? 30 : actRange === '90' ? 90 : actRange === '365' ? 365 : null
    const limit = cutoff ? startOfDay(new Date()).getTime() - cutoff * 86400000 : null
    const filtered = events.filter((e) => {
      if (actType && e.type !== actType) return false
      if (limit && new Date(e.date + 'T00:00:00').getTime() < limit) return false
      if (q && !people.some((p) => p.id === e.personnelId)) return false
      return true
    })
    return filtered
  }, [db, actType, actPerson, actRange])

  // ── Command attention · permission-gated operational queue ──
  const attention = useMemo(() => {
    if (!db) return [] as AttentionItem[]
    const pendingPars = can('par.review')
      ? db.pars.filter((p) => OPEN_PAR_STATUSES.includes(p.status))
      : []
    const approvedPars = can('par.manage')
      ? db.pars.filter((p) => p.status === 'approved')
      : []
    const pendingApps = can('applications.review')
      ? applications.rows.filter((a) => a.status === 'pending_review')
          .sort((a, b) => a.applied_at.localeCompare(b.applied_at)).slice(0, 5)
      : []
    const interviewees = can('applications.review')
      ? applications.rows.filter((a) => a.status === 'interviewee')
      : []
    const scheduledAppIds = new Set(
      interviews.rows
        .filter((i) => i.scheduled_at && !i.completed_at)
        .map((i) => i.application_id),
    )
    const unscheduled = interviewees
      .filter((a) => !scheduledAppIds.has(a.id))
      .slice(0, 5)
    // Open queue rows whose personnel separated (resigned/terminated) no
    // longer count — the Trainees page retires them on next visit.
    const openQueue = traineeQueue.rows.filter((t) => {
      if (t.status !== 'waiting' && t.status !== 'in_training') return false
      const p = personById(db, t.personnel_id)
      return !(p && (p.status === 'Resigned' || p.status === 'Terminated'))
    })
    const waitingTrainees = can('trainees.manage')
      ? openQueue.filter((t) => t.status === 'waiting').slice(0, 5)
      : []
    const nameOf = (id: string) => {
      const p = personById(db, id)
      return p ? `${p.fullName}${p.callsign ? ` · #${p.callsign}` : ''}` : ''
    }
    return attentionItems({
      pars: [...pendingPars, ...approvedPars]
        .sort((a, b) => (a.submittedAt || a.createdAt || '').localeCompare(b.submittedAt || b.createdAt || ''))
        .slice(0, 8),
      overdueReturns: overdueReturns.slice(0, 5),
      pendingApps,
      unscheduledInterviews: unscheduled,
      waitingTrainees,
      nameOf,
    }).slice(0, 12)
  }, [db, can, applications.rows, interviews.rows, traineeQueue.rows, overdueReturns])

  // ── Weekly personnel hours · ISO week selector ──
  const selectedWeek = weekKey(weekOffset)
  const weekEntries = useMemo(
    () => hoursTable.rows.filter((r) => r.week_start === selectedWeek),
    [hoursTable.rows, selectedWeek],
  )

  const eligibleTroopers = useMemo(() => {
    if (!db) return []
    return db.personnel.filter((p) =>
      (p.kind === 'officer' || p.kind === 'trainee') && p.status !== 'Resigned' && p.status !== 'Terminated')
  }, [db])

  const topTroopers = useMemo(() => {
    const byPid = new Map<string, TrooperHoursRow[]>()
    for (const e of weekEntries) {
      const list = byPid.get(e.personnel_id) || []
      list.push(e)
      byPid.set(e.personnel_id, list)
    }
    return eligibleTroopers
      .map((p) => {
        const entries = byPid.get(p.id) || []
        const minutes = entries.reduce((s, e) => s + entryMinutes(e), 0)
        return { p, minutes }
      })
      .filter((t) => t.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes || a.p.fullName.localeCompare(b.p.fullName))
      .slice(0, 6)
  }, [eligibleTroopers, weekEntries])

  const canLog = can('personnel.edit')
  const logActivity = async () => {
    const h = Math.max(0, Math.floor(parseFloat(actForm.hours) || 0))
    const m = Math.min(59, Math.max(0, Math.floor(parseFloat(actForm.minutes) || 0)))
    if (!actForm.personnelId || (h === 0 && m === 0)) return
    try {
      await hoursTable.insert({
        personnel_id: actForm.personnelId,
        week_start: currentWeekKey(),
        hours: h,
        minutes: m,
        note: actForm.note.trim(),
        logged_by: userProfile?.display_name || 'Supervisor',
      })
      setActForm({ personnelId: '', hours: '', minutes: '', note: '' })
    } catch {
      // RLS denial or network error · leave the form as-is
    }
  }

  // ── Recruitment summary · live pipeline counts ──
  const recruitment = useMemo(() => {
    if (!db) return null
    const apps = applications.rows
    const byStatus = (s: string) => apps.filter((a) => a.status === s).length
    // Same separation rule as the attention queue: resigned/terminated
    // personnel drop out of the open trainee counts.
    const openQueue = traineeQueue.rows.filter((t) => {
      if (t.status !== 'waiting' && t.status !== 'in_training') return false
      const p = db.personnel.find((x) => x.id === t.personnel_id)
      return !(p && (p.status === 'Resigned' || p.status === 'Terminated'))
    })
    return {
      pendingReview: byStatus('pending_review'),
      interviewee: byStatus('interviewee'),
      trainee: byStatus('trainee'),
      queueWaiting: openQueue.filter((t) => t.status === 'waiting').length,
      queueTraining: openQueue.filter((t) => t.status === 'in_training').length,
      cadets: db.personnel.filter((p) =>
        p.kind === 'cadet' && p.status === 'Active' && !db.cadetRecords.find((c) => c.personnelId === p.id)?.graduated).length,
    }
  }, [db, applications.rows, traineeQueue.rows])

  // ── Organizational overview ──
  const org = useMemo(() => {
    if (!db) return null
    const activeSubs = db.subdivisions.filter((s) => s.status === 'Active')
    const memberCount = (s: Subdivision) => s.members.filter((m) => !m.endedOn).length
    const leaders = (s: Subdivision) => s.leadership.filter((l) => !l.endedOn)
    const totalMembers = activeSubs.reduce((n, s) => n + memberCount(s), 0)
    const unmanned = activeSubs.filter((s) => leaders(s).length === 0).length
    const rows = [...activeSubs]
      .map((s) => ({ s, members: memberCount(s), leaderNames: leaders(s).map((l) => personById(db, l.personnelId)?.fullName || 'Unknown').slice(0, 2) }))
      .sort((a, b) => b.members - a.members || a.s.name.localeCompare(b.s.name))
    return { activeSubs, totalMembers, unmanned, rows }
  }, [db])

  const recentDiscipline = useMemo(() => {
    if (!db) return []
    return [...db.disciplinaryRecords]
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
      .slice(0, 5)
  }, [db])

  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  const firstName = userProfile?.display_name?.split(' ')[0] || 'Commander'

  const canSeePersonnel = can('personnel.view')
  const canSeeRecruitment = can('applications.view') || can('trainees.view') || can('cadets.manage')
  const canSeeDiscipline = can('discipline.view')

  // Sparse-dashboard detection · when the recruitment pipeline widget is
  // hidden and there's no recent activity to fill the page, pull
  // "Department organization" up into the right rail so it isn't stranded at
  // the bottom under a mostly-empty main grid.
  const showOrg = canSeePersonnel && !!org
  const activityEmpty = !canSeePersonnel || actEvents.length === 0
  const orgUpTop = showOrg && !(canSeeRecruitment && recruitment) && activityEmpty

  if (loading || !db || !stats) {
    return (
      <div>
        <PageHeader eyebrow={today} title={`Welcome back, ${firstName}.`} titleClassName="font-sans" />
        <div className="card p-10 text-center text-[13px] text-muted">Loading department overview…</div>
      </div>
    )
  }

  const attentionVisible = can('par.review') || can('par.manage') || can('applications.review') || can('trainees.manage') || overdueReturns.length > 0

  const orgSection = showOrg ? (
    <section>
      <SectionLabel right={<Link to="/subdivisions" className="link text-[12px] inline-flex items-center gap-1">Structure <ArrowRight size={13} /></Link>}>
        Department organization
      </SectionLabel>
      <div className="card p-5">
        <div className="flex flex-wrap gap-x-8 gap-y-2 pb-4 border-b border-lineSoft/70">
          <div>
            <span className="font-serif text-[22px] font-semibold tabular-nums">{org!.activeSubs.length}</span>
            <span className="text-[11px] uppercase tracking-micro text-muted ml-2">active subdivisions</span>
          </div>
          <div>
            <span className="font-serif text-[22px] font-semibold tabular-nums">{org!.totalMembers}</span>
            <span className="text-[11px] uppercase tracking-micro text-muted ml-2">assigned members</span>
          </div>
          <div>
            <span className="font-serif text-[22px] font-semibold tabular-nums">{org!.unmanned}</span>
            <span className="text-[11px] uppercase tracking-micro text-muted ml-2">without leadership</span>
          </div>
        </div>
        <div className="divide-y divide-lineSoft/60 mt-1">
          {org!.rows.length === 0 && <div className="py-4 text-[12.5px] text-muted">No active subdivisions.</div>}
          {org!.rows.slice(0, 8).map(({ s, members, leaderNames }) => (
            <Link key={s.id} to="/subdivisions" className="flex items-center gap-4 py-2.5 hover:bg-ivory/40 -mx-2 px-2 rounded-md transition-colors">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium text-ink truncate">{s.name}</div>
                <div className="text-[11.5px] text-muted truncate">
                  {leaderNames.length ? `Led by ${leaderNames.join(', ')}` : 'No assigned leadership'}
                </div>
              </div>
              <span className="text-[12.5px] font-semibold tabular-nums text-ink">{members}</span>
              <span className="text-[10px] font-semibold uppercase tracking-micro text-muted w-12 text-right">members</span>
            </Link>
          ))}
          {org!.rows.length > 8 && (
            <Link to="/subdivisions" className="block py-2.5 text-[12px] text-accent hover:underline">
              +{org!.rows.length - 8} more subdivisions
            </Link>
          )}
        </div>
      </div>
    </section>
  ) : null

  return (
    <div>
      <PageHeader
        eyebrow={today}
        title={`Welcome back, ${firstName}.`}
        titleClassName="font-sans"
        sub="Department overview — personnel strength, outstanding administrative matters and organizational readiness."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can('par.submit') && (
              <Link to="/pars/new" className="btn-primary">
                New PAR request <ArrowUpRight size={15} />
              </Link>
            )}
            {can('personnel.edit') && (
              <Link to="/personnel" className="btn-ghost">
                <Users size={14} /> Personnel files
              </Link>
            )}
            {can('applications.review') && (
              <Link to="/applications?status=pending_review" className="btn-ghost">
                <ClipboardList size={14} /> Review applications
              </Link>
            )}
          </div>
        }
      />

      {/* ── Primary overview · two featured totals + secondary ledger ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <Link
          to="/personnel?status=Active&view=register"
          className="card px-6 py-5 group hover:border-accent/40 transition-colors flex items-end justify-between"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted">Active sworn personnel</div>
            <div className="font-serif text-[44px] font-semibold leading-none text-ink tabular-nums mt-2 group-hover:text-accent transition-colors">
              {stats.activeSworn.length}
            </div>
            <div className="text-[12px] text-muted mt-2">commissioned officers on active duty</div>
          </div>
          <ArrowUpRight size={18} className="text-muted group-hover:text-accent transition-colors mb-1" />
        </Link>
        <Link
          to="/cadets"
          className="card px-6 py-5 group hover:border-accent/40 transition-colors flex items-end justify-between"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted">Active cadets</div>
            <div className="font-serif text-[44px] font-semibold leading-none text-ink tabular-nums mt-2 group-hover:text-accent transition-colors">
              {stats.activeCadets.length}
            </div>
            <div className="text-[12px] text-muted mt-2">in cadet phase</div>
          </div>
          <ArrowUpRight size={18} className="text-muted group-hover:text-accent transition-colors mb-1" />
        </Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 border border-line divide-x divide-line bg-surface mb-8">
        {[
          {
            label: 'On leave',
            value: leaveData.length,
            sub: leaveData.some((l) => l.state === 'overdue') ? `${leaveData.filter((l) => l.state === 'overdue').length} overdue` : 'LOA · absent',
            to: '/personnel?status=LOA&view=register',
          },
          {
            label: 'Suspended',
            value: stats.suspended.length,
            sub: 'current status',
            to: '/personnel?status=Suspended&view=register',
          },
          {
            label: 'Open PARs',
            value: stats.openPars.length,
            sub: `${stats.pars.pending} awaiting review · ${stats.approvedPars} approved`,
            to: '/pars?tab=open',
          },
          {
            label: 'Vacant billets',
            value: stats.vacant.length,
            sub: 'unfilled roster slots',
            to: '/personnel',
          },
        ].map((h) => (
          <Link key={h.label} to={h.to} className="group px-4 py-3.5 hover:bg-ivory/60 transition-colors">
            <div className="text-[24px] font-semibold leading-none text-ink tabular-nums group-hover:text-accent transition-colors">{h.value}</div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted mt-1.5">{h.label}</div>
            <div className="text-[11px] text-muted/80 mt-0.5 truncate">{h.sub}</div>
          </Link>
        ))}
      </div>

      {/* ── Main grid ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left · command attention + activity */}
        <div className="xl:col-span-7 space-y-6">
          {attentionVisible && (
            <section>
              <SectionLabel right={
                <span className="text-[11px] text-muted">{attention.length} item{attention.length === 1 ? '' : 's'} need{attention.length === 1 ? 's' : ''} attention</span>
              }>
                Command attention
              </SectionLabel>
              <div className="card divide-y divide-lineSoft/70">
                {attention.length === 0 && (
                  <EmptyState title="Nothing outstanding" sub="No pending reviews, overdue returns or scheduling matters require attention." />
                )}
                {attention.map((item) => (
                  <Link key={item.id} to={item.to} className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.tone === 'brick' ? 'bg-brick' : 'bg-amber'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-micro text-muted">{item.category}</span>
                        {item.tone === 'brick' && <StatusChip status="Overdue" />}
                      </div>
                      <div className="text-[13.5px] font-medium text-ink truncate">{item.title}</div>
                      <div className="text-[12px] text-muted truncate">{item.sub}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-muted tabular-nums">{formatDate(item.date?.slice(0, 10))}</div>
                      <StatusChip status={item.status} />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Recent personnel activity */}
          {canSeePersonnel && (
            <section>
              <SectionLabel right={<Link to="/career" className="link text-[12px] inline-flex items-center gap-1">Full register <ArrowRight size={13} /></Link>}>
                Recent personnel activity
              </SectionLabel>
              <div className="flex flex-wrap items-center gap-2.5 mb-3">
                <SearchInput value={actPerson} onChange={(v) => { setActPerson(v); setActShown(8) }} placeholder="Personnel name or badge…" className="w-full sm:w-60" />
                <GlideSelect
                  className="w-44"
                  placeholder="All activity"
                  options={[{ value: '', label: '· All activity ·' }, ...Object.entries(CAREER_EVENT_LABELS).map(([k, v]) => ({ value: k, label: v }))]}
                  value={actType}
                  onChange={(v) => { setActType(v); setActShown(8) }}
                />
                <GlideSelect
                  className="w-32"
                  options={[
                    { value: '', label: 'All time' },
                    { value: '30', label: 'Last 30 days' },
                    { value: '90', label: 'Last 90 days' },
                    { value: '365', label: 'Last year' },
                  ]}
                  value={actRange}
                  onChange={(v) => { setActRange(v); setActShown(8) }}
                />
              </div>
              <div className="card divide-y divide-lineSoft/70">
                {actEvents.length === 0 && (
                  <EmptyState title="No recorded activity" sub="Personnel actions will appear here as they are recorded." />
                )}
                {actEvents.slice(0, actShown).map((e) => {
                  const p = personById(db, e.personnelId)
                  const parRef = e.parId ? db.pars.find((x) => x.id === e.parId)?.ref : null
                  return (
                    <Link
                      key={e.id}
                      to={p ? personnelPath(p) : '#'}
                      className="flex items-start gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors"
                    >
                      <div className="w-14 shrink-0 pt-0.5">
                        <div className="text-[11px] font-semibold text-muted tabular-nums">{formatDate(e.date)}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium text-ink truncate">{e.title}</div>
                        <div className="text-[12px] text-muted truncate">
                          {p ? `${p.fullName} · #${p.callsign}` : 'Unknown personnel'}
                          {e.previousDetail && e.newDetail ? ` · ${e.previousDetail} → ${e.newDetail}` : e.description ? ` · ${e.description}` : ''}
                          {e.authority ? ` · ${e.authority}` : ''}
                          {parRef ? ` · ${parRef}` : ''}
                        </div>
                      </div>
                      <StatusChip status={CAREER_EVENT_LABELS[e.type as CareerEventType] || e.type} />
                    </Link>
                  )
                })}
                {actEvents.length > actShown && (
                  <button
                    className="w-full px-5 py-2.5 text-[12.5px] font-medium text-accent hover:bg-ivory/40 transition-colors flex items-center justify-center gap-1.5"
                    onClick={() => setActShown((n) => n + 8)}
                  >
                    <ChevronDown size={14} /> Show {Math.min(8, actEvents.length - actShown)} more of {actEvents.length - actShown} older entries
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right · leave, hours, recruitment */}
        <div className="xl:col-span-5 space-y-6">
          {/* Personnel on leave */}
          {canSeePersonnel && (
            <section>
              <SectionLabel right={<Link to="/personnel?status=LOA&view=register" className="link text-[12px] inline-flex items-center gap-1">Leave register <ArrowRight size={13} /></Link>}>
                Personnel on leave
              </SectionLabel>
              <div className="card divide-y divide-lineSoft/70">
                {leaveData.length === 0 && (
                  <EmptyState title="Everyone is on duty" sub="No personnel currently on leave of absence." />
                )}
                {leaveData.map(({ p, since, until, state }) => (
                  <Link key={p.id} to={personnelPath(p)} className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink truncate">{p.fullName}</div>
                      <div className="text-[11.5px] text-muted truncate">
                        {[p.rank, p.callsign ? `#${p.callsign}` : '', since ? `since ${formatDate(since)}` : ''].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[9.5px] font-semibold uppercase tracking-micro text-muted">{state === 'scheduled' ? 'starts' : state === 'indefinite' ? 'status' : 'return'}</div>
                      <div className={`text-[12.5px] font-semibold tabular-nums ${state === 'overdue' ? 'text-brick' : state === 'return_due' ? 'text-amber' : 'text-ink'}`}>
                        {state === 'scheduled' ? formatDate(since) : state === 'indefinite' ? 'Indefinite' : until ? formatDate(until) : '—'}
                      </div>
                      {state !== 'on_leave' && <StatusChip status={state === 'return_due' ? 'Return due' : state === 'scheduled' ? 'Scheduled' : state === 'overdue' ? 'Overdue' : 'Indefinite'} />}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Weekly personnel hours */}
          <section className="card p-5">
            <div className="flex items-center justify-between mb-1">
              <SectionLabel>Personnel hours · weekly</SectionLabel>
              <div className="flex items-center gap-1">
                <button className="btn-ghost btn-sm !px-1.5" onClick={() => setWeekOffset((w) => w - 1)} aria-label="Previous week"><ChevronLeft size={14} /></button>
                {weekOffset !== 0 && (
                  <button className="btn-ghost btn-sm !px-2 !py-1 text-[11px]" onClick={() => setWeekOffset(0)}>This week</button>
                )}
                <button className="btn-ghost btn-sm !px-1.5" onClick={() => setWeekOffset((w) => w + 1)} aria-label="Next week"><ChevronRight size={14} /></button>
              </div>
            </div>
            <div className="text-[11px] text-muted mb-3">Week of {formatDate(selectedWeek)}{weekOffset === 0 ? ' · current' : ''}</div>
            {hoursTable.error && <div className="text-[12px] text-brick mb-2">Hours data could not be loaded.</div>}
            {topTroopers.length === 0 ? (
              <p className="text-[12px] text-muted">{weekEntries.length === 0 ? 'No hours logged this week yet.' : 'No eligible personnel recorded hours.'}</p>
            ) : (
              <ol className="divide-y divide-lineSoft/60">
                {topTroopers.map(({ p, minutes }, i) => (
                  <li key={p.id}>
                    <Link to={personnelPath(p)} className="flex items-center gap-3 py-2.5 hover:bg-ivory/40 -mx-2 px-2 rounded-md transition-colors">
                      <span className={`text-[15px] font-semibold w-6 text-center tabular-nums ${i === 0 ? 'text-amber' : i < 3 ? 'text-ink' : 'text-muted'}`}>
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium text-ink truncate">{p.fullName}</div>
                        <div className="text-[11px] font-mono uppercase tracking-micro text-muted">
                          {[p.rank || 'Trooper', p.callsign ? `#${p.callsign}` : ''].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <span className="text-[15px] font-semibold tabular-nums text-ink">{fmtMinutes(minutes)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
            {canLog && (
              <div className="mt-4 pt-4 border-t border-lineSoft/70 space-y-2.5">
                <div className="eyebrow">Log hours · Sgt and above</div>
                <div className="flex gap-2">
                  <OfficerPicker
                    officers={eligibleTroopers}
                    value={actForm.personnelId}
                    onChange={(id) => setActForm({ ...actForm, personnelId: id })}
                  />
                  <input
                    type="number" min={0} step={1} placeholder="Hrs"
                    className="input w-16"
                    value={actForm.hours}
                    onChange={(e) => setActForm({ ...actForm, hours: e.target.value })}
                  />
                  <input
                    type="number" min={0} max={59} step={1} placeholder="Min"
                    className="input w-16"
                    value={actForm.minutes}
                    onChange={(e) => setActForm({ ...actForm, minutes: e.target.value })}
                  />
                  <button
                    className="btn-ghost btn-sm shrink-0"
                    onClick={logActivity}
                    disabled={!actForm.personnelId || !((parseInt(actForm.hours) || 0) > 0 || (parseInt(actForm.minutes) || 0) > 0)}
                  >
                    Log
                  </button>
                </div>
                <input
                  className="input"
                  placeholder="Note (optional) · e.g. Patrol shift, warrant service, training…"
                  value={actForm.note}
                  onChange={(e) => setActForm({ ...actForm, note: e.target.value })}
                />
              </div>
            )}
          </section>

          {/* Sparse dashboards pull the org chart up into the right rail */}
          {orgUpTop && orgSection}

          {/* Recruitment overview */}
          {canSeeRecruitment && recruitment && (
            <section>
              <SectionLabel right={<Link to="/applications" className="link text-[12px] inline-flex items-center gap-1">Pipeline <ArrowRight size={13} /></Link>}>
                Recruitment pipeline
              </SectionLabel>
              <div className="card divide-y divide-lineSoft/70">
                {can('applications.review') && (
                  <>
                    <Link to="/applications?status=pending_review" className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                      <ClipboardList size={15} className="text-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink">Applications awaiting review</div>
                        <div className="text-[11.5px] text-muted">New submissions in the queue</div>
                      </div>
                      <span className="text-[16px] font-semibold tabular-nums text-ink">{recruitment.pendingReview}</span>
                    </Link>
                    <Link to="/applications?status=interviewee" className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                      <CalendarClock size={15} className="text-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink">Interview stage</div>
                        <div className="text-[11.5px] text-muted">Accepted applicants being interviewed</div>
                      </div>
                      <span className="text-[16px] font-semibold tabular-nums text-ink">{recruitment.interviewee}</span>
                    </Link>
                  </>
                )}
                {can('trainees.view') && (
                  <>
                    <Link to="/trainees" className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                      <UserCheck size={15} className="text-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink">Trainee queue</div>
                        <div className="text-[11.5px] text-muted">{recruitment.queueWaiting} waiting · {recruitment.queueTraining} in training</div>
                      </div>
                      <span className="text-[16px] font-semibold tabular-nums text-ink">{recruitment.queueWaiting + recruitment.queueTraining}</span>
                    </Link>
                    <Link to="/cadets" className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                      <Users size={15} className="text-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink">Active cadets</div>
                        <div className="text-[11.5px] text-muted">Academy roster · {recruitment.trainee} in trainee pipeline</div>
                      </div>
                      <span className="text-[16px] font-semibold tabular-nums text-ink">{recruitment.cadets}</span>
                    </Link>
                  </>
                )}
                {!can('applications.review') && can('trainees.view') && recruitment.queueWaiting + recruitment.queueTraining === 0 && recruitment.cadets === 0 && (
                  <div className="px-5 py-4 text-[12.5px] text-muted">No active recruitment pipeline.</div>
                )}
              </div>
            </section>
          )}

          {/* Latest disciplinary entries · same rail width as recruitment */}
          {canSeeDiscipline && (
            <section>
              <SectionLabel right={<Link to="/discipline" className="link text-[12px] inline-flex items-center gap-1">Register <ArrowRight size={13} /></Link>}>
                Latest disciplinary entries
              </SectionLabel>
              <div className="card divide-y divide-lineSoft/70">
                {recentDiscipline.length === 0 && <EmptyState title="Register is clear" sub="No disciplinary records on file." />}
                {recentDiscipline.map((d) => {
                  const p = personById(db, d.personnelId)
                  return (
                    <div key={d.id} className="flex items-center gap-4 px-5 py-3">
                      <StatusChip status={d.severity} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink truncate">{d.actionType}</div>
                        <div className="text-[11.5px] text-muted truncate">{p?.fullName || 'Unknown'} · {formatDate(d.issuedOn)}</div>
                      </div>
                      <StatusChip status={d.status} />
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* ── Lower section · organizational overview ── */}
      {!orgUpTop && showOrg && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          {orgSection}
        </div>
      )}
    </div>
  )
}
