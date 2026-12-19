import { useEffect, useMemo, useState } from 'react'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { ApplicantRestrictionRow, restrictionStatus, restrictionDaysRemaining, restrictionEligibleOn, RESTRICTION_DAYS } from '../types/recruitment'
import { PageHeader, Modal, Field, SearchInput, EmptyState, StatusChip } from '../components/ui'
import RubberSegment from '../components/RubberSegment'
import { RS_FILTER_THEME } from './Pars'
import { formatDate } from '../lib/seed'
import { Plus, Unlock } from 'lucide-react'

export default function Blacklist() {
  const restrictions = useModuleTable<ApplicantRestrictionRow>('applicant_restrictions')
  const { can } = usePermissions()
  const { userProfile } = useAuth()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [addOpen, setAddOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())

  const canManage = can('blacklist.manage')

  // restrictions expire automatically · tick so statuses stay live
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const rows = useMemo(() => {
    let list = restrictions.rows
    if (filter !== 'all') list = list.filter((r) => restrictionStatus(r, now) === filter)
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter((r) => r.applicant_name.toLowerCase().includes(s) || r.discord_id.includes(s) || r.reason.toLowerCase().includes(s))
    }
    return [...list].sort((a, b) => a.eligible_on.localeCompare(b.eligible_on))
  }, [restrictions.rows, q, filter, now])

  const counts = useMemo(() => ({
    active: restrictions.rows.filter((r) => restrictionStatus(r, now) === 'Active Restriction').length,
    permanent: restrictions.rows.filter((r) => restrictionStatus(r, now) === 'Permanent Restriction').length,
    eligible: restrictions.rows.filter((r) => restrictionStatus(r, now) === 'Eligible to Reapply').length,
    expired: restrictions.rows.filter((r) => restrictionStatus(r, now) === 'Expired').length,
  }), [restrictions.rows, now])

  const lift = async (r: ApplicantRestrictionRow) => {
    await restrictions.update(r.id, {
      active: false,
      lifted_at: new Date().toISOString(),
      lifted_by: userProfile?.display_name || 'Staff',
    })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Recruitment"
        title="Blacklist"
        sub={`Interview reapplication restrictions · denied applicants wait ${RESTRICTION_DAYS} days before reapplying.`}
        actions={canManage ? <button className="btn-primary" onClick={() => setAddOpen(true)}><Plus size={14} /> Add restriction</button> : undefined}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 max-w-2xl">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">Active / permanent restrictions</div><div className="font-display text-[26px] font-semibold text-brick mt-1">{counts.active + counts.permanent}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">Eligible to reapply</div><div className="font-display text-[26px] font-semibold text-sage mt-1">{counts.eligible}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted">Expired / lifted</div><div className="font-display text-[26px] font-semibold text-muted mt-1">{counts.expired}</div></div>
      </div>

      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft flex flex-wrap items-center gap-3 sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, Discord ID, reason…" className="w-full sm:w-72" />
        <RubberSegment
          items={[
            { value: 'all', label: 'All' },
            { value: 'Active Restriction', label: 'Active Restriction' },
            { value: 'Permanent Restriction', label: 'Permanent' },
            { value: 'Eligible to Reapply', label: 'Eligible to Reapply' },
            { value: 'Expired', label: 'Expired' },
          ]}
          value={filter}
          onChange={setFilter}
          aria-label="Filter blacklist by status"
          {...RS_FILTER_THEME}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No restrictions" sub="Interview denials will automatically create 14-day reapplication restrictions here." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-lineSoft text-left">
                <th className="eyebrow font-normal px-5 py-3">Applicant</th>
                <th className="eyebrow font-normal px-4 py-3">Denied</th>
                <th className="eyebrow font-normal px-4 py-3">Reason</th>
                <th className="eyebrow font-normal px-4 py-3">Eligible to reapply</th>
                <th className="eyebrow font-normal px-4 py-3">Remaining</th>
                <th className="eyebrow font-normal px-4 py-3">Status</th>
                {canManage && <th className="eyebrow font-normal px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-lineSoft/60">
              {rows.map((r) => {
                const status = restrictionStatus(r, now)
                const remaining = restrictionDaysRemaining(r, now)
                return (
                  <tr key={r.id} className="hover:bg-ivory/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="text-[13.5px] font-semibold text-ink">{r.applicant_name}</div>
                      <div className="text-[11px] text-muted font-mono">{r.discord_id || '·'}{r.issued_by ? ` · by ${r.issued_by}` : ''}</div>
                    </td>
                    <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">{formatDate(r.denied_on)}</td>
                    <td className="px-4 py-3.5 text-[12px] text-muted max-w-[220px]"><span className="line-clamp-2">{r.reason || '·'}</span></td>
                    <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">{r.permanent ? 'Permanent' : formatDate(r.eligible_on)}</td>
                    <td className="px-4 py-3.5 text-[12.5px] text-inkSoft">
                      {status === 'Active Restriction' ? `${remaining} day${remaining === 1 ? '' : 's'}` : '·'}
                    </td>
                    <td className="px-4 py-3.5"><StatusChip status={status} /></td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-right">
                        {r.active && (
                          <button className="btn-ghost btn-sm text-sage" title="Lift restriction early" onClick={() => void lift(r)}>
                            <Unlock size={12} /> Lift
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <AddRestrictionModal
        open={addOpen}
        actor={userProfile?.display_name || 'Staff'}
        onClose={() => setAddOpen(false)}
        onSave={async (row) => { await restrictions.insert(row); setAddOpen(false) }}
      />
    </div>
  )
}

function AddRestrictionModal({ open, actor, onClose, onSave }: {
  open: boolean; actor: string; onClose: () => void
  onSave: (row: Omit<ApplicantRestrictionRow, 'id'>) => Promise<void>
}) {
  const [f, setF] = useState({ applicant_name: '', discord_id: '', denied_on: new Date().toISOString().slice(0, 10), reason: '', notes: '', permanent: false })
  const set = (k: string, v: string | boolean) => setF((x) => ({ ...x, [k]: v }))
  const eligible = restrictionEligibleOn(f.denied_on)

  const submit = async () => {
    if (!f.applicant_name.trim()) return
    const now = new Date().toISOString()
    await onSave({
      application_id: null,
      applicant_name: f.applicant_name.trim(),
      discord_id: f.discord_id.trim(),
      denied_on: f.denied_on,
      reason: f.reason.trim(),
      issued_by: actor,
      eligible_on: eligible,
      active: true,
      permanent: f.permanent,
      lifted_at: null,
      lifted_by: '',
      notes: f.notes.trim(),
      created_at: now,
    })
    setF({ applicant_name: '', discord_id: '', denied_on: new Date().toISOString().slice(0, 10), reason: '', notes: '', permanent: false })
  }

  return (
    <Modal open={open} onClose={onClose} title="Add reapplication restriction">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Applicant name *"><input className="input" value={f.applicant_name} onChange={(e) => set('applicant_name', e.target.value)} /></Field>
          <Field label="Discord ID"><input className="input font-mono text-[12px]" value={f.discord_id} onChange={(e) => set('discord_id', e.target.value)} /></Field>
          <Field label="Denial date"><input type="date" className="input" value={f.denied_on} onChange={(e) => set('denied_on', e.target.value)} /></Field>
          <Field label="Eligible to reapply"><input className="input" value={formatDate(eligible)} disabled /></Field>
        </div>
        <Field label="Reason"><textarea className="input min-h-[70px]" value={f.reason} onChange={(e) => set('reason', e.target.value)} /></Field>
        <Field label="Internal notes"><input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <label className="flex items-start gap-2.5 rounded-lg border border-lineSoft bg-ivory/50 px-3.5 py-3 cursor-pointer">
          <input type="checkbox" className="mt-0.5" checked={f.permanent} onChange={(e) => set('permanent', e.target.checked)} />
          <span>
            <span className="block text-[13px] font-semibold text-ink">Permanent restriction</span>
            <span className="block text-[12px] text-muted mt-0.5">Blocks reapplication until an authorized staff member lifts it. The 14-day date is ignored while permanent.</span>
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={!f.applicant_name.trim()}>Add restriction</button>
        </div>
      </div>
    </Modal>
  )
}
