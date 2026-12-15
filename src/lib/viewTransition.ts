import { flushSync } from 'react-dom'

/**
 * Run a state update inside the browser View Transitions API when supported,
 * producing a smooth crossfade/scale between pages. Falls back to a plain
 * synchronous update everywhere else (Safari, Firefox, reduced-motion).
 */
export function withViewTransition(fn: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => void }
  if (typeof d.startViewTransition === 'function') {
    d.startViewTransition(() => flushSync(fn))
  } else {
    fn()
  }
}
