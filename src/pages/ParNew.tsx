import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, Field, StatusChip, GlideSelect, Modal, DefRow, SearchInput } from '../components/ui'
import { PersonnelPicker } from '../components/PersonnelPicker'
import { badgeCompare } from './PersonnelArchive'
import { personById, subdivisionsOf, formatDate } from '../lib/seed'
import { createPar } from '../lib/actions'
import { rankIndex, adjacentRank } from '../lib/promotions'
import { isDevelopmentMode, supabase } from '../lib/supabase'
import {
  ParType, PAR_TYPE_LABELS, can, Personnel, isRankLabel,
} from '../types'
import { AlertTriangle, Medal, Users } from 'lucide-react'

const TYPE_BLURB: Record<ParType, string> = {
  loa: 'Request a leave of absence with defined start and expected return dates.',
  transfer: 'Request transfer to another department or agency (e.g. BCSO).',
  resignation: 'Submit a voluntary separation from service.',
  promotion: 'Recommend a rank advancement for a sworn member.',
  demotion: 'Recommend a rank reduction, typically tied to conduct or performance.',
  suspension: 'Recommend temporary removal from duty for a defined period.',
  termination: 'Request involuntary separation. Restricted to command authority.',
  reinstatement: 'Request return to active duty for personnel on LOA or inactive status.',
  other: 'Any other personnel action not covered by standard categories.',
}

// inter-department transfers only go one direction · SASP → BCSO
const TRANSFER_DESTINATION = 'BCSO'

function ROField({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-1">{label}</div>
      <div className="text-[12.5px] font-medium text-ink">{value || '·'}</div>
    </div>
  )
}

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>
}

// ─── Rank picker · same modal-register pattern as PersonnelPicker ────────────
// Searchable scroll list of rank labels ordered Trooper I → Chief, used for
// the proposed-rank field on promotion/demotion PARs.

function RankPicker({ ranks, value, onChange }: {
  ranks: string[]
  value: string
  onChange: (rank: string) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const list = ranks.filter((r) => !q || r.toLowerCase().includes(q))
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="border-b border-lineSoft px-2.5 py-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search ranks…" className="w-full" />
      </div>
      <div className="max-h-[280px] overflow-y-auto" data-lenis-prevent>
        {list.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-muted">No ranks match.</div>
        ) : (
          list.map((r) => {
            const selected = r === value
            const ri = rankIndex(r)
            return (
              <button
                key={r}
                type="button"
                onClick={() => onChange(selected ? '' : r)}
                className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${selected ? 'bg-accentSoft' : 'hover:bg-ivory/60'}`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-lineSoft bg-ivory font-mono text-[10px] text-muted">
                  {ri >= 0 ? ri + 1 : '·'}
                </span>
                <span className={`min-w-0 flex-1 truncate text-[12.5px] font-medium ${selected ? 'text-accent' : 'text-ink'}`}>{r}</span>
              </button>
            )
          })
        )}
      </div>
      <div className="border-t border-lineSoft px-3 py-1.5 text-[10.5px] text-muted tabular-nums">
        {list.length} {list.length === 1 ? 'rank' : 'ranks'}{value ? ' · selection active' : ''}
      </div>
    </div>
  )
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
  const [error, setError] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [rankPickerOpen, setRankPickerOpen] = useState(false)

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

  // Default the subject to the requester · promotion/demotion recommendations,
  // termination requests, and reinstatements may name another member; every
  // other action applies to the requester.
  useEffect(() => {
    if (!requester) return
    if (type === 'promotion' || type === 'demotion' || type === 'termination' || type === 'reinstatement') {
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

  // Rank choices mirror the personnel-file editor · every rank on the register
  // plus the standard ladder labels, ordered Trooper I → Chief (off-ladder
  // labels sort alphabetically after the ladder rungs).
  const ranks = useMemo(() => {
    if (!db) return []
    const set = new Set(db.personnel.map((p) => p.rank).filter((r) => r && isRankLabel(r)))
    ;['Cadet', 'Trooper', 'Sergeant', 'Lieutenant', 'Captain', 'Commander', 'Assistant Chief', 'Deputy Chief', 'Chief'].forEach((r) => set.add(r))
    return [...set].sort((a, b) => rankIndex(b) - rankIndex(a) || a.localeCompare(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db])

  // Subject candidates for the register picker · same rules the old dropdown
  // enforced: separated members excluded, reinstatements limited to LOA /
  // Inactive, and cadets only appear for the PAR types they may use.
  const pickerPeople = useMemo(() => {
    if (!db) return []
    const reinstatable = type === 'reinstatement' ? ['LOA', 'Inactive'] : null
    const cadetAllowed = ['transfer', 'resignation', 'other']
    return db.personnel
      .filter((p) => p.status !== 'Resigned' && p.status !== 'Terminated')
      .filter((p) => !reinstatable || reinstatable.includes(p.status))
      .filter((p) => cadetAllowed.includes(type) || p.kind !== 'cadet')
      .sort(badgeCompare)
  }, [db, type])

  // Ranks the proposed-rank picker may offer · promotions only go up the
  // ladder, demotions only go down. Off-ladder subjects see everything.
  const selectableRanks = useMemo(() => {
    const si = subject ? rankIndex(subject.rank) : -1
    if (si < 0) return ranks
    if (type === 'promotion') return ranks.filter((r) => rankIndex(r) > si)
    if (type === 'demotion') return ranks.filter((r) => { const i = rankIndex(r); return i >= 0 && i < si })
    return ranks
  }, [ranks, type, subject])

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

  // promotion/demotion defaults · the recommending supervisor is always the
  // requester, and the proposed rank defaults to the adjacent rung on the
  // promotion ladder (next rank up for promotions, down for demotions).
  // A manually chosen rank is preserved when the subject changes.
  const autoRank = useRef('')
  useEffect(() => {
    if (type !== 'promotion' && type !== 'demotion') return
    setFields((f) => {
      const next = { ...f }
      if (type === 'promotion' && requester && !next.supervisorId) {
        next.supervisorId = requester.id
        next.supervisor = `${requester.fullName} (#${requester.callsign || '·'})`
      }
      if (subject) {
        const sug = adjacentRank(subject.rank, type === 'promotion' ? 1 : -1)
        // a rank that isn't in the right direction for this action is never
        // valid · snap back to the automatic suggestion
        const si = rankIndex(subject.rank)
        const nr = next.newRank
        const ni = rankIndex(nr)
        const invalid = !!nr && si >= 0 && (
          (type === 'promotion' && !(ni > si)) ||
          (type === 'demotion' && !(ni >= 0 && ni < si))
        )
        if (sug && (!nr || nr === autoRank.current || invalid)) {
          next.newRank = sug
          autoRank.current = sug
        }
      }
      return next
    })
  }, [type, requester, subject])

  // transfer destination is fixed · SASP members only transfer out to BCSO
  useEffect(() => {
    if (type === 'transfer' && !fields.destination) set('destination', TRANSFER_DESTINATION)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type])

  // reinstatement · snapshot the member's current status onto the PAR so the
  // record shows who they were returning from (LOA / Inactive)
  useEffect(() => {
    if (type !== 'reinstatement' || !subject) return
    setFields((f) => (f.previousStatus === subject.status ? f : { ...f, previousStatus: subject.status }))
  }, [type, subject])

  const terminationRestricted = type === 'termination' && !can(role, 'par.review')
  // promotion/demotion recommendations, termination requests, and
  // reinstatements may target another member · every other action applies to
  // the requester. Reinstatement is the exception to the "must be someone
  // else" rule — a member returning from LOA may request their own return.
  const targetsOther = type === 'promotion' || type === 'demotion' || type === 'termination'
  const pickSubject = targetsOther || type === 'reinstatement'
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
        return ''
      case 'resignation':
        if (!fields.effectiveDate) return 'Proposed effective date is required.'
        return ''
      case 'promotion':
      case 'demotion': {
        if (!fields.newRank) return 'Proposed rank is required.'
        const si = subject ? rankIndex(subject.rank) : -1
        const ni = rankIndex(fields.newRank)
        if (si >= 0 && type === 'promotion' && !(ni > si))
          return 'Proposed rank must be above the member\'s current rank.'
        if (si >= 0 && type === 'demotion' && !(ni >= 0 && ni < si))
          return 'Proposed rank must be below the member\'s current rank.'
        return ''
      }
      case 'suspension':
        if (!fields.duration) return 'Proposed suspension duration is required.'
        if (!fields.startDate) return 'Proposed start date is required.'
        return ''
      case 'termination':
        if (!can(role, 'par.review')) return 'Termination requests require High Command authority.'
        return ''
      case 'reinstatement':
        if (!subject || !['LOA', 'Inactive'].includes(subject.status))
          return 'Reinstatement applies only to personnel currently on LOA or Inactive.'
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
        attachments: [],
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
        sub="Identify the action and subject, then route it to the approving authority. Nothing is applied to the personnel record until the PAR is approved and completed."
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
            {pickSubject ? (
              <Field label="Subject personnel *" hint={type === 'termination' ? 'The member this termination applies to.' : type === 'reinstatement' ? 'The LOA or inactive member returning to active duty.' : 'The member this recommendation applies to.'}>
                <div className="space-y-2">
                  {subject ? (
                    <div className="flex items-center justify-between gap-3 rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
                      <div className="min-w-0 leading-tight">
                        <div className="text-[13px] font-medium text-ink truncate">{subject.fullName}</div>
                        <div className="text-[11.5px] text-muted truncate">
                          #{subject.callsign || '·'} · {subject.rank || 'Unranked'} · {subject.kind} · {subject.status}
                        </div>
                      </div>
                      <StatusChip status={subject.status} />
                    </div>
                  ) : (
                    <div className="rounded-md border border-dashed border-line px-3 py-3 text-[12px] text-muted">
                      No member selected — open the register to choose.
                    </div>
                  )}
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setPickerOpen(true)}>
                    <Users size={13} /> {subject ? 'Change member' : 'Select member'}
                  </button>
                </div>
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
              {type === 'transfer' && (
                <div className="md:col-span-2 rounded-md border border-line bg-ivory/60 overflow-hidden">
                  {/* guidelines */}
                  <div className="px-5 py-3.5 border-b border-lineSoft">
                    <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted mb-2">Transfer Guidelines</div>
                    <ul className="space-y-1 text-[11.5px] text-muted leading-snug list-disc pl-4">
                      <li>Transfers must be approved by both department's command staff.</li>
                      <li>Officers must disclose active disciplinary actions, investigations, and gang affiliations.</li>
                      <li>Transfers may not be used to bypass disciplinary actions or promotion requirements.</li>
                      <li>Any exceptions must receive Commissioner's approval.</li>
                    </ul>
                  </div>

                  {/* section 1 · request */}
                  <div className="px-5 py-4 border-b border-lineSoft">
                    <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-3">Section 1 – Transfer Request</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
                      <ROField label="Officer name" value={subject?.fullName} />
                      <ROField label="Discord ID" value={subject?.discordId || subject?.discord} />
                      <ROField label="Badge / callsign" value={subject?.callsign ? `#${subject.callsign}` : undefined} />
                      <ROField label="Current department" value="SASP" />
                      <ROField label="Current rank" value={subject?.rank} />
                      <ROField label="Date joined department" value={subject?.joinDate ? formatDate(subject.joinDate) : undefined} />
                      <ROField label="Department requesting transfer to" value={TRANSFER_DESTINATION} />
                    </div>
                  </div>
                </div>
              )}
              {(type === 'promotion' || type === 'demotion') && (<>
                <Field label="Current rank"><input className="input bg-ivory/50" value={subject?.rank || '·'} disabled /></Field>
                <Field label="Proposed rank *" hint="Defaults to the next rank on the promotion ladder.">
                  <div className="space-y-2">
                    {fields.newRank ? (
                      <div className="flex items-center justify-between gap-3 rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
                        <div className="min-w-0 leading-tight">
                          <div className="text-[13px] font-medium text-ink truncate">{fields.newRank}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-md border border-dashed border-line px-3 py-3 text-[12px] text-muted">
                        No rank selected.
                      </div>
                    )}
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setRankPickerOpen(true)}>
                      <Medal size={13} /> {fields.newRank ? 'Change rank' : 'Select rank'}
                    </button>
                  </div>
                </Field>
                {type === 'promotion' && (
                  <>
                    <Field label="Recommending supervisor" hint="Recorded as you — the officer filing this recommendation.">
                      <input className="input bg-ivory/50" value={requester ? `${requester.fullName} (#${requester.callsign || '·'})` : '·'} disabled />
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
              {type === 'reinstatement' && (
                <Field label="Previous employment status" hint="The member's current status on file.">
                  <input className="input bg-ivory/50" value={subject?.status || '·'} disabled />
                </Field>
              )}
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
          {Object.entries(fields).filter(([k, v]) => v && !k.startsWith('sig') && !['reason', 'effectiveDate'].includes(k)).map(([k, v]) => (
            <DefRow key={k} label={k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} value={v} />
          ))}
          {comments && <DefRow label="Additional details" value={comments} />}
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button className="btn-ghost" onClick={() => setReviewOpen(false)}>Back to form</button>
          <button className="btn-primary" onClick={() => { setReviewOpen(false); void submit(false) }}>Submit for review</button>
        </div>
      </Modal>

      {/* ── subject register · same picker modal as subdivisions ────── */}
      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Select subject personnel" wide>
        <PersonnelPicker
          people={pickerPeople}
          value={subjectId}
          onChange={(id) => { setSubjectId(id); if (id) setPickerOpen(false) }}
          scrollClassName="max-h-[50vh]"
        />
      </Modal>

      {/* ── proposed rank · same picker modal pattern as subject personnel ── */}
      <Modal open={rankPickerOpen} onClose={() => setRankPickerOpen(false)} title="Select proposed rank" wide>
        <RankPicker
          ranks={selectableRanks}
          value={fields.newRank || ''}
          onChange={(r) => { set('newRank', r); if (r) setRankPickerOpen(false) }}
        />
      </Modal>
    </div>
  )
}
