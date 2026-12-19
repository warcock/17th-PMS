import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { usePermissions } from '../lib/permissions'
import { useModuleTable } from '../lib/moduleDb'
import {
  CertificationTypeRow, PersonnelCertificationRow, CertificationStatus,
  PerformanceRecordRow, PerformanceRecordType, LoaHistoryRow, LoaStatus,
  HrNoteRow, HrNoteRevisionRow, AccessGrantRow,
} from '../types/records'
import { Personnel, PersonnelActionRequest, PAR_TYPE_LABELS } from '../types'
import { formatDate } from '../lib/seed'
import { Field, Modal, EmptyState, StatusChip, GlideSelect, ConfirmDialog } from './ui'
import { Award, Star, Lock, Plus, Pencil, History as HistoryIcon, UserPlus, Trash2 } from 'lucide-react'

const nowISO = () => new Date().toISOString()

// ─── shared bits ─────────────────────────────────────────────────────────────

function SectionShell({ title, canAdd, onAdd, children, addLabel = 'Add' }: {
  title: string; canAdd?: boolean; onAdd?: () => void; children: React.ReactNode; addLabel?: string
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div className="eyebrow">{title}</div>
        {canAdd && onAdd && <button className="btn-ghost btn-sm" onClick={onAdd}><Plus size={13} /> {addLabel}</button>}
      </div>
      {children}
    </div>
  )
}

const CERT_STATUS: Record<CertificationStatus, string> = {
  not_started: 'Not Started', in_progress: 'In Progress', completed: 'Completed',
  expired: 'Expired', revoked: 'Revoked',
}

const PERF_LABELS: Record<PerformanceRecordType, string> = {
  performance_review: 'Performance review',
  supervisor_evaluation: 'Supervisor evaluation',
  cadet_review: 'Cadet review',
  commendation: 'Special commendation',
}

const LOA_LABELS: Record<LoaStatus, string> = {
  requested: 'Requested', approved: 'Approved', active: 'Active',
  returned: 'Returned', denied: 'Denied', cancelled: 'Cancelled',
}

// ─── Certifications ──────────────────────────────────────────────────────────

export function CertificationsSection({ p }: { p: Personnel }) {
  const { can } = usePermissions()
  const { userProfile } = useAuth()
  const certs = useModuleTable<PersonnelCertificationRow>('personnel_certifications')
  const types = useModuleTable<CertificationTypeRow>('certification_types')
  const [modal, setModal] = useState<PersonnelCertificationRow | 'new' | null>(null)

  const canManage = can('personnel.edit')
  const rows = certs.rows.filter((c) => c.personnel_id === p.id)
  const typeName = (c: PersonnelCertificationRow) => {
    if (c.custom_name) return c.custom_name
    return types.rows.find((t) => t.id === c.certification_type_id)?.name || c.certification_type_id
  }

  return (
    <SectionShell title="Certifications" canAdd={canManage} onAdd={() => setModal('new')} addLabel="Add certification">
      {rows.length === 0 ? (
        <EmptyState title="No certifications" sub="Academy, FTO, and interview certifications will be tracked here." />
      ) : (
        <div className="card divide-y divide-lineSoft/70 max-w-3xl">
          {rows.map((c) => (
            <div key={c.id} className="flex items-center gap-4 px-5 py-3.5">
              <div className="w-9 h-9 rounded-lg bg-accentSoft text-accent flex items-center justify-center shrink-0"><Award size={15} /></div>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium text-ink">{typeName(c)}</div>
                <div className="text-[11.5px] text-muted">
                  {c.completed_on ? `Completed ${formatDate(c.completed_on)}` : 'Not completed'}
                  {c.expires_on ? ` · expires ${formatDate(c.expires_on)}` : ''}
                  {c.issued_by ? ` · ${c.issued_by}` : ''}
                </div>
                {c.notes && <div className="text-[11.5px] text-muted/80 mt-0.5">{c.notes}</div>}
              </div>
              <StatusChip status={CERT_STATUS[c.status] || c.status} />
              {canManage && <button className="btn-ghost btn-sm" onClick={() => setModal(c)}><Pencil size={12} /></button>}
            </div>
          ))}
        </div>
      )}
      <CertModal
        open={modal !== null}
        initial={modal === 'new' ? null : modal}
        personnelId={p.id}
        types={types.rows.filter((t) => t.active)}
        actor={userProfile?.display_name || 'System'}
        onClose={() => setModal(null)}
        onSave={async (row) => {
          if (modal && modal !== 'new') await certs.update(modal.id, row)
          else await certs.insert({ ...row, personnel_id: p.id, created_by: null } as any)
          setModal(null)
        }}
      />
    </SectionShell>
  )
}

function CertModal({ open, initial, personnelId, types, actor, onClose, onSave }: {
  open: boolean; initial: PersonnelCertificationRow | null; personnelId: string
  types: CertificationTypeRow[]; actor: string; onClose: () => void
  onSave: (row: Partial<PersonnelCertificationRow>) => Promise<void>
}) {
  void personnelId; void actor
  const [f, setF] = useState({
    certification_type_id: '', custom_name: '', status: 'not_started' as CertificationStatus,
    completed_on: '', issued_by: '', expires_on: '', document_name: '', notes: '',
  })
  useMemo(() => {
    if (initial) setF({
      certification_type_id: initial.certification_type_id, custom_name: initial.custom_name,
      status: initial.status, completed_on: initial.completed_on || '', issued_by: initial.issued_by,
      expires_on: initial.expires_on || '', document_name: initial.document_name, notes: initial.notes,
    })
    else setF({ certification_type_id: types[0]?.id || '', custom_name: '', status: 'not_started', completed_on: '', issued_by: '', expires_on: '', document_name: '', notes: '' })
  }, [initial, open]) // eslint-disable-line

  const isCustom = f.certification_type_id === '__custom__'
  const submit = () => onSave({
    certification_type_id: isCustom ? 'custom' : f.certification_type_id,
    custom_name: isCustom ? f.custom_name : '',
    status: f.status,
    completed_on: f.completed_on || null,
    issued_by: f.issued_by,
    expires_on: f.expires_on || null,
    document_name: f.document_name,
    notes: f.notes,
    updated_at: nowISO(),
  })

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit certification' : 'Add certification'}>
      <div className="space-y-4">
        <Field label="Certification">
          <GlideSelect
            options={[...types.map((t) => ({ value: t.id, label: t.name })), { value: '__custom__', label: 'Custom…' }]}
            value={f.certification_type_id}
            onChange={(v) => setF({ ...f, certification_type_id: v })}
          />
        </Field>
        {isCustom && <Field label="Name"><input className="input" value={f.custom_name} onChange={(e) => setF({ ...f, custom_name: e.target.value })} /></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            <GlideSelect
              options={Object.entries(CERT_STATUS).map(([k, v]) => ({ value: k, label: v }))}
              value={f.status}
              onChange={(v) => setF({ ...f, status: v as CertificationStatus })}
            />
          </Field>
          <Field label="Completed on"><input type="date" className="input" value={f.completed_on} onChange={(e) => setF({ ...f, completed_on: e.target.value })} /></Field>
          <Field label="Expires on"><input type="date" className="input" value={f.expires_on} onChange={(e) => setF({ ...f, expires_on: e.target.value })} /></Field>
          <Field label="Issuing authority"><input className="input" value={f.issued_by} onChange={(e) => setF({ ...f, issued_by: e.target.value })} placeholder="e.g. SASP Academy" /></Field>
        </div>
        <Field label="Supporting document"><input className="input" value={f.document_name} onChange={(e) => setF({ ...f, document_name: e.target.value })} placeholder="Document name or reference" /></Field>
        <Field label="Internal notes"><textarea className="input min-h-[70px]" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={isCustom && !f.custom_name.trim()}>Save</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Performance / PAR history ───────────────────────────────────────────────

export function PerformanceSection({ p, pars }: { p: Personnel; pars: PersonnelActionRequest[] }) {
  const { can } = usePermissions()
  const { user } = useAuth()
  const records = useModuleTable<PerformanceRecordRow>('personnel_performance_records')
  const [modal, setModal] = useState<PerformanceRecordRow | 'new' | null>(null)
  const [perfDelete, setPerfDelete] = useState<PerformanceRecordRow | null>(null)
  const [perfBusy, setPerfBusy] = useState(false)

  const canManage = can('personnel.edit')
  const mine = records.rows.filter((r) => r.personnel_id === p.id)
  const subjectPars = pars.filter((x) => x.subjectId === p.id)

  const timeline = useMemo(() => {
    const items: Array<{ date: string; kind: 'record' | 'par'; record?: PerformanceRecordRow; par?: PersonnelActionRequest }> = [
      ...mine.map((r) => ({ date: r.record_date, kind: 'record' as const, record: r })),
      ...subjectPars.map((par) => ({ date: (par.decidedAt || par.submittedAt || par.createdAt || '').slice(0, 10), kind: 'par' as const, par })),
    ]
    return items.sort((a, b) => b.date.localeCompare(a.date))
  }, [mine, subjectPars])

  return (
    <SectionShell title="Performance & personnel actions" canAdd={canManage} onAdd={() => setModal('new')} addLabel="Add record">
      {timeline.length === 0 ? (
        <EmptyState title="No performance records" sub="Reviews, evaluations, commendations, and PARs will appear chronologically." />
      ) : (
        <div className="space-y-3 max-w-3xl">
          {timeline.map((item) => item.kind === 'par' ? (
            <Link key={`par-${item.par!.id}`} to={`/pars/${item.par!.id}`} className="paper-doc rounded-xl p-5 flex items-center gap-4 hover:border-accent/40 transition-colors">
              <div className="w-9 h-9 rounded-lg bg-navyDeep text-cream flex items-center justify-center shrink-0"><Star size={14} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-ink text-[14px]">{PAR_TYPE_LABELS[item.par!.type]}</span>
                  <span className="chip bg-accentSoft text-accent">PAR</span>
                </div>
                <div className="text-[12px] text-muted mt-1 font-mono">{item.par!.ref} · {formatDate(item.date)}</div>
              </div>
              <StatusChip status={item.par!.status} />
            </Link>
          ) : (
            <div key={item.record!.id} className="paper-doc rounded-xl p-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-ink text-[14px]">{PERF_LABELS[item.record!.record_type]}</span>
                    {item.record!.restricted && <span className="chip bg-amberSoft text-amber"><Lock size={9} className="mr-1 inline" />Restricted</span>}
                  </div>
                  <div className="text-[12px] text-muted mt-1">
                    {formatDate(item.record!.record_date)}
                    {item.record!.submitted_by ? ` · by ${item.record!.submitted_by}` : ''}
                    {item.record!.par_id ? ' · linked PAR' : ''}
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button className="btn-ghost btn-sm" onClick={() => setModal(item.record!)}><Pencil size={12} /></button>
                    <button className="btn-ghost btn-sm text-muted hover:text-red-500" onClick={() => setPerfDelete(item.record!)} title="Delete record"><Trash2 size={12} /></button>
                  </div>
                )}
              </div>
              {item.record!.description && <p className="text-[13px] text-inkSoft mt-2.5 leading-relaxed whitespace-pre-wrap">{item.record!.description}</p>}
              {item.record!.outcome && <p className="text-[12.5px] text-muted mt-2">Outcome: {item.record!.outcome}</p>}
              {item.record!.document_name && <div className="text-[11.5px] text-muted mt-2">Document: {item.record!.document_name}</div>}
            </div>
          ))}
        </div>
      )}
      <PerfModal
        open={modal !== null}
        initial={modal === 'new' ? null : modal}
        personnelId={p.id}
        pars={subjectPars}
        onClose={() => setModal(null)}
        onSave={async (row) => {
          if (modal && modal !== 'new') await records.update(modal.id, row)
          else await records.insert({ ...row, personnel_id: p.id, created_by: user?.id ?? null } as any)
          setModal(null)
        }}
      />
      <ConfirmDialog
        open={!!perfDelete}
        onClose={() => setPerfDelete(null)}
        busy={perfBusy}
        title="Delete performance record"
        message={perfDelete ? `Delete this ${PERF_LABELS[perfDelete.record_type].toLowerCase()} record from ${formatDate(perfDelete.record_date)}? This cannot be undone.` : ''}
        onConfirm={async () => {
          if (!perfDelete || perfBusy) return
          setPerfBusy(true)
          await records.remove(perfDelete.id)
          setPerfBusy(false)
          setPerfDelete(null)
        }}
      />
    </SectionShell>
  )
}

function PerfModal({ open, initial, personnelId, pars, onClose, onSave }: {
  open: boolean; initial: PerformanceRecordRow | null; personnelId: string
  pars: PersonnelActionRequest[]; onClose: () => void
  onSave: (row: Partial<PerformanceRecordRow>) => Promise<void>
}) {
  void personnelId
  const { db } = useDatabase()
  const { userProfile } = useAuth()
  const [issuerId, setIssuerId] = useState(() => userProfile?.personnel_id || '')
  const issuer = useMemo(() => db?.personnel.find((x) => x.id === issuerId), [db, issuerId])
  const me = issuer?.fullName || userProfile?.display_name || ''
  const [f, setF] = useState({
    record_type: 'performance_review' as PerformanceRecordType, record_date: new Date().toISOString().slice(0, 10),
    submitted_by: me, description: '', outcome: '', par_id: '', document_name: '', restricted: true,
  })
  useMemo(() => {
    if (initial) {
      const match = db?.personnel.find((x) => x.fullName === initial.submitted_by)
      setIssuerId(match?.id || userProfile?.personnel_id || '')
      setF({
        record_type: initial.record_type, record_date: initial.record_date, submitted_by: initial.submitted_by,
        description: initial.description, outcome: initial.outcome, par_id: initial.par_id || '',
        document_name: initial.document_name, restricted: initial.restricted,
      })
    }
    else {
      const self = db?.personnel.find((x) => x.id === (userProfile?.personnel_id || ''))
      setF({ record_type: 'performance_review', record_date: new Date().toISOString().slice(0, 10), submitted_by: self?.fullName || userProfile?.display_name || '', description: '', outcome: '', par_id: '', document_name: '', restricted: true })
    }
  }, [initial, open, db, userProfile]) // eslint-disable-line

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit record' : 'Add performance record'}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Record type">
            <GlideSelect
              options={Object.entries(PERF_LABELS).map(([k, v]) => ({ value: k, label: v }))}
              value={f.record_type}
              onChange={(v) => setF({ ...f, record_type: v as PerformanceRecordType })}
            />
          </Field>
          <Field label="Date"><input type="date" className="input" value={f.record_date} onChange={(e) => setF({ ...f, record_date: e.target.value })} /></Field>
          <Field label="Submitted / issued by" hint="Automatically set to your personnel file.">
            {issuer ? (
              <div className="flex items-center gap-3 rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[13px] font-medium text-ink truncate">{issuer.fullName}</div>
                  <div className="text-[11.5px] text-muted truncate">
                    #{issuer.callsign || '·'} · {issuer.rank || 'Unranked'} · {issuer.status}
                  </div>
                </div>
                <StatusChip status={issuer.status} />
              </div>
            ) : (
              <input className="input bg-ivory/60 cursor-not-allowed" value={f.submitted_by} readOnly />
            )}
          </Field>
          <Field label="Related PAR">
            <GlideSelect
              placeholder="· None ·"
              options={pars.map((p) => ({ value: p.id, label: `${p.ref} · ${PAR_TYPE_LABELS[p.type]}` }))}
              value={f.par_id}
              onChange={(v) => setF({ ...f, par_id: v })}
            />
          </Field>
        </div>
        <Field label="Description"><textarea className="input min-h-[90px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Outcome / result"><input className="input" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })} /></Field>
        <Field label="Supporting document"><input className="input" value={f.document_name} onChange={(e) => setF({ ...f, document_name: e.target.value })} /></Field>
        <label className="flex items-center gap-2.5 text-[13px] text-inkSoft cursor-pointer">
          <input type="checkbox" checked={f.restricted} onChange={(e) => setF({ ...f, restricted: e.target.checked })} className="accent-navy" />
          Restricted · requires personal-record access to view
        </label>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => onSave({ ...f, par_id: f.par_id || null })}>Save</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── LOA history ─────────────────────────────────────────────────────────────

export function LoaSection({ p }: { p: Personnel }) {
  const loa = useModuleTable<LoaHistoryRow>('personnel_loa_history')
  const rows = loa.rows.filter((l) => l.personnel_id === p.id)
    .sort((a, b) => (b.request_date || '').localeCompare(a.request_date || ''))

  // an LOA is "on file" while approved/active with no actual return date
  const activeLoa = rows.find((l) =>
    (l.status === 'active' || l.status === 'approved') && !l.actual_return)

  return (
    <>
      <SectionShell title="Leave of absence history">
        <p className="text-[12px] text-muted mb-4">Every leave is preserved · approved PARs create entries here automatically; records are never deleted on return.</p>
        {activeLoa && (
          <div className="mb-4 rounded-lg border border-amber-300/60 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300">
            Active leave on file{activeLoa.expected_return ? ` · expected return ${formatDate(activeLoa.expected_return)}` : ''}.
          </div>
        )}
        {rows.length === 0 ? (
          <EmptyState title="No leave history" sub="LOA requests and approvals will be recorded here." />
        ) : (
          <div className="space-y-3 max-w-3xl">
            {rows.map((l) => (
              <div key={l.id} className="paper-doc rounded-xl p-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <div className="font-semibold text-ink text-[14px]">{l.reason || 'Leave of absence'}</div>
                    <div className="text-[12px] text-muted mt-1">
                      Requested {formatDate(l.request_date)}
                      {l.start_date ? ` · starts ${formatDate(l.start_date)}` : ''}
                      {l.expected_return ? ` · expected return ${formatDate(l.expected_return)}` : ''}
                      {l.actual_return ? ` · returned ${formatDate(l.actual_return)}` : ''}
                    </div>
                    <div className="text-[11.5px] text-muted/80 mt-1">
                      {l.approved_by ? `Approved by ${l.approved_by}` : ''}
                      {l.par_id ? ' · PAR-linked' : ''}
                    </div>
                  </div>
                  <StatusChip status={LOA_LABELS[l.status] || l.status} />
                </div>
                {l.notes && <p className="text-[12.5px] text-muted mt-2">{l.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </SectionShell>
    </>
  )
}

// ─── HR notes (private) ──────────────────────────────────────────────────────

export function HrNotesSection({ p }: { p: Personnel }) {
  const { can } = usePermissions()
  const { user, userProfile } = useAuth()
  const notes = useModuleTable<HrNoteRow>('hr_notes')
  const revisions = useModuleTable<HrNoteRevisionRow>('hr_note_revisions')
  const [editing, setEditing] = useState<HrNoteRow | null>(null)
  const [draft, setDraft] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [newBody, setNewBody] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [noteDelete, setNoteDelete] = useState<HrNoteRow | null>(null)
  const [noteBusy, setNoteBusy] = useState(false)

  const canEdit = can('hr_notes.edit')
  const mine = notes.rows.filter((n) => n.personnel_id === p.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  const saveNew = async () => {
    if (!newBody.trim()) return
    await notes.insert({
      personnel_id: p.id, body: newBody.trim(),
      author_name: userProfile?.display_name || 'HR',
      author_user_id: user?.id ?? null,
      created_at: nowISO(), updated_at: nowISO(),
    })
    setNewBody(''); setShowNew(false)
  }

  const saveEdit = async () => {
    if (!editing || !draft.trim()) return
    // preserve history: archive the previous body as a revision
    await revisions.insert({
      note_id: editing.id, body: editing.body,
      edited_by: user?.id ?? null,
      edited_by_name: userProfile?.display_name || 'HR',
      edited_at: nowISO(),
    })
    await notes.update(editing.id, { body: draft.trim(), updated_at: nowISO() })
    setEditing(null); setDraft('')
  }

  const confirmRemoveNote = async () => {
    if (!noteDelete || noteBusy) return
    setNoteBusy(true)
    await notes.remove(noteDelete.id)
    setNoteBusy(false)
    setNoteDelete(null)
  }

  return (
    <SectionShell title="HR notes" canAdd={canEdit} onAdd={() => setShowNew(true)} addLabel="New note">
      <div className="rounded-lg bg-amberSoft/50 border border-amber/20 px-4 py-2.5 text-[12px] text-amber mb-4 flex items-center gap-2">
        <Lock size={12} /> Confidential · visible only to authorized HR / IA personnel.
      </div>
      {showNew && (
        <div className="card p-4 mb-4">
          <textarea className="input min-h-[90px]" value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder="Internal HR note…" />
          <div className="flex justify-end gap-2 mt-3">
            <button className="btn-ghost btn-sm" onClick={() => setShowNew(false)}>Cancel</button>
            <button className="btn-primary btn-sm" onClick={saveNew} disabled={!newBody.trim()}>Save note</button>
          </div>
        </div>
      )}
      {mine.length === 0 ? (
        <EmptyState title="No HR notes" sub="Internal notes for authorized personnel will appear here." />
      ) : (
        <div className="space-y-3 max-w-3xl">
          {mine.map((n) => {
            const revs = revisions.rows.filter((r) => r.note_id === n.id)
            return (
              <div key={n.id} className="card p-5">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-amberSoft border border-amber/30 text-amber flex items-center justify-center text-[12px] font-semibold shrink-0">
                    {(n.author_name || 'H').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-ink truncate">{n.author_name || 'HR'}</div>
                    <div className="text-[10.5px] font-mono uppercase tracking-wider text-muted">
                      {formatDate(n.created_at?.slice(0, 10))}{n.updated_at !== n.created_at ? ' · edited' : ''}
                    </div>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button className="btn-ghost btn-sm" onClick={() => { setEditing(n); setDraft(n.body) }} title="Edit note"><Pencil size={12} /></button>
                      <button className="btn-ghost btn-sm text-muted hover:text-red-500" onClick={() => setNoteDelete(n)} title="Delete note"><Trash2 size={12} /></button>
                    </div>
                  )}
                </div>
                {editing?.id === n.id ? (
                  <div className="mt-3">
                    <textarea className="input min-h-[80px]" value={draft} onChange={(e) => setDraft(e.target.value)} />
                    <div className="flex justify-end gap-2 mt-2">
                      <button className="btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                      <button className="btn-primary btn-sm" onClick={saveEdit}>Save revision</button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13.5px] text-inkSoft mt-3 leading-relaxed whitespace-pre-wrap">{n.body}</p>
                )}
                {revs.length > 0 && (
                  <button className="mt-3 inline-flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-muted hover:text-ink transition-colors" onClick={() => setExpanded(expanded === n.id ? null : n.id)}>
                    <HistoryIcon size={11} /> {revs.length} previous version{revs.length > 1 ? 's' : ''}
                  </button>
                )}
                {expanded === n.id && (
                  <div className="mt-3 rounded-sm bg-ivory/60 border border-lineSoft p-3.5 space-y-3">
                    {revs.sort((a, b) => b.edited_at.localeCompare(a.edited_at)).map((r) => (
                      <div key={r.id} className="text-[12px]">
                        <div className="text-[10.5px] font-mono uppercase tracking-wider text-muted">{r.edited_by_name} · {formatDate(r.edited_at?.slice(0, 10))}</div>
                        <div className="text-inkSoft whitespace-pre-wrap mt-0.5">{r.body}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <ConfirmDialog
        open={!!noteDelete}
        onClose={() => setNoteDelete(null)}
        onConfirm={confirmRemoveNote}
        busy={noteBusy}
        title="Delete HR note"
        message="Delete this note? Its revision history will be removed too. This cannot be undone."
      />
    </SectionShell>
  )
}

// ─── Access grants ───────────────────────────────────────────────────────────

export function AccessGrantsPanel({ p }: { p: Personnel }) {
  const { can } = usePermissions()
  const { db } = useDatabase()
  const { user } = useAuth()
  const grants = useModuleTable<AccessGrantRow>('personnel_access_grants')
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ target: '', access: 'view' as AccessGrantRow['access'], note: '' })

  if (!can('users.manage')) return null
  const mine = grants.rows.filter((g) => g.personnel_id === p.id)

  const grant = async () => {
    if (!f.target) return
    const isUuid = /^[0-9a-f-]{36}$/i.test(f.target)
    await grants.insert({
      personnel_id: p.id,
      grantee_user_id: isUuid ? f.target : null,
      grantee_personnel_id: isUuid ? null : f.target,
      access: f.access,
      granted_by: user?.id ?? null,
      note: f.note,
      created_at: nowISO(),
    })
    setAdding(false); setF({ target: '', access: 'view', note: '' })
  }

  return (
    <section className="mt-10">
      <div className="flex items-center justify-between mb-3">
        <div className="eyebrow">Record access grants</div>
        <button className="btn-ghost btn-sm" onClick={() => setAdding(!adding)}><UserPlus size={13} /> Grant access</button>
      </div>
      {adding && (
        <div className="card p-4 mb-4 flex flex-wrap items-end gap-3">
          <Field label="User (auth UUID) or personnel ID">
            <input className="input w-64 font-mono text-[12px]" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value.trim() })} placeholder="uuid or personnel id" />
          </Field>
          <Field label="Level">
            <GlideSelect
              className="w-32"
              options={[{ value: 'view', label: 'View' }, { value: 'personal', label: 'Personal' }, { value: 'edit', label: 'Edit' }]}
              value={f.access}
              onChange={(v) => setF({ ...f, access: v as any })}
            />
          </Field>
          <Field label="Note"><input className="input w-48" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <button className="btn-primary btn-sm" onClick={grant} disabled={!f.target}>Grant</button>
        </div>
      )}
      {mine.length === 0 ? (
        <div className="text-[12.5px] text-muted">No explicit grants · access is limited to self, HR, IA, Lead Command, and admins.</div>
      ) : (
        <div className="card divide-y divide-lineSoft/70 max-w-3xl">
          {mine.map((g) => {
            const who = g.grantee_personnel_id ? db?.personnel.find((x) => x.id === g.grantee_personnel_id)?.fullName || g.grantee_personnel_id : `User ${g.grantee_user_id?.slice(0, 8)}…`
            return (
              <div key={g.id} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-ink">{who}</div>
                  <div className="text-[11.5px] text-muted">{g.note || 'No note'} · {formatDate(g.created_at?.slice(0, 10))}</div>
                </div>
                <StatusChip status={g.access} />
                <button className="btn-ghost btn-sm text-brick" onClick={() => grants.remove(g.id)}><Trash2 size={12} /></button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
