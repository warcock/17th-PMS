import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { useModuleTable } from '../lib/moduleDb'
import { PageHeader, StatusChip, Field, Modal, EmptyState, GlideSelect, SearchInput } from '../components/ui'
import RubberSegment from '../components/RubberSegment'
import { RS_FILTER_THEME } from './Pars'
import SopBody from '../components/SopBody'
import { personById, formatDate } from '../lib/seed'
import { updateSubdivision, addMember, removeMember, appointLeader, removeLeader } from '../lib/actions'
import { can, Subdivision } from '../types'
import { Crown, Users, Pencil, ChevronDown, ChevronRight, BookOpen, UserPlus, ShieldPlus, Shield, Calendar, X, AlertTriangle } from 'lucide-react'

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

const LEADER_TITLES = ['Supervisor', 'Lead']

// ─── Visual helpers ──────────────────────────────────────────────────────────
// Every unit gets a stable tone from the theme palette, so cards are easy to
// tell apart at a glance and still follow light/dark mode.

const TONES = [
  { soft: 'bg-accentSoft', text: 'text-accent', bar: 'bg-accent' },
  { soft: 'bg-sageSoft', text: 'text-sage', bar: 'bg-sage' },
  { soft: 'bg-amberSoft', text: 'text-amber', bar: 'bg-amber' },
  { soft: 'bg-sand', text: 'text-slateblue', bar: 'bg-slateblue' },
]
const QUIET_TONE = { soft: 'bg-sand', text: 'text-muted', bar: 'bg-line' }

function hash(str: string) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0
  return h
}

const toneFor = (key: string) => TONES[hash(key) % TONES.length]

const STOP_WORDS = new Set(['of', 'and', 'the', '&', 'unit', 'team'])

function monogram(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)
  const meaningful = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()))
  const pool = meaningful.length ? meaningful : words
  if (pool.length === 0) return '?'
  if (pool.length === 1) return pool[0].slice(0, 3).toUpperCase()
  return pool.slice(0, 3).map((w) => w[0]).join('').toUpperCase()
}

function initials(fullName: string) {
  const parts = fullName.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function Avatar({ id, name, size = 28 }: { id: string; name: string; size?: number }) {
  const tone = toneFor(id)
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${tone.soft} ${tone.text}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40'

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
  const activeLeaders = s.leadership
    .filter((l) => !l.endedOn)
    .sort((a, b) => {
      const ia = LEADER_TITLES.indexOf(a.title)
      const ib = LEADER_TITLES.indexOf(b.title)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
  const isMember = !!personnelId && activeMembers.some((m) => m.personnelId === personnelId)
  const subSops = sopSections.filter((r) => r.subdivision_id === s.id)
  const eligible = db.personnel.filter((p) => p.status === 'Active' && p.kind === 'officer' && !activeMembers.some((m) => m.personnelId === p.id))

  const tone = s.status === 'Inactive' ? QUIET_TONE : toneFor(s.id || s.name)
  const shown = activeMembers.slice(0, 6)
  const overflow = activeMembers.length - shown.length

  return (
    <article className={`card relative overflow-hidden flex flex-col ${s.status === 'Inactive' ? 'opacity-80' : ''}`}>
      {/* colour spine */}
      <span className={`absolute inset-y-0 left-0 w-1 ${tone.bar}`} aria-hidden />

      {/* identity */}
      <div className="flex gap-4 pl-6 pr-4 pt-5 pb-4">
        <div
          className={`h-14 w-14 shrink-0 rounded-md flex items-center justify-center font-mono text-[17px] font-semibold tracking-wide ${tone.soft} ${tone.text}`}
          aria-hidden
        >
          {monogram(s.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[17px] font-semibold leading-tight text-ink">{s.name}</h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                <StatusChip status={s.status} dot />
                {s.establishedOn && (
                  <span className="inline-flex items-center gap-1"><Calendar size={11} /> Est. {formatDate(s.establishedOn)}</span>
                )}
                {s.minRank && (
                  <span className="inline-flex items-center gap-1"><Shield size={11} /> {s.minRank} and above</span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {isMember && (
                <button className={`btn-ghost btn-sm ${focusRing}`} onClick={() => setSopOpen(true)} title="Subdivision SOPs">
                  <BookOpen size={12} /> SOP{subSops.length > 0 ? ` (${subSops.length})` : ''}
                </button>
              )}
              {canManage && (
                <button className={`btn-ghost btn-sm ${focusRing}`} onClick={() => setEditOpen(true)} title="Edit subdivision" aria-label={`Edit ${s.name}`}>
                  <Pencil size={12} />
                </button>
              )}
            </div>
          </div>
          {s.description && <p className="mt-3 max-w-[60ch] text-[13px] leading-relaxed text-inkSoft">{s.description}</p>}
        </div>
      </div>

      {/* command */}
      <div className="border-t border-lineSoft pl-6 pr-4 py-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-inkSoft"><Crown size={12} className="text-muted" /> Command</span>
          {canManage && activeLeaders.length > 0 && (
            <button className={`inline-flex items-center gap-1 rounded text-[11.5px] font-medium text-accent hover:underline ${focusRing}`} onClick={() => setLeaderOpen(true)}>
              <ShieldPlus size={11} /> Appoint
            </button>
          )}
        </div>

        {activeLeaders.length === 0 ? (
          <div className={`flex items-center justify-between gap-3 rounded-md border border-dashed px-3 py-2.5 ${s.status === 'Active' ? 'border-amber/50 bg-amberSoft/50' : 'border-line bg-ivory/50'}`}>
            <span className={`inline-flex items-center gap-2 text-[12.5px] ${s.status === 'Active' ? 'text-amber' : 'text-muted'}`}>
              {s.status === 'Active' && <AlertTriangle size={13} />}
              No one is leading this unit
            </span>
            {canManage && (
              <button className="btn-primary btn-sm" onClick={() => setLeaderOpen(true)}><ShieldPlus size={12} /> Appoint leader</button>
            )}
          </div>
        ) : (
          <ul className="space-y-1.5">
            {activeLeaders.map((l) => {
              const p = personById(db, l.personnelId)
              return (
                <li key={`${l.title}-${l.personnelId}`} className="flex items-center gap-3 rounded-md bg-ivory/60 px-2.5 py-2">
                  <Avatar id={l.personnelId} name={p?.fullName ?? '?'} size={30} />
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-[13px] font-semibold text-ink">
                      {p ? <Link to={`/personnel/${p.id}`} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
                    </div>
                    <div className="text-[11.5px] text-muted">{l.title}</div>
                  </div>
                  {p && <span className="font-mono text-[11px] text-muted">#{p.callsign}</span>}
                  {canManage && (
                    <button
                      className={`rounded p-1 text-muted hover:text-brick ${focusRing}`}
                      title={`Remove ${l.title}`}
                      aria-label={`Remove ${l.title}`}
                      onClick={() => mutate((d) => removeLeader(d, s.id, l.personnelId, l.title), audit('subdivision.leader.remove', `Removed ${l.title} from ${s.name}`))}
                    >
                      <X size={13} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* roster */}
      <div className="border-t border-lineSoft pl-6 pr-4 py-3.5 flex-1">
        {activeMembers.length === 0 ? (
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted"><Users size={12} /> No active members yet</span>
            {canManage && (
              <button className="btn-ghost btn-sm" onClick={() => setMemberOpen(true)}><UserPlus size={12} /> Add member</button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <button
                className={`group flex min-w-0 flex-1 items-center gap-3 rounded text-left ${focusRing}`}
                onClick={() => setMembersExpanded((v) => !v)}
                aria-expanded={membersExpanded}
              >
                <span className="flex -space-x-2">
                  {shown.map((m) => {
                    const p = personById(db, m.personnelId)
                    return (
                      <span key={m.personnelId} className="rounded-full ring-2 ring-surface">
                        <Avatar id={m.personnelId} name={p?.fullName ?? '?'} size={28} />
                      </span>
                    )
                  })}
                  {overflow > 0 && (
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-sand px-1.5 text-[10.5px] font-semibold text-inkSoft ring-2 ring-surface">
                      +{overflow}
                    </span>
                  )}
                </span>
                <span className="text-[12.5px] text-inkSoft">
                  <span className="font-semibold text-ink tabular-nums">{activeMembers.length}</span> {activeMembers.length === 1 ? 'member' : 'members'}
                </span>
                <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-muted group-hover:text-ink">
                  {membersExpanded ? 'Hide roster' : 'Show roster'}
                  {membersExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </span>
              </button>
              {canManage && (
                <button className={`btn-ghost btn-sm ${focusRing}`} onClick={() => setMemberOpen(true)} title="Add member" aria-label="Add member">
                  <UserPlus size={12} />
                </button>
              )}
            </div>

            {membersExpanded && (
              <ul className="mt-3 grid gap-1 sm:grid-cols-2">
                {activeMembers.map((m) => {
                  const p = personById(db, m.personnelId)
                  return (
                    <li key={m.personnelId} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-ivory/70">
                      <Avatar id={m.personnelId} name={p?.fullName ?? '?'} size={24} />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-[12.5px] font-medium text-ink">
                          {p ? <Link to={`/personnel/${p.id}`} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
                        </div>
                        <div className="truncate text-[11px] text-muted">{m.role}</div>
                      </div>
                      {canManage && (
                        <button
                          className={`rounded p-1 text-muted hover:text-brick ${focusRing}`}
                          title="End membership"
                          aria-label={`Remove ${p?.fullName ?? 'member'}`}
                          onClick={() => mutate((d) => removeMember(d, s.id, m.personnelId), audit('subdivision.member.remove', `Removed member from ${s.name}`))}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>

      {s.notes && (
        <div className="border-t border-lineSoft bg-ivory/60 pl-6 pr-4 py-2.5 text-[11.5px] leading-relaxed text-muted">{s.notes}</div>
      )}

      {/* modals */}
      {editOpen && <EditModal s={s} onClose={() => setEditOpen(false)} />}
      {memberOpen && <MemberModal s={s} eligible={eligible} onClose={() => setMemberOpen(false)} />}
      {leaderOpen && <LeaderModal s={s} onClose={() => setLeaderOpen(false)} />}
      {sopOpen && <SopModal s={s} sections={subSops} onClose={() => setSopOpen(false)} />}
    </article>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

type Filter = 'all' | 'Active' | 'Forming' | 'Inactive' | 'vacant'

export default function Subdivisions() {
  const { db } = useDatabase()
  const { role } = useAuth()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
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

  const isVacant = (s: Subdivision) => s.status === 'Active' && !s.leadership.some((l) => !l.endedOn)

  const counts = useMemo(() => ({
    all: sorted.length,
    Active: sorted.filter((s) => s.status === 'Active').length,
    Forming: sorted.filter((s) => s.status === 'Forming').length,
    Inactive: sorted.filter((s) => s.status === 'Inactive').length,
    vacant: sorted.filter(isVacant).length,
  }), [sorted])

  const totalMembers = useMemo(
    () => sorted.reduce((n, s) => n + s.members.filter((m) => !m.endedOn).length, 0),
    [sorted]
  )

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sorted.filter((sub) => {
      if (filter === 'vacant' ? !isVacant(sub) : filter !== 'all' && sub.status !== filter) return false
      if (!s) return true
      return (
        sub.name.toLowerCase().includes(s) ||
        (sub.description || '').toLowerCase().includes(s) ||
        sub.members.some((m) => !m.endedOn && personById(db!, m.personnelId)?.fullName.toLowerCase().includes(s))
      )
    })
  }, [sorted, q, filter, db])

  if (!db) return null

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'Active', label: 'Active' },
    { key: 'Forming', label: 'Forming' },
    { key: 'Inactive', label: 'Inactive' },
    { key: 'vacant', label: 'Needs leader' },
  ]

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="Subdivisions"
        sub="Operational units with membership, leadership, and unit SOPs tracked as independent records."
      />

      {/* summary band */}
      <div className="mb-6 grid grid-cols-2 overflow-hidden rounded-md bg-navyDeep text-cream lg:grid-cols-4">
        {[
          { label: 'Units', value: counts.all },
          { label: 'Running now', value: counts.Active },
          { label: 'Assigned officers', value: totalMembers },
        ].map((x) => (
          <div key={x.label} className="px-5 py-4 border-r border-b border-cream/10 lg:border-b-0">
            <div className="text-[30px] font-semibold leading-none tabular-nums">{x.value}</div>
            <div className="mt-1.5 text-[12px] text-cream/65">{x.label}</div>
          </div>
        ))}
        <button
          className={`px-5 py-4 text-left border-b border-cream/10 lg:border-b-0 transition-colors ${counts.vacant > 0 ? 'hover:bg-cream/5 cursor-pointer' : 'cursor-default'} ${focusRing}`}
          onClick={() => counts.vacant > 0 && setFilter(filter === 'vacant' ? 'all' : 'vacant')}
          disabled={counts.vacant === 0}
        >
          <div className={`flex items-center gap-2 text-[30px] font-semibold leading-none tabular-nums ${counts.vacant > 0 ? 'text-amber' : ''}`}>
            {counts.vacant}
            {counts.vacant > 0 && <AlertTriangle size={16} />}
          </div>
          <div className="mt-1.5 text-[12px] text-cream/65">
            {counts.vacant === 0 ? 'Every active unit has a leader' : 'Active units without a leader'}
          </div>
        </button>
      </div>

      {/* filters · sticky under the top bar, same pattern as other queues */}
      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft flex flex-wrap items-center gap-3 sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search units or members…" className="w-full sm:w-72" />
        <div className="overflow-x-auto max-w-full">
          <RubberSegment
            items={FILTERS.map((f) => ({
              value: f.key,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {f.label}
                  <span className="tabular-nums opacity-60">{counts[f.key]}</span>
                </span>
              ),
            }))}
            value={filter}
            onChange={(v) => setFilter(v as Filter)}
            equalSlots={false}
            aria-label="Filter subdivisions"
            {...RS_FILTER_THEME}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={q || filter !== 'all' ? 'No matching units' : 'No subdivisions yet'}
          sub={q || filter !== 'all' ? 'Clear the search or pick a different filter.' : 'Subdivisions will appear here once they are established.'}
          action={(q || filter !== 'all') ? <button className="btn-ghost" onClick={() => { setQ(''); setFilter('all') }}>Clear filters</button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((s) => <SubdivisionCard key={s.id} s={s} canManage={canManage} sopSections={sopTable.rows} />)}
        </div>
      )}
    </div>
  )
}