import type { Personnel } from '../types'
import { UserRound } from 'lucide-react'

// Register-style selectable row for cadet pickers · mirrors the Personnel
// Files register: avatar disc, name, mono badge line. Used by FTO pages.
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
      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
        selected ? 'bg-accentSoft/60' : 'hover:bg-ivory/40'
      }`}
    >
      <div className="w-8 h-8 rounded-full bg-ivory border border-lineSoft flex items-center justify-center shrink-0">
        <UserRound size={14} className="text-muted" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-medium text-ink text-[13px] truncate">{p.fullName}</div>
        <div className="text-[11px] font-mono text-muted truncate">
          #{p.callsign || '·'} · {p.kind}{meta ? ` · ${meta}` : ''}
        </div>
      </div>
      {selected && <span className="text-[10px] font-semibold text-accent uppercase tracking-micro shrink-0">Selected</span>}
    </button>
  )
}
