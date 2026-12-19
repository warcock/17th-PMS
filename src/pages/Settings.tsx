import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDatabase } from '../lib/store'
import { useAuth } from '../contexts/AuthContext'
import { isDevelopmentMode } from '../lib/supabase'
import { PageHeader, Modal } from '../components/ui'
import FuseButton from '../components/FuseButton'
import SpringCheck from '../components/SpringCheck'
import { PERMISSIONS, USER_ROLES, computePermissions, usePermissionMatrix } from '../lib/permissions'
import { ROLE_LABELS, ParType, PAR_TYPE_LABELS } from '../types'
import { Download, Upload, RotateCcw, Database, ShieldCheck, FileJson, Check, ArrowRight } from 'lucide-react'

export default function Settings() {
  const { db, mutate, reset } = useDatabase()
  const { userProfile, role } = useAuth()
  const { rules, loading: rulesLoading } = usePermissionMatrix()
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importMsg, setImportMsg] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  if (!db) return null

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sasp-pms-export-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const doImport = () => {
    try {
      const parsed = JSON.parse(importText)
      if (!parsed.personnel || !Array.isArray(parsed.personnel)) throw new Error('Invalid database file')
      localStorage.setItem('sasp-pms-v2', JSON.stringify(parsed))
      window.location.reload()
    } catch (e: any) {
      setImportMsg(e.message || 'Import failed')
    }
  }

  const toggleParType = (t: ParType) => {
    mutate((d) => {
      d.settings.parTypesEnabled = d.settings.parTypesEnabled.includes(t)
        ? d.settings.parTypesEnabled.filter((x) => x !== t)
        : [...d.settings.parTypesEnabled, t]
    }, { actor: userProfile?.display_name || 'System', action: 'settings.update', entity: 'system_settings', summary: `Toggled PAR type ${t}` })
  }

  // Effective permission set per role, resolved from the live rules table —
  // same precedence as my_permissions()/computePermissions (admins implicit).
  const roleMatrix = useMemo(() => {
    if (!rules) return null
    const map = new Map<string, Set<string>>()
    for (const r of USER_ROLES) map.set(r, computePermissions(rules, r, null, []))
    return map
  }, [rules])

  const permCategories = useMemo(() => {
    const map = new Map<string, typeof PERMISSIONS>()
    for (const p of PERMISSIONS) {
      const list = map.get(p.category) ?? []
      list.push(p)
      map.set(p.category, list)
    }
    return [...map.entries()]
  }, [])

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="System"
        title="Settings & data"
        sub="Configuration, permissions reference, and data portability."
      />

      {/* data source */}
      <section className="card p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-lg bg-navyDeep text-cream flex items-center justify-center"><Database size={16} /></div>
          <div>
            <div className="font-semibold text-ink text-[14px]">Data source</div>
            <div className="text-[12px] text-muted">
              {isDevelopmentMode
                ? 'Demo mode · data persists in this browser\'s local storage.'
                : 'Supabase PostgreSQL · live database connection.'}
            </div>
          </div>
        </div>
        {isDevelopmentMode && (
          <div className="rounded-lg bg-amberSoft/60 border border-amber/20 px-4 py-3 text-[12.5px] text-amber mb-4">
            Running on the seeded demo dataset. Changes are real within this browser but are not shared. Configure <code className="font-mono">.env</code> with Supabase credentials and apply <code className="font-mono">supabase_schema.sql</code> for production.
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" onClick={exportJson}><Download size={13} /> Export JSON</button>
          <button className="btn-ghost btn-sm" onClick={() => setImportOpen(true)}><Upload size={13} /> Import JSON</button>
          <button className="btn-ghost btn-sm text-brick" onClick={() => setConfirmReset(true)}><RotateCcw size={13} /> Reset to seed data</button>
        </div>
      </section>

      {/* subdivision catalog */}
      <section className="card p-6 mb-6">
        <div className="eyebrow mb-3">Subdivision catalog</div>
        <p className="text-[12px] text-muted mb-4">Names available when assigning personnel or creating subdivisions.</p>
        <div className="flex flex-wrap gap-2">
          {db.settings.subdivisions.map((s) => (
            <span key={s} className="chip bg-ivory border border-line text-inkSoft px-3 py-1.5 text-[12px]">{s}</span>
          ))}
        </div>
      </section>

      {/* PAR types */}
      <section className="card p-6 mb-6">
        <div className="eyebrow mb-3">Enabled PAR categories</div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(PAR_TYPE_LABELS) as ParType[]).map((t) => {
            const enabled = db.settings.parTypesEnabled.includes(t)
            return (
              <div
                key={t}
                className={`rounded-sm border px-3.5 py-2 transition-colors ${
                  enabled ? 'border-accent/50 bg-accent/10' : 'border-lineSoft hover:bg-ivory/40'
                }`}
              >
                <SpringCheck
                  checked={enabled}
                  onChange={() => toggleParType(t)}
                  label={PAR_TYPE_LABELS[t]}
                  color="rgb(var(--c-ink))"
                  fillColor="rgb(var(--c-accent))"
                  checkColor="rgb(var(--c-surface))"
                  boxSize={16}
                  boxRadius={5}
                  fontSize={13}
                  doneOpacity={1}
                  strike="none"
                />
              </div>
            )
          })}
        </div>
      </section>

      {/* roles */}
      <section className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck size={15} className="text-accent" />
          <div className="eyebrow">Role &amp; permission matrix</div>
        </div>
        <div className="rounded-xl border border-lineSoft overflow-hidden">
          {rulesLoading || !roleMatrix ? (
            <div className="px-4 py-6 text-[12.5px] text-muted text-center">Loading permission matrix…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-lineSoft bg-ivory/50">
                    <th className="th">Permission</th>
                    {USER_ROLES.map((r) => (
                      <th key={r} className="th text-center">{ROLE_LABELS[r]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-lineSoft/60">
                  {permCategories.map(([category, perms]) => (
                    <PermissionCategoryRows key={category} category={category} perms={perms} roleMatrix={roleMatrix} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-muted">
          <span className="inline-flex items-center gap-1.5"><FileJson size={13} /> Your role: <b className="text-inkSoft">{ROLE_LABELS[role]}</b></span>
          <span>·</span>
          <span>Role-scope baseline · user and subdivision overrides apply on top</span>
          <Link to="/permissions" className="link inline-flex items-center gap-1 ml-auto">Edit matrix <ArrowRight size={12} /></Link>
        </div>
      </section>

      {/* import modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import database JSON" wide>
        <div className="space-y-4">
          <p className="text-[12.5px] text-muted">Paste an exported SASP PMS JSON document. This replaces all local data.</p>
          <textarea className="input min-h-[200px] font-mono text-[11.5px]" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='{ "personnel": [...], ... }' />
          {importMsg && <div className="text-[12.5px] text-brick">{importMsg}</div>}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setImportOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={doImport} disabled={!importText.trim()}>Import & reload</button>
          </div>
        </div>
      </Modal>

      {/* reset confirm */}
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset demo data?">
        <p className="text-[13.5px] text-inkSoft mb-5">This discards all local changes and reloads the seeded roster. This cannot be undone.</p>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
          <FuseButton
            size="sm"
            radius={8}
            label="Reset data"
            doneLabel="Reset"
            undoLabel="Undo"
            icon={<RotateCcw size={13} />}
            color="rgb(var(--c-brick))"
            background="rgb(var(--c-brickSoft))"
            fuseColor="rgb(var(--c-brick))"
            fuse="bottom"
            fuseThickness={2}
            undoWindow={3000}
            commitOn="fuseEnd"
            onCommit={() => { reset(); setConfirmReset(false); window.location.reload() }}
          />
        </div>
      </Modal>
    </div>
  )
}

function PermissionCategoryRows({ category, perms, roleMatrix }: {
  category: string
  perms: typeof PERMISSIONS
  roleMatrix: Map<string, Set<string>>
}) {
  return (
    <>
      <tr className="bg-ivory/30">
        <td colSpan={USER_ROLES.length + 1} className="px-4 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
          {category}
        </td>
      </tr>
      {perms.map((p) => (
        <tr key={p.key} className="hover:bg-ivory/30 transition-colors">
          <td className="px-4 py-2.5">
            <div className="text-[13px] text-inkSoft font-medium">{p.label}</div>
            <code className="text-[10.5px] font-mono text-muted">{p.key}</code>
          </td>
          {USER_ROLES.map((r) => {
            const granted = roleMatrix.get(r)?.has(p.key) ?? false
            return (
              <td key={r} className="px-3 py-2.5 text-center">
                {granted
                  ? <Check size={14} className="inline text-sage" />
                  : <span className="text-muted/50">·</span>}
              </td>
            )
          })}
        </tr>
      ))}
    </>
  )
}
