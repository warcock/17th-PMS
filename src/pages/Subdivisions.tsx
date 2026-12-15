import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { useModuleTable } from '../lib/moduleDb'
import { PageHeader, StatusChip, Field, Modal, EmptyState, GlideSelect, SearchInput } from '../components/ui'
import SopBody from '../components/SopBody'
import { personById, formatDate } from '../lib/seed'
import { updateSubdivision, addMember, removeMember, appointLeader, removeLeader } from '../lib/actions'
import { can, Subdivision } from '../types'
import { Crown, Users, Pencil, Building2, UserCheck, ChevronDown, ChevronRight, BookOpen, UserPlus, ShieldPlus } from 'lucide-react'

interface SopSectionRow {
  id: string
  section_num: number
  section_title: string
  item_num: string
  item_title: string
  content: string
  sort_order: number
  subdivision_id?: string | null
}

const LEADER_TITLES = ['Commander', 'Deputy Commander', 'Chief', 'Deputy Chief', 'Supervisor', 'Lead']

// ─── Edit modal ──────────────────────────────────────────────────────────────

function EditModal({ s, onClose }: { s: Subdivision; onClose: () => void }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [desc, setDesc] = useState(s.description)
  const [minRank, setMinRank] = useState(s.minRank)
  const [notes, setNotes] = useState(s.notes)

  const audit = (action: string, summary: string) => ({ actor: userProfile?.display_name || 'System', action, entity: 'subdivisions', entityId: s.id, summary })

  return (
    <Modal open onClose={onClose} title={`Edit ${s.name}`}>
      <div className="space-y-4">
        <Field label="Description">
          <textarea className="input min-h-[80px]" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What does this subdivision do?" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minimum rank" hint="e.g. Officer, Sergeant">
            <input className="input" value={minRank} onChange={(e) => setMinRank(e.target.value)} placeholder="Any rank" />
          </Field>
          <Field label="Status">
            <GlideSelect
              options={['Active', 'Inactive', 'Forming'].map((x) => ({ value: x, label: x }))}
              value={s.status}
              onChange={(v) => mutate((d) => updateSubdivision(d, s.id, { status: v as any }), audit('subdivision.update', `Updated ${s.name}`))}
            />
          </Field>
        </div>
        <Field label="Notes" hint="Internal notes visible to staff">
          <textarea className="input min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => {
            mutate((d) => updateSubdivision(d, s.id, { description: desc, minRank, notes }), audit('subdivision.update', `Updated ${s.name}`))
            onClose()
          }}>Save changes</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Add member modal ────────────────────────────────────────────────────────

function MemberModal({ s, eligible, onClose }: {
  s: Subdivision
  eligible: { id: string; fullName: string; callsign: string; kind: string }[]
  onClose: () => void
}) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [pid, setPid] = useState('')
  const [role, setRole] = useState('Member')

  return (
    <Modal open onClose={onClose} title={`Add member — ${s.name}`}>
      <div className="space-y-4">
        <Field label="Personnel" hint="Active officers not already in this subdivision">
          <GlideSelect
            searchable
            options={[{ value: '', label: 'Select officer…' }, ...eligible.map((p) => ({ value: p.id, label: `${p.fullName} (#${p.callsign})` }))]}
            value={pid}
            onChange={setPid}
          />
        </Field>
        <Field label="Role" hint="e.g. Member, Investigator, Driver">
          <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Member" />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!pid} onClick={() => {
            mutate((d) => addMember(d, s.id, pid, role),
              { actor: userProfile?.display_name || 'System', action: 'subdivision.member.add', entity: 'subdivisions', entityId: s.id, summary: `Added member to ${s.name}` })
            onClose()
          }}><UserPlus size={13} /> Add member</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Appoint leader modal ────────────────────────────────────────────────────

function LeaderModal({ s, onClose }: { s: Subdivision; onClose: () => void }) {
  const { db, mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [pid, setPid] = useState('')
  const [title, setTitle] = useState('Commander')

  return (
    <Modal open onClose={onClose} title={`Appoint leader — ${s.name}`}>
      <div className="space-y-4">
        <Field label="Officer">
          <GlideSelect
            searchable
            options={[{ value: '', label: 'Select officer…' }, ...(db?.personnel.filter((p) => p.status === 'Active').map((p) => ({ value: p.id, label: `${p.fullName} (#${p.callsign})` })) ?? [])]}
            value={pid}
            onChange={setPid}
          />
        </Field>
        <Field label="Title">
          <GlideSelect
            options={LEADER_TITLES.map((t) => ({ value: t, label: t }))}
            value={title}
            onChange={setTitle}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!pid} onClick={() => {
            mutate((d) => appointLeader(d, s.id, pid, title),
              { actor: userProfile?.display_name || 'System', action: 'subdivision.leader.appoint', entity: 'subdivisions', entityId: s.id, summary: `Appointed ${title} in ${s.name}` })
            onClose()
          }}><ShieldPlus size={13} /> Appoint</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Subdivision SOP modal (members only) ────────────────────────────────────

function SopModal({ s, sections, onClose }: {
  s: Subdivision
  sections: SopSectionRow[]
  onClose: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const sorted = [...sections].sort((a, b) => a.sort_order - b.sort_order)

  return (
    <Modal open onClose={onClose} title={`${s.name} — SOP`} wide>
      {sorted.length === 0 ? (
        <EmptyState title="No SOPs published" sub="Subdivision SOPs will appear here once Command publishes them." />
      ) : (
        <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {sorted.map((r) => {
            const isOpen = openId === r.id
            return (
              <div key={r.id} className="rounded-lg border border-lineSoft/70 bg-ivory/40 overflow-hidden">
                <button
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-ivory/70 transition-colors"
                  onClick={() => setOpenId(isOpen ? null : r.id)}
                >
                  {isOpen ? <ChevronDown size={14} className="text-muted shrink-0" /> : <ChevronRight size={14} className="text-muted shrink-0" />}
                  <span className="text-[11px] font-semibold text-sage w-9 shrink-0">{r.item_num}</span>
                  <span className="text-[13px] font-semibold text-ink">{r.item_title}</span>
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-4 pt-1 border-t border-lineSoft/60">
                    <div className="pl-8 pt-2.5 text-[12.5px] text-inkSoft">
                      <SopBody content={r.content} />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

// ─── Card ────────────────────────────────────────────────────────────────────

function SubdivisionCard({ s, canManage, sopSections }: {
  s: Subdivision
  canManage: boolean
  sopSections: SopSectionRow[]
}) {
  const { db, mutate } = useDatabase()
  const { userProfile, personnelId } = useAuth()
  const [editOpen, setEditOpen] = useState(false)
  const [memberOpen, setMemberOpen] = useState(false)
  const [leaderOpen, setLeaderOpen] = useState(false)
  const [sopOpen, setSopOpen] = useState(false)
  const [membersExpanded, setMembersExpanded] = useState(false)

  if (!db) return null

  const audit = (action: string, summary: string) => ({ actor: userProfile?.display_name || 'System', action, entity: 'subdivisions', entityId: s.id, summary })

  const activeMembers = s.members.filter((m) => !m.endedOn)
  const activeLeaders = s.leadership.filter((l) => !l.endedOn)
  const isMember = !!personnelId && activeMembers.some((m) => m.personnelId === personnelId)
  const subSops = sopSections.filter((r) => r.subdivision_id === s.id)
  const eligible = db.personnel.filter((p) => p.status === 'Active' && p.kind === 'officer' && !activeMembers.some((m) => m.personnelId === p.id))

  return (
    <div className="card overflow-hidden flex flex-col">
      {/* header */}
      <div className="px-5 pt-4 pb-3 border-b border-lineSoft/70">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-[17px] font-semibold">{s.name}</h3>
              <StatusChip status={s.status} />
            </div>
            <div className="text-[11.5px] text-muted mt-1">
              {s.establishedOn && <>Est. {formatDate(s.establishedOn)}</>}
              {s.minRank && <> · Min. rank: {s.minRank}</>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isMember && (
              <button className="btn-ghost btn-sm" onClick={() => setSopOpen(true)} title="Subdivision SOPs">
                <BookOpen size={12} /> SOP{subSops.length > 0 ? ` (${subSops.length})` : ''}
              </button>
            )}
            {canManage && (
              <button className="btn-ghost btn-sm" onClick={() => setEditOpen(true)} title="Edit subdivision"><Pencil size={12} /></button>
            )}
          </div>
        </div>
        {s.description && <p className="text-[12.5px] text-inkSoft mt-2 leading-relaxed">{s.description}</p>}
      </div>

      {/* leadership */}
      <div className="px-5 py-3 border-b border-lineSoft/60 bg-amberSoft/30">
        <div className="eyebrow mb-2 flex items-center gap-1.5"><Crown size={11} /> Leadership</div>
        {activeLeaders.length === 0 ? (
          <div className="text-[12px] text-muted">No leadership appointed.</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {activeLeaders.map((l) => {
              const p = personById(db, l.personnelId)
              return (
                <span key={l.title} className="chip bg-surface border border-line text-ink">
                  {l.title}: {p ? `${p.fullName} (#${p.callsign})` : '·'}
                  {canManage && (
                    <button className="ml-1 text-muted hover:text-brick" onClick={() => mutate((d) => removeLeader(d, s.id, l.personnelId, l.title), audit('subdivision.leader.remove', `Removed ${l.title} from ${s.name}`))}>×</button>
                  )}
                </span>
              )
            })}
          </div>
        )}
        {canManage && (
          <button className="text-[11.5px] text-accent font-medium mt-2 hover:underline inline-flex items-center gap-1" onClick={() => setLeaderOpen(true)}>
            <ShieldPlus size={11} /> Appoint leader
          </button>
        )}
      </div>

      {/* members — collapsed until expanded */}
      <div className="px-5 py-3 flex-1">
        <button
          className="w-full flex items-center justify-between mb-1 group"
          onClick={() => setMembersExpanded((v) => !v)}
        >
          <span className="eyebrow flex items-center gap-1.5"><Users size={11} /> Members ({activeMembers.length})</span>
          <span className="text-[11px] text-muted inline-flex items-center gap-1">
            {membersExpanded ? 'Hide' : 'Show'}
            {membersExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </span>
        </button>
        {membersExpanded && (
          <>
            {canManage && (
              <button className="text-[11.5px] text-accent font-medium mb-2.5 hover:underline inline-flex items-center gap-1" onClick={() => setMemberOpen(true)}>
                <UserPlus size={11} /> Add member
              </button>
            )}
            {activeMembers.length === 0 ? (
              <div className="text-[12px] text-muted py-1">No active members.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeMembers.map((m) => {
                  const p = personById(db, m.personnelId)
                  return (
                    <span key={m.personnelId} className="chip bg-ivory border border-line text-inkSoft">
                      {p ? <Link to={`/personnel/${p.id}`} className="hover:underline">{p.fullName}</Link> : '·'}
                      <span className="text-muted">· {m.role}</span>
                      {canManage && (
                        <button className="ml-1 text-muted hover:text-brick" title="End membership" onClick={() => mutate((d) => removeMember(d, s.id, m.personnelId), audit('subdivision.member.remove', `Removed member from ${s.name}`))}>×</button>
                      )}
                    </span>
                  )
                })}
              </div>
            )}
          </>
        )}
        {s.notes && <div className="text-[11.5px] text-muted mt-3 pt-3 border-t border-lineSoft/50">{s.notes}</div>}
      </div>

      {/* modals */}
      {editOpen && <EditModal s={s} onClose={() => setEditOpen(false)} />}
      {memberOpen && <MemberModal s={s} eligible={eligible} onClose={() => setMemberOpen(false)} />}
      {leaderOpen && <LeaderModal s={s} onClose={() => setLeaderOpen(false)} />}
      {sopOpen && <SopModal s={s} sections={subSops} onClose={() => setSopOpen(false)} />}
    </div>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Subdivisions() {
  const { db } = useDatabase()
  const { role } = useAuth()
  const [q, setQ] = useState('')
  const sopTable = useModuleTable<SopSectionRow>('sop_sections')

  const canManage = can(role, 'subdivisions.manage')

  const sorted = useMemo(() => {
    if (!db) return []
    return [...db.subdivisions].sort((a, b) => {
      const ma = a.members.filter((m) => !m.endedOn).length
      const mb = b.members.filter((m) => !m.endedOn).length
      return mb - ma || a.name.localeCompare(b.name)
    })
  }, [db])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return sorted
    return sorted.filter((sub) =>
      sub.name.toLowerCase().includes(s) ||
      (sub.description || '').toLowerCase().includes(s) ||
      sub.members.some((m) => !m.endedOn && personById(db!, m.personnelId)?.fullName.toLowerCase().includes(s))
    )
  }, [sorted, q, db])

  const stats = useMemo(() => {
    const active = sorted.filter((s) => s.status === 'Active').length
    const members = sorted.reduce((n, s) => n + s.members.filter((m) => !m.endedOn).length, 0)
    const vacant = sorted.filter((s) => s.status === 'Active' && !s.leadership.some((l) => !l.endedOn)).length
    return { total: sorted.length, active, members, vacant }
  }, [sorted])

  if (!db) return null

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="Subdivisions"
        sub="Operational units with membership, leadership, and unit SOPs tracked as independent records."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted flex items-center gap-1.5"><Building2 size={12} /> Total</div><div className="font-serif text-[24px] font-semibold text-ink mt-1">{stats.total}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted flex items-center gap-1.5"><UserCheck size={12} /> Active units</div><div className="font-serif text-[24px] font-semibold text-ink mt-1">{stats.active}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted flex items-center gap-1.5"><Users size={12} /> Assigned members</div><div className="font-serif text-[24px] font-semibold text-ink mt-1">{stats.members}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-micro text-muted flex items-center gap-1.5"><Crown size={12} /> No leadership</div><div className="font-serif text-[24px] font-semibold text-ink mt-1">{stats.vacant}</div></div>
      </div>

      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search subdivisions or members…" className="w-full sm:w-80" />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={q ? 'No matches' : 'No subdivisions'} sub={q ? 'Try a different search.' : 'Subdivisions will appear here once they are established.'} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {filtered.map((s) => <SubdivisionCard key={s.id} s={s} canManage={canManage} sopSections={sopTable.rows} />)}
        </div>
      )}
    </div>
  )
}
