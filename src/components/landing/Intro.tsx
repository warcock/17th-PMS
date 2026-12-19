import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { Landmark } from 'lucide-react'

/**
 * Opening brand reveal · plays once per browser session.
 *
 * Choreography (GSAP timelines, ~1.8s desktop / ~1.1s mobile):
 *   1. emblem + SASP wordmark assemble on near-black (masked letter reveals)
 *   2. institutional sub-line settles
 *   3. the whole lockup travels up and shrinks toward the nav mark while the
 *      dark curtain collapses upward — one continuous vector, no fade-cut
 *   4. hero entrance is triggered via `onReveal` so typography rises as the
 *      curtain lifts; `onDone` unmounts the overlay at the end
 *
 * The reveal phase waits on `assetReady` (hero image decoded or capped
 * timeout) so visitors never see an unpainted hero. Failsafe + click-to-skip
 * guarantee the overlay can never trap anyone.
 */
export default function Intro({ onDone, onReveal, assetReady, compact = false }: {
  onDone: () => void
  onReveal: () => void
  assetReady: Promise<void>
  compact?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(false)
  const revealedRef = useRef(false)

  const finish = () => {
    if (doneRef.current) return
    doneRef.current = true
    if (!revealedRef.current) {
      revealedRef.current = true
      onReveal()
    }
    onDone()
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    // hard failsafe · never hold the visitor longer than ~7s
    const failsafe = window.setTimeout(finish, 7000)

    const ctx = gsap.context(() => {
      const k = compact ? 0.55 : 1 // mobile plays a shortened cut
      const revealAt = 1.02 * k

      // ── assembly · emblem, letters, sub-line ──
      const assembly = gsap.timeline({ defaults: { ease: 'power3.out' } })
      assembly
        .fromTo('.in-mark',
          { opacity: 0, scale: 0.86 },
          { opacity: 1, scale: 1, duration: 0.7 * k, ease: 'power4.out' }, 0)
        .fromTo('.in-mark-ring',
          { opacity: 0, scale: 0.75 },
          { opacity: 1, scale: 1, duration: 0.9 * k, ease: 'power2.out' }, 0.04)
        .fromTo('.in-ch > span',
          { yPercent: 118 },
          { yPercent: 0, duration: 0.72 * k, stagger: 0.05 * k, ease: 'power4.out' }, 0.14)
        .fromTo('.in-sub',
          { opacity: 0, letterSpacing: '0.55em' },
          { opacity: 1, letterSpacing: '0.32em', duration: 0.6 * k, ease: 'power2.out' }, 0.58 * k)

      // ── reveal · lockup docks upward into the nav position while the
      //    curtain collapses — started only once the hero asset is ready ──
      const reveal = gsap.timeline({
        paused: true,
        defaults: { ease: 'power3.inOut' },
        onComplete: finish,
      })
      reveal
        .call(() => {
          if (!revealedRef.current) {
            revealedRef.current = true
            onReveal()
          }
        }, [], 0.1)
        // logo travels up and shrinks toward where the nav mark sits
        .to('.in-lockup',
          {
            x: () => -window.innerWidth * 0.34,
            y: () => -window.innerHeight * 0.44,
            scale: 0.3,
            opacity: 0,
            duration: 0.72 * k,
          }, 0)
        // curtain collapses toward the top · hero expands into view
        .to('.in-bg',
          { scaleY: 0, transformOrigin: '50% 0%', duration: 0.72 * k, ease: 'power3.inOut' }, 0.04)
        .to('.in-bg',
          { opacity: 0, duration: 0.2 * k, ease: 'power1.out' }, 0.62 * k)

      // start the reveal at `revealAt`, or later if the hero asset is still
      // loading — whichever finishes last wins (asset wait is capped upstream)
      let assetOk = false
      let started = false
      const maybeStart = () => {
        if (started || !assetOk) return
        started = true
        reveal.play(0)
      }
      void assetReady.then(() => { assetOk = true; maybeStart() })
      gsap.delayedCall(revealAt, maybeStart)
    }, root)

    return () => {
      window.clearTimeout(failsafe)
      ctx.revert()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[80] select-none"
      onClick={finish}
      role="presentation"
      aria-hidden="true"
    >
      {/* curtain · the only opaque layer; collapses upward to reveal the hero */}
      <div
        className="in-bg absolute inset-0 will-change-transform"
        style={{
          background:
            'radial-gradient(120% 90% at 50% 0%, rgba(143,176,212,0.10) 0%, rgba(8,10,15,0) 55%),' +
            'radial-gradient(140% 120% at 50% 110%, rgba(0,0,0,0.55) 0%, rgba(8,10,15,0) 60%),' +
            'var(--lp-bg)',
        }}
      />

      {/* centered lockup · emblem + wordmark + institutional sub-line */}
      <div className="in-lockup absolute inset-0 flex flex-col items-center justify-center px-6 will-change-transform">
        <div className="relative mb-7">
          <div className="in-mark-ring absolute -inset-5 rounded-full border border-[rgba(148,163,184,0.25)]" />
          <div className="in-mark w-16 h-16 sm:w-20 sm:h-20 rounded-full border border-[rgba(236,232,223,0.22)] bg-[rgba(236,232,223,0.04)] flex items-center justify-center text-[#ece8df]">
            <Landmark size={30} strokeWidth={1.5} />
          </div>
        </div>

        <div className="in-word text-[15vw] sm:text-[92px] leading-[0.95] text-[#ece8df] text-center">
          {'SASP'.split('').map((ch, i) => (
            <span key={i} className="in-ch"><span>{ch}</span></span>
          ))}
        </div>

        <div className="in-sub mt-6 font-mono text-[10px] sm:text-[11px] uppercase text-[#a3adbb]">
          San Andreas State Police
        </div>
      </div>
    </div>
  )
}
