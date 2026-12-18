import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, StatusChip, SearchInput, Modal, Field, EmptyState, GlideSelect } from '../components/ui'
import { personById, formatDate, todayISO, personnelPath } from '../lib/seed'
import { addDisciplinaryRecord } from '../lib/actions'
import { can } from '../types'
import { Plus } from 'lucide-react'

const TYPES = ['Verbal Warning', 'Written Warning', 'Strike', 'Suspension', 'IA Case', 'Other']

export default function Discipline() {
  const { db, mutate } = useDatabase()
  const { role, userProfile } = useAuth()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sevFilter, setSevFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({ personnelId: '', actionType: 'Written Warning', severity: 'Moderate', issuedOn: todayISO(), description: '', notes: '', status: 'Active' })

  const canManage = can(role, 'discipline.manage')
  const canView = can(role, 'discipline.view')

  const records = useMemo(() => {
    if (!db) return []
    const q = query.toLowerCase()
    return db.disciplinaryRecords
      .filter((d) => !statusFilter || d.status === statusFilter)
      .filter((d) => !sevFilter || d.severity === sevFilter)
      .filter((d) => {
        if (!q) return true
        const p = personById(db, d.personnelId)
        return `${d.recordNumber} ${d.actionType} ${d.description} ${p?.fullName || ''} ${p?.callsign || ''}`.toLowerCase().includes(q)
      })
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
  }, [db, query, statusFilter, sevFilter])

  if (!db) return null
  if (!canView) {
    return <EmptyState title="Restricted register" sub="Disciplinary records require supervisor clearance or above." />
  }

  const submit = () => {
    if (!form.personnelId || !form.description.trim()) return
    mutate((d) => addDisciplinaryRecord(d, { ...form, severity: form.severity as any, status: form.status as any, issuedBy: userProfile?.display_name || 'Staff' }),
      { actor: userProfile?.display_name || 'System', action: 'discipline.add', entity: 'disciplinary_records', entityId: form.personnelId, summary: `Recorded ${form.actionType}` })
    setModalOpen(false)
    setForm({ personnelId: '', actionType: 'Written Warning', severity: 'Moderate', issuedOn: todayISO(), description: '', notes: '', status: 'Active' })
  }

  const active = db.disciplinaryRecords.filter((d) => d.status === 'Active').length

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="Disciplinary register"
        sub="Central log of warnings, strikes, suspensions, and internal affairs cases across all personnel."
        actions={
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="font-serif text-[22px] font-semibold leading-none">{active}</div>
              <div className="text-[10px] uppercase tracking-micro text-muted mt-1">active entries</div>
            </div>
            {canManage && <button className="btn-primary" onClick={() => setModalOpen(true)}><Plus size={15} /> New entry</button>}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput value={query} onChange={setQuery} placeholder="Search records, officers…" className="w-full sm:w-72" />
        <GlideSelect
          className="w-44"
          options={[{ value: '', label: 'All statuses' }, ...['Active', 'Appealed', 'Resolved', 'Overturned', 'Expired'].map((s) => ({ value: s, label: s }))]}
          value={statusFilter}
          onChange={setStatusFilter}
        />
        <GlideSelect
          className="w-44"
          options={[{ value: '', label: 'All severities' }, ...['Minor', 'Moderate', 'Major', 'Critical'].map((s) => ({ value: s, label: s }))]}
          value={sevFilter}
          onChange={setSevFilter}
        />
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-ivory/50">
                <th className="th">Record</th>
                <th className="th">Subject</th>
                <th className="th">Action</th>
                <th className="th">Severity</th>
                <th className="th">Issued</th>
                <th className="th">Authority</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-lineSoft/70">
              {records.map((d) => {
                const p = personById(db, d.personnelId)
                return (
                  <tr key={d.id} className="hover:bg-ivory/40 transition-colors">
                    <td className="td"><span className="font-mono text-[11.5px] text-muted">{d.recordNumber}</span></td>
                    <td className="td">
                      {p ? <Link to={personnelPath(p)} className="link font-medium">{p.fullName}</Link> : <span className="text-muted">Unknown</span>}
                      {p && <div className="text-[11px] font-mono text-muted">#{p.callsign}</div>}
                    </td>
                    <td className="td">
                      <div className="font-medium text-ink text-[13px]">{d.actionType}</div>
                      {d.description && <div className="text-[11.5px] text-muted max-w-[280px] truncate">{d.description}</div>}
                    </td>
                    <td className="td"><StatusChip status={d.severity} /></td>
                    <td className="td text-[12.5px]">{formatDate(d.issuedOn)}</td>
                    <td className="td text-[12.5px]">{d.issuedBy}</td>
                    <td className="td"><StatusChip status={d.status} /></td>
                  </tr>
                )
              })}
              {records.length === 0 && (
                <tr><td colSpan={7}><EmptyState title="No records found" sub="Disciplinary entries matching the filters will appear here." /></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New disciplinary entry" wide>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Subject *">
              <GlideSelect
                searchable
                options={[{ value: '', label: 'Select personnel…' }, ...db.personnel.map((p) => ({ value: p.id, label: `${p.fullName} (#${p.callsign})` }))]}
                value={form.personnelId}
                onChange={(v) => setForm({ ...form, personnelId: v })}
                placeholder="Select personnel…"
              />
            </Field>
            <Field label="Action type">
              <GlideSelect
                options={TYPES.map((t) => ({ value: t, label: t }))}
                value={form.actionType}
                onChange={(v) => setForm({ ...form, actionType: v })}
              />
            </Field>
            <Field label="Severity">
              <GlideSelect
                options={['Minor', 'Moderate', 'Major', 'Critical'].map((s) => ({ value: s, label: s }))}
                value={form.severity}
                onChange={(v) => setForm({ ...form, severity: v })}
              />
            </Field>
            <Field label="Date"><input type="date" className="input" value={form.issuedOn} onChange={(e) => setForm({ ...form, issuedOn: e.target.value })} /></Field>
          </div>
          <Field label="Description *"><textarea className="input min-h-[90px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe the incident and action taken…" /></Field>
          <Field label="Notes"><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={submit} disabled={!form.personnelId || !form.description.trim()}>Record entry</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
