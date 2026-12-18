import { ReactNode, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Medal, AlertTriangle } from 'lucide-react'
import { PageHeader, Modal, EmptyState, SearchInput, Select, ScrollFade } from '../components/ui'
import { usePromotionMonitor } from '../components/PromotionMonitor'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { formatDate } from '../lib/seed'
import { badgeCompare } from './PersonnelArchive'
import {
  PROMOTION_PATHWAYS, evalStatus, rankIndex, PromotionEvaluation,
} from '../lib/promotions'

type StatusFilter = 'all' | 'eligible' | 'ineligible' | 'waiting' | 'leave' | 'inactive' | 'strikes' | 'vacancy' | 'verify'

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'eligible', label: 'Eligible only' },
  { value: 'ineligible', label: 'Not eligible' },
  { value: 'waiting', label: 'Waiting period' },
  { value: 'leave', label: 'On leave' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'strikes', label: 'Active strikes' },
  { value: 'vacancy', label: 'No vacancy' },
  { value: 'verify', label: 'Verification required' },
]

const SORT_OPTIONS = [
  { value: 'priority', label: 'Eligible first' },
  { value: 'days_desc', label: 'Longest since promotion' },
  { value: 'days_asc', label: 'Soonest eligible' },
  { value: 'promo_date', label: 'Promotion date' },
  { value: 'rank', label: 'Rank' },
  { value: 'badge', label: 'Badge number' },
]

const TONE_CHIP: Record<string, string> = {
  sage: 'bg-sageSoft text-sage',
  amber: 'bg-amberSoft text-amber',
  brick: 'bg-brickSoft text-brick',
  muted: 'bg-sand text-muted',
  accent: 'bg-accentSoft text-accent',
}

function StatusPill({ e }: { e: PromotionEvaluation }) {
  const st = evalStatus(e)
  return <span className={`chip border border-black/5 whitespace-nowrap ${TONE_CHIP[st.tone]}`}>{st.label}</span>
}

export default function Promotions() {
  const { evaluations, eligibleCount, loading, canView } = usePromotionMonitor()
  const { can } = usePermissions()
  const { personnelId } = useAuth()
  const navigate = useNavigate()

  const [q, setQ] = useState('')
  const [rankFilter, setRankFilter] = useState('')
  const [targetFilter, setTargetFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sort, setSort] = useState('priority')
  const [detail, setDetail] = useState<PromotionEvaluation | null>(null)

  const rankOptions = useMemo(() => {
    const set = new Set<string>()
    for (const e of evaluations) {
      set.add(e.personnel.rank)
      set.add(e.pathway.toRank)
    }
    return [...set].sort((a, b) => rankIndex(a) - rankIndex(b) || a.localeCompare(b))
      .map((r) => ({ value: r, label: r }))
  }, [evaluations])

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    let list = evaluations.filter((e) => {
      const p = e.personnel
      if (query && !`${p.fullName} ${p.callsign}`.toLowerCase().includes(query)) return false
      if (rankFilter && p.rank !== rankFilter) return false
      if (targetFilter && e.pathway.toRank !== targetFilter) return false
      if (statusFilter === 'eligible' && !e.eligible) return false
      if (statusFilter === 'ineligible' && e.eligible) return false
      if (statusFilter !== 'all' && statusFilter !== 'eligible' && statusFilter !== 'ineligible') {
        if (!e.failures.some((f) => f.key === statusFilter)) return false
      }
      return true
    })
    switch (sort) {
      case 'days_desc': list = [...list].sort((a, b) => (b.daysSincePromotion ?? -1) - (a.daysSincePromotion ?? -1)); break
      case 'days_asc': list = [...list].sort((a, b) => (a.daysSincePromotion ?? 9999) - (b.daysSincePromotion ?? 9999)); break
      case 'promo_date': list = [...list].sort((a, b) => (b.lastPromotionDate || '').localeCompare(a.lastPromotionDate || '')); break
      case 'rank': list = [...list].sort((a, b) => rankIndex(a.personnel.rank) - rankIndex(b.personnel.rank) || badgeCompare(a.personnel, b.personnel)); break
      case 'badge': list = [...list].sort((a, b) => badgeCompare(a.personnel, b.personnel)); break
      default: break // already eligible-first via sortEvaluations
    }
    return list
  }, [evaluations, q, rankFilter, targetFilter, statusFilter, sort])

  const groups = useMemo(() => PROMOTION_PATHWAYS
    .map((pw) => ({ pw, rows: filtered.filter((e) => e.pathway.index === pw.index) }))
    .filter((g) => g.rows.length > 0), [filtered])

  const waiting = evaluations.filter((e) => e.failures.some((f) => f.key === 'waiting')).length
  const onLeave = evaluations.filter((e) => e.onLeave).length
  const strikes = evaluations.filter((e) => e.activeStrikes > 0).length
  const noVacancy = evaluations.filter((e) => e.vacancies === 0).length

  if (!canView) {
    return (
      <div>
        <PageHeader eyebrow="Command" title="Promotion Eligibility" />
        <EmptyState title="No access" sub="Promotion eligibility monitoring requires the promotions.view permission." />
      </div>
    )
  }

  const snapshotNote = (e: PromotionEvaluation) =>
    `Eligibility snapshot ${new Date().toISOString().slice(0, 10)} · ${e.pathway.fromRank} → ${e.pathway.toRank}` +
    `${e.lastPromotionDate ? ` · last promotion ${e.lastPromotionDate}` : ' · no promotion date on record'}` +
    `${e.daysSincePromotion != null ? ` (${e.daysSincePromotion}d ago)` : ''}` +
    ` · ${e.vacancies} ${e.pathway.toRank} ${e.vacancies === 1 ? 'vacancy' : 'vacancies'}` +
    ` · ${e.activeStrikes} active ${e.activeStrikes === 1 ? 'strike' : 'strikes'}`

  const recommend = (e: PromotionEvaluation) => {
    navigate(`/pars/new?type=promotion&subject=${e.personnel.id}&rank=${encodeURIComponent(e.pathway.toRank)}&note=${encodeURIComponent(snapshotNote(e))}`)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Command"
        title="Promotion Eligibility"
        sub="Personnel who meet promotion requirements, evaluated live from career history, leave status, disciplinary strikes and authorized vacancies. Eligibility never promotes anyone — recommendations route through the PAR workflow."
      />

      {/* summary strip */}
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-5">
        {[
          { label: 'Eligible now', value: eligibleCount, cls: 'text-sage' },
          { label: 'Waiting period', value: waiting, cls: 'text-amber' },
          { label: 'On leave', value: onLeave, cls: 'text-amber' },
          { label: 'Active strikes', value: strikes, cls: 'text-brick' },
          { label: 'No target vacancy', value: noVacancy, cls: 'text-muted' },
        ].map((s) => (
          <button
            key={s.label}
            onClick={() => setStatusFilter(s.label === 'Eligible now' ? 'eligible' : s.label === 'Waiting period' ? 'waiting' : s.label === 'On leave' ? 'leave' : s.label === 'Active strikes' ? 'strikes' : 'vacancy')}
            className="bg-surface px-4 py-2.5 text-left hover:bg-ivory/50 transition-colors"
          >
            <div className={`text-[18px] font-semibold leading-none tabular-nums ${s.cls}`}>{s.value}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-micro text-muted">{s.label}</div>
          </button>
        ))}
      </div>

      {/* toolbar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search name or badge…" className="w-56" />
        <Select className="w-40" options={rankOptions} value={rankFilter} onChange={setRankFilter} placeholder="Current rank" />
        <Select className="w-44" options={rankOptions} value={targetFilter} onChange={setTargetFilter} placeholder="Target rank" />
        <Select className="w-44" options={STATUS_OPTIONS} value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)} placeholder="Status" />
        <Select className="w-48" options={SORT_OPTIONS} value={sort} onChange={setSort} placeholder="Sort" />
        {(q || rankFilter || targetFilter || statusFilter !== 'all') && (
          <button className="btn-ghost btn-sm" onClick={() => { setQ(''); setRankFilter(''); setTargetFilter(''); setStatusFilter('all') }}>Clear</button>
        )}
      </div>

      {loading ? (
        <div className="text-[13px] text-muted py-10 text-center">Evaluating eligibility…</div>
      ) : groups.length === 0 ? (
        <EmptyState title="No matching personnel" sub="Adjust the filters — or no sworn officers are on a tracked promotion pathway." />
      ) : (
        <div className="space-y-8">
          {groups.map(({ pw, rows }) => {
            const vacancies = rows[0]?.vacancies ?? 0
            const eligible = rows.filter((r) => r.eligible).length
            return (
              <section key={pw.index}>
                <div className="mb-3 flex items-center justify-between">
                  <div className="eyebrow flex items-center gap-1.5"><Medal size={11} /> {pw.fromRank} → {pw.toRank}</div>
                  <span className="text-[11px] text-muted tabular-nums">
                    {eligible} eligible · {rows.length} evaluated · {vacancies} {vacancies === 1 ? 'vacancy' : 'vacancies'}
                  </span>
                </div>
                <div className="card overflow-hidden">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="th">Personnel</th>
                        <th className="th">Badge</th>
                        <th className="th">Last promotion</th>
                        <th className="th text-right">Days</th>
                        <th className="th text-right">Strikes</th>
                        <th className="th text-right">Vacancy</th>
                        <th className="th">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((e) => (
                        <tr
                          key={e.personnel.id}
                          onClick={() => setDetail(e)}
                          className="cursor-pointer hover:bg-ivory/50 transition-colors"
                        >
                          <td className="td">
                            <span className="font-medium text-ink">{e.personnel.fullName}</span>
                            {e.pendingParId && <span className="chip bg-accentSoft text-accent ml-2">PAR pending</span>}
                          </td>
                          <td className="td font-mono text-[12px] text-muted">#{e.personnel.callsign || '·'}</td>
                          <td className="td text-[12.5px] text-inkSoft">{e.lastPromotionDate ? formatDate(e.lastPromotionDate) : <span className="text-amber">unverified</span>}</td>
                          <td className="td text-right text-[12.5px] tabular-nums text-inkSoft">{e.daysSincePromotion ?? '·'}</td>
                          <td className={`td text-right text-[12.5px] tabular-nums ${e.activeStrikes > 0 ? 'text-brick font-medium' : 'text-muted'}`}>{e.activeStrikes}</td>
                          <td className="td text-right text-[12.5px] tabular-nums text-inkSoft">{e.vacancies}</td>
                          <td className="td"><StatusPill e={e} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {/* detail breakdown */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Promotion evaluation · ${detail.personnel.fullName}` : ''} wide>
        {detail && (
          <div className="space-y-5">
            {/* personnel */}
            <div className="rounded-lg border border-lineSoft bg-ivory/50 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-[14px] font-semibold text-ink">{detail.personnel.fullName}</div>
                <div className="text-[12px] text-muted">
                  #{detail.personnel.callsign || '·'} · {detail.personnel.rank} → {detail.pathway.toRank} · {detail.personnel.status}
                </div>
              </div>
              <StatusPill e={detail} />
            </div>

            {/* evaluation */}
            <div>
              <div className="eyebrow mb-2">Promotion evaluation</div>
              <div className="rounded-xl border border-lineSoft overflow-hidden">
                <EvalRow label="Current rank" value={detail.personnel.rank} ok />
                <EvalRow label="Proposed next rank" value={detail.pathway.toRank} ok />
                <EvalRow
                  label="Last promotion"
                  value={detail.lastPromotionDate ? `${formatDate(detail.lastPromotionDate)} · ${detail.daysSincePromotion}d ago` : 'No promotion date on record'}
                  ok={!!detail.lastPromotionDate}
                  warn={!detail.lastPromotionDate}
                />
                <EvalRow
                  label="14-day requirement"
                  value={detail.lastPromotionDate
                    ? detail.daysSincePromotion! >= 14 ? `Met · ${detail.daysSincePromotion} days elapsed` : `Not met · ${detail.daysSincePromotion} of 14 days · eligible ${detail.eligibleOn}`
                    : 'Cannot compute — no promotion date'}
                  ok={!!detail.lastPromotionDate && detail.daysSincePromotion! >= 14}
                />
                <EvalRow
                  label="Leave status"
                  value={detail.onLeave ? 'On approved leave of absence' : 'No active leave'}
                  ok={!detail.onLeave}
                />
                <EvalRow
                  label="Active strikes"
                  value={detail.activeStrikes === 0 ? 'None' : `${detail.activeStrikes} active ${detail.activeStrikes === 1 ? 'strike' : 'strikes'} (${detail.strikeRecords.map((s) => s.recordNumber).filter(Boolean).join(', ')})`}
                  ok={detail.activeStrikes === 0}
                />
                <EvalRow
                  label={`${detail.pathway.toRank} vacancies`}
                  value={detail.vacancies > 0 ? `${detail.vacancies} authorized ${detail.pathway.toRank} ${detail.vacancies === 1 ? 'position' : 'positions'} vacant` : 'No authorized vacancy'}
                  ok={detail.vacancies > 0}
                />
              </div>
            </div>

            {/* decision */}
            <div className={`rounded-lg border px-4 py-3 text-[13px] ${detail.eligible ? 'border-sage/30 bg-sageSoft/50 text-sage' : 'border-amber/30 bg-amberSoft/50 text-amber'}`}>
              {detail.eligible ? (
                <span className="font-medium">Eligible — every requirement is satisfied. A promotion recommendation may be initiated; approval still follows the PAR workflow.</span>
              ) : (
                <div>
                  <div className="font-semibold flex items-center gap-1.5 mb-1.5"><AlertTriangle size={13} /> Not eligible — {detail.failures.length} requirement{detail.failures.length === 1 ? '' : 's'} unmet:</div>
                  <ul className="list-disc pl-5 space-y-0.5 text-inkSoft">
                    {detail.failures.map((f) => <li key={f.key}>{f.label} — {f.detail}</li>)}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-[11.5px] text-muted">
                {detail.pendingParId
                  ? <>A promotion PAR is already pending · <Link to={`/pars/${detail.pendingParId}`} className="link">view request</Link></>
                  : 'Evaluated live from personnel, career, disciplinary and vacancy records.'}
              </div>
              {can('par.submit') && personnelId !== detail.personnel.id && (
                <button className="btn-primary btn-sm" onClick={() => recommend(detail)}>
                  Recommend promotion
                </button>
              )}
            </div>
            <ScrollFade />
          </div>
        )}
      </Modal>
    </div>
  )
}

function EvalRow({ label, value, ok, warn }: { label: string; value: ReactNode; ok?: boolean; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-lineSoft/60 last:border-0 text-[13px]">
      <span className="text-muted flex items-center gap-1.5">
        {ok === true && <span className="text-sage">✓</span>}
        {ok === false && <span className="text-brick">✕</span>}
        {warn && <span className="text-amber">!</span>}
        {label}
      </span>
      <span className="font-medium text-ink text-right">{value}</span>
    </div>
  )
}
