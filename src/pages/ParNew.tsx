import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, Field, StatusChip, GlideSelect, ComboOption, Modal, DefRow } from '../components/ui'
import { personById, subdivisionsOf, formatDate } from '../lib/seed'
import { createPar } from '../lib/actions'
import { isDevelopmentMode, supabase } from '../lib/supabase'
import {
  ParType, PAR_TYPE_LABELS, can, Personnel, isRankLabel,
} from '../types'
import { Paperclip, Plus, X, AlertTriangle } from 'lucide-react'

const TYPE_BLURB: Record<ParType, string> = {
  loa: 'Request a leave of absence with defined start and expected return dates.',
  transfer: 'Request reassignment to a different subdivision or duty.',
  resignation: 'Submit a voluntary separation from service.',
  promotion: 'Recommend a rank advancement for a sworn member.',
  demotion: 'Recommend a rank reduction, typically tied to conduct or performance.',
  suspension: 'Recommend temporary removal from duty for a defined period.',
  termination: 'Request involuntary separation. Restricted to command authority.',
  reinstatement: 'Request return to active duty for separated or suspended personnel.',
  other: 'Any other personnel action not covered by standard categories.',
}

const EVIDENCE_KINDS: { value: string; label: string }[] = [
  { value: 'document', label: 'Document' },
  { value: 'discipline', label: 'Disciplinary record' },
  { value: 'report', label: 'Personnel report' },
  { value: 'fto_report', label: 'FTO report' },
  { value: 'par', label: 'Related PAR' },
  { value: 'ia_case', label: 'IA case' },
  { value: 'other', label: 'Other reference' },
]
const evidenceKindLabel = (k?: string) => EVIDENCE_KINDS.find((e) => e.value === (k || 'document'))?.label || 'Document'

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>
}

export default function ParNew() {
  const { db, mutate } = useDatabase()
  const { role, userProfile, personnelId, user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const presetType = (params.get('type') as ParType) || 'loa'

  const [type, setType] = useState<ParType>(presetType)
  // deep link from the promotion monitor: ?subject=<id>&rank=<rank>&note=<snapshot>
  const [subjectId, setSubjectId] = useState(() => params.get('subject') || '')
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const rank = params.get('rank')
    return rank ? { newRank: rank } : {} as Record<string, string>
  })
  const [reason, setReason] = useState('')
  const [comments, setComments] = useState(() => params.get('note') || '')
  const [attachments, setAttachments] = useState<Array<{ name: string; size: string; uploadedAt: string; kind?: string }>>([])
  const [attKind, setAttKind] = useState('document')
  const [attName, setAttName] = useState('')
  const [error, setError] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false)

  // Requesting officer · always the authenticated user's linked personnel file.
  const requester: Personnel | undefined = useMemo(() => {
    if (!db) return undefined
    if (personnelId) return personById(db, personnelId)
    const name = userProfile?.display_name?.trim().toLowerCase()
    return name ? db.personnel.find((p) => p.fullName.trim().toLowerCase() === name) : undefined
  }, [db, personnelId, userProfile?.display_name])

  const subject: Personnel | undefined = useMemo(
    () => (db && subjectId ? personById(db, subjectId) : undefined),
    [db, subjectId],
  )

  // Default the subject to the requester · only promotion/demotion recommendations
  // may target another member; every other action applies to the requester.
  useEffect(() => {
    if (!requester) return
    if (type === 'promotion' || type === 'demotion' || type === 'termination') {
      if (!subjectId) setSubjectId(requester.id)
    } else {
      setSubjectId(requester.id)
    }
  }, [requester, type, subjectId])

  const requesterSubs = useMemo(
    () => (db && requester ? subdivisionsOf(db, requester.id).map((s) => s.name).join(', ') : ''),
    [db, requester],
  )
  const subjectSubs = useMemo(
    () => (db && subject ? subdivisionsOf(db, subject.id).map((s) => s.name).join(', ') : ''),
    [db, subject],
  )

  const ranks = useMemo(() => {
    if (!db) return []
    const set = new Set(db.personnel.map((p) => p.rank).filter((r) => r && isRankLabel(r)))
    ;['Cadet', 'Officer', 'Trooper', 'Detective', 'Sergeant', 'Lieutenant', 'Captain', 'Commander', 'Assistant Chief', 'Deputy Chief', 'Chief'].forEach((r) => set.add(r))
    return [...set].sort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db])

  const subjectOptions = useMemo<ComboOption[]>(() => {
    if (!db) return []
    return db.personnel
      .filter((p) => !['Resigned', 'Terminated'].includes(p.status))
      .map((p) => ({
        value: p.id,
        label: `${p.fullName} (#${p.callsign || '·'})`,
        hint: `${p.kind === 'cadet' ? 'Cadet' : p.kind === 'trainee' ? 'Trainee' : 'Officer'} · ${p.rank || 'Unranked'} · ${p.status}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [db])

  // Cadets may only request transfer, resignation, or other (phase extensions).
  const cadetSubject = subject?.kind === 'cadet'
  const allowedTypes = useMemo(() => {
    if (!db) return [] as ParType[]
    const enabled = (Object.keys(PAR_TYPE_LABELS) as ParType[]).filter((t) => db.settings.parTypesEnabled.includes(t))
    return cadetSubject ? enabled.filter((t) => ['transfer', 'resignation', 'other'].includes(t)) : enabled
  }, [db, cadetSubject])
  useEffect(() => {
    if (cadetSubject && !allowedTypes.includes(type)) {
      setType(allowedTypes[0] || 'other')
      setFields({})
    }
  }, [cadetSubject, allowedTypes, type])

  const set = (k: string, v: string) => setFields((f) => ({ ...f, [k]: v }))

  const addAttachment = () => {
    if (!attName.trim()) return
    setAttachments((a) => [...a, { name: attName.trim(), size: '·', uploadedAt: new Date().toISOString(), kind: attKind }])
    setAttName('')
  }

  const terminationRestricted = type === 'termination' && !can(role, 'par.review')
  // promotion/demotion recommendations and termination requests may target
  // another member · every other action applies to the requester.
  const targetsOther = type === 'promotion' || type === 'demotion' || type === 'termination'
  const subjectIsSelf = !!subject && !!requester && subject.id === requester.id

  const valid = () => {
    if (!requester) return 'Your account is not linked to a personnel file · contact an administrator.'
    if (!subject) return 'Select the subject personnel.'
    if (targetsOther && subjectIsSelf) return 'This action must name a member other than yourself.'
    if (!reason.trim()) return 'A reason for request is required.'
    switch (type) {
      case 'loa':
        if (!fields.startDate) return 'Leave start date is required.'
        return ''
      case 'transfer':
        if (!fields.destination) return 'Destination division is required.'
        return ''
      case 'resignation':
        if (!fields.effectiveDate) return 'Proposed effective date is required.'
        return ''
      case 'promotion':
      case 'demotion':
        if (!fields.newRank) return 'Proposed rank is required.'
        return ''
      case 'suspension':
        if (!fields.duration) return 'Proposed suspension duration is required.'
        if (!fields.startDate) return 'Proposed start date is required.'
        return ''
      case 'termination':
        if (!can(role, 'par.review')) return 'Termination requests require High Command authority.'
        return ''
      default:
        return ''
    }
  }

  const submit = async (asDraft: boolean) => {
    const err = asDraft ? '' : valid()
    if (err) { setError(err); return }
    setError('')
    let parId = ''
    // refs are issued server-side · the client can't see other users' PARs (RLS)
    let refOverride: string | null = null
    if (!isDevelopmentMode && supabase) {
      try {
        const { data } = await supabase.rpc('next_par_ref')
        if (typeof data === 'string' && data) refOverride = data
      } catch { /* fall back to local numbering */ }
    }
    mutate((d) => {
      const par = createPar(d, {
        type,
        subjectId: subject?.id || '',
        requesterName: requester?.fullName || userProfile?.display_name || 'Staff',
        fields: { ...fields, reason: fields.reason || reason },
        reason,
        comments,
        attachments,
        submit: !asDraft,
      })
      if (refOverride) par.ref = refOverride
      par.requesterId = user?.id || null
      parId = par.id
    }, {
      actor: userProfile?.display_name || 'System',
      action: asDraft ? 'par.draft' : 'par.submit',
      entity: 'pars',
      entityId: parId,
      summary: `${asDraft ? 'Drafted' : 'Submitted'} ${PAR_TYPE_LABELS[type]} for ${subject?.fullName || 'unknown'}`,
    })
    navigate(`/pars/${parId}`)
  }

  if (!db) return null

  const subjectDisciplineCount = subject ? db.disciplinaryRecords.filter((d) => d.personnelId === subject.id).length : 0

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="New Personnel Action Request"
        title="Request a personnel action"
        sub="Identify the action and subject, route it to the approving authority, and attach supporting references. Nothing is applied to the personnel record until the PAR is approved and completed."
      />

      <div className="card p-6 space-y-7">
        {/* ── 1 · Personnel action ─────────────────────────────────── */}
        <div>
          <div className="eyebrow mb-3">1 · Personnel action</div>
          <FieldGrid>
            <Field label="Action type *" hint={TYPE_BLURB[type]}>
              <GlideSelect
                options={allowedTypes.map((t) => ({ value: t, label: PAR_TYPE_LABELS[t] }))}
                value={type}
                onChange={(v) => { setType(v as ParType); setFields({}); setError('') }}
              />
            </Field>
            {targetsOther ? (
              <Field label="Subject personnel *" hint={type === 'termination' ? 'The member this termination applies to.' : 'The member this recommendation applies to.'}>
                <GlideSelect searchable
                  options={subjectOptions}
                  value={subjectId}
                  onChange={setSubjectId}
                  placeholder="Search personnel…"
                />
              </Field>
            ) : (
              <Field label="Subject personnel" hint="This action applies to you.">
                <input className="input bg-ivory/50" value={requester ? `${requester.fullName} (#${requester.callsign || '·'})` : '·'} disabled />
              </Field>
            )}
            <Field label="Current rank">
              <input className="input bg-ivory/50" value={subject?.rank || '·'} disabled />
            </Field>
            <Field label="Calls / badge">
              <input className="input bg-ivory/50" value={subject?.callsign ? `#${subject.callsign}` : '·'} disabled />
            </Field>
            <Field label="Current division">
              <input className="input bg-ivory/50" value={subjectSubs || 'Unassigned'} disabled />
            </Field>
          </FieldGrid>
          {cadetSubject && (
            <p className="text-[12px] text-muted mt-3">Cadet subjects are limited to transfer, resignation, and other actions (e.g. training-phase extensions).</p>
          )}
          {targetsOther && subjectIsSelf && subject && (
            <p className="text-[12px] text-amber mt-3 flex items-center gap-1.5"><AlertTriangle size={12} /> This action must name a member other than yourself.</p>
          )}
        </div>

        {/* ── 2 · Requesting officer ───────────────────────────────── */}
        <div>
          <div className="eyebrow mb-3">2 · Requesting officer</div>
          {requester ? (
            <div className="rounded-md border border-line bg-ivory/50 px-4 py-3.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-[14px] font-semibold text-ink">{requester.fullName}</div>
                  <div className="text-[12px] text-muted">
                    #{requester.callsign || '·'} · {requester.rank || 'Unranked'} · {requesterSubs || 'Unassigned'}
                  </div>
                </div>
                <StatusChip status={requester.status} />
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-brick/25 bg-brickSoft/60 px-4 py-3 text-[12.5px] text-brick">
              Your account is not linked to a personnel file, so a request cannot be filed. Contact an administrator to link your account.
            </div>
          )}
        </div>

        {/* ── 3 · Request details ───────────────────────────────────── */}
        <div>
          <div className="eyebrow mb-3">3 · Request details</div>
          <FieldGrid>
            {type !== 'loa' && (
              <Field label="Proposed effective date" hint="Recorded on the PAR · does not change status until completed.">
                <input type="date" className="input" value={fields.effectiveDate || ''} onChange={(e) => set('effectiveDate', e.target.value)} />
              </Field>
            )}
          </FieldGrid>

          {/* dynamic fields per action type */}
          <div className="mt-4">
            <FieldGrid>
              {type === 'loa' && (<>
                <Field label="Leave start date *"><input type="date" className="input" value={fields.startDate || ''} onChange={(e) => set('startDate', e.target.value)} /></Field>
                <Field label="Expected return date"><input type="date" className="input" value={fields.returnDate || ''} onChange={(e) => set('returnDate', e.target.value)} /></Field>
              </>)}
              {type === 'transfer' && (<>
                <Field label="Destination division *">
                  <input className="input" list="sub-list" value={fields.destination || ''} onChange={(e) => set('destination', e.target.value)} placeholder="Subdivision or unit" />
                  <datalist id="sub-list">{db.subdivisions.map((s) => <option key={s.id} value={s.name} />)}</datalist>
                </Field>
                <Field label="Requested role"><input className="input" value={fields.newRole || ''} onChange={(e) => set('newRole', e.target.value)} placeholder="e.g. Member, Detective" /></Field>
              </>)}
              {(type === 'promotion' || type === 'demotion') && (<>
                <Field label="Current rank"><input className="input bg-ivory/50" value={subject?.rank || '·'} disabled /></Field>
                <Field label="Proposed rank *">
                  <GlideSelect
                    options={[{ value: '', label: 'Select rank…' }, ...ranks.map((r) => ({ value: r, label: r }))]}
                    value={fields.newRank || ''}
                    onChange={(v) => set('newRank', v)}
                    placeholder="Select rank…"
                  />
                </Field>
                {type === 'promotion' && (
                  <>
                    <Field label="Recommending supervisor">
                      <GlideSelect searchable
                        options={db.personnel.filter((p) => p.status === 'Active' && p.id !== requester?.id).map((p) => ({ value: p.id, label: `${p.fullName} (#${p.callsign || '·'})`, hint: p.rank }))}
                        value={fields.supervisorId || ''}
                        onChange={(v) => { const p = personById(db, v); set('supervisorId', v); set('supervisor', p ? `${p.fullName} (#${p.callsign || '·'})` : '') }}
                        placeholder="Search personnel…"
                      />
                    </Field>
                    <Field label="Performance notes"><input className="input" value={fields.performanceNotes || ''} onChange={(e) => set('performanceNotes', e.target.value)} /></Field>
                  </>
                )}
                {type === 'demotion' && (
                  <Field label="Relevant record references"><input className="input" value={fields.records || ''} onChange={(e) => set('records', e.target.value)} placeholder="e.g. DR-12, IA-2026-03" /></Field>
                )}
              </>)}
              {type === 'suspension' && (<>
                <Field label="Proposed suspension duration *" hint="e.g. 14 days, 30 days, indefinite"><input className="input" value={fields.duration || ''} onChange={(e) => set('duration', e.target.value)} placeholder="e.g. 14 days" /></Field>
                <Field label="Proposed start date *"><input type="date" className="input" value={fields.startDate || ''} onChange={(e) => set('startDate', e.target.value)} /></Field>
              </>)}
              {type === 'termination' && (
                <Field label="Disciplinary history" hint="On file for this subject · attach references below.">
                  <input className="input bg-ivory/50" value={`${subjectDisciplineCount} record${subjectDisciplineCount === 1 ? '' : 's'} on file`} disabled />
                </Field>
              )}
              {type === 'reinstatement' && (<>
                <Field label="Previous employment status">
                  <GlideSelect
                    options={['Resigned', 'Terminated', 'Suspended', 'LOA', 'Inactive'].map((s) => ({ value: s, label: s }))}
                    value={fields.previousStatus || ''}
                    onChange={(v) => set('previousStatus', v)}
                    placeholder="Select…"
                  />
                </Field>
                <Field label="Proposed rank"><GlideSelect options={[{ value: '', label: '· unchanged ·' }, ...ranks.map((r) => ({ value: r, label: r }))]} value={fields.newRank || ''} onChange={(v) => set('newRank', v)} placeholder="· unchanged ·" /></Field>
                <Field label="Proposed division"><input className="input" list="sub-list-2" value={fields.destination || ''} onChange={(e) => set('destination', e.target.value)} placeholder="Subdivision or unit" /><datalist id="sub-list-2">{db.subdivisions.map((s) => <option key={s.id} value={s.name} />)}</datalist></Field>
              </>)}
              {type === 'other' && (
                <Field label="Action details"><input className="input" value={fields.details || ''} onChange={(e) => set('details', e.target.value)} placeholder="Describe the requested action" /></Field>
              )}
            </FieldGrid>
          </div>

          <div className="mt-4 md:col-span-2">
            <Field label="Reason for request *">
              <textarea className="input min-h-[76px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Grounds for this request…" />
            </Field>
          </div>
          <div className="mt-4">
            <Field label="Additional details (optional)">
              <textarea className="input min-h-[60px]" value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Any context reviewers should know…" />
            </Field>
          </div>
        </div>

        {/* ── 4 · Supporting evidence ──────────────────────────────── */}
        <div>
          <div className="eyebrow mb-1">4 · Supporting evidence</div>
          <p className="text-[11.5px] text-muted mb-3">References only · attach document names, record numbers, or case IDs. Files themselves are not uploaded here.</p>
          <div className="flex flex-col sm:flex-row gap-2 mb-3">
            <GlideSelect className="sm:w-44 shrink-0" options={EVIDENCE_KINDS} value={attKind} onChange={setAttKind} />
            <input
              className="input flex-1"
              value={attName}
              onChange={(e) => setAttName(e.target.value)}
              placeholder="Reference · e.g. DR-2026-014, FTO report #3, IA-2026-07…"
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addAttachment())}
            />
            <button type="button" className="btn-ghost shrink-0" onClick={addAttachment}><Plus size={14} /> Add</button>
          </div>
          {attachments.length > 0 && (
            <div className="space-y-1.5">
              {attachments.map((a, i) => (
                <div key={i} className="flex items-center gap-2 text-[12.5px] bg-ivory/60 border border-lineSoft rounded-md px-3 py-2">
                  <span className="chip bg-surface text-muted border border-line shrink-0">{evidenceKindLabel(a.kind)}</span>
                  <Paperclip size={13} className="text-muted shrink-0" />
                  <span className="flex-1 truncate">{a.name}</span>
                  <button onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))} className="text-muted hover:text-brick"><X size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        {terminationRestricted && (
          <div className="flex items-start gap-2.5 rounded-md border border-brick/25 bg-brickSoft/60 px-4 py-3 text-[12.5px] text-brick">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            Termination requests are restricted to High Command. You can save this as a draft, but only command authority may submit it for review.
          </div>
        )}

        {error && <div className="text-[12.5px] text-brick bg-brickSoft/60 border border-brick/20 rounded-md px-3.5 py-2.5">{error}</div>}

        <div className="flex items-center justify-between pt-2 border-t border-lineSoft">
          <div className="text-[11.5px] text-muted">Requesting as <b className="text-inkSoft">{requester?.fullName || userProfile?.display_name || 'Staff'}</b></div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => navigate('/pars')}>Cancel</button>
            <button className="btn-ghost" onClick={() => submit(true)}>Save draft</button>
            <button className="btn-primary" onClick={() => { const err = valid(); if (err) { setError(err); return } setReviewOpen(true) }} disabled={terminationRestricted && !can(role, 'par.review')}>
              Review &amp; submit
            </button>
          </div>
        </div>
      </div>

      {/* ── review before submission ──────────────────────────────── */}
      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review request" wide>
        <div className="space-y-1 mb-5">
          <DefRow label="Requested action" value={PAR_TYPE_LABELS[type]} />
          <DefRow label="Subject personnel" value={subject ? `${subject.fullName} (#${subject.callsign || '·'} · ${subject.rank || 'Unranked'})` : '·'} />
          <DefRow label="Requesting officer" value={requester ? `${requester.fullName} (#${requester.callsign || '·'} · ${requester.rank || 'Unranked'})` : '·'} />
          <DefRow label="Proposed effective date" value={fields.effectiveDate ? formatDate(fields.effectiveDate) : '·'} />
          <DefRow label="Reason for request" value={reason} />
          {Object.entries(fields).filter(([k]) => !['reason', 'effectiveDate'].includes(k) && fields[k]).map(([k, v]) => (
            <DefRow key={k} label={k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} value={v} />
          ))}
          {comments && <DefRow label="Additional details" value={comments} />}
        </div>
        <div>
          <div className="eyebrow mb-2">Supporting evidence · {attachments.length}</div>
          {attachments.length === 0 ? (
            <div className="text-[12.5px] text-muted">None attached.</div>
          ) : (
            <div className="space-y-1">
              {attachments.map((a, i) => (
                <div key={i} className="flex items-center gap-2 text-[12.5px] text-inkSoft">
                  <span className="chip bg-ivory text-muted border border-line shrink-0">{evidenceKindLabel(a.kind)}</span>
                  <span className="truncate">{a.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button className="btn-ghost" onClick={() => setReviewOpen(false)}>Back to form</button>
          <button className="btn-primary" onClick={() => { setReviewOpen(false); void submit(false) }}>Submit for review</button>
        </div>
      </Modal>
    </div>
  )
}
