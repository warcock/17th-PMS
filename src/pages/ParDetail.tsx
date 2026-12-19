import { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { personById, formatDate, personnelPath } from '../lib/seed'
import { parTransition, completePar } from '../lib/actions'
import { insertModuleRow, useModuleTable } from '../lib/moduleDb'
import { evaluatePromotions } from '../lib/promotions'
import { LoaHistoryRow } from '../types/records'
import {
  PAR_TYPE_LABELS, can, ELEVATED_PAR_TYPES,
} from '../types'
import { StatusChip, Field, Modal, EmptyState } from '../components/ui'
import { useToast } from '../lib/toast'
import FuseButton from '../components/FuseButton'
import SignaturePad from '../components/SignaturePad'
import {
  ArrowLeft, CheckCircle2, XCircle, HelpCircle, PlayCircle, Stamp,
  Paperclip, AlertTriangle, UserRound,
} from 'lucide-react'

const FIELD_LABELS: Record<string, string> = {
  startDate: 'Start date', returnDate: 'Expected return', destination: 'Department requesting transfer to',
  newRole: 'Requested role', effectiveDate: 'Proposed effective date', newRank: 'Proposed rank',
  supervisor: 'Recommending supervisor', performanceNotes: 'Performance notes',
  records: 'Record references', authority: 'Authority', approver: 'Approving authority',
  duration: 'Proposed duration', previousStatus: 'Previous status', details: 'Details',
  sigSaspDecision: 'SASP Chief decision', sigBcsoDecision: 'BCSO Sheriff decision',
  reason: 'Reason',
}
// internal id fields + signature images · never shown as plain request details
const HIDDEN_FIELDS = new Set(['reason', 'approverId', 'supervisorId', 'sigSasp', 'sigBcso'])

const EVIDENCE_LABELS: Record<string, string> = {
  document: 'Document', discipline: 'Disciplinary', report: 'Report',
  fto_report: 'FTO report', par: 'PAR', ia_case: 'IA case', other: 'Reference',
}

export default function ParDetail() {
  const { id } = useParams()
  const { db, mutate } = useDatabase()
  const { role, userProfile } = useAuth()
  const [note, setNote] = useState('')
  const [actionModal, setActionModal] = useState<null | 'info' | 'reject' | 'approve' | 'complete'>(null)
  // transfer command-review signatures · only editable by reviewers, never the requester
  const [sigSasp, setSigSasp] = useState('')
  const [sigBcso, setSigBcso] = useState('')
  const [sigSaspDecision, setSigSaspDecision] = useState('')
  const [sigBcsoDecision, setSigBcsoDecision] = useState('')
  const toast = useToast()
  const loa = useModuleTable<LoaHistoryRow>('personnel_loa_history')

  const par = useMemo(() => db?.pars.find((p) => p.id === id), [db, id])
  const subject = par && db ? personById(db, par.subjectId) : undefined

  // hydrate command-review signatures from the PAR fields
  useEffect(() => {
    setSigSasp(par?.fields.sigSasp || '')
    setSigBcso(par?.fields.sigBcso || '')
    setSigSaspDecision(par?.fields.sigSaspDecision || '')
    setSigBcsoDecision(par?.fields.sigBcsoDecision || '')
  }, [par?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Promotion PARs are revalidated against live eligibility · if the member
  // became ineligible after submission, flag it for the reviewer.
  const promoEval = useMemo(() => {
    if (!db || !par || par.type !== 'promotion' || !par.subjectId) return null
    if (!['submitted', 'under_review', 'info_requested', 'approved'].includes(par.status)) return null
    const target = (par.fields.newRank || '').trim().toLowerCase()
    const evals = evaluatePromotions(db, { loaRows: loa.rows })
    return evals.find((e) =>
      e.personnel.id === par.subjectId &&
      (!target || e.pathway.toRank.toLowerCase() === target)
    ) || null
  }, [db, par?.id, par?.type, par?.subjectId, par?.status, par?.fields?.newRank, loa.rows])

  if (!db) return null
  if (!par) {
    return <EmptyState title="Request not found" sub="This PAR does not exist." action={<Link to="/pars" className="btn-primary">Back to register</Link>} />
  }

  const actor = userProfile?.display_name || 'Reviewer'
  const isRequester = par.requesterName === actor
  const elevated = ELEVATED_PAR_TYPES.includes(par.type)
  // Requesters can never approve or reject their own PAR · another authorized
  // reviewer must act, regardless of rank. Lead Command and admins are exempt ·
  // command authority may sign off on their own requests.
  const selfReviewBlocked = isRequester && role !== 'command' && role !== 'admin'

  const canReview = can(role, 'par.review') && ['submitted', 'under_review', 'info_requested'].includes(par.status)
  const canComplete = can(role, 'par.complete') && par.status === 'approved'
  const isDraft = par.status === 'draft'

  // transfer command-review signatures persist per side the moment they're
  // drawn or toggled · each authority's mark is saved independently
  const canSignTransfers = par.type === 'transfer' && canReview && !selfReviewBlocked
  const saveSigField = (key: string, value: string) => {
    mutate((d) => {
      const p = d.pars.find((x) => x.id === par.id)
      if (p) p.fields = { ...p.fields, [key]: value }
    })
  }

  const act = (action: 'review_started' | 'info_requested' | 'approved' | 'rejected' | 'withdrawn', label: string) => {
    mutate((d) => { parTransition(d, par.id, action, actor, note) },
      { actor, action: `par.${action}`, entity: 'pars', entityId: par.id, summary: `${label} · ${par.ref}` })
    setActionModal(null); setNote(''); toast(`${label} recorded on ${par.ref}.`)
  }

  const doComplete = () => {
    let result = { ok: false, message: 'Failed' }
    mutate((d) => { result = completePar(d, par.id, actor) },
      { actor, action: 'par.complete', entity: 'pars', entityId: par.id, summary: `${par.ref} completed` })
    // Approved LOA PARs materialise into the officer's LOA history.
    if (result.ok && par.type === 'loa') {
      void insertModuleRow('personnel_loa_history', {
        id: crypto.randomUUID(),
        personnel_id: par.subjectId,
        par_id: par.id,
        request_date: (par.submittedAt || par.createdAt || new Date().toISOString()).slice(0, 10),
        start_date: par.fields.startDate || null,
        expected_return: par.fields.returnDate || null,
        actual_return: null,
        reason: par.reason || par.fields.reason || '',
        approved_by: actor,
        status: 'approved',
        notes: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).catch((e) => console.error('LOA history write failed', e))
    }
    // Completed resignation/termination PARs archive the officer.
    if (result.ok && (par.type === 'resignation' || par.type === 'termination')) {
      const sepType = par.type as 'resignation' | 'termination'
      const sepDate = (par.fields.effectiveDate || par.completedAt || new Date().toISOString()).slice(0, 10)
      void insertModuleRow('separation_events', {
        id: crypto.randomUUID(),
        personnel_id: par.subjectId,
        type: sepType,
        separated_on: sepDate,
        reason: par.reason || par.fields.details || '',
        par_id: par.id,
        authority: par.fields.authority || actor,
        reinstated_on: null,
        reinstated_by: '',
        notes: '',
        created_by: null,
        created_at: new Date().toISOString(),
      }).catch((e) => console.error('Separation event write failed', e))
    }
    setActionModal(null)
    toast(result.message)
  }

  const submitDraft = () => {
    mutate((d) => {
      const p = d.pars.find((x) => x.id === par.id)!
      p.status = 'submitted'
      p.submittedAt = new Date().toISOString()
      p.updatedAt = new Date().toISOString()
      p.approvals.push({ id: `ap-${Date.now()}`, by: actor, action: 'submitted', note: '', at: new Date().toISOString(), level: 1 })
    }, { actor, action: 'par.submit', entity: 'pars', entityId: par.id, summary: `Submitted ${par.ref}` })
    toast(`${par.ref} submitted for review.`)
  }

  const fieldEntries = Object.entries(par.fields).filter(([k, v]) => v && !HIDDEN_FIELDS.has(k))

  return (
    <div className="max-w-4xl">
      <Link to="/pars" className="btn-ghost btn-sm mb-5 -ml-2"><ArrowLeft size={14} /> PAR register</Link>

      {/* document header */}
      <div className="paper-doc rounded-md overflow-hidden">
        <div className="px-4 sm:px-7 pt-6 pb-5 border-b border-lineSoft flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <Stamp size={16} className="text-accent" />
              <span className="font-mono text-[12px] text-muted">{par.ref}</span>
              <StatusChip status={par.status} dot />
              {elevated && <span className="chip bg-amberSoft text-amber">Elevated</span>}
            </div>
            <h1 className="font-display text-[26px] font-semibold tracking-tight">{PAR_TYPE_LABELS[par.type]}</h1>
            <div className="text-[12.5px] text-muted mt-1.5">
              Subject: {subject ? <Link to={personnelPath(subject)} className="link">{subject.fullName} (#{subject.callsign})</Link> : '·'}
              {' · '}Requester: {par.requesterName}
            </div>
          </div>
          <div className="text-right text-[11.5px] text-muted space-y-0.5">
            <div>Created {formatDate(par.createdAt?.slice(0, 10))}</div>
            {par.submittedAt && <div>Submitted {formatDate(par.submittedAt.slice(0, 10))}</div>}
            {par.decidedAt && <div>Decided {formatDate(par.decidedAt.slice(0, 10))} by {par.decidedBy}</div>}
            {par.completedAt && <div>Completed {formatDate(par.completedAt.slice(0, 10))}</div>}
          </div>
        </div>

        {promoEval && !promoEval.eligible && (
          <div className="px-4 sm:px-7 py-4 border-b border-amber/25 bg-amberSoft/50">
            <div className="flex items-start gap-2.5 text-[12.5px]">
              <AlertTriangle size={15} className="text-amber shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-amber">Eligibility changed — {subject?.fullName} no longer meets promotion requirements:</span>
                <ul className="list-disc pl-4 mt-1 text-inkSoft space-y-0.5">
                  {promoEval.failures.map((f) => <li key={f.key}>{f.label} — {f.detail}</li>)}
                </ul>
                <div className="text-[11px] text-muted mt-1.5">Re-evaluated live · review before approving or completing this request.</div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3">
          {/* main column */}
          <div className="lg:col-span-2 px-4 sm:px-7 py-6 space-y-6 border-r border-lineSoft/60">
            {/* details */}
            <section>
              <div className="eyebrow mb-3">Request details</div>
              {fieldEntries.length === 0 && !par.reason && !par.comments ? (
                <div className="text-[13px] text-muted">No additional fields recorded.</div>
              ) : (
                <div className="rounded-xl border border-lineSoft overflow-hidden">
                  {fieldEntries.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 px-4 py-2.5 border-b border-lineSoft/60 last:border-0 text-[13px]">
                      <span className="text-muted">{FIELD_LABELS[k] || k}</span>
                      <span className="font-medium text-ink text-right">{v}</span>
                    </div>
                  ))}
                  {par.reason && (
                    <div className="px-4 py-2.5 border-b border-lineSoft/60 text-[13px]">
                      <span className="text-muted block mb-1">Reason</span>
                      <span className="text-inkSoft">{par.reason}</span>
                    </div>
                  )}
                  {par.comments && (
                    <div className="px-4 py-2.5 text-[13px]">
                      <span className="text-muted block mb-1">Comments</span>
                      <span className="text-inkSoft">{par.comments}</span>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* command review · transfer PARs · reviewers only */}
            {canSignTransfers && (
              <section>
                <div className="eyebrow mb-1">Section 4 – Command review</div>
                <p className="text-[11.5px] text-muted mb-3">Sign on behalf of each command authority · each signature is saved as soon as it's drawn.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {([
                    { title: 'SASP Chief', agency: 'Current department', sigKey: 'sigSasp', decKey: 'sigSaspDecision', sig: sigSasp, setSig: setSigSasp, dec: sigSaspDecision, setDec: setSigSaspDecision },
                    { title: 'BCSO Sheriff', agency: 'Receiving department', sigKey: 'sigBcso', decKey: 'sigBcsoDecision', sig: sigBcso, setSig: setSigBcso, dec: sigBcsoDecision, setDec: setSigBcsoDecision },
                  ]).map((s) => (
                    <div key={s.title} className="rounded-md border border-lineSoft p-3 space-y-2.5">
                      <div>
                        <div className="text-[12px] font-semibold text-ink">{s.title}</div>
                        <div className="text-[10.5px] text-muted">{s.agency} command approval</div>
                      </div>
                      <div className="flex gap-1.5">
                        {['Approved', 'Denied'].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              const v = s.dec === d ? '' : d
                              s.setDec(v)
                              saveSigField(s.decKey, v)
                            }}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              s.dec === d
                                ? d === 'Approved' ? 'bg-sageSoft text-sage border-sage/30' : 'bg-brickSoft text-brick border-brick/30'
                                : 'border-line text-muted hover:text-ink'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                      <SignaturePad
                        label="Signature"
                        value={s.sig}
                        onChange={(v) => { s.setSig(v); saveSigField(s.sigKey, v) }}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* command signatures · transfer PARs */}
            {par.type === 'transfer' && (par.fields.sigSasp || par.fields.sigBcso) && (
              <section>
                <div className="eyebrow mb-3">Command review signatures</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([
                    { title: 'SASP Chief', img: par.fields.sigSasp, dec: par.fields.sigSaspDecision },
                    { title: 'BCSO Sheriff', img: par.fields.sigBcso, dec: par.fields.sigBcsoDecision },
                  ]).map((s) => (
                    <div key={s.title} className="rounded-md border border-lineSoft bg-white p-2">
                      {s.img ? <img src={s.img} alt={`${s.title} signature`} className="h-20 w-full object-contain" /> : <div className="h-20 flex items-center justify-center text-[11px] text-muted">No signature</div>}
                      <div className="text-center text-[11px] text-muted mt-1">{s.title}{s.dec ? ` · ${s.dec}` : ''}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* supporting evidence */}
            <section>
              <div className="eyebrow mb-3">Supporting evidence</div>
              {par.attachments.length === 0 ? (
                <div className="text-[13px] text-muted">No supporting references attached.</div>
              ) : (
                <div className="space-y-1.5">
                  {par.attachments.map((a, i) => (
                    <div key={i} className="flex items-center gap-2.5 rounded-md border border-lineSoft bg-ivory/50 px-3.5 py-2.5 text-[12.5px]">
                      <span className="chip bg-surface text-muted border border-line shrink-0">{EVIDENCE_LABELS[a.kind || 'document'] || a.kind}</span>
                      <Paperclip size={14} className="text-muted" />
                      <span className="flex-1 truncate font-medium">{a.name}</span>
                      <span className="text-muted text-[11px]">{a.size}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* decision note */}
            {par.decisionNote && (
              <section className="rounded-xl border border-lineSoft bg-ivory/40 px-5 py-4">
                <div className="eyebrow mb-1.5">Decision note</div>
                <p className="text-[13px] text-inkSoft">{par.decisionNote}</p>
                <div className="text-[11px] text-muted mt-1.5">· {par.decidedBy}, {formatDate(par.decidedAt?.slice(0, 10))}</div>
              </section>
            )}
          </div>

          {/* sidebar */}
          <div className="px-4 sm:px-7 py-6 space-y-6">
            {/* approval history */}
            <section>
              <div className="eyebrow mb-3">Approval history</div>
              <div className="space-y-0">
                {par.approvals.length === 0 && <div className="text-[12.5px] text-muted">No actions recorded yet.</div>}
                {par.approvals.map((a, i) => (
                  <div key={a.id || i} className="flex gap-3 pb-4 relative">
                    {i < par.approvals.length - 1 && <div className="absolute left-[5px] top-3 bottom-0 w-px bg-line" />}
                    <div className={`w-[11px] h-[11px] rounded-full mt-1 shrink-0 ring-4 ${
                      a.action === 'rejected' ? 'bg-brick ring-brickSoft' :
                      a.action === 'approved' || a.action === 'completed' ? 'bg-sage ring-sageSoft' :
                      a.action === 'info_requested' ? 'bg-amber ring-amberSoft' : 'bg-accent ring-accentSoft'
                    }`} />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-ink capitalize">{a.action.replace(/_/g, ' ')}</div>
                      <div className="text-[11px] text-muted">{a.by} · {formatDate(a.at?.slice(0, 10))}</div>
                      {a.note && <div className="text-[11.5px] text-inkSoft mt-0.5">{a.note}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* actions */}
            <section>
              <div className="eyebrow mb-3">Actions</div>
              <div className="space-y-2">
                {isDraft && (
                  <button className="btn-primary w-full justify-center" onClick={submitDraft}>Submit for review</button>
                )}
                {canReview && !selfReviewBlocked && (
                  <>
                    <button className="btn-ghost w-full justify-center" onClick={() => setActionModal('approve')}>
                      <CheckCircle2 size={14} className="text-sage" /> Approve
                    </button>
                    <button className="btn-ghost w-full justify-center" onClick={() => setActionModal('info')}>
                      <HelpCircle size={14} className="text-amber" /> Request information
                    </button>
                    <button className="btn-ghost w-full justify-center" onClick={() => setActionModal('reject')}>
                      <XCircle size={14} className="text-brick" /> Reject
                    </button>
                  </>
                )}
                {par.status === 'submitted' && canReview && (
                  <button className="btn-ghost w-full justify-center" onClick={() => act('review_started', 'Review started')}>
                    <PlayCircle size={14} /> Begin review
                  </button>
                )}
                {canComplete && (
                  <button className="btn-primary w-full justify-center" onClick={() => setActionModal('complete')}>
                    <Stamp size={14} /> Complete action
                  </button>
                )}
                {selfReviewBlocked && canReview && (
                  <div className="flex items-start gap-2 text-[11.5px] text-amber bg-amberSoft/60 border border-amber/20 rounded-lg px-3 py-2.5">
                    <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                    You submitted this request · another authorized reviewer must approve or reject it.
                  </div>
                )}
                {!canReview && !isDraft && !canComplete && par.status !== 'rejected' && par.status !== 'withdrawn' && (
                  <div className="text-[11.5px] text-muted">Awaiting action by authorized reviewers.</div>
                )}
              </div>
            </section>

            {/* subject card */}
            {subject && (
              <section className="rounded-xl border border-lineSoft bg-ivory/40 p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-navyDeep text-cream flex items-center justify-center">
                    <UserRound size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink truncate">{subject.fullName}</div>
                    <div className="text-[11px] text-muted">#{subject.callsign} · {subject.rank} · {subject.status}</div>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* action modals */}
      <Modal open={actionModal !== null} onClose={() => setActionModal(null)} title={
        actionModal === 'approve' ? 'Approve request' :
        actionModal === 'reject' ? 'Reject request' :
        actionModal === 'info' ? 'Request additional information' :
        'Complete personnel action'
      }>
        {actionModal === 'complete' ? (
          <div className="space-y-4">
            <p className="text-[13.5px] text-inkSoft leading-relaxed">
              Completing <b>{par.ref}</b> will apply the approved change to <b>{subject?.fullName}</b>'s record and add it to their career timeline. This cannot be undone automatically.
            </p>
            <div className="rounded-lg bg-ivory/60 border border-lineSoft px-4 py-3 text-[12.5px] text-inkSoft">
              {par.type === 'loa' && '→ Status set to LOA; leave + return events recorded.'}
              {par.type === 'transfer' && '→ Status set to Transferred; all subdivision memberships and leadership ended.'}
              {par.type === 'resignation' && '→ Status set to Resigned; record moves to the archive (preserved, not deleted).'}
              {par.type === 'promotion' && '→ Rank updated; promotion event recorded.'}
              {par.type === 'demotion' && '→ Rank updated; demotion event recorded.'}
              {par.type === 'suspension' && '→ Status set to Suspended; suspension event recorded.'}
              {par.type === 'termination' && '→ Status set to Terminated; record moves to the archive (preserved, not deleted).'}
              {par.type === 'reinstatement' && '→ Status set to Active; optional rank/division applied; reinstatement event recorded.'}
              {par.type === 'other' && '→ Completion event recorded on the career timeline.'}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setActionModal(null)}>Cancel</button>
              <FuseButton
                size="sm"
                radius={8}
                label="Confirm completion"
                doneLabel="Completed"
                undoLabel="Undo"
                icon={<Stamp size={13} />}
                color="rgb(var(--c-brick))"
                background="rgb(var(--c-brickSoft))"
                fuseColor="rgb(var(--c-brick))"
                fuse="bottom"
                fuseThickness={2}
                undoWindow={2500}
                commitOn="fuseEnd"
                onCommit={doComplete}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="Note (recorded in approval history)">
              <textarea className="input min-h-[90px]" value={note} onChange={(e) => setNote(e.target.value)}
                placeholder={actionModal === 'reject' ? 'Grounds for rejection…' : actionModal === 'info' ? 'What additional information is needed?…' : 'Optional comment…'} />
            </Field>
            {actionModal === 'reject' && !note.trim() && (
              <div className="text-[11.5px] text-amber">A note is recommended when rejecting.</div>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setActionModal(null)}>Cancel</button>
              {actionModal === 'reject' ? (
                <FuseButton
                  size="sm"
                  radius={8}
                  label="Reject request"
                  doneLabel="Rejected"
                  undoLabel="Undo"
                  icon={<XCircle size={13} />}
                  color="rgb(var(--c-brick))"
                  background="rgb(var(--c-brickSoft))"
                  fuseColor="rgb(var(--c-brick))"
                  fuse="bottom"
                  fuseThickness={2}
                  undoWindow={2500}
                  commitOn="fuseEnd"
                  onCommit={() => act('rejected', 'Rejected')}
                />
              ) : (
                <button
                  className="btn-primary"
                  onClick={() => act(
                    actionModal === 'approve' ? 'approved' : 'info_requested',
                    actionModal === 'approve' ? 'Approved' : 'Info requested'
                  )}
                >
                  {actionModal === 'approve' ? 'Approve' : 'Send request'}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>


    </div>
  )
}
