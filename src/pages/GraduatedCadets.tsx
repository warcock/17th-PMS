import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useModuleTable } from '../lib/moduleDb'
import { useDatabase } from '../lib/store'
import { FtoCadetChecklistRow, FtoChecklistItemRow, FtoReportRow } from '../types/fto'
import { isFtoEvalItem } from '../lib/ftoGroups'
import { PageHeader, SearchInput, EmptyState, StatusChip } from '../components/ui'
import { formatDate, personnelPath } from '../lib/seed'
import { FolderOpen } from 'lucide-react'

// Graduated cadets keep their full training file · they commission as officers
// but their cadet record, FTO checklist, and ride-along reports stay archived here.
export default function GraduatedCadets() {
  const { db } = useDatabase()
  const checklists = useModuleTable<FtoCadetChecklistRow>('fto_cadet_checklists')
  const items = useModuleTable<FtoChecklistItemRow>('fto_checklist_items')
  const reports = useModuleTable<FtoReportRow>('fto_reports')
  const [query, setQuery] = useState('')

  const graduates = useMemo(() => {
    if (!db) return []
    const gradRecords = new Map(
      db.cadetRecords.filter((c) => c.graduated).map((c) => [c.personnelId, c])
    )
    const q = query.toLowerCase()
    return db.personnel
      .filter((p) => gradRecords.has(p.id) && p.status !== 'Terminated')
      .map((p) => {
        const cr = gradRecords.get(p.id)!
        const cl = checklists.rows.find((c) => c.cadet_id === p.id)
        const its = cl ? items.rows.filter((i) => i.checklist_id === cl.id && !isFtoEvalItem(i)) : []
        const done = its.filter((i) => i.completed).length
        const reportCount = reports.rows.filter((r) => r.cadet_id === p.id).length
        return {
          p,
          cr,
          pct: its.length ? Math.round((done / its.length) * 100) : null,
          tasksDone: done,
          tasksTotal: its.length,
          reportCount,
        }
      })
      .filter(({ p }) =>
        !q || `${p.fullName} ${p.callsign} ${p.rank} ${p.discord}`.toLowerCase().includes(q)
      )
      .sort((a, b) => (b.cr.graduationDate || '').localeCompare(a.cr.graduationDate || ''))
  }, [db, checklists.rows, items.rows, reports.rows, query])

  return (
    <div>
      <PageHeader
        eyebrow="Archives"
        title="Cadet Graduates"
        sub="Cadets who completed field training and were commissioned as officers. Their training files — checklist progress, ride-along reports, and evaluations — are preserved in full and remain viewable to FTOs and supervisors."
      />

      <div className="flex items-center gap-3 mb-5">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name, rank, callsign…" className="w-full sm:max-w-xs" />
        <span className="text-[12px] text-muted">{graduates.length} record{graduates.length === 1 ? '' : 's'}</span>
      </div>

      {graduates.length === 0 ? (
        <EmptyState
          title={query ? 'No matching records' : 'Archive is empty'}
          sub={query ? 'Adjust your search.' : 'Cadets appear here once they graduate to officer.'}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-lineSoft text-left">
                  <th className="th">Graduate</th>
                  <th className="th">Commissioned as</th>
                  <th className="th">Graduated</th>
                  <th className="th">Training file</th>
                  <th className="th">Ride-along reports</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lineSoft/60">
                {graduates.map(({ p, cr, pct, tasksDone, tasksTotal, reportCount }) => (
                  <tr key={p.id} className="hover:bg-ivory/40 transition-colors">
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-navyDeep text-cream text-[11px] font-bold flex items-center justify-center shrink-0">
                          {p.fullName.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                        </div>
                        <div>
                          <div className="font-medium text-ink">{p.fullName}</div>
                          <div className="text-[11px] text-muted">{p.callsign ? `Cadet #${p.callsign}` : 'Cadet'}{p.discord ? ` · ${p.discord}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="td">
                      <span className="chip bg-accentSoft text-accent border border-accent/20">
                        {p.rank || 'Officer'}
                      </span>
                    </td>
                    <td className="td text-[12.5px] text-inkSoft">{cr.graduationDate ? formatDate(cr.graduationDate) : '·'}</td>
                    <td className="td">
                      {pct === null ? (
                        <span className="text-[12px] text-muted">No checklist</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-lineSoft rounded-full overflow-hidden">
                            <div className="h-full bg-sage" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[12px] tabular-nums text-inkSoft">{tasksDone}/{tasksTotal} · {pct}%</span>
                        </div>
                      )}
                    </td>
                    <td className="td text-[12.5px] text-inkSoft tabular-nums">{reportCount || '·'}</td>
                    <td className="td"><StatusChip status={p.status} /></td>
                    <td className="td text-right whitespace-nowrap">
                      <Link to={personnelPath(p)} className="btn-ghost btn-sm"><FolderOpen size={12} /> Dossier</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
