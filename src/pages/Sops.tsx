import { useEffect, useMemo, useState } from 'react'
import { useModuleTable } from '../lib/moduleDb'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import { PageHeader, SearchInput, EmptyState } from '../components/ui'
import SopBody from '../components/SopBody'
import { BookOpen, ChevronDown, ChevronRight } from 'lucide-react'
import { formatDate } from '../lib/seed'

interface SopSection {
  id: string
  section_num: number
  section_title: string
  item_num: string
  item_title: string
  content: string
  sort_order: number
  subdivision_id?: string | null
  updated_at?: string
}

export default function Sops() {
  const sops = useModuleTable<SopSection>('sop_sections')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [focused, setFocused] = useState(true)

  // Anti-capture hardening: SOP content is restricted material. Browsers
  // cannot fully prevent screenshots, but we block the easy paths —
  // text selection/copy, right-click, print, devtools shortcuts — and hide
  // the content whenever the window loses focus.
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault()
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 's', 'p', 'u', 'a'].includes(k)) e.preventDefault()
      if (e.ctrlKey && e.shiftKey && ['i', 'j', 'c', 'k', 's'].includes(k)) e.preventDefault()
      if (e.key === 'F12' || e.key === 'PrintScreen' || e.key === 'Scroll Lock') e.preventDefault()
    }
    const onBlur = () => setFocused(false)
    const onFocus = () => setFocused(true)

    const events: [string, EventListener][] = [
      ['copy', prevent], ['cut', prevent], ['paste', prevent],
      ['contextmenu', prevent], ['dragstart', prevent],
    ]
    events.forEach(([t, fn]) => document.addEventListener(t, fn))
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)

    // Disable printing while this page is mounted.
    const style = document.createElement('style')
    style.textContent = '@media print { body * { visibility: hidden !important; } }'
    document.head.appendChild(style)

    return () => {
      events.forEach(([t, fn]) => document.removeEventListener(t, fn))
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      style.remove()
    }
  }, [])

  // live refresh when the SOP is updated in Supabase
  useEffect(() => {
    if (isDevelopmentMode) return
    const ch = supabase.channel('sop-sections')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sop_sections' }, () => void sops.refresh())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // department SOPs only — subdivision SOPs live on the subdivision pages
  const rows = useMemo(
    () => sops.rows.filter((r) => !r.subdivision_id).sort((a, b) => a.sort_order - b.sort_order),
    [sops.rows]
  )

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    return rows.filter((r) =>
      r.item_num.toLowerCase().includes(s) ||
      r.item_title.toLowerCase().includes(s) ||
      r.section_title.toLowerCase().includes(s) ||
      r.content.toLowerCase().includes(s)
    )
  }, [rows, q])

  const sections = useMemo(() => {
    const map = new Map<number, { title: string; items: SopSection[] }>()
    for (const r of filtered) {
      const g = map.get(r.section_num) || { title: r.section_title, items: [] }
      g.items.push(r)
      map.set(r.section_num, g)
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0])
  }, [filtered])

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })

  const latestUpdate = rows.reduce((m, r) => (r.updated_at && r.updated_at > m ? r.updated_at : m), '')

  return (
    <div className="select-none">
      <PageHeader
        eyebrow="Department"
        title="Trooper SOPs"
        sub={latestUpdate ? `Department Standard Operating Procedures · updated ${formatDate(latestUpdate.slice(0, 10))}` : 'Department Standard Operating Procedures'}
      />

      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-5 bg-paper border-b border-lineSoft sm:-mx-6 sm:px-6">
        <SearchInput value={q} onChange={setQ} placeholder="Search SOPs… e.g. pursuit, Miranda, strikes" className="w-full sm:w-96" />
      </div>

      {sops.loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="card h-16 animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No SOP sections" sub={q ? 'No sections match your search.' : 'SOP content has not been loaded yet.'} />
      ) : (
        <div className="space-y-8">
          {sections.map(([num, sec]) => (
            <section key={num}>
              <div className="flex items-center gap-3 mb-3">
                <BookOpen size={15} className="text-sage" />
                <h2 className="font-display text-[17px] font-semibold text-ink">Section {num}: {sec.title}</h2>
                <span className="text-[11px] text-muted">{sec.items.length} {sec.items.length === 1 ? 'section' : 'sections'}</span>
              </div>
              <div className="space-y-2">
                {sec.items.map((r) => {
                  const isOpen = open.has(r.id) || (!!q.trim() && filtered.includes(r))
                  return (
                    <div key={r.id} className="card overflow-hidden">
                      <button
                        className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-ivory/40 transition-colors"
                        onClick={() => toggle(r.id)}
                      >
                        {isOpen ? <ChevronDown size={15} className="text-muted shrink-0" /> : <ChevronRight size={15} className="text-muted shrink-0" />}
                        <span className="text-[11px] font-semibold text-sage w-10 shrink-0">{r.item_num}</span>
                        <span className="text-[13.5px] font-semibold text-ink">{r.item_title}</span>
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-5 pt-1 border-t border-lineSoft/60">
                          <div className="pl-10 pt-3 text-[13px] leading-relaxed text-inkSoft">
                            <SopBody content={r.content} />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {!focused && (
        <div className="fixed inset-0 z-50 bg-paper/95 backdrop-blur flex items-center justify-center">
          <div className="text-center max-w-sm px-6">
            <div className="font-display text-[20px] font-semibold text-ink mb-2">SOP content hidden</div>
            <div className="text-[13px] text-muted">Restricted document — content is concealed while this window is unfocused.</div>
          </div>
        </div>
      )}
    </div>
  )
}
