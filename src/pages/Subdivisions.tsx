import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useToast } from '../lib/toast'
import { PageHeader, StatusChip, Field, Modal, EmptyState, GlideSelect, SearchInput, Select, Drawer, DefRow } from '../components/ui'
import RubberSegment from '../components/RubberSegment'
import { RS_FILTER_THEME } from './Pars'
import SopBody from '../components/SopBody'
import { personById, formatDate, personnelPath } from '../lib/seed'
import { createSubdivision, updateSubdivision, addMember, removeMember, appointLeader, removeLeader, normalizeSubdivisionLeadership } from '../lib/actions'
import { badgeCompare } from './PersonnelArchive'
import { PersonnelPicker } from '../components/PersonnelPicker'
import { can, Database, Subdivision, SubdivisionMember, SubdivisionLeader, Personnel, SUBDIVISION_LEADER_TITLES, isSubdivisionLeaderTitle } from '../types'
import {
  Users, Pencil, ChevronRight, BookOpen, UserPlus, ShieldPlus,
  X, AlertTriangle, Plus, MoreHorizontal, LayoutGrid, List, History, Network,
} from 'lucide-react'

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

// ─── Domain helpers ──────────────────────────────────────────────────────────

// Canonical subdivision leadership positions; anything else sorts after, alphabetically.
const LEADER_ORDER: readonly string[] = SUBDIVISION_LEADER_TITLES
const leaderRank = (t: string) => {
  const i = LEADER_ORDER.indexOf(t)
  return i < 0 ? 50 : i
}
const byLeaderOrder = (a: SubdivisionLeader, b: SubdivisionLeader) =>
  leaderRank(a.title) - leaderRank(b.title) || a.title.localeCompare(b.title)

const activeMembers = (s: Subdivision) => s.members.filter((m) => !m.endedOn)
const activeLeaders = (s: Subdivision) => s.leadership.filter((l) => !l.endedOn).sort(byLeaderOrder)
const isVacant = (s: Subdivision) => s.status === 'Active' && activeLeaders(s).length === 0

function memberCount(s: Subdivision) {
  return activeMembers(s).length
}

// Most recent date recorded anywhere on the unit (establishment, membership
// or leadership start/end) · drives the "recently updated" sort.
function lastActivity(s: Subdivision): string {
  let d = s.establishedOn || ''
  for (const m of s.members) for (const v of [m.startedOn, m.endedOn]) if (v && v > d) d = v
  for (const l of s.leadership) for (const v of [l.startedOn, l.endedOn]) if (v && v > d) d = v
  return d
}

// Anyone on the personnel register can be selected except separated personnel
// (mirrors the archive, which excludes Resigned/Terminated).
const isSelectable = (p: Personnel) => p.status !== 'Resigned' && p.status !== 'Terminated'

function personnelHint(p: Personnel) {
  const kind = p.kind === 'officer' ? '' : p.kind === 'cadet' ? 'Cadet' : 'Trainee'
  return [kind, p.rank, p.callsign ? `Badge #${p.callsign}` : ''].filter(Boolean).join(' · ') || p.position || ''
}

function PersonName({ db, id, className = '' }: { db: Database; id: string; className?: string }) {
  const p = personById(db, id)
  if (!p) return <span className={className}>Unknown officer</span>
  return (
    <Link to={personnelPath(p)} onClick={(e) => e.stopPropagation()} className={`hover:underline ${className}`}>
      {p.fullName}
    </Link>
  )
}

function PersonMeta({ db, id }: { db: Database; id: string }) {
  const p = personById(db, id)
  if (!p) return null
  return (
    <span className="text-[11.5px] text-muted">
      {[p.rank, p.callsign ? `Badge #${p.callsign}` : ''].filter(Boolean).join(' · ')}
    </span>
  )
}

// ─── Create modal ────────────────────────────────────────────────────────────

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')

  return (
    <Modal open onClose={onClose} title="Create subdivision">
      <div className="space-y-4">
        <Field label="Name" hint="e.g. SWAT, MBU, HSIU">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Subdivision name" autoFocus />
        </Field>
        <Field label="Description" hint="Optional · what does this unit do?">
          <textarea className="input min-h-[80px]" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Operational mandate, jurisdiction, notes…" />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!name.trim()} onClick={() => {
            let createdId = ''
            mutate((d) => { createdId = createSubdivision(d, name.trim(), desc.trim()).id },
              { actor: userProfile?.display_name || 'System', action: 'subdivision.create', entity: 'subdivisions', summary: `Created subdivision ${name.trim()}` })
            onCreated(createdId)
          }}><Plus size={13} /> Create subdivision</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Edit modal ──────────────────────────────────────────────────────────────

function EditModal({ s, onClose }: { s: Subdivision; onClose: () => void }) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [desc, setDesc] = useState(s.description)
  const [minRank, setMinRank] = useState(s.minRank)
  const [established, setEstablished] = useState(s.establishedOn || '')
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
          <Field label="Established" hint="Leave blank if unrecorded">
            <input type="date" className="input" value={established} onChange={(e) => setEstablished(e.target.value)} />
          </Field>
        </div>
        <Field label="Status">
          <GlideSelect
            options={['Active', 'Inactive', 'Forming'].map((x) => ({ value: x, label: x }))}
            value={s.status}
            onChange={(v) => mutate((d) => updateSubdivision(d, s.id, { status: v as any }), audit('subdivision.update', `Updated ${s.name}`))}
          />
        </Field>
        <Field label="Notes" hint="Internal notes visible to staff">
          <textarea className="input min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => {
            mutate((d) => updateSubdivision(d, s.id, { description: desc, minRank, notes, establishedOn: established || null }), audit('subdivision.update', `Updated ${s.name}`))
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
  eligible: Personnel[]
  onClose: () => void
}) {
  const { mutate } = useDatabase()
  const { userProfile } = useAuth()
  const toast = useToast()
  const [pid, setPid] = useState('')
  const [role, setRole] = useState('Member')
  const selected = eligible.find((p) => p.id === pid)

  return (
    <Modal open onClose={onClose} title={`Add member — ${s.name}`}>
      <div className="space-y-4">
        <Field label="Personnel" hint="Anyone on the register not already in this subdivision">
          <PersonnelPicker people={eligible} value={pid} onChange={setPid} />
        </Field>
        {selected && (
          <div className="flex items-center gap-3 rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
            <Avatar id={selected.id} name={selected.fullName} size={30} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13px] font-medium text-ink">{selected.fullName}</div>
              <div className="text-[11.5px] text-muted">{personnelHint(selected) || 'No rank on file'}</div>
            </div>
            <StatusChip status={selected.status} />
          </div>
        )}
        <Field label="Subdivision position" hint="e.g. Member, Investigator, Driver">
          <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Member" />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!pid} onClick={() => {
            const name = selected?.fullName ?? 'Officer'
            mutate((d) => addMember(d, s.id, pid, role.trim() || 'Member'),
              { actor: userProfile?.display_name || 'System', action: 'subdivision.member.add', entity: 'subdivisions', entityId: s.id, summary: `Added ${name} to ${s.name}` })
            toast('Member added', { description: `${name} joined ${s.name}.` })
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
  const toast = useToast()
  const [pid, setPid] = useState('')
  const [title, setTitle] = useState('Supervisor')
  if (!db) return null

  const officers = db.personnel.filter(isSelectable).sort(badgeCompare)
  const titles = LEADER_ORDER
  const selected = officers.find((p) => p.id === pid)

  // Assignment conflicts worth surfacing before confirming.
  const sameSeat = s.leadership.find((l) => l.title === title && !l.endedOn && l.personnelId !== pid)
  const otherSeatHere = pid ? s.leadership.find((l) => l.personnelId === pid && l.title !== title && !l.endedOn) : undefined
  const otherUnits = pid
    ? db.subdivisions.filter((x) => x.id !== s.id).flatMap((x) =>
        x.leadership.filter((l) => l.personnelId === pid && !l.endedOn).map((l) => `${l.title} · ${x.name}`))
    : []

  return (
    <Modal open onClose={onClose} title={`Appoint leader — ${s.name}`}>
      <div className="space-y-4">
        <Field label="Officer" hint="Full personnel register — separated personnel excluded">
          <PersonnelPicker people={officers} value={pid} onChange={setPid} />
        </Field>
        {selected && (
          <div className="flex items-center gap-3 rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
            <Avatar id={selected.id} name={selected.fullName} size={30} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13px] font-medium text-ink">{selected.fullName}</div>
              <div className="text-[11.5px] text-muted">{[personnelHint(selected), selected.position].filter(Boolean).join(' · ') || 'No rank on file'}</div>
            </div>
            <StatusChip status={selected.status} />
          </div>
        )}
        <Field label="Leadership position">
          <GlideSelect
            options={titles.map((t) => ({ value: t, label: t }))}
            value={title}
            onChange={setTitle}
          />
        </Field>
        {(sameSeat || otherSeatHere || otherUnits.length > 0) && (
          <div className="rounded-md border border-amber/30 bg-amberSoft px-3 py-2.5 text-[12px] leading-relaxed text-amber">
            {sameSeat && <div>Currently held by {personById(db, sameSeat.personnelId)?.fullName ?? 'another officer'} — appointing will end their tenure.</div>}
            {otherSeatHere && <div>{selected?.fullName ?? 'This officer'} already serves as {otherSeatHere.title} in {s.name}.</div>}
            {otherUnits.map((u) => <div key={u}>{selected?.fullName ?? 'This officer'} also serves as {u}.</div>)}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!pid} onClick={() => {
            const name = selected?.fullName ?? 'Officer'
            mutate((d) => appointLeader(d, s.id, pid, title, userProfile?.display_name || null),
              { actor: userProfile?.display_name || 'System', action: 'subdivision.leader.appoint', entity: 'subdivisions', entityId: s.id, summary: `Appointed ${name} as ${title} in ${s.name}` })
            toast('Leader appointed', { description: `${name} is now ${title} of ${s.name}.` })
            onClose()
          }}><ShieldPlus size={13} /> Confirm appointment</button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Card actions menu ───────────────────────────────────────────────────────

interface MenuItem { label: string; onClick: () => void }

function ActionsMenu({ items, label }: { items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  return (
    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        className={`rounded p-1.5 text-muted transition-colors hover:bg-ivory hover:text-ink ${focusRing}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-expanded={open}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-md border border-line bg-surface py-1 shadow-lg" role="menu">
            {items.map((it) => (
              <button
                key={it.label}
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-inkSoft transition-colors hover:bg-ivory/70 hover:text-ink"
                onClick={() => { setOpen(false); it.onClick() }}
              >
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ─── Directory card ──────────────────────────────────────────────────────────

type DetailTab = 'overview' | 'leadership' | 'personnel' | 'organization' | 'sop'
type DetailAction = 'edit' | 'appoint' | 'member' | null

function SubdivisionCard({ s, db, canManage, isMember, sopCount, onOpen }: {
  s: Subdivision
  db: Database
  canManage: boolean
  isMember: boolean
  sopCount: number
  onOpen: (tab?: DetailTab, action?: DetailAction) => void
}) {
  const leaders = activeLeaders(s)
  const members = activeMembers(s)
  const tone = s.status === 'Inactive' ? QUIET_TONE : toneFor(s.id || s.name)
  const shown = members.slice(0, 4)
  const overflow = members.length - shown.length
  const vacant = isVacant(s)

  const menuItems: MenuItem[] = []
  if (canManage) {
    menuItems.push(
      { label: 'Edit subdivision', onClick: () => onOpen('overview', 'edit') },
      { label: 'Manage leadership', onClick: () => onOpen('leadership', 'appoint') },
      { label: 'Manage roster', onClick: () => onOpen('personnel', 'member') },
    )
  }
  if (isMember && sopCount > 0) menuItems.push({ label: `Unit SOPs (${sopCount})`, onClick: () => onOpen('sop') })

  return (
    <article
      className={`card group relative flex cursor-pointer flex-col overflow-hidden transition-all duration-150 hover:-translate-y-px hover:border-accent/40 hover:shadow-md ${s.status === 'Inactive' ? 'opacity-75' : ''}`}
      onClick={() => onOpen('overview')}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen('overview') } }}
      aria-label={`Open ${s.name}`}
    >
      {/* identity */}
      <div className="flex items-start gap-3.5 px-4 pb-3 pt-4">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md font-mono text-[15px] font-semibold tracking-wide ${tone.soft} ${tone.text}`}
          aria-hidden
        >
          {monogram(s.name)}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[16px] font-semibold leading-tight tracking-tight text-ink">{s.name}</h3>
            <StatusChip status={s.status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted">
            <span className="tabular-nums">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
            {s.minRank && <span>· {s.minRank}+</span>}
            {vacant && <span className="font-medium text-amber">· leadership vacant</span>}
          </div>
        </div>
        <ActionsMenu items={menuItems} label={`${s.name} actions`} />
      </div>

      {s.description && (
        <p className="line-clamp-2 px-4 pb-3 text-[12.5px] leading-relaxed text-inkSoft">{s.description}</p>
      )}

      {/* leadership */}
      <div className="border-t border-lineSoft px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="eyebrow">Leadership</span>
          {vacant && s.status !== 'Inactive' && (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-micro text-amber">
              <AlertTriangle size={11} /> Vacant
            </span>
          )}
        </div>

        {leaders.length === 0 ? (
          <button
            className={`flex w-full items-center justify-between gap-3 rounded-sm py-0.5 text-left ${focusRing}`}
            onClick={(e) => { e.stopPropagation(); onOpen('leadership', canManage && s.status !== 'Inactive' ? 'appoint' : undefined) }}
          >
            <span className={`text-[12.5px] ${s.status === 'Inactive' ? 'text-muted' : 'text-amber'}`}>
              {s.status === 'Inactive' ? 'No leadership recorded' : 'No leader assigned'}
            </span>
            {canManage && s.status !== 'Inactive' && (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-accent">
                <ShieldPlus size={12} /> Appoint
              </span>
            )}
          </button>
        ) : (
          <ul className="space-y-2.5">
            {leaders.map((l) => (
              <li key={`${l.title}-${l.personnelId}`} className="flex gap-3">
                <span className={`w-[4.25rem] shrink-0 pt-px text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] ${tone.text}`}>
                  {l.title}
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[13px] font-medium text-ink">
                    <PersonName db={db} id={l.personnelId} />
                  </div>
                  <div className="mt-0.5"><PersonMeta db={db} id={l.personnelId} /></div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* membership footer */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpen('personnel') }}
        className={`mt-auto flex items-center gap-3 border-t border-lineSoft px-4 py-2.5 text-left transition-colors hover:bg-ivory/60 ${focusRing}`}
      >
        {members.length > 0 ? (
          <span className="flex -space-x-2">
            {shown.map((m) => {
              const p = personById(db, m.personnelId)
              return <span key={m.personnelId} className="rounded-full ring-2 ring-surface"><Avatar id={m.personnelId} name={p?.fullName ?? '?'} size={24} /></span>
            })}
            {overflow > 0 && (
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-sand px-1 text-[10px] font-semibold text-inkSoft ring-2 ring-surface">
                +{overflow}
              </span>
            )}
          </span>
        ) : (
          <Users size={15} className="text-muted" />
        )}
        <span className="text-[12.5px] text-inkSoft">
          <span className="font-semibold tabular-nums text-ink">{members.length}</span> {members.length === 1 ? 'member' : 'members'}
        </span>
        <span className="ml-auto inline-flex items-center gap-0.5 text-[12px] font-medium text-accent">
          Roster <ChevronRight size={13} />
        </span>
      </button>
    </article>
  )
}

// ─── Compact list view ───────────────────────────────────────────────────────

function SubdivisionList({ subs, db, onOpen }: {
  subs: Subdivision[]
  db: Database
  onOpen: (id: string, tab?: DetailTab) => void
}) {
  return (
    <div className="card overflow-hidden">
      <table className="w-full">
        <thead>
          <tr>
            <th className="th">Unit</th>
            <th className="th">Status</th>
            <th className="th">Leadership</th>
            <th className="th text-right">Members</th>
            <th className="th text-right">Updated</th>
            <th className="th w-10"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {subs.map((s) => {
            const leaders = activeLeaders(s)
            const top = leaders[0]
            const vacant = isVacant(s)
            const tone = s.status === 'Inactive' ? QUIET_TONE : toneFor(s.id || s.name)
            return (
              <tr
                key={s.id}
                onClick={() => onOpen(s.id, 'overview')}
                className={`cursor-pointer border-b border-lineSoft/60 transition-colors last:border-0 hover:bg-ivory/50 ${s.status === 'Inactive' ? 'opacity-70' : ''}`}
              >
                <td className="td">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-sm font-mono text-[11px] font-semibold ${tone.soft} ${tone.text}`} aria-hidden>
                      {monogram(s.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium text-ink">{s.name}</div>
                      {s.minRank && <div className="text-[11px] text-muted">{s.minRank}+</div>}
                    </div>
                  </div>
                </td>
                <td className="td"><StatusChip status={s.status} dot /></td>
                <td className="td">
                  {top ? (
                    <div className="leading-tight">
                      <div className="text-[12.5px] font-medium text-ink"><PersonName db={db} id={top.personnelId} /></div>
                      <div className="text-[11px] text-muted">{top.title}</div>
                    </div>
                  ) : vacant ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-amber"><AlertTriangle size={11} /> Vacant</span>
                  ) : (
                    <span className="text-[12px] text-muted">—</span>
                  )}
                </td>
                <td className="td text-right tabular-nums">{memberCount(s)}</td>
                <td className="td text-right text-[12px] text-muted">{lastActivity(s) ? formatDate(lastActivity(s)) : '—'}</td>
                <td className="td text-right"><ChevronRight size={14} className="ml-auto text-muted" /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ─── Detail drawer ───────────────────────────────────────────────────────────

const TABS: { key: DetailTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'leadership', label: 'Leadership' },
  { key: 'personnel', label: 'Personnel' },
  { key: 'organization', label: 'Organization' },
  { key: 'sop', label: 'SOP' },
]

function SubdivisionDrawer({ detail, canManage, sopSections, onClose }: {
  detail: { id: string; tab: DetailTab; action: DetailAction } | null
  canManage: boolean
  sopSections: SopSectionRow[]
  onClose: () => void
}) {
  const { db } = useDatabase()
  const s = detail && db ? db.subdivisions.find((x) => x.id === detail.id) : undefined
  return (
    <Drawer open={!!s} onClose={onClose} title={s?.name ?? ''} wide>
      {s && detail && (
        <DetailBody
          key={s.id}
          s={s}
          initialTab={detail.tab}
          action={detail.action}
          canManage={canManage}
          sopSections={sopSections}
        />
      )}
    </Drawer>
  )
}

function DetailBody({ s, initialTab, action, canManage, sopSections }: {
  s: Subdivision
  initialTab: DetailTab
  action: DetailAction
  canManage: boolean
  sopSections: SopSectionRow[]
}) {
  const { db, mutate } = useDatabase()
  const { userProfile, personnelId } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<DetailTab>(initialTab)
  const [editOpen, setEditOpen] = useState(false)
  const [memberOpen, setMemberOpen] = useState(false)
  const [leaderOpen, setLeaderOpen] = useState(false)

  useEffect(() => {
    if (action === 'edit') setEditOpen(true)
    else if (action === 'appoint') setLeaderOpen(true)
    else if (action === 'member') setMemberOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!db) return null

  const audit = (a: string, summary: string) => ({ actor: userProfile?.display_name || 'System', action: a, entity: 'subdivisions', entityId: s.id, summary })

  const tone = s.status === 'Inactive' ? QUIET_TONE : toneFor(s.id || s.name)
  const leaders = activeLeaders(s)
  const members = activeMembers(s)
  const endedMembers = s.members.filter((m) => m.endedOn).sort((a, b) => (b.endedOn || '').localeCompare(a.endedOn || ''))
  const leaderHistory = [...s.leadership].sort((a, b) => (b.startedOn || '').localeCompare(a.startedOn || ''))
  const isMember = !!personnelId && members.some((m) => m.personnelId === personnelId)
  const subSops = sopSections.filter((r) => r.subdivision_id === s.id).sort((a, b) => a.sort_order - b.sort_order)
  const eligible = db.personnel.filter((p) => isSelectable(p) && !members.some((m) => m.personnelId === p.id)).sort(badgeCompare)

  const removeLeaderBtn = (l: SubdivisionLeader) => canManage && (
    <button
      className={`rounded p-1 text-muted transition-colors hover:text-brick ${focusRing}`}
      title={`End ${l.title} appointment`}
      aria-label={`Remove ${l.title}`}
      onClick={() => {
        mutate((d) => removeLeader(d, s.id, l.personnelId, l.title, userProfile?.display_name || null),
          audit('subdivision.leader.remove', `Ended ${l.title} in ${s.name}`))
        toast('Appointment ended', { description: `${l.title} position in ${s.name} is now vacant.` })
      }}
    >
      <X size={13} />
    </button>
  )

  const memberRow = (m: SubdivisionMember, ended: boolean) => {
    const p = personById(db, m.personnelId)
    return (
      <li key={`${m.personnelId}-${m.startedOn}`} className="flex items-center gap-3 py-2.5">
        <Avatar id={m.personnelId} name={p?.fullName ?? '?'} size={30} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13.5px] font-medium text-ink">
            {p ? <Link to={personnelPath(p)} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
          </div>
          <div className="text-[11.5px] text-muted">
            {[p?.rank, m.role, p?.callsign ? `Badge #${p.callsign}` : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="shrink-0 text-right text-[11px] leading-tight text-muted">
          <div>{formatDate(m.startedOn)}</div>
          {ended && <div className="text-brick/80">left {formatDate(m.endedOn)}</div>}
        </div>
        {!ended && canManage && (
          <button
            className={`rounded p-1 text-muted transition-colors hover:text-brick ${focusRing}`}
            title="End membership"
            aria-label={`Remove ${p?.fullName ?? 'member'}`}
            onClick={() => {
              const name = p?.fullName ?? 'Officer'
              mutate((d) => removeMember(d, s.id, m.personnelId),
                audit('subdivision.member.remove', `Removed ${name} from ${s.name}`))
              toast('Member removed', { description: `${name} left ${s.name}.` })
            }}
          >
            <X size={13} />
          </button>
        )}
      </li>
    )
  }

  return (
    <div>
      {/* header */}
      <div className="flex items-start gap-3.5">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md font-mono text-[16px] font-semibold tracking-wide ${tone.soft} ${tone.text}`} aria-hidden>
          {monogram(s.name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">{s.name}</h2>
            <StatusChip status={s.status} dot />
            <span className="text-[12px] text-muted tabular-nums">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
          </div>
          {s.description && <p className="mt-1.5 text-[13px] leading-relaxed text-inkSoft">{s.description}</p>}
        </div>
      </div>

      {canManage && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" onClick={() => setEditOpen(true)}><Pencil size={12} /> Edit</button>
          <button className="btn-ghost btn-sm" onClick={() => setLeaderOpen(true)}><ShieldPlus size={12} /> Appoint leader</button>
          <button className="btn-ghost btn-sm" onClick={() => setMemberOpen(true)}><UserPlus size={12} /> Add member</button>
        </div>
      )}

      {/* tabs */}
      <div className="mt-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map((t) => {
          const count = t.key === 'personnel' ? members.length : t.key === 'leadership' ? leaders.length : 0
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative whitespace-nowrap px-3 py-2 text-[12.5px] font-medium transition-colors ${focusRing} ${tab === t.key ? 'text-ink' : 'text-muted hover:text-ink'}`}
            >
              {t.label}
              {count > 0 && <span className="ml-1 text-[10.5px] tabular-nums text-muted">{count}</span>}
              {tab === t.key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
            </button>
          )
        })}
      </div>

      <div className="pt-4">
        {tab === 'overview' && (
          <div className="max-w-xl">
            <DefRow label="Status" value={<StatusChip status={s.status} />} />
            <DefRow label="Established" value={s.establishedOn ? formatDate(s.establishedOn) : 'Not recorded'} />
            <DefRow label="Minimum rank" value={s.minRank || 'Any rank'} />
            <DefRow label="Active members" value={members.length} />
            <DefRow label="Active leadership" value={leaders.length || 'Vacant'} />
            {s.notes && (
              <div className="mt-4">
                <div className="eyebrow mb-1.5">Internal notes</div>
                <p className="text-[12.5px] leading-relaxed text-inkSoft">{s.notes}</p>
              </div>
            )}
          </div>
        )}

        {tab === 'leadership' && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="eyebrow">Active leadership</div>
              {canManage && <button className="btn-ghost btn-sm" onClick={() => setLeaderOpen(true)}><ShieldPlus size={12} /> Appoint</button>}
            </div>
            {leaders.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-dashed border-line px-3.5 py-3 text-[12.5px] text-muted">
                <AlertTriangle size={13} className={s.status === 'Inactive' ? '' : 'text-amber'} />
                {s.status === 'Inactive' ? 'No leadership on record for this unit.' : 'All leadership positions are vacant.'}
              </div>
            ) : (
              <ul className="divide-y divide-lineSoft/60">
                {leaders.map((l) => {
                  const p = personById(db, l.personnelId)
                  return (
                    <li key={`${l.title}-${l.personnelId}`} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2.5">
                          <span className={`text-[10.5px] font-semibold uppercase tracking-[0.12em] ${tone.text}`}>{l.title}</span>
                          <span className="text-[13.5px] font-medium text-ink">
                            {p ? <Link to={personnelPath(p)} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-muted">
                          {[p?.rank, p?.callsign ? `Badge #${p.callsign}` : '', `since ${formatDate(l.startedOn)}`].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {removeLeaderBtn(l)}
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="eyebrow mb-2 mt-6 flex items-center gap-1.5"><History size={11} /> Appointment history</div>
            {leaderHistory.length === 0 ? (
              <p className="text-[12.5px] text-muted">No leadership appointments on record.</p>
            ) : (
              <ul className="divide-y divide-lineSoft/60">
                {leaderHistory.map((l, i) => {
                  const p = personById(db, l.personnelId)
                  return (
                    <li key={i} className="flex items-center gap-3 py-2 text-[12.5px]">
                      <span className="w-28 shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">{l.title}</span>
                      <span className="min-w-0 flex-1 truncate text-inkSoft">
                        {p ? <Link to={personnelPath(p)} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
                      </span>
                      <span className="shrink-0 text-[11.5px] text-muted tabular-nums">
                        {formatDate(l.startedOn)} → {l.endedOn ? formatDate(l.endedOn) : 'present'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}

        {tab === 'personnel' && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="eyebrow">Active roster · {members.length}</div>
              {canManage && <button className="btn-ghost btn-sm" onClick={() => setMemberOpen(true)}><UserPlus size={12} /> Add member</button>}
            </div>
            {members.length === 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-dashed border-line px-3.5 py-3">
                <span className="text-[12.5px] text-muted">No active members assigned.</span>
                {canManage && <button className="btn-ghost btn-sm" onClick={() => setMemberOpen(true)}><UserPlus size={12} /> Add member</button>}
              </div>
            ) : (
              <ul className="divide-y divide-lineSoft/60">{members.map((m) => memberRow(m, false))}</ul>
            )}

            {endedMembers.length > 0 && (
              <>
                <div className="eyebrow mb-2 mt-6">Membership history · {endedMembers.length}</div>
                <ul className="divide-y divide-lineSoft/60">{endedMembers.map((m) => memberRow(m, true))}</ul>
              </>
            )}
          </div>
        )}

        {tab === 'organization' && (
          <div className="max-w-xl space-y-6">
            <div>
              <div className="eyebrow mb-3 flex items-center gap-1.5"><Network size={11} /> Command structure</div>
              {leaders.length === 0 ? (
                <div className="rounded-md border border-dashed border-line px-3.5 py-3 text-[12.5px] text-muted">
                  No leadership structure is currently established{canManage ? ' — use Appoint leader to assign positions.' : '.'}
                </div>
              ) : (
                <ol className="relative space-y-3 border-l border-line pl-5">
                  {leaders.map((l) => {
                    const p = personById(db, l.personnelId)
                    return (
                      <li key={`${l.title}-${l.personnelId}`} className="relative">
                        <span className={`absolute -left-[1.42rem] top-1.5 h-2 w-2 rounded-full ${tone.bar}`} aria-hidden />
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">{l.title}</div>
                        <div className="text-[13.5px] font-medium text-ink">
                          {p ? <Link to={personnelPath(p)} className="hover:underline">{p.fullName}</Link> : 'Unknown officer'}
                        </div>
                        <div className="text-[11.5px] text-muted">{[p?.rank, p?.callsign ? `Badge #${p.callsign}` : ''].filter(Boolean).join(' · ')}</div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>

            <div>
              <div className="eyebrow mb-2">Strength by position</div>
              {(() => {
                const roles = new Map<string, number>()
                for (const m of members) roles.set(m.role || 'Member', (roles.get(m.role || 'Member') ?? 0) + 1)
                if (roles.size === 0) return <p className="text-[12.5px] text-muted">No active members.</p>
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {[...roles.entries()].sort((a, b) => b[1] - a[1]).map(([role, n]) => (
                      <span key={role} className="chip border border-line bg-ivory/60 text-inkSoft">
                        {role} · <span className="tabular-nums">{n}</span>
                      </span>
                    ))}
                  </div>
                )
              })()}
            </div>

            <div>
              <div className="eyebrow mb-2">Vacant positions</div>
              {leaders.length === 0 && s.status !== 'Inactive' ? (
                <p className="text-[12.5px] text-amber">All leadership positions are vacant.</p>
              ) : endedMembers.length === 0 && members.length === 0 ? (
                <p className="text-[12.5px] text-muted">No vacancies recorded.</p>
              ) : (
                <p className="text-[12.5px] text-muted">{members.length} active {members.length === 1 ? 'member' : 'members'}{endedMembers.length > 0 ? ` · ${endedMembers.length} former` : ''}.</p>
              )}
            </div>
          </div>
        )}

        {tab === 'sop' && (
          <div>
            {!isMember ? (
              <div className="rounded-md border border-dashed border-line px-3.5 py-4 text-center">
                <BookOpen size={16} className="mx-auto mb-2 text-muted" />
                <div className="text-[13px] font-medium text-ink">Unit SOPs are visible to subdivision members</div>
                <div className="mt-1 text-[12px] text-muted">Browse department-wide procedures in the SOP library.</div>
                <Link to="/sops" className="link mt-2 inline-block text-[12.5px]">Open SOP library</Link>
              </div>
            ) : subSops.length === 0 ? (
              <EmptyState title="No unit SOPs published" sub="Subdivision SOPs will appear here once Command publishes them." />
            ) : (
              <div className="space-y-2">
                {subSops.map((r) => (
                  <SopItem key={r.id} row={r} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* modals */}
      {editOpen && <EditModal s={s} onClose={() => setEditOpen(false)} />}
      {memberOpen && <MemberModal s={s} eligible={eligible} onClose={() => setMemberOpen(false)} />}
      {leaderOpen && <LeaderModal s={s} onClose={() => setLeaderOpen(false)} />}
    </div>
  )
}

function SopItem({ row }: { row: SopSectionRow }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="overflow-hidden rounded-md border border-lineSoft/70 bg-ivory/40">
      <button
        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-ivory/70"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? <ChevronRight size={14} className="rotate-90 text-muted" /> : <ChevronRight size={14} className="text-muted" />}
        <span className="w-9 shrink-0 text-[11px] font-semibold text-sage">{row.item_num}</span>
        <span className="text-[13px] font-semibold text-ink">{row.item_title}</span>
      </button>
      {open && (
        <div className="border-t border-lineSoft/60 px-3.5 pb-4 pt-2.5 pl-12 text-[12.5px] text-inkSoft">
          <SopBody content={row.content} />
        </div>
      )}
    </div>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

type Filter = 'all' | 'Active' | 'Forming' | 'Inactive' | 'vacant'
type SortKey = 'az' | 'members_desc' | 'members_asc' | 'vacant' | 'recent'
type ViewMode = 'directory' | 'list'

const VIEW_KEY = 'sasp-subdivisions-view'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'az', label: 'Sort · Alphabetical' },
  { value: 'members_desc', label: 'Sort · Most members' },
  { value: 'members_asc', label: 'Sort · Fewest members' },
  { value: 'vacant', label: 'Sort · Leadership vacancies' },
  { value: 'recent', label: 'Sort · Recently updated' },
]

const SORT_FN: Record<SortKey, (a: Subdivision, b: Subdivision) => number> = {
  az: (a, b) => a.name.localeCompare(b.name),
  members_desc: (a, b) => memberCount(b) - memberCount(a) || a.name.localeCompare(b.name),
  members_asc: (a, b) => memberCount(a) - memberCount(b) || a.name.localeCompare(b.name),
  vacant: (a, b) => Number(isVacant(b)) - Number(isVacant(a)) || memberCount(b) - memberCount(a) || a.name.localeCompare(b.name),
  recent: (a, b) => lastActivity(b).localeCompare(lastActivity(a)) || a.name.localeCompare(b.name),
}

// subdivision creation is disabled for now · flip to true to restore the
// "Create Subdivision" header action and empty-state button (CreateModal kept)
const SHOW_CREATE_SUBDIVISION = false

export default function Subdivisions() {
  const { db, mutate } = useDatabase()
  const { role, personnelId, userProfile } = useAuth()
  const { can: hasPerm } = usePermissions()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [filter, setFilter] = useState<Filter>(() => {
    const f = params.get('filter')
    return f === 'Active' || f === 'Forming' || f === 'Inactive' || f === 'vacant' ? f : 'all'
  })
  const [sort, setSort] = useState<SortKey>('az')
  const [view, setView] = useState<ViewMode>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'directory'))
  const [detail, setDetail] = useState<{ id: string; tab: DetailTab; action: DetailAction } | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const sopTable = useModuleTable<SopSectionRow>('sop_sections')

  const canManage = hasPerm('subdivisions.manage') || can(role, 'subdivisions.manage')
  // creation is hidden for now · set SHOW_CREATE_SUBDIVISION to true to re-enable
  const canCreate = canManage && SHOW_CREATE_SUBDIVISION

  // Leadership is limited to Supervisor/Lead · any other active title is ended
  // and the officer returns to the member roster (idempotent, managers only).
  const needsNormalize = useMemo(
    () => !!db?.subdivisions.some((s) => s.leadership.some((l) => !l.endedOn && !isSubdivisionLeaderTitle(l.title))),
    [db]
  )
  useEffect(() => {
    if (!db || !canManage || !needsNormalize) return
    mutate((d) => { normalizeSubdivisionLeadership(d) },
      { actor: userProfile?.display_name || 'System', action: 'subdivision.normalize', entity: 'subdivisions', summary: 'Returned non-standard subdivision titles to the member roster' })
  }, [db, canManage, needsNormalize, mutate, userProfile?.display_name])

  useEffect(() => {
    try { localStorage.setItem(VIEW_KEY, view) } catch { /* ignore */ }
  }, [view])

  const counts = useMemo(() => {
    const subs = db?.subdivisions ?? []
    return {
      all: subs.length,
      Active: subs.filter((s) => s.status === 'Active').length,
      Forming: subs.filter((s) => s.status === 'Forming').length,
      Inactive: subs.filter((s) => s.status === 'Inactive').length,
      vacant: subs.filter(isVacant).length,
      officers: subs.reduce((n, s) => n + memberCount(s), 0),
    }
  }, [db])

  const filtered = useMemo(() => {
    if (!db) return []
    const needle = q.trim().toLowerCase()
    const matchPerson = (id: string) => {
      const p = personById(db, id)
      return !!p && `${p.fullName} ${p.callsign} ${p.rank} ${p.position}`.toLowerCase().includes(needle)
    }
    return db.subdivisions
      .filter((sub) => {
        if (filter === 'vacant' ? !isVacant(sub) : filter !== 'all' && sub.status !== filter) return false
        if (!needle) return true
        return (
          sub.name.toLowerCase().includes(needle) ||
          monogram(sub.name).toLowerCase().includes(needle) ||
          (sub.description || '').toLowerCase().includes(needle) ||
          sub.members.some((m) => !m.endedOn && matchPerson(m.personnelId)) ||
          sub.leadership.some((l) => !l.endedOn && matchPerson(l.personnelId))
        )
      })
      .sort(SORT_FN[sort])
  }, [db, q, filter, sort])

  const openDetail = (id: string, tab: DetailTab = 'overview', action: DetailAction = null) =>
    setDetail({ id, tab, action })

  if (!db) return null

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'Active', label: 'Active' },
    { key: 'Forming', label: 'Forming' },
    { key: 'Inactive', label: 'Inactive' },
    { key: 'vacant', label: 'Needs leader' },
  ]

  const STATS: { key: string; label: string; value: number; active: boolean; onClick: () => void; tone?: 'amber' }[] = [
    { key: 'all', label: 'Subdivisions', value: counts.all, active: filter === 'all', onClick: () => setFilter('all') },
    { key: 'Active', label: 'Active', value: counts.Active, active: filter === 'Active', onClick: () => setFilter('Active') },
    { key: 'officers', label: 'Assigned officers', value: counts.officers, active: sort === 'members_desc' && filter === 'all', onClick: () => { setFilter('all'); setSort('members_desc') } },
    { key: 'vacant', label: 'Leadership vacancies', value: counts.vacant, active: filter === 'vacant', onClick: () => setFilter((f) => (f === 'vacant' ? 'all' : 'vacant')), tone: 'amber' },
  ]

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="Subdivisions"
        sub="Department organizational structure, unit leadership and personnel assignments."
        actions={canCreate ? (
          <button className="btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> Create Subdivision
          </button>
        ) : undefined}
      />

      {/* organizational summary strip */}
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-4">
        {STATS.map((st) => (
          <button
            key={st.key}
            onClick={st.onClick}
            className={`px-4 py-2.5 text-left transition-colors ${focusRing} ${st.active ? 'bg-ivory/80' : 'bg-surface hover:bg-ivory/50'}`}
            aria-pressed={st.active}
          >
            <div className="flex items-baseline gap-1.5">
              <span className={`text-[19px] font-semibold leading-none tabular-nums ${st.tone === 'amber' && st.value > 0 ? 'text-amber' : 'text-ink'}`}>
                {st.value}
              </span>
              {st.key === 'vacant' && st.value > 0 && <AlertTriangle size={12} className="translate-y-[-1px] text-amber" />}
            </div>
            <div className="mt-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">{st.label}</div>
          </button>
        ))}
      </div>

      {/* toolbar */}
      <div className="sticky top-12 z-20 -mx-4 mb-5 flex flex-wrap items-center gap-3 border-b border-lineSoft bg-paper px-4 py-3 sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search units, officers or badge #…" className="w-full sm:w-72" />
        <div className="overflow-x-auto">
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
        <div className="ml-auto flex items-center gap-2">
          <Select
            options={SORT_OPTIONS}
            value={sort}
            onChange={(v) => setSort(v as SortKey)}
            className="w-44"
          />
          <div className="flex items-center rounded-md border border-line bg-surface p-0.5" role="group" aria-label="View mode">
            <button
              onClick={() => setView('directory')}
              title="Directory view"
              aria-label="Directory view"
              aria-pressed={view === 'directory'}
              className={`rounded p-1.5 transition-colors ${focusRing} ${view === 'directory' ? 'bg-accentSoft text-accent' : 'text-muted hover:text-ink'}`}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              onClick={() => setView('list')}
              title="List view"
              aria-label="List view"
              aria-pressed={view === 'list'}
              className={`rounded p-1.5 transition-colors ${focusRing} ${view === 'list' ? 'bg-accentSoft text-accent' : 'text-muted hover:text-ink'}`}
            >
              <List size={14} />
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={q || filter !== 'all' ? 'No matching units' : 'No subdivisions yet'}
          sub={q || filter !== 'all' ? 'Clear the search or pick a different filter.' : 'Subdivisions will appear here once they are established.'}
          action={(q || filter !== 'all') ? <button className="btn-ghost" onClick={() => { setQ(''); setFilter('all') }}>Clear filters</button> : canCreate ? <button className="btn-primary" onClick={() => setCreateOpen(true)}><Plus size={13} /> Create Subdivision</button> : undefined}
        />
      ) : view === 'directory' ? (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s) => (
            <SubdivisionCard
              key={s.id}
              s={s}
              db={db}
              canManage={canManage}
              isMember={!!personnelId && activeMembers(s).some((m) => m.personnelId === personnelId)}
              sopCount={sopTable.rows.filter((r) => r.subdivision_id === s.id).length}
              onOpen={(tab, action) => openDetail(s.id, tab, action ?? null)}
            />
          ))}
        </div>
      ) : (
        <SubdivisionList subs={filtered} db={db} onOpen={(id, tab) => openDetail(id, tab)} />
      )}

      <SubdivisionDrawer
        detail={detail}
        canManage={canManage}
        sopSections={sopTable.rows}
        onClose={() => setDetail(null)}
      />

      {createOpen && (
        <CreateModal
          onClose={() => setCreateOpen(false)}
          onCreated={(id) => {
            setCreateOpen(false)
            if (id) setDetail({ id, tab: 'overview', action: null })
          }}
        />
      )}
    </div>
  )
}
