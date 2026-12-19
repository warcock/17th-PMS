import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { usePermissions } from '../lib/permissions'
import { PageHeader, StatusChip, SearchInput, EmptyState, GlideSelect } from '../components/ui'
import { personById, formatDate, personnelPath } from '../lib/seed'
import { parCounts } from '../lib/actions'
import { PAR_TYPE_LABELS, ParStatus, ParType } from '../types'
import { Plus, FileSignature } from 'lucide-react'
import RubberSegment from '../components/RubberSegment'

export const RS_THEME = {
  size: 'sm' as const,
  radius: 8,
  trackColor: 'rgb(var(--c-ivory))',
  thumbColor: 'rgb(var(--c-navyDeep))',
  textColor: 'rgb(var(--c-muted))',
  activeTextColor: 'rgb(var(--c-cream))',
  className: 'rubber-segment--boxed',
}
export const RS_FILTER_THEME = { ...RS_THEME, size: 'md' as const }

// ─── PAR section tabs · Request (everyone) / Overview (review access) ────────

export function ParTabs({ active }: { active: 'request' | 'overview' }) {
  const { can } = usePermissions()
  const canReview = can('par.review')
  const navigate = useNavigate()
  const items = [
    { value: 'request', label: 'Request' },
    ...(canReview ? [{ value: 'overview', label: 'Overview' }] : []),
  ]
  return (
    <div className="mb-6 w-fit">
      <RubberSegment
        items={items}
        value={active}
        onChange={(v) => navigate(v === 'request' ? '/pars/new' : '/pars')}
        aria-label="PAR sections"
        {...RS_THEME}
      />
    </div>
  )
}

const TABS: Array<{ id: string; label: string; match: (s: ParStatus) => boolean }> = [
  { id: 'open', label: 'Open', match: (s) => ['submitted', 'under_review', 'info_requested'].includes(s) },
  { id: 'approved', label: 'Approved', match: (s) => s === 'approved' },
  { id: 'completed', label: 'Completed', match: (s) => s === 'completed' },
  { id: 'rejected', label: 'Rejected', match: (s) => s === 'rejected' },
  { id: 'all', label: 'All', match: () => true },
]

export default function Pars() {
  const { db } = useDatabase()
  const { userProfile } = useAuth()
  const { can } = usePermissions()
  const canReview = can('par.review')
  const [params] = useSearchParams()
  const [tab, setTab] = useState(TABS.some((t) => t.id === params.get('tab')) ? params.get('tab')! : 'open')
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  const counts = useMemo(() => {
    if (!db) return null
    if (canReview) return parCounts(db)
    const mine = db.pars.filter((p) => p.requesterName === userProfile?.display_name)
    return {
      pending: mine.filter((p) => ['submitted', 'under_review', 'info_requested'].includes(p.status)).length,
      awaitingApproval: mine.filter((p) => p.status === 'approved').length,
      completed: mine.filter((p) => p.status === 'completed').length,
      total: mine.length,
    }
  }, [db, canReview, userProfile?.display_name])

  const rows = useMemo(() => {
    if (!db) return []
    const q = query.toLowerCase()
    const t = TABS.find((x) => x.id === tab)!
    return db.pars
      // Overview is restricted to reviewers · everyone else sees only their own.
      .filter((p) => canReview || p.requesterName === userProfile?.display_name)
      .filter((p) => t.match(p.status))
      .filter((p) => !typeFilter || p.type === typeFilter)
      .filter((p) => {
        if (!q) return true
        const subject = personById(db, p.subjectId)
        return (
          p.ref.toLowerCase().includes(q) ||
          PAR_TYPE_LABELS[p.type].toLowerCase().includes(q) ||
          p.requesterName.toLowerCase().includes(q) ||
          (subject?.fullName || '').toLowerCase().includes(q) ||
          (subject?.callsign || '').includes(q)
        )
      })
      .sort((a, b) => (b.submittedAt || b.createdAt).localeCompare(a.submittedAt || a.createdAt))
  }, [db, tab, query, typeFilter, canReview, userProfile?.display_name])

  if (!db || !counts) return null

  return (
    <div>
      <PageHeader
        eyebrow="Personnel Action Requests"
        title={canReview ? 'PAR register' : 'My requests'}
        sub={canReview
          ? 'Formal requests for personnel actions · leave, transfers, promotions, separations · moving through structured review.'
          : 'Your submitted personnel action requests and their review status.'}
        actions={
          <Link to="/pars/new" className="btn-primary">
            <Plus size={15} /> New request
          </Link>
        }
      />

      {/* summary strip */}
      <div className="flex flex-wrap gap-x-8 gap-y-2 mb-6 pb-5 border-b border-lineSoft">
        {[
          ['Awaiting review', counts.pending],
          ['Approved · pending completion', counts.awaitingApproval],
          ['Completed', counts.completed],
          ['Total on record', counts.total],
        ].map(([label, val]) => (
          <div key={label as string}>
            <span className="font-display text-[24px] font-semibold tabular-nums">{val}</span>
            <span className="text-[11px] uppercase tracking-micro text-muted ml-2">{label}</span>
          </div>
        ))}
      </div>

      {/* tabs + filters · sticky under the top bar */}
      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft flex flex-wrap items-center gap-3 sm:-mx-6 sm:px-6">
        <RubberSegment
          items={TABS.map((t) => ({ value: t.id, label: t.label }))}
          value={tab}
          onChange={setTab}
          aria-label="Filter PARs by status"
          {...RS_FILTER_THEME}
        />
        <SearchInput value={query} onChange={setQuery} placeholder="Search ref, officer, requester…" className="w-full sm:w-64" />
        <GlideSelect
          className="w-52 shrink-0"
          options={[{ value: '', label: 'All types' }, ...(Object.keys(PAR_TYPE_LABELS) as ParType[]).map((t) => ({ value: t, label: PAR_TYPE_LABELS[t] }))]}
          value={typeFilter}
          onChange={setTypeFilter}
        />
      </div>

      {/* register table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-ivory/50">
                <th className="th">Reference</th>
                <th className="th">Type</th>
                <th className="th">Subject</th>
                <th className="th">Requester</th>
                <th className="th">Submitted</th>
                <th className="th">Status</th>
                <th className="th text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lineSoft/70">
              {rows.map((par) => {
                const subject = personById(db, par.subjectId)
                return (
                  <tr key={par.id} className="hover:bg-ivory/40 transition-colors">
                    <td className="td"><span className="font-mono text-[12px] text-accent font-medium">{par.ref}</span></td>
                    <td className="td font-medium text-ink">{PAR_TYPE_LABELS[par.type]}</td>
                    <td className="td">
                      {subject ? (
                        <Link to={personnelPath(subject)} className="link">{subject.fullName} <span className="text-muted font-mono text-[11px]">#{subject.callsign}</span></Link>
                      ) : '·'}
                    </td>
                    <td className="td text-[12.5px]">{par.requesterName}</td>
                    <td className="td text-[12.5px]">{formatDate((par.submittedAt || par.createdAt)?.slice(0, 10))}</td>
                    <td className="td"><StatusChip status={par.status} dot /></td>
                    <td className="td text-right"><Link to={`/pars/${par.id}`} className="link text-[12.5px]">Review →</Link></td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      title="No requests in this view"
                      sub="PARs matching the current filters will appear here."
                      action={<Link to="/pars/new" className="btn-primary"><Plus size={14} /> New request</Link>}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 text-[11.5px] text-muted">
        <FileSignature size={13} />
        Every PAR retains its full approval history and remains part of the subject's personnel file once completed.
      </div>
    </div>
  )
}
