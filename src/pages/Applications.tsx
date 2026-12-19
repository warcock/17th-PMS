import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useModuleTable } from '../lib/moduleDb'
import { ApplicationRow, APPLICATION_STATUS_LABELS, ApplicationStatus, applicantDisplayName } from '../types/recruitment'
import { PageHeader, SearchInput, EmptyState, StatusChip } from '../components/ui'
import RubberSegment from '../components/RubberSegment'
import { RS_FILTER_THEME } from './Pars'
import { formatDate } from '../lib/seed'
import { ClipboardList, ChevronRight } from 'lucide-react'

const STATUSES: ApplicationStatus[] = ['pending_review', 'accepted', 'interviewee', 'trainee', 'denied', 'blacklisted', 'withdrawn']

export default function Applications() {
  const apps = useModuleTable<ApplicationRow>('applications')
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>(() => {
    const s = params.get('status')
    return s && (STATUSES as string[]).includes(s) ? s : 'all'
  })

  const rows = useMemo(() => {
    let list = apps.rows
    if (statusFilter !== 'all') list = list.filter((a) => a.status === statusFilter)
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter((a) =>
        applicantDisplayName(a).toLowerCase().includes(s) ||
        a.discord_username.toLowerCase().includes(s) ||
        a.discord_id.includes(s) ||
        a.region.toLowerCase().includes(s))
    }
    return [...list].sort((a, b) => b.applied_at.localeCompare(a.applied_at))
  }, [apps.rows, q, statusFilter])

  return (
    <div>
      <PageHeader
        eyebrow="Recruitment"
        title="Applications"
        sub="Applicant dossiers for SASP recruitment · submitted via the public application page."
      />

      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft flex flex-wrap items-center gap-3 sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, Discord, region…" className="w-full sm:w-72" />
        <div className="overflow-x-auto max-w-full">
          <RubberSegment
            items={[
              { value: 'all', label: 'All' },
              ...STATUSES.map((s) => ({ value: s, label: APPLICATION_STATUS_LABELS[s] })),
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
            equalSlots={false}
            aria-label="Filter applications by status"
            {...RS_FILTER_THEME}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={apps.rows.length === 0 ? 'No applications yet' : 'No matching applications'}
          sub={apps.rows.length === 0 ? 'Applicant dossiers will appear here as applications are submitted.' : 'Try a different search or filter.'}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((a) => (
            <Link
              key={a.id}
              to={`/applications/${a.id}`}
              className="card p-5 group hover:border-accent/40 hover:shadow-md transition-all flex flex-col"
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="w-10 h-12 rounded-md bg-ivory border border-lineSoft flex items-center justify-center shrink-0">
                  <ClipboardList size={16} className="text-accent" />
                </div>
                <StatusChip status={APPLICATION_STATUS_LABELS[a.status]} />
              </div>
              <div className="font-display text-[17px] font-semibold text-ink leading-tight">{applicantDisplayName(a)}</div>
              <div className="text-[12px] text-muted mt-1">
                {a.discord_username ? `@${a.discord_username}` : a.discord_id || 'No Discord'}
                {a.region ? ` · ${a.region}` : ''}
              </div>
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-lineSoft/70">
                <span className="text-[11px] text-muted">Applied {formatDate(a.applied_at?.slice(0, 10))}</span>
                <ChevronRight size={14} className="text-muted group-hover:text-accent transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}

    </div>
  )
}
