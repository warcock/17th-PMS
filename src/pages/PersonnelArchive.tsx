import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import gsap from 'gsap'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, StatusChip, SearchInput, Modal, Field, EmptyState, GlideSelect, ComboOption } from '../components/ui'
import { Personnel, PersonnelStatus } from '../types'
import { createPersonnel } from '../lib/actions'
import { can, isRankLabel } from '../types'
import { personnelPath } from '../lib/seed'
import { LayoutGrid, List, Plus, UserRound } from 'lucide-react'

// deterministic pseudo-random for organic stacking
function jitter(seed: string, min: number, max: number) {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return min + (h % 1000) / 1000 * (max - min)
}

// command bands · folders are grouped by rank structure
export const BANDS: { title: string; ranks: string[] }[] = [
  { title: 'Lead Command', ranks: ['Chief', 'Deputy Chief', 'Assistant Chief', 'Commander'] },
  { title: 'High Command', ranks: ['Captain', 'Lieutenant'] },
  { title: 'Supervisors', ranks: ['Sergeant', 'Corporal', 'Detective'] },
  { title: 'Senior Troopers', ranks: ['Senior Trooper'] },
  { title: 'Trooper II', ranks: ['Trooper II'] },
  { title: 'Troopers', ranks: ['Trooper', 'Officer'] },
]

export function bandIndex(rank: string) {
  const i = BANDS.findIndex((b) => b.ranks.includes(rank))
  return i === -1 ? BANDS.length : i // unknown ranks → trailing "Other" band
}

// badge-number ordering · numeric-aware so #101 sorts before #202
export function badgeCompare(a: Personnel, b: Personnel) {
  const ac = a.callsign || ''
  const bc = b.callsign || ''
  if (!ac && !bc) return a.fullName.localeCompare(b.fullName)
  if (!ac) return 1
  if (!bc) return -1
  return ac.localeCompare(bc, undefined, { numeric: true }) || a.fullName.localeCompare(b.fullName)
}

// ─── Folder card ─────────────────────────────────────────────────────────────

export function FolderCard({ p, subs, selected, onSelect }: {
  p: Personnel
  subs: string
  selected?: boolean
  onSelect?: () => void
}) {
  const rot = jitter(p.id, -1.3, 1.3)
  const dy = jitter(p.id + 'y', -3, 3)
  const statusColor =
    p.status === 'Active' ? 'bg-sage' :
    p.status === 'LOA' ? 'bg-amber' :
    p.status === 'Suspended' ? 'bg-brick' :
    p.kind === 'cadet' ? 'bg-accent' :
    p.status === 'Resigned' || p.status === 'Terminated' ? 'bg-muted' : 'bg-muted'

  const cls = `mf-folder group relative block w-[172px] sm:w-[194px] xl:w-[204px] shrink-0 focus:outline-none ${selected ? 'outline outline-2 outline-accent outline-offset-2 rounded-md' : ''}`
  const style = { transform: `rotate(${rot}deg) translateY(${dy}px)` }

  const body = (
    <>
      <div className="mf-back" />
      <div className="mf-sheet">
        <div className="mf-tab">
          <span className="mf-tab-id">#{p.callsign || p.id.slice(0, 4).toUpperCase()}</span>
        </div>
        <div className="mf-body">
          <div className="flex items-center justify-between gap-2">
            <span className={`mf-dot ${statusColor}`} title={p.status} />
            <span className="mf-kind">{p.kind === 'cadet' ? 'Cadet file' : p.kind === 'trainee' ? 'Trainee file' : 'Personnel file'}</span>
          </div>
          <div className="mf-stamp mt-2">San Andreas State Police</div>
          <div className="mf-name mt-1.5 line-clamp-2">{p.fullName}</div>
          <div className="mf-rank">{(p.rank || 'Unranked').toUpperCase()}</div>
          {(subs || p.position) && (
            <div className="mf-meta">{[subs, p.position].filter(Boolean).join(' · ')}</div>
          )}
          <div className="absolute bottom-2.5 left-3.5 mf-status">{selected ? 'Selected' : p.status}</div>
        </div>
      </div>
    </>
  )

  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} className={cls} style={style} aria-pressed={!!selected}>
        {body}
      </button>
    )
  }
  return (
    <Link to={personnelPath(p)} className={cls} style={style}>
      {body}
    </Link>
  )
}

// ─── Registry rule · labeled divider between rank levels ────────────────────

export function BandRule({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-4" aria-hidden="true">
      <div className="flex-1 h-px bg-line" />
      <span className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.24em] text-inkSoft whitespace-nowrap">
        <span className="inline-block w-1 h-1 rotate-45 bg-navy/60" />
        {label}
        <span className="inline-block w-1 h-1 rotate-45 bg-navy/60" />
      </span>
      <div className="flex-1 h-px bg-line" />
    </div>
  )
}

function VacantFolder({ rank, callsign, subdivision }: { rank: string; callsign: string; subdivision: string }) {
  return (
    <div className="mf-folder relative w-[172px] sm:w-[194px] xl:w-[204px] shrink-0 opacity-90">
      <div className="mf-sheet">
        <div className="mf-tab is-vacant">
          <span className="mf-tab-id">{callsign ? `#${callsign}` : 'Vacant'}</span>
        </div>
        <div className="mf-body is-vacant">
          <div className="flex items-center justify-between gap-2">
            <span className="mf-dot bg-muted/50" />
            <span className="mf-kind">Open billet</span>
          </div>
          <div className="mf-stamp mt-2">San Andreas State Police</div>
          <div className="mf-name mt-1.5 text-muted line-clamp-2">{rank || 'Position'}</div>
          {subdivision && <div className="mf-meta">{subdivision.toUpperCase()}</div>}
          <div className="absolute bottom-2.5 left-3.5 mf-status">Open slot</div>
        </div>
      </div>
    </div>
  )
}

// ─── New personnel modal ─────────────────────────────────────────────────────

function NewPersonnelModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { db, mutate } = useDatabase()
  const { userProfile } = useAuth()
  const [kind, setKind] = useState<'officer' | 'cadet'>('officer')
  const [form, setForm] = useState({ callsign: '', fullName: '', rank: '', position: '', joinDate: '', discord: '', discordId: '', status: 'Active' as PersonnelStatus, notes: '' })

  const rankOptions: ComboOption[] = useMemo(
    () => db ? [...new Set(db.personnel.map((p) => p.rank).filter((r) => r && isRankLabel(r)))].sort().map((r) => ({ value: r, label: r })) : [],
    [db],
  )

  const submit = () => {
    if (!form.fullName.trim()) return
    let newId = ''
    mutate((d) => {
      const rec = createPersonnel(d, {
        kind,
        callsign: form.callsign,
        fullName: form.fullName,
        rank: form.rank,
        position: form.position,
        joinDate: form.joinDate || null,
        status: kind === 'cadet' ? 'Active' : (form.status as PersonnelStatus),
        discord: form.discord,
        discordId: form.discordId,
        notes: form.notes,
      })
      newId = rec.id
    }, { actor: userProfile?.display_name || 'System', action: 'personnel.create', entity: 'personnel', summary: `Created ${kind} record for ${form.fullName}` })
    onCreated(newId)
    onClose()
    setForm({ callsign: '', fullName: '', rank: '', position: '', joinDate: '', discord: '', discordId: '', status: 'Active', notes: '' })
  }

  return (
    <Modal open={open} onClose={onClose} title="Open a new personnel file" wide>
      <div className="flex gap-2 mb-5">
        {(['officer', 'cadet'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`flex-1 rounded-lg border px-3 py-2.5 text-[13px] font-semibold transition-colors ${
              kind === k ? 'border-navy bg-navyDeep text-cream' : 'border-line bg-surface text-inkSoft hover:border-muted'
            }`}
          >
            {k === 'officer' ? 'Sworn officer' : 'Cadet'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Full name *"><input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="e.g. Jane Doe" /></Field>
        <Field label="Callsign / badge #"><input className="input" value={form.callsign} onChange={(e) => setForm({ ...form, callsign: e.target.value })} placeholder="e.g. 217" /></Field>
        <Field label="Rank"><GlideSelect searchable allowCustom options={rankOptions} value={form.rank} onChange={(v) => setForm({ ...form, rank: v })} placeholder="Type or pick a rank…" /></Field>
        <Field label="Position / assignment">
          <GlideSelect
            options={['Cadet', 'Officer', 'Supervisor', 'High Command', 'Lead Command'].map((s) => ({ value: s, label: s }))}
            value={form.position}
            onChange={(v) => setForm({ ...form, position: v })}
            placeholder="Select position…"
          />
        </Field>
        <Field label="Date joined"><input type="date" className="input" value={form.joinDate} onChange={(e) => setForm({ ...form, joinDate: e.target.value })} /></Field>
        <Field label="Discord"><input className="input" value={form.discord} onChange={(e) => setForm({ ...form, discord: e.target.value })} placeholder="@username" /></Field>
        <Field label="Discord ID" hint="Immutable user ID — right-click profile → Copy User ID"><input className="input font-mono" value={form.discordId} onChange={(e) => setForm({ ...form, discordId: e.target.value.replace(/\D/g, '') })} placeholder="e.g. 123456789012345678" /></Field>
        {kind === 'officer' && (
          <Field label="Status">
            <GlideSelect
              options={['Active', 'LOA', 'Suspended', 'Inactive', 'Unknown'].map((s) => ({ value: s, label: s }))}
              value={form.status}
              onChange={(v) => setForm({ ...form, status: v as PersonnelStatus })}
            />
          </Field>
        )}
        <div className="col-span-2">
          <Field label="Notes"><textarea className="input min-h-[72px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={submit} disabled={!form.fullName.trim()}>Create file</button>
      </div>
    </Modal>
  )
}

// ─── Archive page ────────────────────────────────────────────────────────────

export default function PersonnelArchive() {
  const { db } = useDatabase()
  const { role } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [view, setView] = useState<'archive' | 'register'>(params.get('view') === 'register' ? 'register' : 'archive')
  const [query, setQuery] = useState(params.get('q') || '')
  const [rankFilter, setRankFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState(params.get('status') || '')
  const [subFilter, setSubFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const wallRef = useRef<HTMLDivElement>(null)

  const canEdit = can(role, 'personnel.edit')

  const { officers, cadets, bands, vacant } = useMemo(() => {
    if (!db) return { officers: [] as Personnel[], cadets: [] as Personnel[], bands: [] as { title: string; people: Personnel[] }[], vacant: [] as any[] }
    const q = query.toLowerCase()
    const match = (p: Personnel) => {
      // Separated personnel live only in the Resigned Personnel archive.
      if (p.status === 'Resigned' || p.status === 'Terminated') return false
      if (q && !(`${p.fullName} ${p.callsign} ${p.rank} ${p.discord} ${p.discordId} ${p.position}`.toLowerCase().includes(q))) return false
      if (rankFilter && p.rank !== rankFilter) return false
      if (statusFilter && p.status !== statusFilter) return false
      if (subFilter) {
        const s = db.subdivisions.find((x) => x.id === subFilter || x.name === subFilter)
        if (s && !s.members.some((m) => m.personnelId === p.id && !m.endedOn)) return false
      }
      return true
    }
    const people = db.personnel.filter(match)
    const officers = people.filter((p) => p.kind === 'officer')
    const cadets = people.filter((p) => p.kind === 'cadet').sort(badgeCompare)

    // group officers into command bands, sorted within each band
    const buckets: Personnel[][] = BANDS.map(() => [])
    const other: Personnel[] = []
    for (const p of officers) {
      const b = bandIndex(p.rank)
      if (b === BANDS.length) other.push(p)
      else buckets[b].push(p)
    }
    const bands = buckets
      .map((list, i) => ({
        title: BANDS[i].title,
        people: list.sort(badgeCompare),
      }))
      .filter((b) => b.people.length > 0)
    if (other.length > 0) {
      bands.push({ title: 'Other personnel', people: other.sort(badgeCompare) })
    }

    return { officers, cadets, bands, vacant: db.vacantPositions }
  }, [db, query, rankFilter, statusFilter, subFilter])

  const ranks = useMemo(() => db ? [...new Set(db.personnel.map((p) => p.rank).filter((r) => r && isRankLabel(r)))].sort() : [], [db])
  const statuses = ['Active', 'LOA', 'Suspended', 'Inactive', 'Transferred', 'Unknown']

  // active subdivision names per personnel record
  const subMap = useMemo(() => {
    const m = new Map<string, string[]>()
    if (!db) return m
    for (const s of db.subdivisions) {
      for (const mem of s.members) {
        if (mem.endedOn) continue
        const arr = m.get(mem.personnelId) || []
        arr.push(s.name)
        m.set(mem.personnelId, arr)
      }
    }
    return m
  }, [db])

  // GSAP staggered entrance for the folder wall
  useEffect(() => {
    if (view !== 'archive' || !wallRef.current) return
    const items = wallRef.current.querySelectorAll('.folder-card')
    gsap.fromTo(
      items,
      { opacity: 0, y: 18, rotate: (i) => (i % 2 ? 2 : -2) },
      { opacity: 1, y: 0, rotate: 0, duration: 0.5, stagger: 0.018, ease: 'power2.out', overwrite: true }
    )
  }, [view, officers.length, cadets.length])

  if (!db) return null

  return (
    <div>
      <PageHeader
        eyebrow="Personnel Archive"
        title="Files & dossiers"
        sub="Physical-inspired personnel folders. Open a file to review the complete record · or switch to the register for quick lookup."
        actions={
          <>
            <div className="flex rounded-lg border border-line bg-surface p-0.5">
              <button
                onClick={() => setView('archive')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${view === 'archive' ? 'bg-navyDeep text-cream' : 'text-muted hover:text-ink'}`}
              >
                <LayoutGrid size={13} /> Archive
              </button>
              <button
                onClick={() => setView('register')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${view === 'register' ? 'bg-navyDeep text-cream' : 'text-muted hover:text-ink'}`}
              >
                <List size={13} /> Register
              </button>
            </div>
            {canEdit && (
              <button className="btn-primary" onClick={() => setModalOpen(true)}>
                <Plus size={15} /> New file
              </button>
            )}
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-7">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name, callsign, rank, Discord…" className="w-full sm:w-72" />
        <GlideSelect searchable className="w-44" placeholder="All ranks" options={ranks.map((r) => ({ value: r, label: r }))} value={rankFilter} onChange={setRankFilter} />
        <GlideSelect className="w-44" placeholder="All statuses" options={statuses.map((s) => ({ value: s, label: s }))} value={statusFilter} onChange={setStatusFilter} />
        <GlideSelect
          className="w-52"
          placeholder="All subdivisions"
          options={db.subdivisions.map((s) => ({ value: s.id, label: s.name }))}
          value={subFilter}
          onChange={setSubFilter}
        />
        <span className="text-[12px] text-muted ml-auto">
          {officers.length + cadets.length} files · {vacant.length} vacant billets
        </span>
      </div>

      {view === 'archive' ? (
        <div ref={wallRef} className="space-y-10">
          {bands.length === 0 && officers.length === 0 ? (
            <EmptyState title="No files match" sub="Adjust the filters or open a new personnel file." />
          ) : (
            bands.map((band) => (
              <Fragment key={band.title}>
                <BandRule label={band.title} />
                <div className="flex flex-wrap items-end gap-x-2 gap-y-9 pl-1 mt-5">
                  {band.people.map((p) => (
                    <div key={p.id} className="folder-card"><FolderCard p={p} subs={(subMap.get(p.id) || []).join(', ')} /></div>
                  ))}
                </div>
              </Fragment>
            ))
          )}

          {/* Cadets */}
          <Fragment>
            <BandRule label="Cadet Files" />
            <div className="mt-5">
              {cadets.length === 0 ? (
                <EmptyState title="No cadet files match" />
              ) : (
                <div className="flex flex-wrap items-end gap-x-2 gap-y-9 pl-1">
                  {cadets.map((p) => (
                    <div key={p.id} className="folder-card"><FolderCard p={p} subs={(subMap.get(p.id) || []).join(', ')} /></div>
                  ))}
                </div>
              )}
            </div>
          </Fragment>

          {/* Vacant billets */}
          {vacant.length > 0 && (
            <Fragment>
              <BandRule label="Vacant Billets" />
              <div className="flex flex-wrap items-end gap-x-2 gap-y-9 pl-1 mt-5 opacity-90">
                {vacant.slice(0, 24).map((v) => (
                  <VacantFolder key={v.id} rank={v.rank} callsign={v.callsign} subdivision={v.subdivision} />
                ))}
                {vacant.length > 24 && (
                  <div className="text-[12px] text-muted self-center pl-3">+ {vacant.length - 24} more vacant slots</div>
                )}
              </div>
            </Fragment>
          )}
        </div>
      ) : (
        /* ── Register view ── */
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-ivory/50">
                  <th className="th">Personnel</th>
                  <th className="th">Rank</th>
                  <th className="th">Subdivision</th>
                  <th className="th">Status</th>
                  <th className="th">Joined</th>
                  <th className="th text-right">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lineSoft/70">
                {[
                  ...bands.map((b) => ({ title: b.title, people: b.people })),
                  ...(cadets.length > 0 ? [{ title: 'Cadet Files', people: cadets }] : []),
                ].map((group) => (
                  <Fragment key={group.title}>
                    <tr className="bg-ivory/40">
                      <td colSpan={6} className="px-4 py-2">
                        <BandRule label={group.title} />
                      </td>
                    </tr>
                    {group.people.map((p) => {
                      const subs = db.subdivisions.filter((s) => s.members.some((m) => m.personnelId === p.id && !m.endedOn)).map((s) => s.name)
                      return (
                        <tr key={p.id} className="hover:bg-ivory/40 transition-colors cursor-pointer" onClick={() => navigate(personnelPath(p))}>
                          <td className="td">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-ivory border border-lineSoft flex items-center justify-center">
                                <UserRound size={14} className="text-muted" />
                              </div>
                              <div>
                                <div className="font-medium text-ink">{p.fullName}</div>
                                <div className="text-[11px] font-mono text-muted">#{p.callsign || '·'} · {p.kind}</div>
                              </div>
                            </div>
                          </td>
                          <td className="td">{p.rank || '·'}</td>
                          <td className="td text-[12.5px]">{subs.length ? subs.join(', ') : <span className="text-muted">·</span>}</td>
                          <td className="td"><StatusChip status={p.status} dot /></td>
                          <td className="td text-[12.5px]">{p.joinDate || '·'}</td>
                          <td className="td text-right"><span className="link text-[12.5px]">Open →</span></td>
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
                {officers.length + cadets.length === 0 && (
                  <tr><td colSpan={6}><EmptyState title="No records found" /></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <NewPersonnelModal open={modalOpen} onClose={() => setModalOpen(false)} onCreated={(id) => navigate(`/personnel/${id}`)} />
    </div>
  )
}
