import { useState } from 'react'
import { Field, GlideSelect } from './ui'
import SpringCheck from './SpringCheck'
import type { Personnel } from '../types'
import { todayISO } from '../lib/seed'
import { STRIKE_CLASSIFICATIONS, classificationByCode, suggestedPenalty } from '../lib/strikeProtocol'

// Punishment system · strikes are preset protocol values, non-strike penalties
// come from the department punishment ladder (verbal → termination).
export const PENALTIES = [
  'Verbal Warning',
  'Written Warning',
  '1x Strike',
  '2x Strikes',
  '3x Strikes',
  'Suspension',
  'Demotion',
  'Retraining',
  'Termination',
  'IA Case',
  'Other',
]

// severity isn't part of the issued document · derived from the penalty so
// the register's severity column and filters keep working
export function severityForPenalty(actionType: string): 'Minor' | 'Moderate' | 'Major' | 'Critical' {
  if (/strike/i.test(actionType)) return 'Major'
  if (/termination|suspension|demotion|ia case/i.test(actionType)) return 'Critical'
  if (/retraining/i.test(actionType)) return 'Major'
  if (/verbal/i.test(actionType)) return 'Minor'
  return 'Moderate'
}

export interface DisciplineFormValues {
  actionType: string
  classification: string
  reason: string
  incidentDate: string
  issuedOn: string
  approvedBy: string
  expiresOn: string
}

const EMPTY = {
  actionType: 'Written Warning',
  classification: '',
  reason: '',
  incidentDate: '',
  issuedOn: todayISO(),
  approvedBy: '',
  approvedOther: '',
  expiresWeeks: '28',
}

const OTHER_APPROVER = '__other__'
const EXPIRY_OPTIONS = [
  { value: '14', label: '2 weeks' },
  { value: '21', label: '3 weeks' },
  { value: '28', label: '4 weeks' },
  { value: 'none', label: 'No expiry' },
]

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso || todayISO()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function DocRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-1">{label}</div>
      <div className="text-[13px] font-medium text-ink">{children}</div>
    </div>
  )
}

/**
 * Formal disciplinary-action document · shared by the dossier and register
 * modals. Renders the issued-strike layout: subject identity, penalty,
 * strike-protocol classifications (multi-select), reason, dates, and the
 * issued/approved/expires signature row.
 */
export default function DisciplineForm({
  personnel,
  subjectSlot,
  issuedBy,
  approverOptions = [],
  onSubmit,
  submitLabel = 'Record entry',
  onCancel,
}: {
  personnel: Personnel | null
  subjectSlot?: React.ReactNode // replaces the read-only identity block (e.g. personnel picker)
  issuedBy: string
  approverOptions?: { value: string; label: string }[]
  onSubmit: (v: DisciplineFormValues) => void
  submitLabel?: string
  onCancel: () => void
}) {
  const [f, setF] = useState(EMPTY)
  const [picked, setPicked] = useState<string[]>([])
  const [suggested, setSuggested] = useState('')
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }))

  // auto-suggest the penalty from the protocol strike values · applies while
  // the penalty is untouched or still matches the previous suggestion, so a
  // manual override is never clobbered
  const toggleClassification = (code: string) => {
    const next = picked.includes(code) ? picked.filter((c) => c !== code) : [...picked, code]
    setPicked(next)
    const sug = suggestedPenalty(next) || ''
    setSuggested(sug)
    if (sug) {
      setF((s) => (s.actionType === EMPTY.actionType || s.actionType === suggested ? { ...s, actionType: sug } : s))
    }
  }

  const classificationLabel = picked
    .map((code) => {
      const c = classificationByCode(code)
      return c ? `${c.code} — ${c.name}` : code
    })
    .join('; ')

  const canSubmit = !!personnel && f.reason.trim().length > 0

  const submit = () => {
    if (!canSubmit) return
    onSubmit({
      actionType: f.actionType,
      classification: classificationLabel,
      reason: f.reason.trim(),
      incidentDate: f.incidentDate,
      issuedOn: f.issuedOn || todayISO(),
      approvedBy: f.approvedBy === OTHER_APPROVER ? f.approvedOther.trim() : f.approvedBy,
      expiresOn: f.expiresWeeks === 'none' ? '' : addDays(f.issuedOn || todayISO(), parseInt(f.expiresWeeks, 10)),
    })
  }

  return (
    <div className="rounded-md border border-line bg-ivory/60 overflow-hidden">
      {/* document header */}
      <div className="px-5 py-3.5 border-b border-lineSoft flex items-end justify-between gap-4">
        <div>
          <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted">San Andreas State Police</div>
          <div className="font-display text-[18px] font-semibold tracking-tight text-ink leading-tight">Disciplinary action</div>
        </div>
        <div className="font-mono text-[10px] uppercase tracking-micro text-muted text-right">Strike protocol</div>
      </div>

      <div className="p-5 space-y-5">
        {/* subject identity */}
        {subjectSlot ?? (
          <div className="grid grid-cols-3 gap-4">
            <DocRow label="Name">{personnel?.fullName || '—'}</DocRow>
            <DocRow label="Callsign">{personnel?.callsign ? `#${personnel.callsign}` : '—'}</DocRow>
            <DocRow label="Rank">{personnel?.rank || '—'}</DocRow>
          </div>
        )}

        {/* penalty + dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Penalty" hint={suggested ? `Protocol suggests: ${suggested}` : undefined}>
            <GlideSelect
              options={PENALTIES.map((p) => ({ value: p, label: p }))}
              value={f.actionType}
              onChange={(v) => setF((s) => ({ ...s, actionType: v }))}
            />
          </Field>
          <Field label="Expires">
            <GlideSelect
              options={EXPIRY_OPTIONS}
              value={f.expiresWeeks}
              onChange={(v) => setF((s) => ({ ...s, expiresWeeks: v }))}
            />
          </Field>
        </div>

        {/* strike protocol classifications · multi-select */}
        <div>
          <div className="label">Classification{picked.length > 0 ? ` · ${picked.length} selected` : ''}</div>
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1" data-lenis-prevent>
            {STRIKE_CLASSIFICATIONS.map((c) => {
              const active = picked.includes(c.code)
              return (
                <div
                  key={c.code}
                  className={`rounded-md border px-3.5 py-3 transition-colors ${
                    active ? 'border-accent/50 bg-accent/10' : 'border-line bg-surface hover:border-lineStrong'
                  }`}
                >
                  <SpringCheck
                    checked={active}
                    onChange={() => toggleClassification(c.code)}
                    color="rgb(var(--c-ink))"
                    fillColor="rgb(var(--c-accent))"
                    checkColor="rgb(var(--c-surface))"
                    boxSize={16}
                    boxRadius={5}
                    fontSize={12.5}
                    doneOpacity={1}
                    strike="none"
                    className="w-full"
                    label={
                      <span className="flex flex-col items-start gap-0.5 text-left">
                        <span className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[10px] text-muted">{c.code}</span>
                          <span className="font-medium">{c.name}</span>
                          <span className={`font-mono text-[9.5px] uppercase tracking-wide ${active ? 'text-accent' : 'text-muted'}`}>· {c.strikes}</span>
                        </span>
                        <span className="text-[11px] text-muted font-normal leading-snug">{c.violation}</span>
                      </span>
                    }
                  />
                </div>
              )
            })}
          </div>
        </div>

        {/* reason */}
        <Field label="Reason">
          <textarea className="input min-h-[110px] resize-y" value={f.reason} onChange={set('reason')} placeholder="Describe the incident and corrective action…" maxLength={2000} />
        </Field>

        {/* dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Incident date">
            <input type="date" className="input" value={f.incidentDate} onChange={set('incidentDate')} />
          </Field>
          <Field label="Date issued">
            <input type="date" className="input" value={f.issuedOn} onChange={set('issuedOn')} />
          </Field>
        </div>

        {/* signature row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-lineSoft">
          <DocRow label="Issued">{issuedBy || '—'}</DocRow>
          <div>
            <Field label="Approved by">
              <GlideSelect
                options={[{ value: '', label: 'Select approver…' }, ...approverOptions, { value: OTHER_APPROVER, label: 'Other…' }]}
                value={f.approvedBy}
                onChange={(v) => setF((s) => ({ ...s, approvedBy: v }))}
                placeholder="Select approver…"
              />
            </Field>
            {f.approvedBy === OTHER_APPROVER && (
              <input className="input mt-2" value={f.approvedOther} onChange={set('approvedOther')} placeholder="Approving authority…" maxLength={80} />
            )}
          </div>
          <DocRow label="Expires on">
            {f.expiresWeeks === 'none' ? 'No expiry' : addDays(f.issuedOn || todayISO(), parseInt(f.expiresWeeks, 10))}
          </DocRow>
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-lineSoft bg-ivory/40 flex items-center justify-between gap-3">
        <div className="text-[10.5px] text-muted">Status is recorded as <span className="font-medium text-inkSoft">Active</span> on submission.</div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!canSubmit} onClick={submit}>{submitLabel}</button>
        </div>
      </div>
    </div>
  )
}
