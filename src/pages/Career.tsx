import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { PageHeader, SearchInput, EmptyState, GlideSelect } from '../components/ui'
import { personById, formatDate, personnelPath } from '../lib/seed'
import { CAREER_EVENT_LABELS, CareerEventType } from '../types'
import { History } from 'lucide-react'

export default function Career() {
  const { db } = useDatabase()
  const [params] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') || '')
  const [typeFilter, setTypeFilter] = useState(() => {
    const t = params.get('type')
    return t && t in CAREER_EVENT_LABELS ? t : ''
  })

  const events = useMemo(() => {
    if (!db) return []
    const q = query.toLowerCase()
    return db.careerEvents
      .filter((e) => !typeFilter || e.type === typeFilter)
      .filter((e) => {
        if (!q) return true
        const p = personById(db, e.personnelId)
        return `${e.title} ${e.description} ${p?.fullName || ''} ${p?.callsign || ''}`.toLowerCase().includes(q)
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200)
  }, [db, query, typeFilter])

  if (!db) return null

  // group by month
  const groups = useMemo(() => {
    const map = new Map<string, typeof events>()
    for (const e of events) {
      const key = e.date.slice(0, 7)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(e)
    }
    return [...map.entries()]
  }, [events])

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="Career & activity register"
        sub="Every recorded personnel action across the department · appointments, promotions, transfers, separations."
      />

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <SearchInput value={query} onChange={setQuery} placeholder="Search events or personnel…" className="w-full sm:w-80" />
        <GlideSelect
          className="w-52"
          options={[{ value: '', label: 'All event types' }, ...Object.entries(CAREER_EVENT_LABELS).map(([k, v]) => ({ value: k, label: v }))]}
          value={typeFilter}
          onChange={setTypeFilter}
        />
        <span className="text-[12px] text-muted ml-auto">{events.length} events</span>
      </div>

      {groups.length === 0 ? (
        <EmptyState title="No events found" sub="Recorded personnel actions will appear here." />
      ) : (
        <div className="space-y-8 max-w-3xl">
          {groups.map(([month, evts]) => (
            <section key={month}>
              <div className="flex items-center gap-3 mb-4">
                <h3 className="font-display text-[16px] font-semibold text-ink">
                  {new Date(month + '-02').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </h3>
                <div className="flex-1 h-px bg-lineSoft" />
                <span className="text-[11px] font-mono text-muted">{evts.length}</span>
              </div>
              <div className="relative pl-6">
                <div className="absolute left-[5px] top-1 bottom-1 w-px bg-line" />
                {evts.map((e) => {
                  const p = personById(db, e.personnelId)
                  return (
                    <div key={e.id} className="relative pb-5 last:pb-0">
                      <div className="absolute -left-6 top-1.5 w-[11px] h-[11px] rounded-full bg-surface border-2 border-accent" />
                      <div className="flex items-baseline gap-3 flex-wrap">
                        <span className="text-[13.5px] font-medium text-ink">{e.title}</span>
                        <span className="text-[10.5px] uppercase tracking-micro text-muted">{CAREER_EVENT_LABELS[e.type as CareerEventType] || e.type}</span>
                      </div>
                      <div className="text-[12.5px] text-muted mt-0.5">
                        {p ? <Link to={personnelPath(p)} className="link">{p.fullName}</Link> : 'Unknown personnel'}
                        {p && <span className="font-mono text-[11px]"> #{p.callsign}</span>}
                        {e.description ? ` · ${e.description}` : ''}
                      </div>
                      <div className="text-[11px] font-mono text-muted/70 mt-0.5">{formatDate(e.date)}</div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="mt-8 flex items-center gap-2 text-[11.5px] text-muted">
        <History size={13} /> Showing up to 200 most recent events.
      </div>
    </div>
  )
}
