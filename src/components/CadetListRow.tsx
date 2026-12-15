import type { Personnel } from '../types'

// Slim selectable row for cadet pickers · used by FTO Reports / FTO Checklists
export function CadetListRow({ p, meta, selected, onSelect }: {
  p: Personnel
  meta?: string
  selected?: boolean
  onSelect?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
        selected
          ? 'border-accent bg-accentSoft/40 shadow-sm'
          : 'border-lineSoft/80 bg-ivory/50 hover:border-line hover:bg-ivory'
      }`}
    >
      <div className="w-7 h-7 rounded-md bg-navyDeep text-cream text-[10px] font-bold flex items-center justify-center shrink-0">
        {p.fullName.split(' ').map((n) => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-ink truncate">{p.fullName}</div>
        <div className="text-[11px] text-muted truncate">
          {p.callsign ? `#${p.callsign}` : ''}{p.callsign && (p.rank || meta) ? ' · ' : ''}{p.rank || ''}
          {meta ? `${p.rank ? ' · ' : ''}${meta}` : ''}
        </div>
      </div>
      {selected && <span className="text-[10px] font-semibold text-accent uppercase tracking-micro shrink-0">Selected</span>}
    </button>
  )
}
