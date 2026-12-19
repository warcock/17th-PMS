import { StatusChip } from './ui'
import type { DisciplinaryRecord, Personnel } from '../types'
import { formatDate } from '../lib/seed'
import { classificationByCode } from '../lib/strikeProtocol'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-1">{label}</div>
      <div className="text-[13px] font-medium text-ink">{children}</div>
    </div>
  )
}

/**
 * Read-only rendering of a disciplinary record as an issued strike document ·
 * the same layout the entry form produces. Shown on personnel files so the
 * member can see the penalty, classification, reason, and signature details
 * (issuer, approver, expiry).
 */
export default function StrikeDocument({ record: d, personnel }: { record: DisciplinaryRecord; personnel: Personnel | null }) {
  return (
    <div className="rounded-md border border-line bg-ivory/60 overflow-hidden">
      <div className="px-5 py-3 border-b border-lineSoft flex items-end justify-between gap-4">
        <div>
          <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted">San Andreas State Police</div>
          <div className="font-display text-[16px] font-semibold tracking-tight text-ink leading-tight">Disciplinary action</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-muted">{d.recordNumber}</span>
          <StatusChip status={d.status} />
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <Row label="Name">{personnel?.fullName || '—'}</Row>
          <Row label="Callsign">{personnel?.callsign ? `#${personnel.callsign}` : '—'}</Row>
          <Row label="Rank">{personnel?.rank || '—'}</Row>
        </div>

        <Row label="Penalty">
          <span className="flex items-center gap-2 flex-wrap">
            {d.actionType}
            <StatusChip status={d.severity} />
          </span>
        </Row>

        {d.classification && (
          <div>
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-1.5">Classification</div>
            <div className="space-y-1.5">
              {d.classification.split('; ').map((entry, i) => {
                const code = entry.split(' — ')[0]?.trim() || ''
                const c = classificationByCode(code)
                return (
                  <div key={i} className="rounded-md border border-line bg-surface px-3 py-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {c && <span className="font-mono text-[10px] text-muted">{c.code}</span>}
                      <span className="text-[12.5px] font-medium text-ink">{c ? c.name : entry}</span>
                      {c && <span className="font-mono text-[9.5px] uppercase tracking-wide text-muted">· {c.strikes}</span>}
                    </div>
                    {c?.violation && <div className="text-[11px] text-muted leading-snug mt-0.5">{c.violation}</div>}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {d.description && (
          <div>
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted mb-1">Reason</div>
            <p className="text-[13px] text-inkSoft leading-relaxed">{d.description}</p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Row label="Incident date">{d.incidentDate ? formatDate(d.incidentDate) : '—'}</Row>
          <Row label="Date issued">{formatDate(d.issuedOn)}</Row>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-lineSoft">
          <Row label="Issued">{d.issuedBy || '—'}</Row>
          <Row label="Approved by">{d.approvedBy || '—'}</Row>
          <Row label="Expires on">{d.expiresOn ? formatDate(d.expiresOn) : 'No expiry'}</Row>
        </div>

        {d.appeal && (
          <div className="rounded-lg bg-amberSoft/60 border border-amber/20 px-3 py-2 text-[12px] text-amber">
            Appeal filed {formatDate(d.appeal.filedOn)} · {d.appeal.outcome || 'pending'}
          </div>
        )}
        {d.notes && <p className="text-[12px] text-muted">Notes: {d.notes}</p>}
      </div>
    </div>
  )
}
