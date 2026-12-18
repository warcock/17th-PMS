import { ReactNode, useMemo, useState } from 'react'
import { UserRound } from 'lucide-react'
import { Personnel } from '../types'
import { BandRule, BANDS, bandIndex } from '../pages/PersonnelArchive'
import { StatusChip, SearchInput } from './ui'

export interface PickerGroup {
  title: string
  people: Personnel[]
}

// ─── Personnel picker · mini register ────────────────────────────────────────
// Same banded register layout as the personnel archive, scaled down for use
// inside dialogs and selector panels. Groups by command band, then cadet and
// trainee files — pass `groups` to override the grouping entirely.

export function PersonnelPicker({ people, value, onChange, groups, meta, scrollClassName = 'max-h-[280px]' }: {
  people: Personnel[]
  value: string
  onChange: (id: string) => void
  /** Custom groups (e.g. In training / Graduated). Still query-filtered. */
  groups?: PickerGroup[]
  /** Extra detail line under the badge line, e.g. task counts. */
  meta?: (p: Personnel) => ReactNode
  scrollClassName?: string
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matches = (p: Personnel) =>
    !q || `${p.fullName} ${p.callsign} ${p.rank} ${p.position} ${p.kind}`.toLowerCase().includes(q)

  const grouped = useMemo(() => {
    const filtered = people.filter(matches)
    if (groups) {
      return groups
        .map((g) => ({ title: g.title, people: g.people.filter(matches) }))
        .filter((g) => g.people.length > 0)
    }
    const buckets: Personnel[][] = BANDS.map(() => [])
    const other: Personnel[] = []
    const cadets: Personnel[] = []
    const trainees: Personnel[] = []
    for (const p of filtered) {
      if (p.kind === 'cadet') { cadets.push(p); continue }
      if (p.kind === 'trainee') { trainees.push(p); continue }
      const b = bandIndex(p.rank)
      if (b === BANDS.length) other.push(p)
      else buckets[b].push(p)
    }
    const out: PickerGroup[] = buckets
      .map((list, i) => ({ title: BANDS[i].title, people: list }))
      .filter((g) => g.people.length > 0)
    if (other.length) out.push({ title: 'Other personnel', people: other })
    if (cadets.length) out.push({ title: 'Cadet Files', people: cadets })
    if (trainees.length) out.push({ title: 'Trainee Files', people: trainees })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, groups, q])

  const total = grouped.reduce((n, g) => n + g.people.length, 0)

  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="border-b border-lineSoft px-2.5 py-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search the register…" className="w-full" />
      </div>
      <div className={`${scrollClassName} overflow-y-auto`} data-lenis-prevent>
        {total === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-muted">No personnel match.</div>
        ) : (
          grouped.map((g) => (
            <div key={g.title}>
              <div className="bg-ivory/40 px-3 py-1.5">
                <BandRule label={g.title} />
              </div>
              {g.people.map((p) => {
                const selected = p.id === value
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChange(selected ? '' : p.id)}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${selected ? 'bg-accentSoft' : 'hover:bg-ivory/60'}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-lineSoft bg-ivory">
                      <UserRound size={12} className="text-muted" />
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className={`block truncate text-[12.5px] font-medium ${selected ? 'text-accent' : 'text-ink'}`}>{p.fullName}</span>
                      <span className="block truncate font-mono text-[10px] text-muted">#{p.callsign || '·'} · {p.kind}</span>
                      {meta && <span className="block truncate text-[10.5px] text-muted">{meta(p)}</span>}
                    </span>
                    <span className="hidden w-20 shrink-0 truncate text-right text-[11.5px] text-inkSoft sm:block">{p.rank || '·'}</span>
                    <StatusChip status={p.status} />
                  </button>
                )
              })}
            </div>
          ))
        )}
      </div>
      <div className="border-t border-lineSoft px-3 py-1.5 text-[10.5px] text-muted tabular-nums">
        {total} {total === 1 ? 'record' : 'records'}{value ? ' · selection active' : ''}
      </div>
    </div>
  )
}
