import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, Search } from 'lucide-react'
import './glide-select.css'

const SIZES = {
  sm: { chip: 28, row: 26, font: 12 },
  md: { chip: 32, row: 30, font: 13 },
  lg: { chip: 44, row: 40, font: 14 },
} as const

const PAD = 4
const GAP = 1
const MENU_GAP = 6

export interface GlideOption {
  value: string
  label: ReactNode
  tag?: string
  disabled?: boolean
}

const norm = (o: GlideOption | string): GlideOption =>
  typeof o === 'string' ? { value: o, label: o } : o
const textOf = (it: GlideOption) => (typeof it.label === 'string' ? it.label : it.value)
const typeaheadIndex = (items: GlideOption[], from: number, ch: string) => {
  const c = ch.toLowerCase()
  const n = items.length
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n
    if (textOf(items[i]).toLowerCase().startsWith(c)) return i
  }
  return from
}

export interface GlideSelectProps {
  options?: Array<GlideOption | string>
  value?: string
  defaultValue?: string
  onChange?: (value: string, option: GlideOption) => void
  placeholder?: string
  showTags?: boolean
  accentColor?: string
  surfaceColor?: string
  highlightColor?: string
  textColor?: string
  size?: keyof typeof SIZES
  radius?: number
  menuWidth?: number
  placement?: 'top' | 'bottom'
  align?: 'left' | 'right'
  popDuration?: number
  glideDuration?: number
  rememberPosition?: boolean
  disabled?: boolean
  ariaLabel?: string
  /** Adds a filter input inside the menu. */
  searchable?: boolean
  /** With searchable: Enter commits the raw query when nothing matches. */
  allowCustom?: boolean
  className?: string
}

export default function GlideSelect({
  options = ['One', 'Two', 'Three'],
  value,
  defaultValue,
  onChange,
  placeholder = 'Select…',
  showTags = true,
  accentColor = '#f5f5f5',
  surfaceColor = '#27272a',
  highlightColor = '#3f3f46',
  textColor = '#f5f5f5',
  size = 'md',
  radius = 10,
  menuWidth = 176,
  placement = 'bottom',
  align = 'left',
  popDuration = 180,
  glideDuration = 220,
  rememberPosition = true,
  disabled = false,
  ariaLabel = 'Select',
  searchable = false,
  allowCustom = false,
  className = '',
}: GlideSelectProps) {
  const items = options.map(norm)
  const [inner, setInner] = useState(defaultValue ?? '')
  const current = value ?? inner
  const selected = items.findIndex((it) => it.value === current)
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed')
  const [active, setActive] = useState<number | null>(null)
  const [side, setSide] = useState(placement)
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const instant = useRef(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const scrub = useRef<{ id: number; top: number } | null>(null)
  const id = useId()
  const S = SIZES[size] ?? SIZES.md
  const step = S.row + GAP
  const popOut = Math.round((popDuration * 2) / 3)

  const q = query.trim().toLowerCase()
  const view = searchable && q
    ? items.filter((it) => `${textOf(it)} ${it.tag || ''}`.toLowerCase().includes(q))
    : items

  const place = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    const r = root.getBoundingClientRect()
    const mw = Math.max(menuWidth, r.width)
    const mh = menuRef.current?.offsetHeight ?? 0
    const fitsBottom = r.bottom + mh + MENU_GAP <= window.innerHeight
    const fitsTop = r.top - mh - MENU_GAP >= 0
    const s =
      placement === 'bottom'
        ? fitsBottom || !fitsTop ? 'bottom' : 'top'
        : fitsTop || !fitsBottom ? 'top' : 'bottom'
    setSide(s)
    const rawLeft = align === 'right' ? r.right - mw : r.left
    setPos({
      top: s === 'bottom' ? r.bottom + MENU_GAP : r.top - mh - MENU_GAP,
      left: Math.max(8, Math.min(rawLeft, window.innerWidth - mw - 8)),
      width: mw,
    })
  }, [placement, align, menuWidth])

  useLayoutEffect(() => {
    if (phase !== 'open') return
    const el = menuRef.current
    const root = rootRef.current
    if (!el || !root) return
    place()
    el.style.transitionDuration = instant.current ? '0ms' : ''
    el.dataset.state = 'closed'
    void el.offsetHeight
    el.dataset.state = 'open'
    const p = pillRef.current
    if (p) {
      const si = Math.max(0, view.findIndex((it) => it.value === current))
      p.style.transition = 'none'
      p.style.transform = `translateY(${si * step}px)`
      p.style.opacity = '0'
      void p.offsetHeight
      p.style.transition = ''
    }
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  useLayoutEffect(() => {
    const p = pillRef.current
    if (!p || phase !== 'open') return
    if (active === null) {
      p.style.opacity = '0'
      return
    }
    const jump = instant.current || p.style.opacity !== '1'
    p.style.transitionDuration = jump ? '0ms, 150ms' : ''
    p.style.transform = `translateY(${active * step}px)`
    p.style.opacity = '1'
    instant.current = false
  }, [active, phase, step])

  const open = (viaKey?: boolean) => {
    if (disabled) return
    clearTimeout(closeTimer.current)
    instant.current = true
    setQuery('')
    const si = view.findIndex((it) => it.value === current)
    setActive(si >= 0 ? si : viaKey ? 0 : null)
    setPhase('open')
  }
  const close = (mode: 'instant' | 'pop' = 'instant') => {
    setActive(null)
    clearTimeout(closeTimer.current)
    const el = menuRef.current
    if (mode === 'instant' || !el) {
      setPhase('closed')
      return
    }
    el.style.transitionDuration = ''
    el.dataset.state = 'closed'
    setPhase('closing')
    closeTimer.current = setTimeout(() => setPhase('closed'), popOut + 20)
  }
  const commitCustom = () => {
    const v = query.trim()
    if (v && allowCustom) {
      onChange?.(v, { value: v, label: v })
      if (value === undefined) setInner(v)
      close('instant')
      triggerRef.current?.focus({ preventScroll: true })
    }
  }
  const pick = (i: number, viaKey?: boolean) => {
    const it = view[i]
    if (!it || it.disabled) {
      if (allowCustom && q) commitCustom()
      else close('instant')
      return
    }
    if (it.value !== current) {
      if (value === undefined) setInner(it.value)
      onChange?.(it.value, it)
      if (!viaKey && rootRef.current) rootRef.current.dataset.swap = ''
    }
    close('instant')
    triggerRef.current?.focus({ preventScroll: true })
  }

  const onTriggerKey = (e: ReactKeyboardEvent) => {
    const k = e.key
    const n = view.length
    const cur = active ?? Math.max(0, view.findIndex((it) => it.value === current))
    if (phase !== 'open') {
      if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault()
        open(true)
      }
      return
    }
    const go = (i: number) => {
      e.preventDefault()
      instant.current = true
      setActive(Math.min(n - 1, Math.max(0, i)))
    }
    if (k === 'ArrowDown' || k === 'ArrowUp') go(active === null ? cur : cur + (k === 'ArrowDown' ? 1 : -1))
    else if (k === 'Home' || k === 'End') go(k === 'Home' ? 0 : n - 1)
    else if (k === 'Enter' || k === ' ') {
      e.preventDefault()
      if (allowCustom && q && !view.some((it) => textOf(it).toLowerCase() === q)) commitCustom()
      else pick(cur, true)
    } else if (k === 'Escape' || k === 'Tab') {
      if (k === 'Escape') e.preventDefault()
      close('instant')
    } else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) go(typeaheadIndex(view, cur, k))
  }

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (allowCustom && q && !view.some((it) => textOf(it).toLowerCase() === q)) commitCustom()
      else pick(active ?? view.findIndex((it) => it.value === current), true)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close('instant')
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = view.length
      const cur = active ?? 0
      instant.current = true
      setActive(Math.min(n - 1, Math.max(0, cur + (e.key === 'ArrowDown' ? 1 : -1))))
    }
  }

  useEffect(() => {
    if (phase === 'closed') return undefined
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return
      close('pop')
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])
  useEffect(() => {
    if (phase === 'closed') return undefined
    const update = () => place()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [phase, place])
  useEffect(() => {
    if (disabled && phase !== 'closed') close('instant')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled])
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const rowAt = (y: number) => {
    const s = scrub.current
    if (!s) return null
    const i = Math.floor((y - s.top - PAD) / step)
    return i >= 0 && i < view.length ? i : null
  }
  const onListDown = (e: ReactPointerEvent) => {
    if (scrub.current || e.pointerType === 'touch') return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch { /* noop */ }
    scrub.current = { id: e.pointerId, top: e.currentTarget.getBoundingClientRect().top }
    instant.current = true
    setActive(rowAt(e.clientY))
  }
  const onListMove = (e: ReactPointerEvent) => {
    if (!scrub.current || scrub.current.id !== e.pointerId) return
    const i = rowAt(e.clientY)
    if (i !== active) setActive(i)
  }
  const onListUp = (e: ReactPointerEvent) => {
    if (!scrub.current || scrub.current.id !== e.pointerId) return
    const i = e.type === 'pointerup' ? rowAt(e.clientY) : null
    scrub.current = null
    if (i !== null) pick(i, false)
    else if (!rememberPosition) setActive(null)
  }
  const onListOver = (e: ReactPointerEvent) => {
    if (e.pointerType === 'touch' || scrub.current) return
    const row = (e.target as HTMLElement).closest('[data-index]')
    if (!row) return
    const i = Number((row as HTMLElement).dataset.index)
    if (i !== active) setActive(i)
  }

  const origin = `${side === 'bottom' ? 'top' : 'bottom'} ${align}`
  const selectedLabel = selected >= 0 ? items[selected].label : null
  const themeVars = {
    '--gs-accent': accentColor,
    '--gs-surface': surfaceColor,
    '--gs-highlight': highlightColor,
    '--gs-text': textColor,
    '--gs-radius': `${radius}px`,
    '--gs-inner-radius': `${Math.max(3, radius - 4)}px`,
    '--gs-chip': `${S.chip}px`,
    '--gs-row': `${S.row}px`,
    '--gs-font': `${S.font}px`,
    '--gs-menu-w': `${menuWidth}px`,
    '--gs-pop': `${popDuration}ms`,
    '--gs-pop-out': `${popOut}ms`,
    '--gs-glide': `${glideDuration}ms`,
    '--gs-origin': origin,
  } as React.CSSProperties

  return (
    <div
      ref={rootRef}
      className={`glide-select${className ? ` ${className}` : ''}`}
      data-size={size}
      data-disabled={disabled ? '' : undefined}
      style={themeVars}
      onAnimationEnd={(e) => {
        if (e.animationName === 'gs-swap' && rootRef.current) delete rootRef.current.dataset.swap
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={phase === 'open'}
        aria-controls={`${id}-list`}
        aria-activedescendant={active !== null ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className="glide-select__trigger"
        onPointerDown={(e) => {
          if (e.button !== 0 || disabled) return
          e.currentTarget.focus({ preventScroll: true })
          if (phase === 'open') close('pop')
          else open(false)
        }}
        onKeyDown={onTriggerKey}
      >
        <span className="glide-select__label" key={String(current)} data-empty={selected < 0 ? '' : undefined}>
          {selectedLabel ?? placeholder}
        </span>
        <span className="glide-select__chevron" aria-hidden="true">
          <ChevronDown size={12} strokeWidth={2.5} />
        </span>
      </button>
      {phase !== 'closed'
        ? createPortal(
            <div
              ref={menuRef}
              className="glide-select__menu"
              data-state="open"
              data-side={side}
              data-align={align}
              data-lenis-prevent
              style={
                {
                  ...themeVars,
                  '--gs-menu-w': `${pos?.width ?? menuWidth}px`,
                  top: pos?.top ?? -9999,
                  left: pos?.left ?? -9999,
                } as React.CSSProperties
              }
            >
          {searchable && (
            <div className="glide-select__searchwrap">
              <Search size={12} className="glide-select__searchicon" />
              <input
                ref={searchRef}
                className="glide-select__search"
                placeholder="Filter…"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(null) }}
                onKeyDown={onSearchKey}
                onPointerDown={(e) => e.stopPropagation()}
              />
            </div>
          )}
          <div
            id={`${id}-list`}
            role="listbox"
            aria-label={ariaLabel}
            className="glide-select__list"
            data-live={active !== null ? '' : undefined}
            onPointerOver={onListOver}
            onPointerLeave={() => {
              if (!scrub.current && !rememberPosition) setActive(null)
            }}
            onPointerDown={onListDown}
            onPointerMove={onListMove}
            onPointerUp={onListUp}
            onPointerCancel={onListUp}
            onLostPointerCapture={onListUp}
          >
            <span ref={pillRef} className="glide-select__pill" aria-hidden="true" />
            {view.map((it, i) => (
              <div
                key={it.value}
                id={`${id}-${i}`}
                role="option"
                aria-selected={it.value === current}
                aria-disabled={it.disabled || undefined}
                data-index={i}
                data-disabled={it.disabled ? '' : undefined}
                className="glide-select__option"
              >
                <span className="glide-select__name">{it.label}</span>
                {showTags && it.tag ? <span className="glide-select__tag">{it.tag}</span> : null}
                <span className="glide-select__check" data-on={it.value === current ? '' : undefined} aria-hidden="true">
                  <Check size={13} strokeWidth={2.5} />
                </span>
              </div>
            ))}
            {view.length === 0 && (
              <div className="glide-select__empty">
                {allowCustom && q ? `Press Enter to use “${query.trim()}”` : 'No matches'}
              </div>
            )}
          </div>
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
