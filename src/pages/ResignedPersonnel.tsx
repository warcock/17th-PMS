import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { useDatabase } from '../lib/store'
import { SeparationEventRow } from '../types/records'
import { updatePersonnel, addCareerEvent } from '../lib/actions'
import { PageHeader, Modal, Field, SearchInput, EmptyState, StatusChip } from '../components/ui'
import { formatDate, todayISO, personnelPath } from '../lib/seed'
import { RotateCcw, FolderOpen } from 'lucide-react'

export default function ResignedPersonnel() {
  const separations = useModuleTable<SeparationEventRow>('separation_events')
  const { db, mutate } = useDatabase()
  const { can } = usePermissions()
  const { userProfile } = useAuth()

  const [query, setQuery] = useState('')
  const [reinstating, setReinstating] = useState<{ personnelId: string; eventId: string } | null>(null)

  const canManage = can('resigned.manage')

  const separated = useMemo(() => {
    if (!db) return []
    return db.personnel
      .filter((p) => p.status === 'Resigned' || p.status === 'Terminated')
      .map((p) => {
        const evs = separations.rows
          .filter((s) => s.personnel_id === p.id)
          .sort((a, b) => b.separated_on.localeCompare(a.separated_on))
        return { p, latest: evs[0] ?? null, history: evs }
      })
      .filter(({ p }) => {
        if (!query) return true
        const q = query.toLowerCase()
        return p.fullName.toLowerCase().includes(q) || p.rank.toLowerCase().includes(q) || p.callsign.toLowerCase().includes(q)
      })
      .sort((a, b) => (b.latest?.separated_on || '').localeCompare(a.latest?.separated_on || ''))
  }, [db, separations.rows, query])

  const reinstate = async () => {
    if (!reinstating || !db) return
    const p = db.personnel.find((x) => x.id === reinstating.personnelId)
    if (!p) return
    const today = todayISO()
    const actor = userProfile?.display_name || 'Command'
    mutate((d) => {
      updatePersonnel(d, p.id, { status: 'Active' })
      addCareerEvent(d, p.id, 'reinstatement', today,
        `Reinstated · ${p.fullName}`, 'Returned to active duty from the resigned archive.', actor)
    }, { actor, action: 'personnel.reinstate', entity: 'personnel', entityId: p.id, summary: `Reinstated ${p.fullName}` })
    await separations.update(reinstating.eventId, { reinstated_on: today, reinstated_by: actor } as any)
    setReinstating(null)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Archives"
        title="Resigned Personnel"
        sub="Officers who resigned or were terminated. Records are preserved in full · nothing is deleted · and remain available for authorized review. Reinstatement is an authorized workflow, not a restore."
      />

      <div className="flex items-center gap-3 mb-5">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name, rank, callsign…" className="w-full sm:max-w-xs" />
        <span className="text-[12px] text-muted">{separated.length} record{separated.length === 1 ? '' : 's'}</span>
      </div>

      {separated.length === 0 ? (
        <EmptyState
          title={query ? 'No matching records' : 'Archive is empty'}
          sub={query ? 'Adjust your search.' : 'Personnel who resign or are terminated through an approved PAR or authorized action will appear here.'}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-lineSoft text-left">
                <th className="th">Personnel</th>
                <th className="th">Separation</th>
                <th className="th">Date</th>
                <th className="th">Reason</th>
                <th className="th">Status</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lineSoft/60">
              {separated.map(({ p, latest, history }) => (
                <tr key={p.id} className="hover:bg-ivory/40 transition-colors">
                  <td className="td">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-navyDeep text-cream text-[11px] font-bold flex items-center justify-center shrink-0">
                        {p.fullName.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                      </div>
                      <div>
                        <div className="font-medium text-ink">{p.fullName}</div>
                        <div className="text-[11px] text-muted">{p.rank || 'Unranked'}{p.callsign ? ` · #${p.callsign}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td className="td">
                    <span className="chip bg-ivory border border-line text-inkSoft">
                      {latest ? (latest.type === 'resignation' ? 'Resignation' : 'Termination') : p.status}
                    </span>
                    {history.length > 1 && <span className="text-[10.5px] text-muted ml-1.5">({history.length} events)</span>}
                  </td>
                  <td className="td text-[12.5px] text-inkSoft">{latest ? formatDate(latest.separated_on) : '·'}</td>
                  <td className="td text-[12.5px] text-inkSoft max-w-[220px] truncate" title={latest?.reason}>{latest?.reason || '·'}</td>
                  <td className="td">
                    {latest?.reinstated_on
                      ? <span className="chip bg-sageSoft text-sage">Reinstated {formatDate(latest.reinstated_on)}</span>
                      : <StatusChip status={p.status} />}
                  </td>
                  <td className="td text-right whitespace-nowrap">
                    <Link to={personnelPath(p)} className="btn-ghost btn-sm"><FolderOpen size={12} /> Dossier</Link>
                    {canManage && !latest?.reinstated_on && (
                      <button className="btn-ghost btn-sm ml-1" onClick={() => {
                        const open = separations.rows.filter((s) => s.personnel_id === p.id && !s.reinstated_on).sort((a, b) => b.separated_on.localeCompare(a.separated_on))[0]
                        if (open) setReinstating({ personnelId: p.id, eventId: open.id })
                      }}>
                        <RotateCcw size={12} /> Reinstate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <Modal open={reinstating !== null} onClose={() => setReinstating(null)} title="Reinstate personnel">
        <div className="space-y-4">
          <p className="text-[13px] text-inkSoft leading-relaxed">
            This returns the officer to <span className="font-medium text-ink">Active</span> status, writes a reinstatement
            event to their employee history, and closes the separation record. The archived dossier and all historical
            records remain intact.
          </p>
          <Field label="Effective date"><input type="date" className="input" value={todayISO()} disabled /></Field>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setReinstating(null)}>Cancel</button>
            <button className="btn-primary" onClick={reinstate}><RotateCcw size={13} /> Confirm reinstatement</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
