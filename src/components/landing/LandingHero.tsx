import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, Landmark } from 'lucide-react'
import { Link } from 'react-router-dom'
import DiscordAuthButton from '../DiscordAuthButton'
import { LANDING_DISCORD_RETURN } from '../../lib/discord'

gsap.registerPlugin(ScrollTrigger)

export interface HeroCtaState {
  applicantOpen: boolean
  applicantLabel: string
  isPersonnel: boolean
  signedIn: boolean // Discord session but not personnel
  blocked: boolean // signed-in applicant who can't submit (application on file / restricted)
}

/**
 * Full-viewport cinematic hero · editorial asymmetric composition.
 * Entrance is CSS-class driven (`ready` flips .hp/.hp-mask to .in) so the
 * sequence survives GSAP failure; scroll transformation is GSAP scrubbed.
 */
export default function LandingHero({ ready, motion, cta }: {
  ready: boolean
  motion: boolean
  cta: HeroCtaState
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const cls = (base: string) => `hp ${ready ? 'in' : ''} ${base}`

  // scroll-linked transformation · hero visual pushes in while the editorial
  // block lifts away, tied to real scroll progress (no pinned sections)
  useEffect(() => {
    const section = sectionRef.current
    if (!section || !motion || !ready) return
    const ctx = gsap.context(() => {
      const st = {
        trigger: section,
        start: 'top top',
        end: 'bottom top',
        scrub: 0.6,
      }
      gsap.timeline({ scrollTrigger: st })
        .fromTo('.lp-hero-img',
          { scale: 1.04, yPercent: 0 },
          { scale: 1.16, yPercent: -6, ease: 'none' }, 0)
        .fromTo('.lp-hero-content',
          { y: 0, opacity: 1 },
          { y: -110, opacity: 0, ease: 'none' }, 0)
        .fromTo('.lp-hero-ghost',
          { yPercent: 0 },
          { yPercent: -18, ease: 'none' }, 0)
    }, section)
    return () => ctx.revert()
  }, [motion, ready])

  const primaryBtn = 'inline-flex items-center gap-2 bg-[#ece8df] text-[#0a0c11] font-semibold text-[13.5px] px-6 py-3 rounded-sm hover:bg-white transition-colors'
  const secondaryBtn = 'inline-flex items-center gap-2 border border-white/20 text-[#ece8df] font-medium text-[13.5px] px-6 py-3 rounded-sm hover:bg-white/5 hover:border-white/35 transition-colors'

  return (
    <section ref={sectionRef} className="lp relative h-[100svh] min-h-[560px] overflow-hidden">
      {/* cinematic backdrop */}
      <div className="absolute inset-0">
        <img src="/login-bg.webp" alt="" className="lp-hero-img w-full h-full object-cover will-change-transform" />
        <div className="absolute inset-0 bg-[#080a0f]/72" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080a0f]/85 via-[#080a0f]/35 to-[#080a0f]/60" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080a0f] via-transparent to-[#080a0f]/40" />
      </div>

      {/* ghost emblem · right side, recedes on scroll */}
      <div className="lp-hero-ghost absolute right-[-6%] top-1/2 -translate-y-1/2 text-[#ece8df]/[0.045] pointer-events-none hidden lg:block">
        <Landmark size={560} strokeWidth={0.75} />
      </div>

      {/* editorial composition */}
      <div className="lp-hero-content relative h-full max-w-[1400px] mx-auto px-5 sm:px-10 flex flex-col justify-end pb-28 sm:pb-32">
        <div className="max-w-4xl">
          <div className={cls('mb-6 sm:mb-8')} style={{ transitionDelay: ready ? '0.05s' : '0s' }}>
            <span className="font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.32em] text-[#a3adbb]">
              San Andreas State Police — 17th Street RP
            </span>
          </div>

          <h1 className="font-display font-extrabold text-[#ece8df] leading-[0.94] tracking-[-0.02em] text-[clamp(44px,11vw,136px)]">
            <span className={`hp-mask ${ready ? 'in' : ''}`}><span style={{ transitionDelay: ready ? '0.15s' : '0s' }}>Service.</span></span>
            <span className={`hp-mask ${ready ? 'in' : ''}`}><span style={{ transitionDelay: ready ? '0.26s' : '0s' }}>Integrity.</span></span>
            <span className={`hp-mask ${ready ? 'in' : ''}`}><span className="text-[#8fb0d4]" style={{ transitionDelay: ready ? '0.37s' : '0s' }}>Commitment.</span></span>
          </h1>

          <div className={cls('mt-7 sm:mt-9 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-8')} style={{ transitionDelay: ready ? '0.55s' : '0s' }}>
            <p className="max-w-md text-[15px] sm:text-[16px] leading-relaxed text-[#a3adbb]">
              Protecting the streets and serving the people of San Andreas —
              through professionalism, accountability, and public service.
            </p>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {cta.applicantOpen ? (
                <>
                  <Link to="/recruitment" className={primaryBtn}>
                    Track application — {cta.applicantLabel} <ArrowRight size={15} />
                  </Link>
                  <Link to="/apply" className={secondaryBtn}>Application details</Link>
                </>
              ) : cta.isPersonnel ? (
                <>
                  <Link to="/app" className={primaryBtn}>
                    Staff dashboard <ArrowRight size={15} />
                  </Link>
                  <a href="#about" className={secondaryBtn}>About the department</a>
                </>
              ) : cta.signedIn ? (
                cta.blocked ? (
                  <Link to="/recruitment" className={primaryBtn}>
                    View application <ArrowRight size={15} />
                  </Link>
                ) : (
                  <>
                    <Link to="/apply" className={primaryBtn}>
                      Apply for Interview <ArrowRight size={15} />
                    </Link>
                    <Link to="/recruitment" className={secondaryBtn}>Track application</Link>
                  </>
                )
              ) : (
                <>
                  <Link to="/apply" className={primaryBtn}>
                    Apply to Join <ArrowRight size={15} />
                  </Link>
                  <DiscordAuthButton returnTo={LANDING_DISCORD_RETURN} label="Applicant Login" className="[&>button]:!rounded-sm [&>button]:!px-6 [&>button]:!py-3 [&>button]:!text-[13.5px] [&>button]:!font-medium" />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* bottom meta bar · fades in last, recedes with the hero on scroll */}
      <div className={`lp-hero-meta absolute inset-x-0 bottom-0 hp ${ready ? 'in' : ''}`} style={{ transitionDelay: ready ? '0.8s' : '0s' }}>
        <div className="max-w-[1400px] mx-auto px-5 sm:px-10 pb-7 flex items-end justify-between">
          <div className="flex items-center gap-4">
            <div className="lp-scroll-line" />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.3em] text-[#66707e]">Scroll</span>
          </div>
          <div className="hidden sm:flex items-center gap-6 font-mono text-[9.5px] uppercase tracking-[0.24em] text-[#66707e]">
            <span>Official Department Portal</span>
            <span className="w-8 h-px bg-white/15" />
            <span>Est. 17th Street RP</span>
          </div>
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>
    </section>
  )
}
