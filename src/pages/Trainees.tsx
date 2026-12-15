import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import { addCareerEvent, assign_callsign_for_rank } from '../lib/actions'
import { ApplicationStatus, TraineeQueueRow, TRAINEE_STATUS_LABELS, TraineeStatus, waitingDuration, timezoneLocalTime, utcOffsetLabel } from '../types/recruitment'
import { PageHeader, Modal, Field, SearchInput, EmptyState, StatusChip, GlideSelect } from '../components/ui'
import RubberSegment from '../components/RubberSegment'
import { RS_FILTER_THEME } from './Pars'
import { formatDate } from '../lib/seed'
import { Plus, Play, CheckCircle2, UserX } from 'lucide-react'

interface PipelineEntry {
  id: string
  name: string | null
  discord_username: string | null
  status: ApplicationStatus
  applied_at: string
  personnel_id: string | null
  training_status: TraineeStatus | null
}

const PIPELINE_STAGES: { status: ApplicationStatus; label: string }[] = [
  { status: 'pending_review', label: 'Pending review' },
  { status: 'accepted', label: 'Accepted · interview pending' },
  { status: 'interviewee', label: 'Interviewee' },
  { status: 'trainee', label: 'Trainee' },
]

export default function Trainees() {
  const queue = useModuleTable<TraineeQueueRow>('trainee_queue')
  const { db, mutate } = useDatabase()
  const { userProfile } = useAuth()
  const { can } = usePermissions()
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('waiting')
  const [addOpen, setAddOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [pipeline, setPipeline] = useState<PipelineEntry[] | null>(null)

  const canManage = can('trainees.manage')

  // keep waiting durations live
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])

  // recruitment pipeline — privacy-safe stage view (no questionnaire answers).
  // Loaded via the recruitment_pipeline RPC; falls back to empty in dev mode
  // or when the migration hasn't been applied yet.
  useEffect(() => {
    if (isDevelopmentMode) { setPipeline([]); return }
    let alive = true
    const load = async () => {
      const { data, error } = await supabase.rpc('recruitment_pipeline')
      if (alive && !error) setPipeline((data as PipelineEntry[] | null) ?? [])
    }
    void load()
    const ch = supabase.channel('trainee-pipeline')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trainee_queue' }, () => void load())
      .subscribe()
    return () => { alive = false; void supabase.removeChannel(ch) }
  }, [])

  const personName = (pid: string) => db?.personnel.find((x) => x.id === pid)?.fullName || pid
  const ftoName = (fid: string | null) => fid ? db?.personnel.find((x) => x.id === fid)?.fullName || fid : '·'

  const rows = useMemo(() => {
    let list = queue.rows
    if (statusFilter !== 'all') list = list.filter((t) => t.status === statusFilter)
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter((t) => personName(t.personnel_id).toLowerCase().includes(s) || (t.notes || '').toLowerCase().includes(s))
    }
    return [...list].sort((a, b) => {
      if (a.status === 'waiting' && b.status !== 'waiting') return -1
      if (b.status === 'waiting' && a.status !== 'waiting') return 1
      return b.added_at.localeCompare(a.added_at)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.rows, q, statusFilter, db])

  const waiting = queue.rows.filter((t) => t.status === 'waiting').length

  const setStatus = async (t: TraineeQueueRow, status: TraineeStatus) => {
    const nowISO = new Date().toISOString()
    // trainee → cadet · completing the queue entry enrolls them in the cadet
    // program with a callsign from the 601–615 range and their assigned FTO
    if (status === 'completed' && db) {
      const person = db.personnel.find((x) => x.id === t.personnel_id)
      if (person && person.kind === 'trainee') {
        const actor = userProfile?.display_name || 'Staff'
        const today = nowISO.slice(0, 10)
        mutate((d) => {
          const target = d.personnel.find((x) => x.id === t.personnel_id)
          if (!target) return
          target.kind = 'cadet'
          target.rank = 'Cadet'
          target.position = 'Cadet'
          target.updatedAt = nowISO
          d.cadetRecords.push({
            id: `cr-${Date.now().toString(36)}`, personnelId: target.id, ftoId: t.assigned_fto_id,
            startedOn: (t.started_at || t.completed_at || today).slice(0, 10),
            progress: 0, graduationDate: null, graduated: false,
          })
          assign_callsign_for_rank(d, target.id, 'Cadet')
          addCareerEvent(d, target.id, 'academy_enrollment', today, 'Enrolled in cadet program',
            `Completed trainee queue${t.assigned_fto_id ? ` · FTO ${ftoName(t.assigned_fto_id)}` : ''}.`,
            actor, { authority: actor })
        }, { actor, action: 'trainee.complete', entity: 'personnel', entityId: person.id, summary: `Trainee ${person.fullName} enrolled as cadet` })
      }
    }
    await queue.update(t.id, {
      status,
      started_at: status === 'in_training' ? nowISO : t.started_at,
      completed_at: status === 'completed' ? nowISO : t.completed_at,
      updated_at: nowISO,
    })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Recruitment"
        title="Trainee List"
        sub="Personnel waiting for field training · live waiting times and timezone-aware scheduling."
        actions={canManage ? <button className="btn-primary" onClick={() => setAddOpen(true)}><Plus size={14} /> Add trainee</button> : undefined}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 max-w-2xl">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">Waiting now</div><div className="font-serif text-[26px] font-semibold text-ink mt-1">{waiting}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">In training</div><div className="font-serif text-[26px] font-semibold text-ink mt-1">{queue.rows.filter((t) => t.status === 'in_training').length}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">Completed</div><div className="font-serif text-[26px] font-semibold text-ink mt-1">{queue.rows.filter((t) => t.status === 'completed').length}</div></div>
      </div>

      {pipeline !== null && (
        <div className="card p-5 mb-6">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <div className="eyebrow">Recruitment pipeline</div>
              <div className="text-[12px] text-muted mt-0.5">Applicants moving toward the academy · names only, no application details.</div>
            </div>
            {can('applications.view') && <Link to="/app/applications" className="text-[12px] text-sage hover:underline">Full applications →</Link>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PIPELINE_STAGES.map((stage) => {
              const entries = pipeline.filter((p) => p.status === stage.status)
              return (
                <div key={stage.status} className="rounded-lg border border-lineSoft bg-ivory/40 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-micro text-muted">{stage.label}</span>
                    <span className="text-[11px] font-semibold text-inkSoft">{entries.length}</span>
                  </div>
                  {entries.length === 0 ? (
                    <div className="text-[12px] text-muted py-2">—</div>
                  ) : (
                    <ul className="space-y-1.5">
                      {entries.map((p) => {
                        const label = p.name || p.discord_username || 'Unknown applicant'
                        return (
                          <li key={p.id} className="flex items-center justify-between gap-2">
                            {p.personnel_id ? (
                              <Link to={`/app/personnel/${p.personnel_id}`} className="text-[13px] font-medium text-ink hover:text-sage truncate">{label}</Link>
                            ) : (
                              <span className="text-[13px] font-medium text-ink truncate">{label}</span>
                            )}
                            {p.training_status && <StatusChip status={TRAINEE_STATUS_LABELS[p.training_status]} />}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft flex flex-wrap items-center gap-3 sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search trainees…" className="w-full sm:w-64" />
        <RubberSegment
          items={[
            { value: 'waiting', label: TRAINEE_STATUS_LABELS.waiting },
            { value: 'in_training', label: TRAINEE_STATUS_LABELS.in_training },
            { value: 'completed', label: TRAINEE_STATUS_LABELS.completed },
            { value: 'all', label: 'All' },
          ]}
          value={statusFilter}
          onChange={setStatusFilter}
          aria-label="Filter trainees by status"
          {...RS_FILTER_THEME}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No trainees" sub="People added to the training queue will appear here." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-lineSoft text-left">
                <th className="eyebrow font-normal px-5 py-3">Trainee</th>
                <th className="eyebrow font-normal px-4 py-3">Status</th>
                <th className="eyebrow font-normal px-4 py-3">Waiting</th>
                <th className="eyebrow font-normal px-4 py-3">Timezone</th>
                <th className="eyebrow font-normal px-4 py-3">Local time</th>
                <th className="eyebrow font-normal px-4 py-3">Assigned FTO</th>
                <th className="eyebrow font-normal px-4 py-3">Availability</th>
                {canManage && <th className="eyebrow font-normal px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-lineSoft/60">
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-ivory/30 transition-colors">
                  <td className="px-5 py-3.5">
                    <div className="text-[13.5px] font-semibold text-ink">{personName(t.personnel_id)}</div>
                    <div className="text-[11px] text-muted">Added {formatDate(t.added_at?.slice(0, 10))}{t.notes ? ` · ${t.notes}` : ''}</div>
                  </td>
                  <td className="px-4 py-3.5"><StatusChip status={TRAINEE_STATUS_LABELS[t.status]} /></td>
                  <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">
                    {t.status === 'waiting' ? `Waiting ${waitingDuration(t.added_at, now)}` : t.completed_at ? `Done ${formatDate(t.completed_at.slice(0, 10))}` : '·'}
                  </td>
                  <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">{t.timezone || '·'}</td>
                  <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">
                    {t.timezone ? (
                      <span>{timezoneLocalTime(t.timezone, now)} <span className="text-[10.5px] text-muted">{utcOffsetLabel(t.timezone, now)}</span></span>
                    ) : '·'}
                  </td>
                  <td className="px-4 py-3.5">
                    {canManage ? (
                      <GlideSelect
                        className="w-44"
                        searchable
                        options={[
                          { value: '', label: '· Unassigned ·' },
                          ...db?.personnel.filter((x) => x.kind === 'officer' && x.status === 'Active').map((o) => ({ value: o.id, label: o.fullName })) ?? [],
                        ]}
                        value={t.assigned_fto_id || ''}
                        onChange={(v) => queue.update(t.id, { assigned_fto_id: v || null, updated_at: new Date().toISOString() })}
                      />
                    ) : (
                      <span className="text-[12.5px] text-inkSoft">{ftoName(t.assigned_fto_id)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-[12px] text-muted max-w-[160px] truncate">{t.availability || '·'}</td>
                  {canManage && (
                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-1">
                        {t.status === 'waiting' && (
                          <button className="btn-ghost btn-sm" title="Start training" onClick={() => void setStatus(t, 'in_training')}><Play size={12} /></button>
                        )}
                        {t.status === 'in_training' && (
                          <button className="btn-ghost btn-sm text-sage" title="Mark completed" onClick={() => void setStatus(t, 'completed')}><CheckCircle2 size={12} /></button>
                        )}
                        {(t.status === 'waiting' || t.status === 'in_training') && (
                          <button className="btn-ghost btn-sm text-brick" title="Remove from queue" onClick={() => void setStatus(t, 'removed')}><UserX size={12} /></button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <AddTraineeModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        existing={new Set(queue.rows.map((t) => t.personnel_id))}
        personnel={db?.personnel ?? []}
        onSave={async (row) => { await queue.insert(row); setAddOpen(false) }}
      />
    </div>
  )
}

function AddTraineeModal({ open, onClose, existing, personnel, onSave }: {
  open: boolean; onClose: () => void
  existing: Set<string>
  personnel: { id: string; fullName: string; kind: string; status: string; discord: string }[]
  onSave: (row: Omit<TraineeQueueRow, 'id'>) => Promise<void>
}) {
  const [pid, setPid] = useState('')
  const [timezone, setTimezone] = useState('')
  const [availability, setAvailability] = useState('')
  const [notes, setNotes] = useState('')

  const candidates = personnel.filter((p) => !existing.has(p.id) && p.status !== 'Inactive')

  const submit = async () => {
    if (!pid) return
    const now = new Date().toISOString()
    await onSave({
      personnel_id: pid, status: 'waiting', added_at: now, timezone,
      availability, notes, assigned_fto_id: null, started_at: null, completed_at: null,
      created_by: null, created_at: now, updated_at: now,
    })
    setPid(''); setTimezone(''); setAvailability(''); setNotes('')
  }

  return (
    <Modal open={open} onClose={onClose} title="Add to trainee list">
      <div className="space-y-4">
        <Field label="Personnel">
          <GlideSelect
            searchable
            options={[{ value: '', label: 'Select…' }, ...candidates.map((p) => ({ value: p.id, label: `${p.fullName} (${p.kind}${p.discord ? ` · ${p.discord}` : ''})` }))]}
            value={pid}
            onChange={setPid}
          />
        </Field>
        <Field label="Timezone" hint="e.g. UTC+7, UTC-5:30, Europe/London, America/New_York"><input className="input" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="e.g. UTC+7" /></Field>
        <Field label="Availability"><input className="input" value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="e.g. Weekday evenings UTC" /></Field>
        <Field label="Notes"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={!pid}>Add trainee</button>
        </div>
      </div>
    </Modal>
  )
}
