import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, StatusChip, SectionLabel, EmptyState } from '../components/ui'
import { formatDate, personById } from '../lib/seed'
import { parCounts } from '../lib/actions'
import { PAR_TYPE_LABELS, can } from '../types'
import { useModuleTable } from '../lib/moduleDb'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import type { TrooperHoursRow, LoaHistoryRow } from '../types/records'
import { ApplicationRow, APPLICATION_STATUS_LABELS, applicantDisplayName } from '../types/recruitment'
import { ArrowUpRight, ArrowRight } from 'lucide-react'

// ─── Trooper weekly hours · logged by supervisors+, stored in Supabase ───────

function currentWeekKey() {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // Monday of this ISO week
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

function fmtDay(iso: string) {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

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

export default function Dashboard() {
  const { db } = useDatabase()
  const { userProfile, role } = useAuth()
  const canLog = can(role, 'personnel.edit') // supervisors and above
  const hoursTable = useModuleTable<TrooperHoursRow>('trooper_hours')
  const [actForm, setActForm] = useState({ personnelId: '', hours: '', minutes: '', note: '' })

  const stats = useMemo(() => {
    if (!db) return null
    const officers = db.personnel.filter((p) => p.kind === 'officer')
    const cadets = db.personnel.filter((p) => p.kind === 'cadet' && !db.cadetRecords.find((c) => c.personnelId === p.id)?.graduated)
    const active = officers.filter((p) => p.status === 'Active')
    const loa = officers.filter((p) => p.status === 'LOA')
    const suspended = officers.filter((p) => p.status === 'Suspended')
    const pars = parCounts(db)
    const vacant = db.vacantPositions.filter((v) => /vacant/i.test(v.status))
    return { officers, cadets, active, loa, suspended, pars, vacant, total: db.personnel.length }
  }, [db])

  // officers on leave — synced from LOA history rows (filed manually or via
  // approved PARs) with PAR fields as fallback for older records
  const loaRows = useModuleTable<LoaHistoryRow>('personnel_loa_history')
  const applications = useModuleTable<ApplicationRow>('applications')
  // live-refresh the pending-applications widget when a new application lands
  useEffect(() => {
    if (isDevelopmentMode) return
    const ch = supabase
      .channel('dashboard-applications')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, () => void applications.refresh())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [applications.refresh])
  const leaveData = useMemo(() => {
    if (!db) return []
    return db.personnel
      .filter((p) => p.kind === 'officer')
      .map((p) => {
        const loa = loaRows.rows
          .filter((l) => l.personnel_id === p.id && (l.status === 'active' || l.status === 'approved') && !l.actual_return)
          .sort((a, b) => (b.request_date || '').localeCompare(a.request_date || ''))[0]
        const par = db.pars
          .filter((x) => x.type === 'loa' && x.subjectId === p.id && (x.status === 'completed' || x.status === 'approved'))
          .sort((a, b) => (b.completedAt || b.decidedAt || '').localeCompare(a.completedAt || a.decidedAt || ''))[0]
        const onLeave = p.status === 'LOA' || !!loa
        if (!onLeave) return null
        return {
          p,
          since: loa?.start_date || par?.fields.startDate || '',
          until: loa?.expected_return || par?.fields.returnDate || '',
        }
      })
      .filter((x): x is { p: NonNullable<typeof db.personnel[0]>; since: string; until: string } => x !== null)
      .sort((a, b) => a.p.fullName.localeCompare(b.p.fullName))
  }, [db, loaRows.rows])

  const recentEvents = useMemo(() => {
    if (!db) return []
    return [...db.careerEvents]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 9)
  }, [db])

  const pendingPars = useMemo(() => {
    if (!db) return []
    return db.pars
      .filter((p) => ['submitted', 'under_review', 'info_requested'].includes(p.status))
      .sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || ''))
      .slice(0, 6)
  }, [db])

  // recently submitted applications still awaiting recruitment review
  const pendingApplications = useMemo(() => {
    return applications.rows
      .filter((a) => a.status === 'pending_review')
      .sort((a, b) => b.applied_at.localeCompare(a.applied_at))
      .slice(0, 6)
  }, [applications.rows])

  // entries for the current ISO week (week_start = Monday)
  const weekEntries = useMemo(
    () => hoursTable.rows.filter((r) => r.week_start === currentWeekKey()),
    [hoursTable.rows],
  )

  const eligibleTroopers = useMemo(() => {
    if (!db) return []
    // everyone except separated personnel can accrue hours (LOA, suspended, etc.)
    return db.personnel.filter((p) =>
      p.kind === 'officer' && p.status !== 'Resigned' && p.status !== 'Terminated')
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
        const last = entries.reduce<TrooperHoursRow | null>((a, b) => (!(a?.created_at) || (b.created_at || '') > (a.created_at || '') ? b : a), null)
        return { p, minutes, last }
      })
      .sort((a, b) => b.minutes - a.minutes || a.p.fullName.localeCompare(b.p.fullName))
      .slice(0, 5)
  }, [eligibleTroopers, weekEntries])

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

  const recentDiscipline = useMemo(() => {
    if (!db) return []
    return [...db.disciplinaryRecords]
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
      .slice(0, 5)
  }, [db])

  if (!db || !stats) return null

  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  const headline: Array<{ label: string; value: number | string; sub?: string; tone?: string; to?: string }> = [
    { label: 'Sworn personnel', value: stats.active.length, sub: `of ${stats.officers.length} commissioned`, to: '/personnel' },
    { label: 'In training', value: stats.cadets.length, sub: 'active cadets', to: '/cadets' },
    { label: 'On leave', value: stats.loa.length, sub: 'LOA · absent', to: '/personnel' },
    { label: 'Suspended', value: stats.suspended.length, sub: 'awaiting review', to: '/discipline' },
    { label: 'Open requests', value: stats.pars.pending, sub: `${stats.pars.awaitingApproval} awaiting completion`, to: '/pars' },
    { label: 'Vacant billets', value: stats.vacant.length, sub: 'unfilled roster slots', to: '/personnel' },
  ]

  return (
    <div>
      <PageHeader
        eyebrow={today}
        title={`Welcome back, ${userProfile?.display_name?.split(' ')[0] || 'Commander'}.`}
        titleClassName="font-sans"
        sub="Command overview of SASP personnel administration · records, requests, and organizational readiness."
        actions={
          <Link to="/pars/new" className="btn-primary">
            New action request <ArrowUpRight size={15} />
          </Link>
        }
      />

      {/* ── Command strip · bordered stat ledger ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-line divide-x divide-line bg-surface">
        {headline.map((h) => (
          <Link
            key={h.label}
            to={h.to || '/'}
            className="group px-4 py-4 hover:bg-ivory/60 transition-colors"
          >
            <div className="text-[26px] font-semibold leading-none text-ink tabular-nums tracking-tight group-hover:text-accent transition-colors">
              {h.value}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted mt-1.5">{h.label}</div>
            {h.sub && <div className="text-[11px] text-muted/80 mt-0.5">{h.sub}</div>}
          </Link>
        ))}
      </div>

      {/* ── Main grid ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mt-6">
        {/* Left · activity + requests */}
        <div className="xl:col-span-7 space-y-6">
          {/* Recent personnel activity */}
          <section>
            <SectionLabel right={<Link to="/career" className="link text-[12px] inline-flex items-center gap-1">Full register <ArrowRight size={13} /></Link>}>
              Recent personnel activity
            </SectionLabel>
            <div className="card divide-y divide-lineSoft/70">
              {recentEvents.length === 0 && <EmptyState title="No recorded activity" sub="Personnel actions will appear here as they are recorded." />}
              {recentEvents.map((e) => {
                const p = personById(db, e.personnelId)
                return (
                  <Link
                    key={e.id}
                    to={p ? `/personnel/${p.id}` : '#'}
                    className="flex items-start gap-4 px-5 py-3.5 hover:bg-ivory/40 transition-colors"
                  >
                    <div className="w-14 shrink-0 pt-0.5">
                      <div className="text-[11px] font-semibold text-muted tabular-nums">{formatDate(e.date)}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink truncate">{e.title}</div>
                      <div className="text-[12px] text-muted truncate">
                        {p ? `${p.fullName} · #${p.callsign}` : 'Unknown personnel'}
                        {e.description ? ` · ${e.description}` : ''}
                      </div>
                    </div>
                    <StatusChip status={e.type.replace(/_/g, ' ')} />
                  </Link>
                )
              })}
            </div>
          </section>

          {/* Pending PARs */}
          <section>
            <SectionLabel right={<Link to="/pars" className="link text-[12px] inline-flex items-center gap-1">PAR register <ArrowRight size={13} /></Link>}>
              Action requests awaiting review
            </SectionLabel>
            <div className="card divide-y divide-lineSoft/70">
              {pendingPars.length === 0 && (
                <EmptyState title="No requests awaiting review" sub="New PARs will appear here for command review." />
              )}
              {pendingPars.map((par) => {
                const subject = personById(db, par.subjectId)
                return (
                  <Link key={par.id} to={`/pars/${par.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-ivory/40 transition-colors">
                    <span className="font-mono text-[11.5px] text-muted w-28 shrink-0">{par.ref}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink">{PAR_TYPE_LABELS[par.type]}</div>
                      <div className="text-[12px] text-muted truncate">
                        {subject ? `${subject.fullName} · #${subject.callsign}` : 'Unknown'} · by {par.requesterName}
                      </div>
                    </div>
                    <StatusChip status={par.status} />
                  </Link>
                )
              })}
            </div>
          </section>

          {/* Recent applications awaiting review */}
          {can(role, 'applications.view') && (
            <section>
              <SectionLabel right={<Link to="/applications" className="link text-[12px] inline-flex items-center gap-1">Applications <ArrowRight size={13} /></Link>}>
                Applicants awaiting review
              </SectionLabel>
              <div className="card divide-y divide-lineSoft/70">
                {pendingApplications.length === 0 && (
                  <EmptyState title="No applications awaiting review" sub="New interview applications will appear here." />
                )}
                {pendingApplications.map((a) => (
                  <Link key={a.id} to={`/applications/${a.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-ivory/40 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink truncate">{applicantDisplayName(a)}</div>
                      <div className="text-[12px] text-muted truncate">
                        {a.discord_username ? `@${a.discord_username}` : '·'}{a.discord_id ? ` · ${a.discord_id}` : ''} · {formatDate((a.applied_at || '').slice(0, 10))}
                      </div>
                    </div>
                    <StatusChip status={APPLICATION_STATUS_LABELS[a.status] || a.status} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right · leave, hours, discipline */}
        <div className="xl:col-span-5 space-y-6">
          {/* Officers on leave */}
          <section>
            <SectionLabel right={<Link to="/personnel" className="link text-[12px] inline-flex items-center gap-1">Files <ArrowRight size={13} /></Link>}>
              Officers on leave
            </SectionLabel>
            <div className="card divide-y divide-lineSoft/70">
              {leaveData.length === 0 && (
                <EmptyState title="Everyone is on duty" sub="No personnel currently on leave of absence." />
              )}
              {leaveData.map(({ p, since, until }) => (
                <Link key={p.id} to={`/personnel/${p.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/40 transition-colors">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-ink truncate">{p.fullName}</div>
                    <div className="text-[11.5px] text-muted truncate">
                      {[p.rank, p.callsign ? `#${p.callsign}` : '', since ? `since ${formatDate(since)}` : ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[9.5px] font-semibold uppercase tracking-micro text-muted">until</div>
                    <div className="text-[12.5px] font-semibold text-ink tabular-nums">{until ? formatDate(until) : 'Indefinite'}</div>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Top troopers this week */}
          <section className="card p-5">
            <SectionLabel right={
              <span className="text-[10px] font-mono uppercase tracking-micro text-muted">
                Week of {formatDate(currentWeekKey())}
              </span>
            }>
              Top troopers · hours this week
            </SectionLabel>
            <ol className="divide-y divide-lineSoft/60">
              {topTroopers.map(({ p, minutes, last }, i) => (
                <li key={p.id}>
                  <Link to={`/personnel/${p.id}`} className="flex items-center gap-3 py-2.5 hover:bg-ivory/40 -mx-2 px-2 rounded-md transition-colors">
                    <span className={`text-[15px] font-semibold w-6 text-center tabular-nums ${i === 0 ? 'text-amber' : i < 3 ? 'text-ink' : 'text-muted'}`}>
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink truncate">{p.fullName}</div>
                      <div className="text-[11px] font-mono uppercase tracking-micro text-muted">
                        {[p.rank || 'Trooper', p.callsign ? `#${p.callsign}` : '', last ? `last +${fmtMinutes(entryMinutes(last))} ${last.created_at ? fmtDay(last.created_at) : ''}`.trim() : ''].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <span className="text-[15px] font-semibold tabular-nums text-ink">{fmtMinutes(minutes)}</span>
                    <span className="text-[9.5px] font-semibold uppercase tracking-micro text-muted w-8 text-right">total</span>
                  </Link>
                </li>
              ))}
            </ol>
            {weekEntries.length === 0 && (
              <p className="text-[12px] text-muted mt-3">No hours logged this week yet.</p>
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

          {/* Recent discipline */}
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

          {/* Subdivisions quick view chips */}
          <section className="card p-5">
            <SectionLabel>Quick facts</SectionLabel>
            <div className="grid grid-cols-2 gap-3 text-[12.5px]">
              <div className="rounded-lg bg-ivory/60 border border-lineSoft px-3.5 py-3">
                <div className="eyebrow mb-1">Records on file</div>
                <div className="font-serif text-[20px] font-semibold">{stats.total}</div>
              </div>
              <div className="rounded-lg bg-ivory/60 border border-lineSoft px-3.5 py-3">
                <div className="eyebrow mb-1">PARs logged</div>
                <div className="font-serif text-[20px] font-semibold">{stats.pars.total}</div>
              </div>
              <div className="rounded-lg bg-ivory/60 border border-lineSoft px-3.5 py-3">
                <div className="eyebrow mb-1">Discipline entries</div>
                <div className="font-serif text-[20px] font-semibold">{db.disciplinaryRecords.length}</div>
              </div>
              <div className="rounded-lg bg-ivory/60 border border-lineSoft px-3.5 py-3">
                <div className="eyebrow mb-1">Subdivisions</div>
                <div className="font-serif text-[20px] font-semibold">{db.subdivisions.length}</div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
