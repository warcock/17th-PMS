import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Medal } from 'lucide-react'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { usePermissions } from '../lib/permissions'
import { useModuleTable } from '../lib/moduleDb'
import { LoaHistoryRow } from '../types/records'
import {
  evaluatePromotions, sortEvaluations, visiblePathwayIndexes,
  PROMOTION_PATHWAYS, evalStatus, PromotionEvaluation,
} from '../lib/promotions'
import { formatDate, personnelPath } from '../lib/seed'
import { Drawer, ScrollFade } from './ui'

// ─── Shared hook · eligibility data for the monitor button and full page ─────

export function usePromotionMonitor() {
  const { db } = useDatabase()
  const { role } = useAuth()
  const { can, loading: permsLoading } = usePermissions()
  const loa = useModuleTable<LoaHistoryRow>('personnel_loa_history')

  const canView = can('promotions.view')
  const scope = useMemo(() => visiblePathwayIndexes(role), [role])

  const evaluations = useMemo(() => {
    if (!db || !canView) return [] as PromotionEvaluation[]
    return sortEvaluations(evaluatePromotions(db, { loaRows: loa.rows }))
  }, [db, canView, loa.rows])

  const scoped = useMemo(
    () => evaluations.filter((e) => scope.includes(e.pathway.index)),
    [evaluations, scope]
  )
  const eligibleCount = scoped.filter((e) => e.eligible).length

  return { db, role, canView, permsLoading, scope, evaluations: scoped, eligibleCount, loading: !db || loa.loading }
}

// ─── Header button + drawer ──────────────────────────────────────────────────

const TONE_CHIP: Record<string, string> = {
  sage: 'bg-sageSoft text-sage',
  amber: 'bg-amberSoft text-amber',
  brick: 'bg-brickSoft text-brick',
  muted: 'bg-sand text-muted',
  accent: 'bg-accentSoft text-accent',
}

export function PromotionMonitorButton() {
  const { canView, permsLoading, evaluations, eligibleCount, loading } = usePromotionMonitor()
  const [open, setOpen] = useState(false)
  if (permsLoading || !canView) return null

  const byPathway = PROMOTION_PATHWAYS
    .map((pw) => ({ pw, rows: evaluations.filter((e) => e.pathway.index === pw.index) }))
    .filter((g) => g.rows.length > 0)

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="relative p-1.5 rounded text-muted hover:text-ink hover:bg-ivory transition-colors"
        title={eligibleCount ? `${eligibleCount} personnel eligible for promotion` : 'Promotion eligibility monitor'}
        aria-label="Promotion eligibility monitor"
      >
        <Medal size={15} />
        {eligibleCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-sage text-white text-[9px] font-bold flex items-center justify-center leading-none">
            {eligibleCount}
          </span>
        )}
      </button>

      <Drawer open={open} onClose={() => setOpen(false)} title="Promotion eligibility" wide>
        <div className="space-y-5">
          <p className="text-[12.5px] text-muted leading-relaxed">
            Personnel currently meeting promotion requirements · eligibility is computed live from career history,
            leave status, disciplinary strikes and authorized vacancies. It does not promote anyone — recommendations
            go through the PAR workflow.
          </p>

          {loading ? (
            <div className="text-[13px] text-muted py-6 text-center">Evaluating eligibility…</div>
          ) : byPathway.length === 0 ? (
            <div className="text-[13px] text-muted py-6 text-center">No personnel are on a tracked promotion pathway.</div>
          ) : (
            byPathway.map(({ pw, rows }) => {
              const eligible = rows.filter((r) => r.eligible).length
              return (
                <section key={pw.index}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="eyebrow">{pw.fromRank} → {pw.toRank}</div>
                    <span className="text-[10.5px] text-muted tabular-nums">
                      {eligible}/{rows.length} eligible · {rows[0]?.vacancies ?? 0} vacancy{(rows[0]?.vacancies ?? 0) === 1 ? '' : 'ies'}
                    </span>
                  </div>
                  <div className="card divide-y divide-lineSoft/70">
                    {rows.map((e) => {
                      const st = evalStatus(e)
                      return (
                        <Link
                          key={e.personnel.id}
                          to={personnelPath(e.personnel)}
                          className="flex items-center gap-3 px-4 py-2.5 hover:bg-ivory/50 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-ink truncate">{e.personnel.fullName}</div>
                            <div className="text-[11px] text-muted">
                              #{e.personnel.callsign || '·'} · {e.personnel.rank}
                              {e.lastPromotionDate ? ` · promoted ${formatDate(e.lastPromotionDate)}` : ' · no promotion date'}
                            </div>
                          </div>
                          {e.pendingParId && <span className="chip bg-accentSoft text-accent">PAR pending</span>}
                          <span className={`chip border border-black/5 ${TONE_CHIP[st.tone]}`}>{st.label}</span>
                        </Link>
                      )
                    })}
                  </div>
                </section>
              )
            })
          )}

          <div className="pt-1">
            <Link to="/promotions" onClick={() => setOpen(false)} className="btn-primary btn-sm inline-flex">
              Open full eligibility monitor
            </Link>
          </div>
          <ScrollFade />
        </div>
      </Drawer>
    </>
  )
}
