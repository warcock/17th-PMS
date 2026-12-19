import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Search, Inbox, ChevronDown } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { PersonnelStatus, ParStatus, Severity, DisciplineStatus } from '../types'
import GlideSelectMenu from './GlideSelect'

// ─── Scroll lock · freeze the page behind overlays ───────────────────────────
// Drawer/Modal content scrolls internally; the page behind must not move.
// Lenis (window smooth scroll) is stopped via the instance exposed in App.tsx;
// body overflow covers native scroll when Lenis is absent (reduced motion).

let scrollLocks = 0

function pageScroller() {
  return (window as unknown as { __lenis?: { stop: () => void; start: () => void } }).__lenis
}

function lockPageScroll() {
  if (scrollLocks++ > 0) return
  pageScroller()?.stop()
  const sbw = window.innerWidth - document.documentElement.clientWidth
  document.body.style.overflow = 'hidden'
  if (sbw) document.body.style.paddingRight = `${sbw}px`
}

function unlockPageScroll() {
  if (scrollLocks <= 0) return
  if (--scrollLocks > 0) return
  pageScroller()?.start()
  document.body.style.overflow = ''
  document.body.style.paddingRight = ''
}

function useScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return
    lockPageScroll()
    return unlockPageScroll
  }, [open])
}

// ─── Page header ─────────────────────────────────────────────────────────────

export function PageHeader({
  eyebrow,
  title,
  sub,
  actions,
  titleClassName,
}: {
  eyebrow?: string
  title: string
  sub?: string
  actions?: React.ReactNode
  titleClassName?: string
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-4 border-b border-line">
      <div>
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className={`font-display text-[24px] font-bold tracking-[-0.02em] text-ink leading-none ${titleClassName || ''}`}>{title}</h1>
        {sub && <p className="text-[13px] text-muted mt-2 max-w-xl">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

// ─── Status chips ────────────────────────────────────────────────────────────

const statusStyles: Record<string, string> = {
  Active: 'bg-sageSoft text-sage',
  LOA: 'bg-amberSoft text-amber',
  Suspended: 'bg-brickSoft text-brick',
  Inactive: 'bg-sand text-muted',
  Cadet: 'bg-accentSoft text-accent',
  Resigned: 'bg-sand text-muted',
  Terminated: 'bg-brickSoft text-brick',
  Transferred: 'bg-navyDeep text-cream',
  Unknown: 'bg-sand text-muted',
  // PAR
  draft: 'bg-sand text-muted',
  submitted: 'bg-accentSoft text-accent',
  under_review: 'bg-amberSoft text-amber',
  info_requested: 'bg-amberSoft text-amber',
  approved: 'bg-sageSoft text-sage',
  rejected: 'bg-brickSoft text-brick',
  withdrawn: 'bg-sand text-muted',
  completed: 'bg-navyDeep text-cream',
  // discipline
  Appealed: 'bg-amberSoft text-amber',
  Overturned: 'bg-sageSoft text-sage',
  Expired: 'bg-sand text-muted',
  Resolved: 'bg-sageSoft text-sage',
  Minor: 'bg-sageSoft text-sage',
  Moderate: 'bg-amberSoft text-amber',
  Major: 'bg-brickSoft text-brick',
  Critical: 'bg-brickSoft text-brick border-brick/30',
  Vacant: 'bg-sand text-muted',
  // applications (labels, as rendered by APPLICATION_STATUS_LABELS)
  'Pending Review': 'bg-amberSoft text-amber',
  'Accepted': 'bg-accentSoft text-accent',
  'Interviewee': 'bg-navyDeep text-cream',
  'Trainee': 'bg-sageSoft text-sage',
  'Denied': 'bg-sand text-muted',
  'Blacklisted': 'bg-brickSoft text-brick',
  'Active Restriction': 'bg-brickSoft text-brick',
  'Eligible to Reapply': 'bg-sageSoft text-sage',
  // applicant-facing application labels
  'Submitted': 'bg-accentSoft text-accent',
  'Under Review': 'bg-amberSoft text-amber',
  'Awaiting Interview': 'bg-navyDeep text-cream',
  'Interview Scheduled': 'bg-navyDeep text-cream',
  'Interview Completed': 'bg-sageSoft text-sage',
  'Withdrawn': 'bg-sand text-muted',
  'Permanent Restriction': 'bg-brickSoft text-brick',
}

const statusDot: Record<string, string> = {
  Active: 'bg-sage',
  LOA: 'bg-amber',
  Suspended: 'bg-brick',
  Inactive: 'bg-muted',
  Cadet: 'bg-accent',
  Resigned: 'bg-muted',
  Terminated: 'bg-brick',
  Transferred: 'bg-navyDeep',
  Unknown: 'bg-muted',
  submitted: 'bg-accent',
  under_review: 'bg-amber',
  info_requested: 'bg-amber',
  approved: 'bg-sage',
  rejected: 'bg-brick',
  withdrawn: 'bg-muted',
  completed: 'bg-navyDeep',
  draft: 'bg-muted',
  'Pending Review': 'bg-amber',
  'Accepted': 'bg-accent',
  'Interviewee': 'bg-navyDeep',
  'Trainee': 'bg-sage',
  'Denied': 'bg-muted',
  'Blacklisted': 'bg-brick',
  'Active Restriction': 'bg-brick',
  'Eligible to Reapply': 'bg-sage',
  'Submitted': 'bg-accent',
  'Under Review': 'bg-amber',
  'Awaiting Interview': 'bg-navyDeep',
  'Interview Scheduled': 'bg-navyDeep',
  'Interview Completed': 'bg-sage',
  'Withdrawn': 'bg-muted',
  'Permanent Restriction': 'bg-brick',
}

export function StatusChip({ status, dot = false }: { status: string; dot?: boolean }) {
  const cls = statusStyles[status] || 'bg-sand text-muted'
  return (
    <span className={`chip border ${cls}`}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${statusDot[status] || 'bg-muted'}`} />}
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export type { PersonnelStatus, ParStatus, Severity, DisciplineStatus }

// ─── Form fields ─────────────────────────────────────────────────────────────

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <div className="text-[11px] text-muted mt-1">{hint}</div>}
    </div>
  )
}

// ─── Modal ───────────────────────────────────────────────────────────────────

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  wide?: boolean
}) {
  useScrollLock(open)
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    if (open) window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])

  // Portal to <body>: ancestors with CSS transforms (e.g. the dossier GSAP
  // panel) become containing blocks for position:fixed, which would trap the
  // modal inside the tab content instead of covering the page.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-navyDeep/50" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.99 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            data-lenis-prevent
            className={`relative w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-surface rounded-md shadow-dossier border border-line max-h-[88vh] flex flex-col`}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
              <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
              <button onClick={onClose} className="p-1 text-muted hover:text-ink rounded transition-colors">
                <X size={16} />
              </button>
            </div>
            <div data-lenis-prevent className="overflow-y-auto px-5 py-4">
              {children}
              <ScrollFade />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, message, confirmLabel = 'Delete', busy = false,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-[13px] text-inkSoft leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2 mt-5">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  )
}

// ─── Drawer ──────────────────────────────────────────────────────────────────

export function Drawer({
  open,
  onClose,
  title,
  wide = false,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  wide?: boolean
  children: React.ReactNode
}) {
  useScrollLock(open)
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-navyDeep/50" onClick={onClose} />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            data-lenis-prevent
            className={`absolute right-0 top-0 h-full w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-surface shadow-dossier flex flex-col`}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
              <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
              <button onClick={onClose} className="p-1 text-muted hover:text-ink rounded transition-colors">
                <X size={16} />
              </button>
            </div>
            <div data-lenis-prevent className="flex-1 overflow-y-auto px-5 py-4">
              {children}
              <ScrollFade />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ─── Scroll fade · bottom-edge tease while more content sits below ───────────
// Drop as the last child inside a vertically scrollable container. It finds
// the nearest scrollable ancestor, stays pinned to the bottom edge while
// content remains hidden below, and disappears at the end of the scroll.

export function ScrollFade({ from = 'from-surface' }: { from?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // nearest ancestor that is actually a vertical scroll container —
    // walking past non-scrollable wrappers matters: a fitting drawer body
    // would otherwise match the page scroller and tease forever
    let sc: HTMLElement | null = el.parentElement
    while (sc) {
      const oy = getComputedStyle(sc).overflowY
      if (oy === 'auto' || oy === 'scroll') break
      sc = sc.parentElement
    }
    if (!sc) return
    const scrollEl = sc
    const update = () => setShow(scrollEl.scrollTop + scrollEl.clientHeight < scrollEl.scrollHeight - 8)
    update()
    scrollEl.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(scrollEl)
    const mo = new MutationObserver(update)
    mo.observe(scrollEl, { childList: true, subtree: true, characterData: true })
    return () => {
      scrollEl.removeEventListener('scroll', update)
      ro.disconnect()
      mo.disconnect()
    }
  }, [])

  if (!show) return <div ref={ref} className="h-0" aria-hidden />
  return (
    <div ref={ref} className="sticky bottom-0 z-30 h-0 pointer-events-none" aria-hidden>
      <div className={`absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t ${from} to-transparent`}>
        <div className="absolute inset-x-0 -top-4 flex justify-center">
          <ChevronDown size={14} className="text-muted animate-bounce" />
        </div>
      </div>
    </div>
  )
}

// ─── Empty state ─────────────────────────────────────────────────────────────

export function EmptyState({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-10 h-10 rounded-sm bg-ivory border border-line flex items-center justify-center mb-3">
        <Inbox size={18} className="text-muted" />
      </div>
      <div className="text-[14px] font-semibold text-ink">{title}</div>
      {sub && <div className="text-[13px] text-muted mt-1 max-w-sm">{sub}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// ─── Search input ────────────────────────────────────────────────────────────

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className = '',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input pl-9"
      />
    </div>
  )
}

// ─── Combo select · type to filter + dropdown picker ─────────────────────────

export interface ComboOption {
  value: string
  label: string
  hint?: string
  disabled?: boolean
}

export function ComboSelect({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  className = '',
  allowCustom = false,
}: {
  options: ComboOption[]
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  /** When true, pressing Enter with no match commits the typed text as the value. */
  allowCustom?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null)
  const selected = options.find((o) => o.value === value)

  const q = query.trim().toLowerCase()
  const matches = q
    ? options.filter((o) => `${o.label} ${o.hint || ''}`.toLowerCase().includes(q)).slice(0, 8)
    : options.slice(0, 8)

  // portal the dropdown to <body> so scrollable parents (modals, drawers)
  // can't clip it; flip upward when there isn't room below
  useEffect(() => {
    if (!open) { setPos(null); return }
    const update = () => {
      const r = wrapRef.current?.getBoundingClientRect()
      if (!r) return
      const estH = Math.min(matches.length * 38 + 8, 230)
      const up = r.bottom + estH + 8 > window.innerHeight && r.top - estH - 8 > 0
      setPos(up
        ? { top: r.top - estH - 4, left: r.left, width: r.width, up: true }
        : { top: r.bottom + 4, left: r.left, width: r.width, up: false })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, matches.length])

  const choose = (v: string) => {
    onChange(v)
    setQuery('')
    setOpen(false)
  }

  const shown = open ? query : selected ? selected.label : value || ''

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <input
        className="input w-full"
        placeholder={placeholder}
        value={shown}
        onFocus={() => { setOpen(true); setQuery('') }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (matches.length === 1) choose(matches[0].value)
            else if (allowCustom && query.trim()) choose(query.trim())
          }
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {value && !open && (
        <button
          type="button"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink text-[14px] leading-none"
          onMouseDown={(e) => { e.preventDefault(); onChange('') }}
          aria-label="Clear"
        >
          ×
        </button>
      )}
      {open && pos && createPortal(
        <ul
          className="fixed z-[70] card !p-1 max-h-56 overflow-y-auto data-lenis-prevent overscroll-contain"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          {matches.length === 0 && (
            <li className="px-3 py-2 text-[12px] text-muted">
              {allowCustom && query.trim() ? `Press Enter to use “${query.trim()}”` : 'No matches'}
            </li>
          )}
          {matches.map((o) => (
            <li key={o.value} data-lenis-prevent>
              <button
                type="button"
                disabled={o.disabled}
                className={`w-full text-left px-3 py-2 rounded-md text-[13px] transition-colors ${o.disabled ? 'text-muted/50 cursor-not-allowed' : 'hover:bg-ivory/70 ' + (o.value === value ? 'text-accent font-medium' : 'text-ink')}`}
                onMouseDown={(e) => { e.preventDefault(); if (!o.disabled) choose(o.value) }}
              >
                {o.label}
                {o.hint && <span className="text-muted"> · {o.hint}</span>}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}

// ─── Custom select · dropdown list only, no textbox ──────────────────────────

export function Select({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  className = '',
}: {
  options: ComboOption[]
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null)
  const selected = options.find((o) => o.value === value)
  const shown = selected ? selected.label : value || ''

  useEffect(() => {
    if (!open) { setPos(null); return }
    const update = () => {
      const r = wrapRef.current?.getBoundingClientRect()
      if (!r) return
      const estH = Math.min(options.length * 38 + 8, 230)
      const up = r.bottom + estH + 8 > window.innerHeight && r.top - estH - 8 > 0
      setPos(up
        ? { top: r.top - estH - 4, left: r.left, width: r.width, up: true }
        : { top: r.bottom + 4, left: r.left, width: r.width, up: false })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, options.length])

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        type="button"
        className="input w-full flex items-center justify-between gap-2 text-left pr-8"
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      >
        <span className={`truncate ${shown ? 'text-ink' : 'text-muted'}`}>{shown || placeholder}</span>
        {!value && <span className="text-muted text-[10px]">▾</span>}
      </button>
      {value && (
        <button
          type="button"
          className="absolute right-7 top-1/2 -translate-y-1/2 text-muted hover:text-ink text-[14px] leading-none"
          onMouseDown={(e) => { e.preventDefault(); onChange('') }}
          aria-label="Clear"
        >
          ×
        </button>
      )}
      {open && pos && createPortal(
        <ul
          className="fixed z-[70] card !p-1 max-h-56 overflow-y-auto data-lenis-prevent overscroll-contain"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          {options.length === 0 && <li className="px-3 py-2 text-[12px] text-muted">No options</li>}
          {options.map((o) => (
            <li key={o.value} data-lenis-prevent>
              <button
                type="button"
                disabled={o.disabled}
                className={`w-full text-left px-3 py-2 rounded-md text-[13px] transition-colors ${o.disabled ? 'text-muted/50 cursor-not-allowed' : 'hover:bg-ivory/70 ' + (o.value === value ? 'text-accent font-medium' : 'text-ink')}`}
                onMouseDown={(e) => { e.preventDefault(); if (!o.disabled) { onChange(o.value); setOpen(false) } }}
              >
                {o.label}
                {o.hint && <span className="text-muted"> · {o.hint}</span>}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}

// ─── Section label ───────────────────────────────────────────────────────────

export function SectionLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <div className="eyebrow">{children}</div>
      {right}
    </div>
  )
}

// ─── Definition row ──────────────────────────────────────────────────────────

export function DefRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 border-b border-lineSoft/60 last:border-0">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="text-[13px] text-ink font-medium text-right">{value || '·'}</span>
    </div>
  )
}

// ─── GlideSelect · dropdown picker (React Bits port, app-themed) ─────────────
// `searchable` adds a filter box inside the menu; `allowCustom` lets Enter
// commit free text when nothing matches (used for rank entry).
export function GlideSelect({
  searchable,
  allowCustom,
  ...props
}: React.ComponentProps<typeof ComboSelect> & { searchable?: boolean }) {
  return (
    <GlideSelectMenu
      options={props.options.map((o) => ({ value: o.value, label: o.label, tag: o.hint, disabled: o.disabled }))}
      value={props.value}
      onChange={(v) => props.onChange(v)}
      placeholder={props.placeholder}
      searchable={!!searchable || !!allowCustom}
      allowCustom={!!allowCustom}
      accentColor="rgb(var(--c-accent))"
      surfaceColor="rgb(var(--c-surface))"
      highlightColor="rgb(var(--c-sand))"
      textColor="rgb(var(--c-ink))"
      size="md"
      radius={10}
      menuWidth={240}
      ariaLabel={props.placeholder || 'Select'}
      className={`glide-select--app ${props.className || ''}`}
    />
  )
}
