import { useEffect, useMemo, useRef, useState } from 'react'
import { useAnimationFrame } from 'motion/react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import gsap from 'gsap'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import {
  personById, personByRef, subdivisionsOf, leadershipOf, eventsFor, disciplineFor,
  parsFor, documentsFor, trainingFor, formatDate, todayISO,
} from '../lib/seed'
import {
  updatePersonnel, addCareerEvent, addDisciplinaryRecord, addDocument, removeDocument, removePar,
  addTrainingRecord, graduateCadet, addMember, removeMember,
  appointLeader, removeLeader, issuedCallsigns,
} from '../lib/actions'
import {
  Personnel, CareerEventType, CAREER_EVENT_LABELS, PAR_TYPE_LABELS, ParType, PersonnelDocument, PersonnelActionRequest,
  Subdivision, ROLE_LABELS, isRankLabel, SUBDIVISION_LEADER_TITLES,
} from '../types'
import { usePermissions } from '../lib/permissions'
import { checkPersonnelAccess, insertModuleRow, useModuleTable } from '../lib/moduleDb'
import { FtoReportRow, FtoCadetChecklistRow, FtoChecklistItemRow } from '../types/fto'
import { isFtoEvalItem } from '../lib/ftoGroups'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import {
  CertificationsSection, PerformanceSection, LoaSection, HrNotesSection, AccessGrantsPanel,
} from '../components/dossierSections'
import { StatusChip, Field, Modal, Drawer, EmptyState, DefRow, GlideSelect, ComboOption, ScrollFade, SearchInput, ConfirmDialog } from '../components/ui'
import FuseButton from '../components/FuseButton'
import DisciplineForm, { DisciplineFormValues, severityForPenalty } from '../components/DisciplineForm'
import StrikeDocument from '../components/StrikeDocument'
import {
  ArrowLeft, Pencil, Plus, FileText, GraduationCap, Network, Scale,
  History, Stamp, ShieldCheck, Paperclip, Award, Star, Umbrella, Lock, UserX, ExternalLink, Trash2,
} from 'lucide-react'

type Section = 'overview' | 'career' | 'organization' | 'discipline' | 'documents' | 'pars' | 'cadet'
  | 'certifications' | 'performance' | 'loa' | 'hr'

const SECTIONS: Array<{ id: Section; label: string; icon: any }> = [
  { id: 'overview', label: 'Personal record', icon: ShieldCheck },
  { id: 'certifications', label: 'Certifications', icon: Award },
  { id: 'performance', label: 'Performance & PARs', icon: Star },
  { id: 'loa', label: 'Leave history', icon: Umbrella },
  { id: 'organization', label: 'Assignment & units', icon: Network },
  { id: 'career', label: 'Employee history', icon: History },
  { id: 'discipline', label: 'Disciplinary record', icon: Scale },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'pars', label: 'Action requests', icon: Stamp },
]

// ─── loading skeleton · mirrors the dossier sheet layout ─────────────────────

function SkeletonBar({ className = '' }: { className?: string }) {
  return <div className={`rounded bg-line/50 animate-pulse ${className}`} />
}

function DossierSkeleton() {
  return (
    <div className="fixed inset-0 z-40 bg-paper overflow-hidden" role="status" aria-label="Loading personnel file">
      <div className="max-w-[1200px] mx-auto px-4 py-4 sm:px-6 sm:py-6 min-h-full flex flex-col">
        <div className="flex items-center justify-between mb-5">
          <SkeletonBar className="h-8 w-32" />
          <SkeletonBar className="h-8 w-44" />
        </div>
        <div className="flex-1 bg-surface rounded-md border border-line overflow-hidden flex flex-col min-h-[70vh]">
          {/* file header */}
          <div className="px-4 sm:px-8 pt-7 pb-5 border-b border-line bg-ivory/60 flex items-start gap-5">
            <SkeletonBar className="w-[72px] h-[72px] rounded-full shrink-0" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <SkeletonBar className="h-3 w-44" />
              <SkeletonBar className="h-8 w-64 max-w-full" />
              <SkeletonBar className="h-3 w-56" />
            </div>
            <SkeletonBar className="h-10 w-24 hidden sm:block" />
          </div>
          {/* index tabs */}
          <div className="flex gap-2 px-4 sm:px-6 pt-3 border-b border-lineSoft bg-ivory/30">
            {Array.from({ length: 8 }).map((_, i) => (
              <SkeletonBar key={i} className="h-9 w-24 rounded-t-lg" />
            ))}
          </div>
          {/* document body */}
          <div className="flex-1 px-4 sm:px-8 py-7 grid grid-cols-1 lg:grid-cols-5 gap-8">
            <div className="lg:col-span-3 space-y-6">
              <div className="rounded-xl border border-lineSoft bg-ivory/40 p-6 space-y-3.5">
                <SkeletonBar className="h-3 w-40" />
                {Array.from({ length: 6 }).map((_, i) => (
                  <SkeletonBar key={i} className="h-3.5" />
                ))}
              </div>
              <div className="rounded-xl border border-lineSoft bg-ivory/40 p-6 space-y-3">
                <SkeletonBar className="h-3 w-32" />
                {Array.from({ length: 3 }).map((_, i) => (
                  <SkeletonBar key={i} className="h-3 w-2/3" />
                ))}
              </div>
            </div>
            <div className="lg:col-span-2 space-y-6">
              <div className="rounded-xl border border-lineSoft bg-ivory/40 p-6 space-y-3">
                <SkeletonBar className="h-3 w-28" />
                {Array.from({ length: 5 }).map((_, i) => (
                  <SkeletonBar key={i} className="h-3.5 w-4/5" />
                ))}
              </div>
              <div className="rounded-xl border border-lineSoft bg-ivory/40 p-6 space-y-3">
                <SkeletonBar className="h-3 w-36" />
                {Array.from({ length: 4 }).map((_, i) => (
                  <SkeletonBar key={i} className="h-3 w-3/5" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── small building blocks ───────────────────────────────────────────────────

function Avatar({ name, size = 64 }: { name: string; size?: number }) {
  const initials = name.split(' ').map((n) => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  return (
    <div
      className="rounded-full bg-navyDeep text-cream font-display font-semibold flex items-center justify-center shrink-0 border-2 border-sand"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials || '?'}
    </div>
  )
}

function TimelineEvent({ e, db }: { e: ReturnType<typeof eventsFor>[number]; db: any }) {
  const par = e.parId ? db?.pars.find((x: any) => x.id === e.parId) : null
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <div className="w-2.5 h-2.5 rounded-full bg-accent ring-4 ring-accentSoft mt-1.5 shrink-0" />
        <div className="w-px flex-1 bg-line" />
      </div>
      <div className="pb-6 min-w-0">
        <div className="flex items-baseline gap-3 flex-wrap">
          <span className="font-medium text-ink text-[14px]">{e.title}</span>
          <span className="text-[11px] font-mono text-muted">{formatDate(e.date)}</span>
        </div>
        {(e.previousDetail || e.newDetail) && (
          <div className="text-[12px] text-inkSoft mt-1">
            {e.previousDetail && <span>{e.previousDetail}</span>}
            {e.previousDetail && e.newDetail && <span className="text-muted mx-1.5">→</span>}
            {e.newDetail && <span className="font-medium">{e.newDetail}</span>}
          </div>
        )}
        {e.description && <div className="text-[12.5px] text-muted mt-0.5">{e.description}</div>}
        <div className="flex items-center gap-3 mt-1 flex-wrap">
          <span className="text-[10.5px] uppercase tracking-micro text-muted/70">{CAREER_EVENT_LABELS[e.type as CareerEventType] || e.type}</span>
          {e.authority && <span className="text-[10.5px] text-muted/70">· {e.authority}</span>}
          {par && <Link to={`/pars/${par.id}`} className="text-[10.5px] font-mono text-accent hover:underline">{par.ref}</Link>}
        </div>
      </div>
    </div>
  )
}

// ─── edit personnel drawer ───────────────────────────────────────────────────

function EditPersonnelDrawer({ open, onClose, onSaved, p }: { open: boolean; onClose: () => void; onSaved?: () => void; p: Personnel }) {
  const { db, mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [form, setForm] = useState({ ...p })
  useEffect(() => { if (open) setForm({ ...p }) }, [open, p])

  const save = () => {
    mutate((d) => {
      updatePersonnel(d, p.id, {
        callsign: form.callsign, fullName: form.fullName, rank: form.rank,
        position: form.position, joinDate: form.joinDate, status: form.status,
        discord: form.discord, discordId: form.discordId,
        notes: form.notes,
      })
    }, { actor: userProfile?.display_name || 'System', action: 'personnel.update', entity: 'personnel', entityId: p.id, summary: `Updated record for ${p.fullName}` })
    onClose()
    onSaved?.()
  }

  const rankOptions: ComboOption[] = useMemo(() => {
    const ranks = [...new Set((db?.personnel || []).map((x) => x.rank).filter((r) => r && isRankLabel(r)))].sort()
    if (form.rank && !ranks.includes(form.rank)) ranks.push(form.rank)
    return ranks.map((r) => ({ value: r, label: r }))
  }, [db, form.rank])

  // cadets draw callsigns from the locked 601–615 pool; numbers already issued
  // to anyone else can't be re-issued (this record's own number stays enabled)
  const cadetCallsignOptions = useMemo<ComboOption[] | null>(() => {
    if (p.kind !== 'cadet') return null
    const used = db ? issuedCallsigns(db, p.id) : new Set<string>()
    return Array.from({ length: 15 }, (_, i) => {
      const n = String(601 + i)
      const taken = used.has(n)
      return { value: n, label: `#${n}`, hint: taken ? 'Issued' : undefined, disabled: taken }
    })
  }, [db, p.kind, p.id])

  return (
    <Drawer open={open} onClose={onClose} title={`Edit file · ${p.fullName}`} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full name"><input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Callsign">
            {cadetCallsignOptions ? (
              <GlideSelect options={cadetCallsignOptions} value={form.callsign} onChange={(v) => setForm({ ...form, callsign: v })} placeholder="Select callsign…" />
            ) : (
              <input className="input" value={form.callsign} onChange={(e) => setForm({ ...form, callsign: e.target.value })} />
            )}
          </Field>
          <Field label="Rank"><GlideSelect searchable allowCustom options={rankOptions} value={form.rank} onChange={(v) => setForm({ ...form, rank: v })} placeholder="Type or pick a rank…" /></Field>
          <Field label="Position">
            <GlideSelect
              options={['Cadet', 'Officer', 'Supervisor', 'High Command', 'Lead Command']
                .concat(form.position && !['Cadet', 'Officer', 'Supervisor', 'High Command', 'Lead Command'].includes(form.position) ? [form.position] : [])
                .map((s) => ({ value: s, label: s }))}
              value={form.position}
              onChange={(v) => setForm({ ...form, position: v })}
              placeholder="Select position…"
            />
          </Field>
          <Field label="Date joined"><input type="date" className="input" value={form.joinDate || ''} onChange={(e) => setForm({ ...form, joinDate: e.target.value || null })} /></Field>
          <Field label="Status">
            <GlideSelect
              options={['Active', 'LOA', 'Suspended', 'Inactive', 'Unknown'].map((s) => ({ value: s, label: s }))}
              value={form.status}
              onChange={(v) => setForm({ ...form, status: v as any })}
            />
          </Field>
          <Field label="Discord"><input className="input" value={form.discord} onChange={(e) => setForm({ ...form, discord: e.target.value })} placeholder="@username" /></Field>
          <Field label="Discord ID" hint="Immutable user ID — right-click your Discord profile → Copy User ID"><input className="input font-mono" value={form.discordId} onChange={(e) => setForm({ ...form, discordId: e.target.value.replace(/\D/g, '') })} placeholder="e.g. 123456789012345678" /></Field>
        </div>
        <Field label="Internal notes"><textarea className="input min-h-[90px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <Field label="Source notes"><input className="input" value={form.sourceNotes} onChange={(e) => setForm({ ...form, sourceNotes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2 pt-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save}>Save changes</button>
        </div>
      </div>
    </Drawer>
  )
}

// ─── add-record modals ───────────────────────────────────────────────────────

function AddEventModal({ open, onClose, personnelId, pars }: { open: boolean; onClose: () => void; personnelId: string; pars: any[] }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [f, setF] = useState({
    type: 'other' as CareerEventType, date: todayISO(), title: '', description: '',
    previousDetail: '', newDetail: '', authority: '', parId: '',
  })
  const submit = () => {
    if (!f.title.trim()) return
    mutate((d) => addCareerEvent(d, personnelId, f.type, f.date, f.title, f.description, userProfile?.display_name || null,
      { previousDetail: f.previousDetail, newDetail: f.newDetail, authority: f.authority, parId: f.parId || null }),
      { actor: userProfile?.display_name || 'System', action: 'career.add', entity: 'career_events', entityId: personnelId, summary: `Recorded ${f.title}` })
    onClose(); setF({ type: 'other', date: todayISO(), title: '', description: '', previousDetail: '', newDetail: '', authority: '', parId: '' })
  }
  return (
    <Modal open={open} onClose={onClose} title="Record personnel action">
      <div className="space-y-4">
        <Field label="Type">
          <GlideSelect
            options={Object.entries(CAREER_EVENT_LABELS).map(([k, v]) => ({ value: k, label: v }))}
            value={f.type}
            onChange={(v) => setF({ ...f, type: v as CareerEventType })}
          />
        </Field>
        <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Promoted to Sergeant" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Previous rank / assignment"><input className="input" value={f.previousDetail} onChange={(e) => setF({ ...f, previousDetail: e.target.value })} placeholder="Optional" /></Field>
          <Field label="New rank / assignment"><input className="input" value={f.newDetail} onChange={(e) => setF({ ...f, newDetail: e.target.value })} placeholder="Optional" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Issuing / approving authority"><input className="input" value={f.authority} onChange={(e) => setF({ ...f, authority: e.target.value })} placeholder="e.g. Deputy Commander" /></Field>
          <Field label="Related PAR">
            <GlideSelect
              placeholder="· None ·"
              options={pars.map((par: any) => ({ value: par.id, label: par.ref }))}
              value={f.parId}
              onChange={(v) => setF({ ...f, parId: v })}
            />
          </Field>
        </div>
        <Field label="Description"><textarea className="input min-h-[70px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={!f.title.trim()}>Record</button></div>
      </div>
    </Modal>
  )
}

function AddDisciplineModal({ open, onClose, personnelId, issuedBy }: { open: boolean; onClose: () => void; personnelId: string; issuedBy: string }) {
  const { db, mutate } = useDatabase()
  const { userProfile } = useAuth()
  const personnel = db?.personnel.find((p) => p.id === personnelId) || null
  // issued-by line matches the strike document: display name + callsign
  const issuer = db?.personnel.find((p) => p.id === userProfile?.personnel_id)
  const issuerLabel = [userProfile?.display_name || issuedBy, issuer?.callsign].filter(Boolean).join(' ')
  const approverOptions = (db?.personnel || [])
    .filter((p) => !['Resigned', 'Terminated'].includes(p.status))
    .map((p) => ({ value: p.fullName, label: `${p.fullName} (#${p.callsign})` }))
  const submit = (v: DisciplineFormValues) => {
    mutate((d) => addDisciplinaryRecord(d, {
      personnelId,
      actionType: v.actionType,
      severity: severityForPenalty(v.actionType),
      description: v.reason,
      issuedBy: issuerLabel || 'Staff',
      issuedOn: v.issuedOn || todayISO(),
      status: 'Active',
      classification: v.classification,
      incidentDate: v.incidentDate || undefined,
      approvedBy: v.approvedBy,
      expiresOn: v.expiresOn || undefined,
    }),
      { actor: userProfile?.display_name || 'System', action: 'discipline.add', entity: 'disciplinary_records', entityId: personnelId, summary: `Recorded ${v.actionType}` })
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="New disciplinary entry">
      <DisciplineForm personnel={personnel} issuedBy={issuerLabel} approverOptions={approverOptions} onSubmit={submit} onCancel={onClose} />
    </Modal>
  )
}

const openDocument = async (d: PersonnelDocument) => {
  if (!d.filePath || isDevelopmentMode) return
  const { data, error } = await supabase.storage.from('personnel-docs').createSignedUrl(d.filePath, 120)
  if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  else alert(error?.message || 'Could not open this document.')
}

function AddDocumentModal({ open, onClose, personnelId }: { open: boolean; onClose: () => void; personnelId: string }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const [f, setF] = useState({ name: '', kind: 'document' as any, notes: '', size: '·' })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pick = (file: File | undefined) => {
    if (!file) return
    setFile(file)
    setF((x) => ({ ...x, name: file.name, size: file.size > 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB` }))
  }
  const submit = async () => {
    if (!f.name.trim() || busy) return
    let filePath = ''
    if (file && !isDevelopmentMode) {
      setBusy(true); setErr('')
      const ext = file.name.includes('.') ? file.name.split('.').pop() : 'bin'
      filePath = `${personnelId}/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from('personnel-docs')
        .upload(filePath, file, { contentType: file.type || 'application/octet-stream' })
      setBusy(false)
      if (error) { setErr(`Upload failed: ${error.message}`); return }
    }
    mutate((d) => addDocument(d, personnelId, f.name, f.kind, f.size, f.notes, filePath),
      { actor: userProfile?.display_name || 'System', action: 'document.add', entity: 'personnel_documents', entityId: personnelId, summary: `Attached ${f.name}` })
    onClose(); setFile(null); setF({ name: '', kind: 'document', notes: '', size: '·' })
  }
  return (
    <Modal open={open} onClose={onClose} title="Attach document">
      <div className="space-y-4">
        <div>
          <label className="label">File</label>
          <input ref={fileRef} type="file" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <button className="btn-ghost w-full justify-center border-dashed" onClick={() => fileRef.current?.click()}>
            <Paperclip size={14} /> {f.name || 'Choose file…'}
          </button>
          {f.size !== '·' && <div className="text-[11px] text-muted mt-1">{f.size}{file && !isDevelopmentMode ? ' · uploaded to file storage' : file ? ' · record only in demo mode' : ' · record reference'}</div>}
          {err && <div className="text-[11.5px] text-red-500 mt-1">{err}</div>}
        </div>
        <Field label="Document name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Performance review 2026" /></Field>
        <Field label="Category">
          <GlideSelect
            options={['document', 'training', 'review', 'par', 'evidence', 'other'].map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))}
            value={f.kind}
            onChange={(v) => setF({ ...f, kind: v as any })}
          />
        </Field>
        <Field label="Notes"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={!f.name.trim() || busy}>{busy ? 'Uploading…' : 'Attach'}</button></div>
      </div>
    </Modal>
  )
}

function AddTrainingModal({ open, onClose, cadetId }: { open: boolean; onClose: () => void; cadetId: string }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [f, setF] = useState({ category: 'General', result: '', date: todayISO(), notes: '' })
  const submit = () => {
    mutate((d) => addTrainingRecord(d, cadetId, f.category, f.result, f.date, f.notes),
      { actor: userProfile?.display_name || 'System', action: 'training.add', entity: 'training_records', entityId: cadetId, summary: `Logged ${f.category} training` })
    onClose(); setF({ category: 'General', result: '', date: todayISO(), notes: '' })
  }
  return (
    <Modal open={open} onClose={onClose} title="Log training record">
      <div className="space-y-4">
        <Field label="Category"><input className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="e.g. Firearms qualification" /></Field>
        <Field label="Result"><input className="input" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })} placeholder="e.g. Qualified" /></Field>
        <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Notes"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit}>Log</button></div>
      </div>
    </Modal>
  )
}

// ─── organization section ────────────────────────────────────────────────────

// subdivision picker · same mini-register style as the personnel picker used
// in the Subdivisions modals, scaled for the assignment forms

function unitMark(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
  const pool = words.filter((w) => !['of', 'and', 'the', '&', 'unit', 'team'].includes(w.toLowerCase()))
  const src = pool.length ? pool : words
  return src.length === 0 ? '?' : src.slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

function SubdivisionPicker({ subs, value, onChange }: {
  subs: Subdivision[]
  value: string
  onChange: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const filtered = useMemo(
    () => subs
      .filter((s) => !q || `${s.name} ${s.description}`.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [subs, q]
  )

  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="border-b border-lineSoft px-2.5 py-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search units…" className="w-full" />
      </div>
      <div className="max-h-[240px] overflow-y-auto" data-lenis-prevent>
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-muted">No units match.</div>
        ) : filtered.map((s) => {
          const selected = s.id === value
          const members = s.members.filter((m) => !m.endedOn).length
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onChange(selected ? '' : s.id)}
              className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${selected ? 'bg-accentSoft' : 'hover:bg-ivory/60'}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-lineSoft bg-ivory text-[10px] font-bold tracking-wide text-inkSoft">
                {unitMark(s.name)}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className={`block truncate text-[12.5px] font-medium ${selected ? 'text-accent' : 'text-ink'}`}>{s.name}</span>
                <span className="block truncate text-[10.5px] text-muted">{members} {members === 1 ? 'member' : 'members'}</span>
              </span>
              <StatusChip status={s.status} />
            </button>
          )
        })}
      </div>
      <div className="border-t border-lineSoft px-3 py-1.5 text-[10.5px] text-muted tabular-nums">
        {filtered.length} {filtered.length === 1 ? 'unit' : 'units'}{value ? ' · selection active' : ''}
      </div>
    </div>
  )
}

function OrganizationSection({ p, db, canEdit }: { p: Personnel; db: any; canEdit: boolean }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [addSub, setAddSub] = useState('')
  const [addRole, setAddRole] = useState('Member')
  const [leaderSub, setLeaderSub] = useState('')
  const [leaderTitle, setLeaderTitle] = useState('Supervisor')
  const [addSubOpen, setAddSubOpen] = useState(false)
  const [leaderOpen, setLeaderOpen] = useState(false)

  const memberships = subdivisionsOf(db, p.id)
  const leadership = leadershipOf(db, p.id)
  const supervisor = p.supervisorId ? personById(db, p.supervisorId) : null

  const audit = (action: string, summary: string) => ({ actor: userProfile?.display_name || 'System', action, entity: 'subdivision', entityId: p.id, summary })

  return (
    <div className="space-y-8">
      <section>
        <div className="eyebrow mb-3">Command structure</div>
        <div className="paper-doc rounded-xl p-6">
          <DefRow label="Current supervisor" value={supervisor ? `${supervisor.fullName} (#${supervisor.callsign})` : '·'} />
          <DefRow label="Position" value={p.position} />
          <DefRow label="Department" value={p.kind === 'cadet' ? 'Cadet Program' : 'SASP'} />
          <DefRow label="Employment status" value={<StatusChip status={p.status} dot />} />
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="eyebrow">Subdivision memberships</div>
          {canEdit && (
            <button className="btn-ghost btn-sm" onClick={() => setAddSubOpen(!addSubOpen)}>
              <Plus size={13} /> Manage
            </button>
          )}
        </div>
        {addSubOpen && canEdit && (
          <div className="card p-4 mb-4 flex flex-wrap items-end gap-3">
            <Field label="Subdivision">
              <div className="w-72"><SubdivisionPicker subs={db.subdivisions} value={addSub} onChange={setAddSub} /></div>
            </Field>
            <Field label="Position">
              <input className="input w-36" value={addRole} onChange={(e) => setAddRole(e.target.value)} placeholder="Member" />
            </Field>
            <button
              className="btn-primary btn-sm"
              disabled={!addSub}
              onClick={() => {
                mutate((d) => addMember(d, addSub, p.id, addRole), audit('subdivision.member.add', `Added ${p.fullName} to subdivision`))
                setAddSub(''); setAddRole('Member')
              }}
            >Add member</button>
          </div>
        )}
        {memberships.length === 0 ? (
          <div className="text-[13px] text-muted border border-dashed border-line rounded-xl px-4 py-6 text-center">No subdivision memberships on record.</div>
        ) : (
          <div className="card divide-y divide-lineSoft/70">
            {memberships.map((s) => {
              const m = s.members.find((x) => x.personnelId === p.id && !x.endedOn)!
              return (
                <div key={s.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">{s.name}</div>
                    <div className="text-[11.5px] text-muted">Role: {m.role} · since {formatDate(m.startedOn)}</div>
                  </div>
                  {canEdit && (
                    <button
                      className="btn-ghost btn-sm text-brick"
                      onClick={() => mutate((d) => removeMember(d, s.id, p.id), audit('subdivision.member.remove', `Removed ${p.fullName} from ${s.name}`))}
                    >End membership</button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="eyebrow">Leadership appointments</div>
          {canEdit && (
            <button className="btn-ghost btn-sm" onClick={() => setLeaderOpen(!leaderOpen)}>
              <Plus size={13} /> Manage
            </button>
          )}
        </div>
        {leaderOpen && canEdit && (
          <div className="card p-4 mb-4 flex flex-wrap items-end gap-3">
            <Field label="Subdivision">
              <div className="w-72"><SubdivisionPicker subs={db.subdivisions} value={leaderSub} onChange={setLeaderSub} /></div>
            </Field>
            <Field label="Title">
              <GlideSelect
                className="w-44"
                options={[...SUBDIVISION_LEADER_TITLES].map((t) => ({ value: t, label: t }))}
                value={leaderTitle}
                onChange={setLeaderTitle}
              />
            </Field>
            <button
              className="btn-primary btn-sm"
              disabled={!leaderSub}
              onClick={() => {
                mutate((d) => appointLeader(d, leaderSub, p.id, leaderTitle, userProfile?.display_name || null), audit('subdivision.leader.appoint', `Appointed ${p.fullName} as ${leaderTitle}`))
                setLeaderSub('')
              }}
            >Appoint</button>
          </div>
        )}
        {leadership.length === 0 ? (
          <div className="text-[13px] text-muted border border-dashed border-line rounded-xl px-4 py-6 text-center">No leadership appointments on record.</div>
        ) : (
          <div className="card divide-y divide-lineSoft/70">
            {leadership.map(({ subdivision, title }) => (
              <div key={`${subdivision.id}-${title}`} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-ink">{title} · {subdivision.name}</div>
                </div>
                {canEdit && (
                  <button
                    className="btn-ghost btn-sm text-brick"
                    onClick={() => mutate((d) => removeLeader(d, subdivision.id, p.id, title, userProfile?.display_name || null), audit('subdivision.leader.remove', `Removed ${p.fullName} as ${title}`))}
                  >Remove</button>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="text-[11.5px] text-muted mt-3">Leadership and membership are recorded independently · a leader is not automatically a member.</p>
      </section>
    </div>
  )
}

// ─── main dossier ────────────────────────────────────────────────────────────

export default function Dossier() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { db, mutate } = useDatabase()
  const { role, userProfile } = useAuth()
  const { can: hasPerm } = usePermissions()

  const [section, setSection] = useState<Section>('overview')
  // record-level access: null = checking, false = denied
  const [access, setAccess] = useState<{ view: boolean; personal: boolean; edit: boolean } | null>(null)
  const [closing, setClosing] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [eventOpen, setEventOpen] = useState(false)
  const [discOpen, setDiscOpen] = useState(false)
  const [docOpen, setDocOpen] = useState(false)
  const [docDelete, setDocDelete] = useState<PersonnelDocument | null>(null)
  const [docBusy, setDocBusy] = useState(false)
  const [parDelete, setParDelete] = useState<PersonnelActionRequest | null>(null)
  const [parBusy, setParBusy] = useState(false)
  const [trainOpen, setTrainOpen] = useState(false)
  const [sepOpen, setSepOpen] = useState(false)
  const loggedAccess = useRef<string | null>(null)

  // FTO module data · powers the cadet training file tab
  const ftoReports = useModuleTable<FtoReportRow>('fto_reports')
  const ftoChecklists = useModuleTable<FtoCadetChecklistRow>('fto_cadet_checklists')
  const ftoItems = useModuleTable<FtoChecklistItemRow>('fto_checklist_items')

  // Accepts internal id ('off-101'), bare badge ('101') or callsign.
  const p = db ? personByRef(db, id) : undefined

  // Canonicalise the URL to the badge/callsign so links never show 'off-…'.
  useEffect(() => {
    if (!p || !id) return
    const canon = (p.callsign || '').trim()
    if (canon && id !== canon) {
      navigate(`/personnel/${encodeURIComponent(canon)}`, { replace: true })
    }
  }, [p, id, navigate])

  // Resolve record-level access (self / HR / IA / Lead Command / grants).
  useEffect(() => {
    if (!p) { setAccess(null); return }
    let live = true
    Promise.all([
      checkPersonnelAccess(p.id, 'view'),
      checkPersonnelAccess(p.id, 'personal'),
      checkPersonnelAccess(p.id, 'edit'),
    ]).then(([view, personal, edit]) => { if (live) setAccess({ view, personal, edit }) })
    return () => { live = false }
  }, [p?.id])

  // Log sensitive record access once per dossier open (Supabase mode only).
  useEffect(() => {
    if (!access?.view || !p || isDevelopmentMode) return
    if (loggedAccess.current === p.id) return
    loggedAccess.current = p.id
    void supabase.rpc('log_sensitive_access', {
      p_entity: 'personnel',
      p_entity_id: p.id,
      p_action: access.personal ? 'view_personal' : 'view',
      p_summary: `Opened dossier for ${p.fullName}${access.personal ? ' (personal fields)' : ''}`,
    })
  }, [access, p?.id])

  const sections = useMemo(() => {
    const base = [...SECTIONS]
    if (hasPerm('hr_notes.view')) base.push({ id: 'hr' as Section, label: 'HR notes', icon: Lock })
    // Training file tab: active cadets and graduated ex-cadets (kind flips
    // to officer on graduation but the cadet record + FTO data persist)
    if (p && db?.cadetRecords.some((c) => c.personnelId === p.id)) {
      base.push({ id: 'cadet' as Section, label: 'Training file', icon: GraduationCap })
    }
    return base
  }, [p, hasPerm])

  const canEdit = hasPerm('personnel.edit') && (access?.edit ?? false)
  const canDisc = hasPerm('discipline.manage')

  const confirmDeleteDocument = async () => {
    const d = docDelete
    if (!d || docBusy) return
    setDocBusy(true)
    if (d.filePath && !isDevelopmentMode) {
      await supabase.storage.from('personnel-docs').remove([d.filePath])
    }
    mutate((db2) => removeDocument(db2, d.id),
      { actor: userProfile?.display_name || 'System', action: 'document.delete', entity: 'personnel_documents', entityId: d.id, summary: `Deleted ${d.name}` })
    setDocBusy(false)
    setDocDelete(null)
  }

  const confirmDeletePar = async () => {
    const par = parDelete
    if (!par || parBusy) return
    setParBusy(true)
    await mutate((db2) => removePar(db2, par.id),
      { actor: userProfile?.display_name || 'System', action: 'par.delete', entity: 'personnel_action_requests', entityId: par.id, summary: `Deleted draft PAR ${par.ref}` })
    setParBusy(false)
    setParDelete(null)
  }

  // opening choreography
  useEffect(() => {
    if (!p || !rootRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(rootRef.current, { opacity: 0 }, { opacity: 1, duration: 0.35 })
      gsap.fromTo(
        '.dossier-panel',
        { opacity: 0, y: 46, rotateX: 7, scale: 0.965, transformPerspective: 1400 },
        { opacity: 1, y: 0, rotateX: 0, scale: 1, duration: 0.65, ease: 'power3.out' }
      )
      gsap.fromTo('.dossier-tab', { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05, delay: 0.25, ease: 'power2.out' })
    }, rootRef)
    return () => ctx.revert()
  }, [p?.id])

  // section transition
  useEffect(() => {
    if (!docRef.current) return
    gsap.fromTo(docRef.current, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' })
  }, [section])

  // smooth horizontal scroll for the index tabs · wheel sets a target,
  // each frame eases toward it (no jumps, no coast)
  const tabsTarget = useRef<number | null>(null)
  const tabsWritten = useRef(0)
  useAnimationFrame(() => {
    const el = tabsRef.current
    if (!el || tabsTarget.current == null) return
    const max = el.scrollWidth - el.clientWidth
    const target = Math.max(0, Math.min(max, tabsTarget.current))
    const next = el.scrollLeft + (target - el.scrollLeft) * 0.16
    if (Math.abs(target - next) < 0.5) {
      el.scrollLeft = target
      tabsWritten.current = target
      tabsTarget.current = null
      return
    }
    el.scrollLeft = next
    tabsWritten.current = next
  })

  // translate vertical mouse-wheel into horizontal scroll on the tabs
  useEffect(() => {
    const el = tabsRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault()
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const max = el.scrollWidth - el.clientWidth
      const base = tabsTarget.current ?? el.scrollLeft
      tabsTarget.current = Math.max(0, Math.min(max, base + d))
    }
    // native scrolls (trackpad / drag) cancel any pending eased target
    const onScroll = () => {
      if (Math.abs(el.scrollLeft - tabsWritten.current) > 2) tabsTarget.current = null
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('scroll', onScroll)
    }
  }, [p?.id, access?.view])

  const close = () => {
    if (closing) return
    setClosing(true)
    // ex-cadets keep a cadet record after graduating (kind flips to officer)
    // and live in the Cadet Graduates archive
    const cr = db?.cadetRecords.find((c) => c.personnelId === p?.id)
    const fallback = cr?.graduated ? '/cadet-graduates' : p?.kind === 'cadet' || cr ? '/cadets' : '/personnel'
    gsap.to('.dossier-panel', {
      opacity: 0, y: 30, rotateX: 5, scale: 0.97, duration: 0.32, ease: 'power2.in',
      onComplete: () => {
        // return to wherever the file was opened from; fall back to the
        // cadet wall / graduates archive / personnel archive otherwise
        if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1)
        else navigate(fallback)
      },
    })
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  if (!db) return <DossierSkeleton />
  if (!p) {
    return (
      <div className="py-24 text-center">
        <EmptyState title="File not found" sub="This personnel record does not exist or has been removed." action={<Link to="/personnel" className="btn-primary">Back to archive</Link>} />
      </div>
    )
  }

  if (access === null) {
    return <DossierSkeleton />
  }

  if (!access.view) {
    return (
      <div className="fixed inset-0 z-40 bg-paper flex items-center justify-center p-6">
        <div className="max-w-md w-full card p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-amberSoft text-amber flex items-center justify-center mx-auto mb-4"><Lock size={20} /></div>
          <div className="font-display text-[20px] font-semibold text-ink mb-2">Restricted record</div>
          <p className="text-[13px] text-muted leading-relaxed mb-1">
            <span className="font-medium text-inkSoft">{p.fullName}</span> ({p.rank || 'Unranked'}) · this personnel file requires authorized access.
          </p>
          <p className="text-[12.5px] text-muted mb-5">
            Access is limited to the officer, HR, Internal Affairs, Lead Command, and explicitly granted users.
          </p>
          <button onClick={close} className="btn-ghost">Return to archive</button>
        </div>
      </div>
    )
  }

  const events = eventsFor(db, p.id)
  const discipline = disciplineFor(db, p.id)
  const pars = parsFor(db, p.id)
  const docs = documentsFor(db, p.id)
  const training = trainingFor(db, p.id)
  const cadet = db.cadetRecords.find((c) => c.personnelId === p.id)
  const fto = cadet?.ftoId ? personById(db, cadet.ftoId) : null

  // FTO checklist + reports for this cadet (module tables, not the legacy store)
  const cadetFtoChecklist = ftoChecklists.rows.find((c) => c.cadet_id === p.id) ?? null
  const cadetFtoItems = cadetFtoChecklist
    ? ftoItems.rows.filter((i) => i.checklist_id === cadetFtoChecklist.id && !isFtoEvalItem(i))
    : []
  const cadetFtoDone = cadetFtoItems.filter((i) => i.completed).length
  const cadetFtoPct = cadetFtoItems.length ? Math.round((cadetFtoDone / cadetFtoItems.length) * 100) : 0
  // final ride-along · 4 categories /10, 28/40 to pass (same rule as FtoChecklists)
  const cadetFtoEvalItems = cadetFtoChecklist
    ? ftoItems.rows.filter((i) => i.checklist_id === cadetFtoChecklist.id && isFtoEvalItem(i))
    : []
  const cadetEvalTotal = cadetFtoEvalItems.reduce((s, i) => s + (typeof i.score === 'number' ? i.score : 0), 0)
  const cadetEvalScored = cadetFtoEvalItems.filter((i) => typeof i.score === 'number').length
  const cadetEvalPassed = cadetFtoEvalItems.length > 0 && cadetEvalScored === cadetFtoEvalItems.length && cadetEvalTotal >= 28
  const cadetFtoReports = ftoReports.rows
    .filter((r) => r.cadet_id === p.id)
    .sort((a, b) => b.report_date.localeCompare(a.report_date))

  return (
    <div ref={rootRef} data-lenis-prevent className="fixed inset-0 z-40 bg-paper overflow-y-auto">
      {/* subtle backdrop texture */}
      
      <div className="relative max-w-[1200px] mx-auto px-4 py-4 sm:px-6 sm:py-6 min-h-full flex flex-col">
        {/* top bar */}
        <div className="flex items-center justify-between mb-5">
          <button onClick={close} className="btn-ghost btn-sm">
            <ArrowLeft size={14} /> Return to archive
          </button>
          <div className="flex items-center gap-2">
            <StatusChip status={p.status} dot />
            {canEdit && <button className="btn-ghost btn-sm" onClick={() => setEditOpen(true)}><Pencil size={13} /> Edit file</button>}
            {hasPerm('resigned.manage') && p.status !== 'Resigned' && p.status !== 'Terminated' && (
              <button className="btn-ghost btn-sm" onClick={() => setSepOpen(true)}><UserX size={13} /> Separate…</button>
            )}
          </div>
        </div>

        {/* dossier sheet */}
        <div className="dossier-panel flex-1 bg-surface rounded-md border border-line overflow-hidden flex flex-col min-h-[70vh]">
          {/* file header */}
          <div className="px-4 sm:px-8 pt-7 pb-5 border-b border-line bg-ivory/60">
            <div className="flex items-start gap-5 flex-wrap">
              <Avatar name={p.fullName} size={72} />
              <div className="min-w-0 flex-1">
                <div className="eyebrow mb-1">{p.kind === 'cadet' ? 'Cadet training file' : 'Sworn personnel file'} · #{p.callsign || '·'}</div>
                <h1 className="font-display text-[30px] font-semibold tracking-tight leading-none">{p.fullName}</h1>
                <div className="flex items-center gap-3 mt-2.5 flex-wrap text-[13px] text-muted">
                  <span className="font-medium text-ink">{p.rank || 'Unranked'}</span>
                  {p.position && <><span className="text-line">·</span><span>{p.position}</span></>}
                  {p.joinDate && <><span className="text-line">·</span><span>Joined {formatDate(p.joinDate)}</span></>}
                  {p.discord && <><span className="text-line">·</span><span className="font-mono text-[12px]">{p.discord}</span></>}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-micro text-muted">Source</div>
                <div className="text-[12px] text-inkSoft mt-0.5">{p.sourceNotes || 'Manual entry'}</div>
              </div>
            </div>
          </div>

          {/* index tabs */}
          <div ref={tabsRef} className="flex gap-1 px-4 sm:px-6 pt-3 overflow-x-auto no-scrollbar border-b border-lineSoft bg-ivory/30">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={`dossier-tab flex items-center gap-1.5 px-4 py-2.5 text-[12.5px] font-medium rounded-t-lg border border-b-0 transition-colors whitespace-nowrap ${
                  section === s.id
                    ? 'bg-surface border-lineSoft text-ink shadow-sm -mb-px relative z-10'
                    : 'border-transparent text-muted hover:text-ink hover:bg-surface/60'
                }`}
              >
                <s.icon size={13} />
                {s.label}
              </button>
            ))}
          </div>

          {/* document body */}
          <div ref={docRef} data-lenis-prevent className="flex-1 px-4 sm:px-8 py-7 overflow-y-auto">
            {section === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                <div className="lg:col-span-3 space-y-6">
                  <div className="paper-doc rounded-xl p-6">
                    <div className="eyebrow mb-4">Personal information</div>
                    <DefRow label="Full name" value={p.fullName} />
                    <DefRow label="Callsign / badge" value={p.callsign ? `#${p.callsign}` : '·'} />
                    <DefRow label="Rank" value={p.rank} />
                    <DefRow label="Date joined" value={formatDate(p.joinDate)} />
                    <DefRow label="Status" value={<StatusChip status={p.status} />} />
                    {access.personal ? (
                      <>
                        <DefRow label="Discord" value={p.discord ? <span className="font-mono">{p.discord}</span> : '·'} />
                        <DefRow label="Discord ID" value={p.discordId ? <span className="font-mono text-[12px]">{p.discordId}</span> : '·'} />
                      </>
                    ) : (
                      <div className="py-2 text-[12px] text-muted flex items-center gap-1.5">
                        <Lock size={11} /> Contact details and internal notes require personal-record access.
                      </div>
                    )}
                  </div>
                  {access.personal && p.notes && (
                    <div className="paper-doc rounded-xl p-6">
                      <div className="eyebrow mb-3">Internal notes</div>
                      <p className="text-[13.5px] text-inkSoft leading-relaxed whitespace-pre-wrap">{p.notes}</p>
                    </div>
                  )}
                </div>
                <div className="lg:col-span-2 space-y-6">
                  <div className="paper-doc rounded-xl p-6">
                    <div className="eyebrow mb-4">Record summary</div>
                    <DefRow label="Career events" value={events.length} />
                    <DefRow label="Disciplinary entries" value={discipline.length} />
                    <DefRow label="Action requests" value={pars.length} />
                    <DefRow label="Documents" value={docs.length} />
                    {p.kind === 'cadet' && <DefRow label="Training records" value={training.length} />}
                    <DefRow label="Last updated" value={formatDate(p.updatedAt?.slice(0, 10))} />
                  </div>
                  <AccessGrantsPanel p={p} />
                  {discipline.some((d) => d.status === 'Active' && d.severity === 'Major' || d.severity === 'Critical') && (
                    <div className="rounded-xl border border-brick/25 bg-brickSoft/60 px-4 py-3 text-[12.5px] text-brick flex gap-2">
                      <Scale size={15} className="shrink-0 mt-0.5" />
                      This file contains active {discipline.filter((d) => d.status === 'Active' && (d.severity === 'Major' || d.severity === 'Critical')).length} major/critical disciplinary record(s).
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'certifications' && <CertificationsSection p={p} />}
            {section === 'performance' && <PerformanceSection p={p} pars={pars} />}
            {section === 'loa' && <LoaSection p={p} />}
            {section === 'hr' && hasPerm('hr_notes.view') && <HrNotesSection p={p} />}

            {section === 'organization' && db && (
              <OrganizationSection p={p} db={db} canEdit={canEdit} />
            )}

            {section === 'career' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="eyebrow">Chronological record</div>
                  {canEdit && <button className="btn-ghost btn-sm" onClick={() => setEventOpen(true)}><Plus size={13} /> Record action</button>}
                </div>
                {events.length === 0 ? (
                  <EmptyState title="No career events" sub="Personnel actions will be recorded here." />
                ) : (
                  <div className="max-w-2xl">{events.map((e) => <TimelineEvent key={e.id} e={e} db={db} />)}</div>
                )}
              </div>
            )}

            {section === 'discipline' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="eyebrow">Disciplinary history</div>
                  {canDisc && <button className="btn-ghost btn-sm" onClick={() => setDiscOpen(true)}><Plus size={13} /> New entry</button>}
                </div>
                {discipline.length === 0 ? (
                  <EmptyState title="Clean record" sub="No disciplinary entries on file." />
                ) : (
                  <div className="space-y-4 max-w-3xl">
                    {discipline.map((d) => (
                      <StrikeDocument key={d.id} record={d} personnel={p} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'documents' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="eyebrow">Attached documents</div>
                  {canEdit && <button className="btn-ghost btn-sm" onClick={() => setDocOpen(true)}><Plus size={13} /> Attach</button>}
                </div>
                {docs.length === 0 ? (
                  <EmptyState title="No documents" sub="Personnel documents, reviews, and evidence will appear here." />
                ) : (
                  <div className="card divide-y divide-lineSoft/70 max-w-3xl">
                    {docs.map((d) => (
                      <div key={d.id} onClick={() => openDocument(d)}
                        className={`flex items-center gap-4 px-5 py-3.5 ${d.filePath ? 'cursor-pointer hover:bg-ivory/60 transition-colors' : ''}`}
                        title={d.filePath ? 'Open document' : undefined}>
                        <div className="w-9 h-9 rounded-lg bg-ivory border border-lineSoft flex items-center justify-center shrink-0">
                          <FileText size={15} className="text-accent" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium text-ink truncate">{d.name}</div>
                          <div className="text-[11.5px] text-muted">{d.kind} · {d.size} · {formatDate(d.uploadedAt?.slice(0, 10))}</div>
                          {d.notes && <div className="text-[11.5px] text-muted/80 truncate">{d.notes}</div>}
                        </div>
                        {d.filePath && <ExternalLink size={13} className="text-muted shrink-0" />}
                        {canEdit && (
                          <button onClick={(e) => { e.stopPropagation(); setDocDelete(d) }} title="Delete document"
                            className="btn-ghost btn-sm !px-2 text-muted hover:text-red-500 shrink-0">
                            <Trash2 size={13} />
                          </button>
                        )}
                        <span className="text-[10px] font-mono text-muted">{d.id.slice(0, 8)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'pars' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="eyebrow">Personnel action requests</div>
                </div>
                {pars.length === 0 ? (
                  <EmptyState title="No action requests" sub="PARs concerning this file will be listed here." />
                ) : (
                  <div className="card divide-y divide-lineSoft/70 max-w-3xl">
                    {pars.map((par) => (
                      <Link key={par.id} to={`/pars/${par.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-ivory/40 transition-colors">
                        <span className="font-mono text-[11.5px] text-muted w-24 shrink-0">{par.ref}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium text-ink">{PAR_TYPE_LABELS[par.type]}</div>
                          <div className="text-[11.5px] text-muted">{par.requesterName} · {formatDate((par.submittedAt || par.createdAt)?.slice(0, 10))}</div>
                        </div>
                        <StatusChip status={par.status} />
                        {par.status === 'draft' && hasPerm('par.manage') && (
                          <button title="Delete draft PAR"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setParDelete(par) }}
                            className="btn-ghost btn-sm !px-2 text-muted hover:text-red-500 shrink-0">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'cadet' && cadet && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-6">
                  <div className="paper-doc rounded-xl p-6">
                    <div className="eyebrow mb-4">Training status</div>
                    <DefRow label="Program" value="SASP Cadet" />
                    <DefRow label="Started" value={formatDate(cadet?.startedOn)} />
                    <DefRow label="FTO" value={fto ? `${fto.fullName} (#${fto.callsign})` : '·'} />
                    <DefRow label="Progress" value={cadet?.progress != null ? `${cadet.progress}%` : 'Not tracked'} />
                    <DefRow
                      label="FTO checklist"
                      value={cadetFtoChecklist
                        ? `${cadetFtoDone}/${cadetFtoItems.length} tasks · ${cadetFtoChecklist.status === 'completed' ? 'Complete' : `${cadetFtoPct}%`}`
                        : 'Not generated'}
                    />
                    <DefRow label="FTO reports" value={cadetFtoReports.length || '·'} />
                    <DefRow
                      label="Ride-along eval"
                      value={cadetFtoEvalItems.length === 0
                        ? '·'
                        : cadetEvalScored < cadetFtoEvalItems.length
                          ? `In progress · ${cadetEvalTotal}/40`
                          : `${cadetEvalPassed ? 'PASS' : 'NO PASS'} · ${cadetEvalTotal}/40`}
                    />
                    <DefRow label="Graduation" value={cadet?.graduated ? formatDate(cadet.graduationDate) : 'Pending'} />
                  </div>
                  {canEdit && !cadet?.graduated && cadetEvalPassed && (
                    <FuseButton
                      className="w-full"
                      size="md"
                      radius={8}
                      label="Graduate to officer"
                      doneLabel="Graduated"
                      undoLabel="Undo"
                      icon={<GraduationCap size={15} />}
                      color="rgb(var(--c-cream))"
                      background="rgb(var(--c-navy))"
                      fuseColor="rgb(var(--c-cream))"
                      fuse="bottom"
                      fuseThickness={2}
                      undoWindow={2500}
                      commitOn="fuseEnd"
                      onCommit={() => mutate((d) => graduateCadet(d, p.id, 'Officer'),
                        { actor: userProfile?.display_name || 'System', action: 'cadet.graduate', entity: 'personnel', entityId: p.id, summary: `Graduated ${p.fullName} to officer` })}
                    />
                  )}
                  {canEdit && !cadet?.graduated && !cadetEvalPassed && (
                    <p className="text-[11.5px] text-muted text-center">
                      Graduation unlocks when the final ride-along passes (28/40).
                    </p>
                  )}
                </div>
                <div className="lg:col-span-2">
                  <div className="flex items-center justify-between mb-4">
                    <div className="eyebrow">Training records & evaluations</div>
                    {canEdit && <button className="btn-ghost btn-sm" onClick={() => setTrainOpen(true)}><Plus size={13} /> Log training</button>}
                  </div>
                  {training.length === 0 ? (
                    <EmptyState title="No training records" sub="Log evaluations and qualifications here." />
                  ) : (
                    <div className="space-y-3">
                      {training.map((t) => (
                        <div key={t.id} className="paper-doc rounded-xl p-5">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <span className="font-semibold text-ink text-[14px]">{t.category}</span>
                            <div className="flex items-center gap-2">
                              {t.result && <StatusChip status={t.result} />}
                              <span className="text-[11px] font-mono text-muted">{formatDate(t.date)}</span>
                            </div>
                          </div>
                          {t.notes && <p className="text-[12.5px] text-muted mt-2">{t.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* FTO module data · checklist progress + ride-along reports */}
                  <div className="mt-8">
                    <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                      <div className="eyebrow">FTO training file</div>
                      <div className="flex gap-2">
                        <Link to={`/fto-checklists?cadet=${p.id}`} className="btn-ghost btn-sm">Open checklist →</Link>
                        <Link to={`/fto-reports?cadet=${p.id}`} className="btn-ghost btn-sm">Open reports →</Link>
                      </div>
                    </div>

                    {cadetFtoChecklist ? (
                      <div className="paper-doc rounded-xl p-5 mb-4">
                        <div className="flex items-center justify-between text-[12.5px] mb-2">
                          <span className="font-semibold text-ink">Ride-along checklist</span>
                          <span className="text-muted">{cadetFtoDone}/{cadetFtoItems.length} tasks · {cadetFtoPct}%</span>
                        </div>
                        <div className="h-1.5 bg-lineSoft rounded-full overflow-hidden">
                          <div className="h-full bg-sage transition-all" style={{ width: `${cadetFtoPct}%` }} />
                        </div>
                        <div className="text-[11.5px] text-muted mt-2">
                          {cadetFtoChecklist.status === 'completed' ? 'Checklist complete' : 'In progress'}
                          {cadetFtoChecklist.assigned_fto_id ? ` · FTO ${personById(db, cadetFtoChecklist.assigned_fto_id)?.fullName || '·'}` : ''}
                        </div>
                      </div>
                    ) : (
                      <div className="paper-doc rounded-xl p-5 mb-4 text-[12.5px] text-muted">
                        No FTO checklist generated yet · create one from a template on the FTO Checklists page.
                      </div>
                    )}

                    {cadetFtoReports.length === 0 ? (
                      <div className="text-[12.5px] text-muted px-1">No FTO reports on file for this cadet.</div>
                    ) : (
                      <div className="space-y-3">
                        {cadetFtoReports.map((r) => {
                          const covered = ftoItems.rows.filter((i) => i.report_id === r.id).length
                          return (
                            <div key={r.id} className="paper-doc rounded-xl p-5">
                              <div className="flex items-center justify-between gap-3 flex-wrap">
                                <span className="font-semibold text-ink text-[14px]">{r.session_label || 'Training report'}</span>
                                <span className="text-[11px] font-mono text-muted">{formatDate(r.report_date)}</span>
                              </div>
                              <div className="text-[12px] text-muted mt-1">
                                FTO: {r.fto_id ? personById(db, r.fto_id)?.fullName || '·' : '·'}{covered ? ` · ${covered} checklist item${covered === 1 ? '' : 's'} covered` : ''}
                              </div>
                              {r.observations && <p className="text-[12.5px] text-inkSoft mt-2 line-clamp-3">{r.observations}</p>}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <ScrollFade />
          </div>
        </div>

        <div className="text-center text-[10.5px] text-muted mt-4 pb-2">
          SASP Personnel Administration · Confidential record · {ROLE_LABELS[role]}
        </div>
      </div>

      {/* modals */}
      <EditPersonnelDrawer open={editOpen} onClose={() => setEditOpen(false)} onSaved={() => { if (p.kind === 'cadet') navigate('/cadets') }} p={p} />
      <AddEventModal open={eventOpen} onClose={() => setEventOpen(false)} personnelId={p.id} pars={pars} />
      <AddDisciplineModal open={discOpen} onClose={() => setDiscOpen(false)} personnelId={p.id} issuedBy={userProfile?.display_name || ''} />
      <AddDocumentModal open={docOpen} onClose={() => setDocOpen(false)} personnelId={p.id} />
      <ConfirmDialog
        open={!!docDelete}
        onClose={() => setDocDelete(null)}
        onConfirm={confirmDeleteDocument}
        busy={docBusy}
        title="Delete document"
        message={docDelete ? `Delete "${docDelete.name}"? The stored file and record will be removed permanently.` : ''}
      />
      <ConfirmDialog
        open={!!parDelete}
        onClose={() => setParDelete(null)}
        onConfirm={confirmDeletePar}
        busy={parBusy}
        title="Delete PAR"
        message={parDelete ? `Delete draft ${parDelete.ref} (${PAR_TYPE_LABELS[parDelete.type]})? This cannot be undone.` : ''}
      />
      <AddTrainingModal open={trainOpen} onClose={() => setTrainOpen(false)} cadetId={p.id} />
      <SeparateModal open={sepOpen} onClose={() => setSepOpen(false)} p={p} pars={pars} actor={userProfile?.display_name || 'Command'} />
    </div>
  )
}

// ─── separation (resign / terminate) ─────────────────────────────────────────

function SeparateModal({ open, onClose, p, pars, actor }: {
  open: boolean
  onClose: () => void
  p: Personnel
  pars: any[]
  actor: string
}) {
  const { mutate } = useDatabase()
  const [type, setType] = useState<'resignation' | 'termination'>('resignation')
  const [date, setDate] = useState(todayISO())
  const [reason, setReason] = useState('')
  const [parId, setParId] = useState('')
  const [authority, setAuthority] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => { if (open) { setType('resignation'); setDate(todayISO()); setReason(''); setParId(''); setAuthority(''); setNotes('') } }, [open])

  const submit = async () => {
    const status = type === 'resignation' ? 'Resigned' : 'Terminated'
    const label = type === 'resignation' ? 'Resignation' : 'Termination'
    mutate((d) => {
      updatePersonnel(d, p.id, { status: status as Personnel['status'] })
      for (const s of d.subdivisions) {
        for (const m of s.members) {
          if (m.personnelId === p.id && !m.endedOn) m.endedOn = date
        }
        for (const l of s.leadership) {
          if (l.personnelId === p.id && !l.endedOn) l.endedOn = date
        }
      }
      addCareerEvent(d, p.id, type, date,
        `${label} · ${p.fullName}`,
        reason || `${label} recorded.`, actor,
        { authority, parId: parId || null })
    }, { actor, action: `personnel.${type}`, entity: 'personnel', entityId: p.id, summary: `${label} for ${p.fullName}` })

    await insertModuleRow('separation_events', {
      id: crypto.randomUUID(),
      personnel_id: p.id,
      type,
      separated_on: date,
      reason,
      par_id: parId || null,
      authority,
      reinstated_on: null,
      reinstated_by: '',
      notes,
      created_by: null,
      created_at: new Date().toISOString(),
    })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={`${type === 'resignation' ? 'Process resignation' : 'Process termination'} · ${p.fullName}`}>
      <div className="space-y-4">
        <p className="text-[12.5px] text-muted leading-relaxed">
          The officer's status becomes <span className="font-medium text-ink">{type === 'resignation' ? 'Resigned' : 'Terminated'}</span> and the record
          moves to the resigned archive. Nothing is deleted · the full dossier, history, PARs, and training records are preserved.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Separation type">
            <GlideSelect
              options={[{ value: 'resignation', label: 'Resignation' }, { value: 'termination', label: 'Termination' }]}
              value={type}
              onChange={(v) => setType(v as any)}
            />
          </Field>
          <Field label="Effective date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Linked PAR">
            <GlideSelect
              placeholder="· None / administrative ·"
              options={pars.map((x: any) => ({ value: x.id, label: `${x.ref} · ${PAR_TYPE_LABELS[x.type as ParType]}` }))}
              value={parId}
              onChange={setParId}
            />
          </Field>
          <Field label="Approving authority"><input className="input" value={authority} onChange={(e) => setAuthority(e.target.value)} placeholder="e.g. Chief of Staff" /></Field>
        </div>
        <Field label="Reason"><textarea className="input min-h-[70px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for separation…" /></Field>
        <Field label="Internal notes"><textarea className="input min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={submit}><UserX size={13} /> Confirm separation</button>
        </div>
      </div>
    </Modal>
  )
}
