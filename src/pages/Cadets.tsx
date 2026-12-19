import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { PageHeader, SearchInput, EmptyState, Modal, Field, GlideSelect } from '../components/ui'
import { createPersonnel, issuedCallsigns } from '../lib/actions'
import { can, Personnel } from '../types'
import { personnelPath } from '../lib/seed'
import { FolderCard, BandRule, badgeCompare } from './PersonnelArchive'
import { Plus, LayoutGrid, List } from 'lucide-react'

export default function Cadets() {
  const { db, mutate } = useDatabase()
  const { role, userProfile } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'archive' | 'register'>('archive')
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({ callsign: '', fullName: '', joinDate: '' })
  const wallRef = useRef<HTMLDivElement>(null)

  const canManage = can(role, 'cadets.manage')

  const { inTraining, graduated } = useMemo(() => {
    if (!db) return { inTraining: [] as Personnel[], graduated: [] as Personnel[] }
    const q = query.toLowerCase()
    const match = (p: Personnel) =>
      !q || `${p.fullName} ${p.callsign} ${p.discord} ${p.position}`.toLowerCase().includes(q)
    // graduated cadets flip to kind 'officer' and live in the Cadet Graduates
    // archive · this wall only tracks cadets still in training
    const people = db.personnel.filter((p) => p.kind === 'cadet' && p.status !== 'Terminated' && match(p))
    return { inTraining: [...people].sort(badgeCompare), graduated: [] as Personnel[] }
  }, [db, query])

  // GSAP staggered entrance for the folder wall
  useEffect(() => {
    if (!wallRef.current) return
    const items = wallRef.current.querySelectorAll('.folder-card')
    gsap.fromTo(
      items,
      { opacity: 0, y: 18, rotate: (i) => (i % 2 ? 2 : -2) },
      { opacity: 1, y: 0, rotate: 0, duration: 0.5, stagger: 0.018, ease: 'power2.out', overwrite: true }
    )
  }, [inTraining.length, graduated.length, query])

  // cadet callsigns are locked to 601–615; issued numbers can't be re-issued
  const callsignOptions = useMemo(() => {
    if (!db) return []
    const used = issuedCallsigns(db)
    return Array.from({ length: 15 }, (_, i) => {
      const n = String(601 + i)
      const taken = used.has(n)
      return { value: n, label: `#${n}`, hint: taken ? 'Issued' : undefined, disabled: taken }
    })
  }, [db])

  const create = () => {
    if (!form.fullName.trim()) return
    let id = ''
    mutate((d) => { id = createPersonnel(d, { kind: 'cadet', callsign: form.callsign, fullName: form.fullName, rank: 'Cadet', joinDate: form.joinDate || null, status: 'Active' }).id },
      { actor: userProfile?.display_name || 'System', action: 'personnel.create', entity: 'personnel', summary: `Enrolled cadet ${form.fullName}` })
    setModalOpen(false)
    setForm({ callsign: '', fullName: '', joinDate: '' })
    navigate(`/personnel/${id}`)
  }

  if (!db) return null

  const bands = [
    { title: 'In Training', people: inTraining },
    { title: 'Graduated', people: graduated },
  ].filter((b) => b.people.length > 0)

  // progress / FTO shown inside each folder's meta line
  const metaFor = (p: Personnel) => {
    const cr = db.cadetRecords.find((c) => c.personnelId === p.id)
    const parts: string[] = []
    if (cr?.progress != null) parts.push(`${cr.progress}% trained`)
    if (cr?.ftoId) {
      const fto = db.personnel.find((x) => x.id === cr.ftoId)
      if (fto) parts.push(`FTO ${fto.fullName}`)
    }
    return parts.join(' · ')
  }

  return (
    <div>
      <PageHeader
        eyebrow="Cadet Program"
        title="Cadet records"
        sub="Recruit trainees, assigned FTOs, training progress, and graduation · history is preserved when a cadet is commissioned."
        actions={
          <div className="flex items-center gap-4">
            <div className="flex rounded-md border border-line bg-surface p-0.5">
              <button
                onClick={() => setView('archive')}
                className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-[12px] font-medium transition-colors ${view === 'archive' ? 'bg-navyDeep text-white' : 'text-muted hover:text-ink'}`}
              >
                <LayoutGrid size={13} /> Archive
              </button>
              <button
                onClick={() => setView('register')}
                className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-[12px] font-medium transition-colors ${view === 'register' ? 'bg-navyDeep text-white' : 'text-muted hover:text-ink'}`}
              >
                <List size={13} /> Register
              </button>
            </div>
            <div className="text-right">
              <div className="font-display text-[22px] font-semibold leading-none">{inTraining.length}</div>
              <div className="text-[10px] uppercase tracking-micro text-muted mt-1">in training</div>
            </div>
            <div className="w-px h-8 bg-line" />
            <div className="text-right">
              <div className="font-display text-[22px] font-semibold leading-none">{db.cadetRecords.filter((c) => c.graduated).length}</div>
              <div className="text-[10px] uppercase tracking-micro text-muted mt-1">graduated</div>
            </div>
            {canManage && <button className="btn-primary" onClick={() => setModalOpen(true)}><Plus size={15} /> Enroll cadet</button>}
          </div>
        }
      />

      <div className="mb-7"><SearchInput value={query} onChange={setQuery} placeholder="Search cadets…" className="w-full sm:w-80" /></div>

      {view === 'archive' ? (
        <div ref={wallRef} className="space-y-10">
          {bands.length === 0 ? (
            <EmptyState title="No cadet files match" sub="Enroll a cadet to begin a training record." />
          ) : (
            bands.map((band) => (
              <Fragment key={band.title}>
                <BandRule label={band.title} />
                <div className="flex flex-wrap items-end gap-x-2 gap-y-9 pl-1 mt-5">
                  {band.people.map((p) => (
                    <div key={p.id} className="folder-card"><FolderCard p={p} subs={metaFor(p)} /></div>
                  ))}
                </div>
              </Fragment>
            ))
          )}
        </div>
      ) : (
        /* ── Register view · quick-lookup table ── */
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="th">Cadet</th>
                  <th className="th">Calls / badge</th>
                  <th className="th">Status</th>
                  <th className="th">Progress</th>
                  <th className="th">Assigned FTO</th>
                  <th className="th">Joined</th>
                  <th className="th text-right">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lineSoft/70">
                {[...inTraining, ...graduated].map((p) => {
                  const cr = db.cadetRecords.find((c) => c.personnelId === p.id)
                  const fto = cr?.ftoId ? db.personnel.find((x) => x.id === cr.ftoId) : null
                  const grad = !!cr?.graduated
                  return (
                    <tr key={p.id} className="hover:bg-ivory/40 transition-colors">
                      <td className="td">
                        <Link to={personnelPath(p)} className="font-medium text-ink hover:text-accent">{p.fullName}</Link>
                      </td>
                      <td className="td font-mono text-[12px]">{p.callsign ? `#${p.callsign}` : '·'}</td>
                      <td className="td">{grad ? 'Graduated' : (p.status || 'Active')}</td>
                      <td className="td tabular-nums">{cr?.progress != null ? `${cr.progress}%` : '·'}</td>
                      <td className="td">{fto ? fto.fullName : '·'}</td>
                      <td className="td text-muted">{p.joinDate || '·'}</td>
                      <td className="td text-right">
                        <Link to={personnelPath(p)} className="link text-[12px]">Open →</Link>
                      </td>
                    </tr>
                  )
                })}
                {inTraining.length + graduated.length === 0 && (
                  <tr><td colSpan={7} className="td text-center text-muted py-8">No cadets match the current filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Enroll new cadet" wide>
        <div className="space-y-4">
          <Field label="Full name *"><input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Calls / badge">
              <GlideSelect options={callsignOptions} value={form.callsign} onChange={(v) => setForm({ ...form, callsign: v })} placeholder="Select callsign…" />
            </Field>
            <Field label="Start date"><input type="date" className="input" value={form.joinDate} onChange={(e) => setForm({ ...form, joinDate: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={create} disabled={!form.fullName.trim()}>Enroll</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
