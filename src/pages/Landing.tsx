import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { fetchApplicantDashboard, applicantUpdateNotice, LANDING_DISCORD_RETURN } from '../lib/discord'
import type { ApplicantDashboardProfile } from '../types/recruitment'
import {
  Landmark, Menu, X, ArrowRight, ShieldCheck, ClipboardList, Mail, UserCheck,
  LayoutDashboard, LogIn,
} from 'lucide-react'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '../components/ui/accordion'
import { Modal } from '../components/ui'
import DiscordAuthButton from '../components/DiscordAuthButton'
import Intro from '../components/landing/Intro'
import LandingHero from '../components/landing/LandingHero'

// ─── Public recruitment copy · kept here so it can be edited without
// touching layout. Do not state official requirements that aren't confirmed.
const RECRUITMENT_INFO = {
  intro:
    'SASP recruits cadets throughout the year. If you are interested in serving San Andreas ' +
    'as a sworn member of the department, the first step is an interview application.',
  steps: [
    { title: 'Submit an application', body: 'Sign in with Discord, verify SASP server membership, then complete the interview application.' },
    { title: 'Recruitment review', body: 'The recruitment team reviews every submission and may reach out on Discord for additional information.' },
    { title: 'Interview', body: 'Selected applicants are invited to an interview with department leadership.' },
    { title: 'Decision & onboarding', body: 'Accepted applicants enter the trainee program and, upon completion, the cadet pipeline.' },
  ],
  eligibility: [
    'Be at least 18 years of age (out-of-character).',
    'Hold an active Discord account and be a member of the SASP Discord server.',
    'Be available for scheduled interviews and training commitments.',
    'Meet the department\u2019s conduct and professionalism standards.',
  ],
  faqs: [
    { q: 'How long does the application take?', a: 'Most applications take about five minutes to complete. You will receive your application reference immediately after submitting.' },
    { q: 'What happens after I apply?', a: 'The recruitment team reviews submissions and contacts promising candidates on Discord to schedule an interview.' },
    { q: 'Can I apply more than once?', a: 'Only one open application is allowed per Discord account. If your application is denied, you may reapply once the restriction period has passed.' },
    { q: 'Do I need prior law enforcement experience?', a: 'No. Prior experience is helpful but not required — the cadet program is designed to train new members.' },
    { q: 'Is my information shared publicly?', a: 'No. Applications are visible only to authorized recruitment staff inside the personnel system.' },
  ],
}

interface DeptStats { troopers: number; cadets: number; subdivisions: number; leadership: number }
interface RosterEntry { name: string; callsign: string; rank: string; kind: string; group?: string; status?: string }
interface SubdivisionEntry { id: string; name: string; description: string; leaders?: { name: string; title: string }[] }

// plays once per document lifetime · fresh page loads always get the intro,
// client-side route changes back to "/" skip it (module state survives SPA nav)
let introPlayedThisDocument = false

// badge order · 101 is the highest badge so lower numbers rank first ·
// non-numeric callsigns sort last, name breaks ties
function badgeOrder(a: RosterEntry, b: RosterEntry) {
  const an = parseInt((a.callsign || '').replace(/\D/g, ''), 10)
  const bn = parseInt((b.callsign || '').replace(/\D/g, ''), 10)
  const av = isNaN(an) ? Number.MAX_SAFE_INTEGER : an
  const bv = isNaN(bn) ? Number.MAX_SAFE_INTEGER : bn
  return av - bv || a.name.localeCompare(b.name)
}

// Fallback grouping for rows returned before the RPC exposed `group` —
// mirrors the command bands in PersonnelArchive.tsx.
function rosterGroup(p: RosterEntry): string {
  if (p.group) return p.group
  if (p.kind === 'cadet') return 'cadets'
  switch (p.rank) {
    case 'Chief': case 'Deputy Chief': case 'Assistant Chief': case 'Commander': return 'lead'
    case 'Captain': case 'Lieutenant': return 'high'
    case 'Sergeant': case 'Corporal': case 'Detective': return 'supervisors'
    case 'Senior Trooper': return 'senior'
    case 'Trooper II': return 'trooper2'
    case 'Trooper': case 'Officer': return 'troopers'
    default: return 'other'
  }
}

/** Scroll-reveal wrapper · fades/slides children in when they enter view. */
function Reveal({ children, delay = 0, className = '', immediate = false }: {
  children: React.ReactNode
  delay?: number
  className?: string
  immediate?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(immediate)
  useEffect(() => {
    if (immediate || !ref.current) return
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setInView(true); io.disconnect() } },
      { threshold: 0.12, rootMargin: '0px 0px -48px 0px' }
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [immediate])
  return (
    <div ref={ref} className={`rv ${inView ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  )
}

/** IntersectionObserver shorthand for scroll-triggered content. */
function useInView<T extends HTMLElement>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setInView(true); io.disconnect() } },
      { threshold }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return { ref, inView }
}

/** Restrained count-up for the public statistics figures. */
function AnimatedNumber({ value, active, className = '' }: { value: number; active: boolean; className?: string }) {
  const [display, setDisplay] = useState(0)
  useEffect(() => {
    if (!active) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const dur = 1400
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur)
      setDisplay(Math.round(value * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active, value])
  return <span className={className}>{display.toLocaleString()}</span>
}

/** Section header · mono index + display headline, consistent across the page. */
function SectionHead({ index, kicker, title, sub }: {
  index: string
  kicker: string
  title: string
  sub?: string
}) {
  return (
    <Reveal className="mb-12 sm:mb-16">
      <div className="lp-index mb-4">{index} — {kicker}</div>
      <h2 className="font-display font-bold text-[#ece8df] text-[clamp(30px,4.5vw,52px)] leading-[1.02] tracking-[-0.02em] max-w-3xl">
        {title}
      </h2>
      {sub && <p className="mt-4 text-[14.5px] leading-relaxed text-[#a3adbb] max-w-xl">{sub}</p>}
    </Reveal>
  )
}

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [stats, setStats] = useState<DeptStats | null>(null)
  const [statsState, setStatsState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [roster, setRoster] = useState<RosterEntry[] | null>(null)
  const [subdivisions, setSubdivisions] = useState<SubdivisionEntry[] | null>(null)
  const { user, userProfile } = useAuth()
  // Discord-authenticated applicant state · hides the OAuth button for signed-in
  // applicants and surfaces an open application instead of a second Apply CTA.
  const [applicant, setApplicant] = useState<{ open: boolean; label: string } | null>(null)
  // eligibility from the applicant dashboard · when can_apply is false the
  // visitor already has an application on file (or a restriction) and CTAs
  // should point at /recruitment instead of the apply form
  const [applicantBlocked, setApplicantBlocked] = useState(false)
  const [applicantProfile, setApplicantProfile] = useState<ApplicantDashboardProfile | null>(null)
  const [personnelRank, setPersonnelRank] = useState('')
  const [personnelName, setPersonnelName] = useState('')
  const [personnelCallsign, setPersonnelCallsign] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const isPersonnel = !isDevelopmentMode && !!userProfile

  // Boot decision · intro plays on every fresh page load, only with motion
  // allowed. Reduced-motion visitors and SPA revisits get the site immediately.
  // ?intro=1 forces a replay · ?intro=0 suppresses it (handy for previews).
  const [boot] = useState(() => {
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const force = new URLSearchParams(window.location.search).get('intro')
    const play = force === '1'
      ? motion
      : force === '0'
        ? false
        : motion && !introPlayedThisDocument
    return { motion, play, compact: window.innerWidth < 768 }
  })
  const [introDone, setIntroDone] = useState(!boot.play)

  // mark the document as having played once the intro is actually mounted
  // (in an effect, not the initializer — StrictMode double-invokes those)
  useEffect(() => {
    if (boot.play) introPlayedThisDocument = true
  }, [boot.play])
  // hero entrance begins the moment the intro's reveal phase starts —
  // typography rises as the curtain lifts, not after the overlay unmounts
  const [heroLive, setHeroLive] = useState(!boot.play)

  // hero backdrop readiness · the intro's reveal phase waits on this so the
  // site never appears unpainted. Resolves on load, on error (fallback), or
  // after a hard cap so a slow network can't hold the intro hostage.
  const [assetReady] = useState(() => new Promise<void>((resolve) => {
    const img = new Image()
    const finish = () => resolve()
    img.onload = finish
    img.onerror = finish
    img.src = '/login-bg.webp'
    window.setTimeout(finish, 1100)
  }))

  // freeze scroll while the intro owns the screen
  useEffect(() => {
    if (!boot.play || introDone) return
    const lenis = (window as unknown as { __lenis?: { stop: () => void; start: () => void } }).__lenis
    lenis?.stop()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
      lenis?.start()
    }
  }, [boot.play, introDone])

  useEffect(() => {
    if (isDevelopmentMode || !user) {
      setApplicant(null)
      setApplicantProfile(null)
      setApplicantBlocked(false)
      setNotice(null)
      return
    }
    let alive = true
    fetchApplicantDashboard()
      .then((d) => {
        if (!alive) return
        if (d.ok && d.profile) {
          const apps = d.applications || []
          const open = apps.find((a) => ['pending_review', 'interviewee'].includes(a.status))
          setApplicant(open ? { open: true, label: open.status_label } : { open: false, label: '' })
          setApplicantProfile(d.profile ?? null)
          setApplicantBlocked(!!d.eligibility && !d.eligibility.can_apply)
          setNotice(isPersonnel ? null : applicantUpdateNotice(d))
          setNoticeDismissed(false)
        } else {
          setApplicant(null)
          setApplicantProfile(null)
          setApplicantBlocked(false)
          setNotice(null)
        }
      })
      .catch(() => {
        if (alive) {
          setApplicant(null)
          setApplicantBlocked(false)
        }
      })
    return () => { alive = false }
  }, [user, isPersonnel])

  // Personnel rank for the header chip · resolved from the linked personnel
  // record (RLS may hide it for low-privilege accounts — chip just omits it).
  useEffect(() => {
    const pid = userProfile?.personnel_id
    if (isDevelopmentMode || !pid) {
      setPersonnelRank('')
      setPersonnelName('')
      setPersonnelCallsign('')
      return
    }
    let alive = true
    supabase
      .from('personnel')
      .select('full_name, callsign, rank, position')
      .eq('id', pid)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return
        setPersonnelName(data?.full_name || '')
        setPersonnelCallsign(data?.callsign || '')
        setPersonnelRank(data?.rank || data?.position || '')
      })
    return () => { alive = false }
  }, [userProfile?.personnel_id])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // live department stats · security-definer RPC returns aggregates only
  useEffect(() => {
    if (isDevelopmentMode) { setStatsState('error'); return }
    let alive = true
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('public_department_stats')
        if (!alive) return
        if (error) throw error
        setStats(data as DeptStats)
        setStatsState('ok')
      } catch {
        if (alive) setStatsState('error')
      }
    }
    void load()
    const t = setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => { alive = false; clearInterval(t); window.removeEventListener('focus', load) }
  }, [])

  // public roster · security-definer RPC exposes name/callsign/rank/kind only
  useEffect(() => {
    if (isDevelopmentMode) { setRoster([]); return }
    let alive = true
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('public_roster')
        if (!alive) return
        setRoster(!error && Array.isArray(data) ? (data as RosterEntry[]) : [])
      } catch {
        if (alive) setRoster([])
      }
    })()
    return () => { alive = false }
  }, [])

  // public subdivisions · requires the public_subdivisions RPC (see
  // supabase_v8_public_subdivisions.sql). Until it exists the section simply
  // omits the subdivision showcase — the roster still renders.
  useEffect(() => {
    if (isDevelopmentMode) { setSubdivisions([]); return }
    let alive = true
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('public_subdivisions')
        if (!alive) return
        setSubdivisions(!error && Array.isArray(data) ? (data as SubdivisionEntry[]) : [])
      } catch {
        if (alive) setSubdivisions([])
      }
    })()
    return () => { alive = false }
  }, [])

  const navLinks = [
    { label: 'About', href: '#about' },
    { label: 'Recruitment', href: '#recruitment' },
    { label: 'Department', href: '#department' },
  ]

  const statsView = useInView<HTMLDivElement>(0.25)
  const numbersActive = statsView.inView && statsState === 'ok' && boot.motion

  const navCls = `fixed top-0 inset-x-0 z-40 transition-[background-color,border-color,backdrop-filter,opacity] duration-500 ${
    scrolled
      ? 'bg-[#080a0f]/85 backdrop-blur-md border-b border-white/10'
      : 'bg-transparent border-b border-transparent'
  } ${heroLive ? 'opacity-100' : 'opacity-0'}`

  const primaryBtn = 'inline-flex items-center gap-2 bg-[#ece8df] text-[#0a0c11] font-semibold text-[13px] px-5 py-2.5 rounded-sm hover:bg-white transition-colors'
  const secondaryBtn = 'inline-flex items-center gap-2 border border-white/20 text-[#ece8df] font-medium text-[13px] px-5 py-2.5 rounded-sm hover:bg-white/5 hover:border-white/35 transition-colors'

  // applicant-facing CTA cluster · shared by hero-adjacent panels and recruitment
  const ctaP = 'inline-flex items-center gap-2 bg-[#ece8df] text-[#0a0c11] font-semibold text-[13.5px] px-6 py-3 rounded-sm hover:bg-white transition-colors'
  const ctaS = 'inline-flex items-center gap-2 border border-white/20 text-[#ece8df] font-medium text-[13.5px] px-6 py-3 rounded-sm hover:bg-white/5 hover:border-white/35 transition-colors'
  const applicantCtas = () => {
    if (applicant?.open) {
      return (
        <>
          <Link to="/recruitment" className={ctaP}>Track application — {applicant.label} <ArrowRight size={15} /></Link>
          <Link to="/apply" className={ctaS}>Application details</Link>
        </>
      )
    }
    if (isPersonnel) {
      return (
        <>
          <Link to="/app" className={ctaP}>Staff dashboard <ArrowRight size={15} /></Link>
        </>
      )
    }
    if (user && !isDevelopmentMode) {
      if (applicantBlocked) {
        return <Link to="/recruitment" className={ctaP}>View application <ArrowRight size={15} /></Link>
      }
      return (
        <>
          <Link to="/apply" className={ctaP}>Apply for Interview <ArrowRight size={15} /></Link>
          <Link to="/recruitment" className={ctaS}>Track application</Link>
        </>
      )
    }
    return (
      <>
        <DiscordAuthButton returnTo={LANDING_DISCORD_RETURN} label="Continue with Discord" />
        <Link to="/apply" className={ctaS}>Apply for Interview <ArrowRight size={15} /></Link>
      </>
    )
  }

  return (
    <div className="lp min-h-screen grain">
      {boot.play && !introDone && (
        <Intro
          compact={boot.compact}
          assetReady={assetReady}
          onReveal={() => setHeroLive(true)}
          onDone={() => setIntroDone(true)}
        />
      )}

      {/* ─── nav ─── */}
      <header className={navCls}>
        <div className="max-w-[1400px] mx-auto px-5 sm:px-10 h-[72px] flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-white/20 bg-white/[0.04] text-[#ece8df] flex items-center justify-center">
              <Landmark size={18} strokeWidth={1.5} />
            </div>
            <div className="leading-tight hidden sm:block">
              <div className="font-display text-[13px] font-bold tracking-[0.14em] text-[#ece8df]">SAN ANDREAS STATE POLICE</div>
              <div className="font-mono text-[9px] uppercase tracking-[0.3em] text-[#66707e] mt-0.5">17th Street RP</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} className="text-[12.5px] font-medium text-[#a3adbb] hover:text-[#ece8df] transition-colors">{l.label}</a>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            {!isPersonnel && (
              applicantBlocked ? (
                <Link to="/recruitment" className={primaryBtn}>View application</Link>
              ) : user && !isDevelopmentMode ? (
                <Link to="/apply" className={primaryBtn}>Submit application</Link>
              ) : (
                <Link to="/apply" className={primaryBtn}>Apply to Join</Link>
              )
            )}
            {userProfile ? (
              <Link
                to="/app"
                title="Staff dashboard"
                aria-label="Staff dashboard"
                className="w-9 h-9 rounded-sm border border-white/15 bg-white/[0.04] text-[#a3adbb] hover:text-[#ece8df] hover:border-[#8fb0d4]/50 transition-colors grid place-items-center"
              >
                <LayoutDashboard size={16} strokeWidth={1.75} />
              </Link>
            ) : (
              <Link
                to="/login"
                title="Personnel Login"
                aria-label="Personnel Login"
                className="w-9 h-9 rounded-sm border border-white/15 bg-white/[0.04] text-[#a3adbb] hover:text-[#ece8df] hover:border-[#8fb0d4]/50 transition-colors grid place-items-center"
              >
                <LogIn size={16} strokeWidth={1.75} />
              </Link>
            )}
            {applicantProfile ? (
              <Link
                to={isPersonnel ? '/app' : '/recruitment'}
                title={`Discord ID ${applicantProfile.discord_user_id}`}
                className="flex items-center gap-2.5 rounded-sm border border-white/15 bg-white/[0.04] px-1.5 py-1 hover:border-[#8fb0d4]/50 transition-colors"
              >
                {applicantProfile.avatar_url ? (
                  <img src={applicantProfile.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#1c2733] text-[#ece8df] flex items-center justify-center text-[11px] font-semibold">
                    {(applicantProfile.server_nickname || applicantProfile.discord_username || 'A').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="leading-tight text-left">
                  <span className="block text-[12.5px] font-semibold text-[#ece8df] max-w-[140px] truncate">
                    {applicantProfile.server_nickname || applicantProfile.discord_global_name || applicantProfile.discord_username}
                  </span>
                  <span className="block text-[10px] text-[#66707e] font-mono">
                    {[personnelRank, `@${applicantProfile.discord_username}`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </Link>
            ) : !isPersonnel && !userProfile ? (
              <DiscordAuthButton
                returnTo={LANDING_DISCORD_RETURN}
                label="Applicant Login"
                className="[&>button]:!rounded-sm [&>button]:!border [&>button]:!border-white/20 [&>button]:!bg-transparent [&>button]:!px-4 [&>button]:!py-2.5 [&>button]:!text-[12.5px] [&>button]:!font-medium [&>button]:!text-[#ece8df] [&>button]:hover:!bg-white/5"
              />
            ) : null}
            {!applicantProfile && isPersonnel && personnelName && (
              <Link
                to="/app"
                className="flex items-center gap-2.5 rounded-sm border border-white/15 bg-white/[0.04] px-1.5 py-1 hover:border-[#8fb0d4]/50 transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#1c2733] text-[#ece8df] flex items-center justify-center text-[11px] font-semibold">
                  {personnelName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <span className="leading-tight text-left">
                  <span className="block text-[12.5px] font-semibold text-[#ece8df] max-w-[140px] truncate">{personnelName}</span>
                  <span className="block text-[10px] text-[#66707e] font-mono">
                    {[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).join(' · ') || 'Personnel'}
                  </span>
                </span>
              </Link>
            )}
          </div>

          <button className="md:hidden p-2 text-[#ece8df]" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#080a0f]/95 backdrop-blur-md px-5 py-4 space-y-1">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className="block py-2.5 text-[14px] font-medium text-[#a3adbb]">{l.label}</a>
            ))}
            <div className="pt-3 flex flex-col gap-2">
              {!applicantProfile && isPersonnel && personnelName && (
                <div className="px-1 pb-1 text-[12.5px] font-medium text-[#ece8df]">
                  {personnelName}
                  <span className="text-[#66707e] font-normal">{[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).length ? ` · ${[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).join(' · ')}` : ''}</span>
                </div>
              )}
              {!isPersonnel && (
                applicantBlocked ? (
                  <Link to="/recruitment" onClick={() => setMenuOpen(false)} className={`${primaryBtn} justify-center`}>View application</Link>
                ) : user && !isDevelopmentMode ? (
                  <Link to="/apply" onClick={() => setMenuOpen(false)} className={`${primaryBtn} justify-center`}>Submit application</Link>
                ) : (
                  <Link to="/apply" onClick={() => setMenuOpen(false)} className={`${primaryBtn} justify-center`}>Apply to Join</Link>
                )
              )}
              {applicantProfile && !isPersonnel && (
                <Link to="/recruitment" onClick={() => setMenuOpen(false)} className={`${secondaryBtn} justify-center`}>
                  Recruitment dashboard{applicantProfile.server_nickname ? ` · ${applicantProfile.server_nickname}` : ''}
                </Link>
              )}
              {!applicantProfile && !isPersonnel && (
                <DiscordAuthButton
                  returnTo={LANDING_DISCORD_RETURN}
                  label="Applicant Login"
                  className="[&>button]:!justify-center [&>button]:!rounded-sm [&>button]:!border [&>button]:!border-white/20 [&>button]:!bg-transparent [&>button]:!text-[#ece8df] [&>button]:hover:!bg-white/5"
                />
              )}
              {userProfile ? (
                <Link to="/app" onClick={() => setMenuOpen(false)} className={`${secondaryBtn} justify-center`}>Staff dashboard</Link>
              ) : (
                <Link to="/login" onClick={() => setMenuOpen(false)} className={`${secondaryBtn} justify-center`}>Personnel Login</Link>
              )}
            </div>
          </div>
        )}
      </header>

      <Modal
        open={!!notice && !noticeDismissed}
        onClose={() => setNoticeDismissed(true)}
        title="Application update"
      >
        <div className="flex items-start gap-2.5 text-[13.5px] text-ink leading-relaxed">
          <ShieldCheck size={16} className="text-accent mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
        <div className="mt-5 flex justify-end">
          <Link to="/recruitment" onClick={() => setNoticeDismissed(true)} className="btn-primary btn-sm">View dashboard</Link>
        </div>
      </Modal>

      {/* ─── hero ─── */}
      <LandingHero
        ready={heroLive}
        motion={boot.motion}
        cta={{
          applicantOpen: !!applicant?.open,
          applicantLabel: applicant?.label || '',
          isPersonnel,
          signedIn: !!user && !isDevelopmentMode,
          blocked: applicantBlocked,
        }}
      />

      {/* ─── about ─── */}
      <section id="about" className="max-w-[1400px] mx-auto px-5 sm:px-10 py-24 sm:py-32">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
          <div className="lg:col-span-5">
            <SectionHead index="01" kicker="The department" title="A department built on accountability and service." />
            <Reveal delay={150}>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.3em] text-[#66707e]">
                San Andreas · 17th Street RP
              </p>
            </Reveal>
          </div>
          <div className="lg:col-span-7">
            <Reveal delay={100}>
              <div className="space-y-5 text-[15px] leading-relaxed text-[#a3adbb]">
                <p>
                  The San Andreas State Police is the primary statewide law enforcement agency of San Andreas.
                  SASP troopers serve communities across the state — responding to calls for service, enforcing
                  the law, and upholding the professional standards the public expects of a state police agency.
                </p>
                <p>
                  Our mission is simple: protect the people of San Andreas with integrity, hold ourselves to
                  the highest standards of conduct, and earn the trust of the communities we serve every day.
                </p>
              </div>
            </Reveal>
            <div className="mt-12">
              {[
                { n: 'I', t: 'Integrity', d: 'Every member is held to the same professional standard.' },
                { n: 'II', t: 'Accountability', d: 'Actions are documented, reviewed, and subject to oversight.' },
                { n: 'III', t: 'Service', d: 'Public safety is the measure of everything we do.' },
              ].map((v, i) => (
                <Reveal key={v.t} delay={i * 90}>
                  <div className="flex gap-6 sm:gap-10 py-6 border-t border-white/[0.08] last:border-b">
                    <div className="font-display text-[13px] font-bold text-[#8fb0d4] w-8 shrink-0 pt-0.5">{v.n}</div>
                    <div>
                      <div className="font-display text-[19px] font-bold text-[#ece8df] tracking-[-0.01em]">{v.t}</div>
                      <div className="text-[13.5px] text-[#66707e] mt-1.5 leading-relaxed max-w-md">{v.d}</div>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ─── statistics ─── */}
      <section id="statistics" className="border-y border-white/[0.08] bg-[#0c1017]">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-10 py-24 sm:py-28">
          <SectionHead index="02" kicker="Department statistics" title="Serving San Andreas" />
          <div ref={statsView.ref}>
            {statsState === 'loading' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-7">
                  <div className="h-4 w-48 bg-white/[0.06] rounded animate-pulse mb-6" />
                  <div className="h-28 sm:h-36 w-64 bg-white/[0.06] rounded animate-pulse" />
                </div>
                <div className="lg:col-span-5 space-y-6">
                  {[0, 1, 2].map((i) => <div key={i} className="h-14 bg-white/[0.04] rounded animate-pulse" />)}
                </div>
              </div>
            )}
            {statsState === 'error' && (
              <div className="py-10 text-[13.5px] text-[#66707e]">
                Department statistics are temporarily unavailable. Please check back later.
              </div>
            )}
            {statsState === 'ok' && stats && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-end">
                <Reveal className="lg:col-span-7">
                  <div className="lp-index mb-5">Active sworn personnel</div>
                  <div className="font-display font-extrabold text-[#ece8df] text-[clamp(72px,12vw,168px)] leading-[0.9] tracking-[-0.03em]">
                    <AnimatedNumber value={stats.troopers} active={numbersActive} />
                  </div>
                  <div className="mt-5 h-px w-24 bg-[#8fb0d4]/50" />
                </Reveal>
                <div className="lg:col-span-5">
                  {([
                    { label: 'Active cadets', value: stats.cadets },
                    { label: 'Active subdivisions', value: stats.subdivisions },
                    { label: 'Department leadership', value: stats.leadership },
                  ]).map((s, i) => (
                    <Reveal key={s.label} delay={i * 90}>
                      <div className="flex items-baseline justify-between gap-6 py-5 border-t border-white/[0.08] last:border-b">
                        <span className="text-[13px] font-medium text-[#a3adbb]">{s.label}</span>
                        <span className="font-display font-bold text-[34px] leading-none text-[#ece8df] tracking-[-0.02em]">
                          <AnimatedNumber value={s.value} active={numbersActive} />
                        </span>
                      </div>
                    </Reveal>
                  ))}
                  <Reveal delay={300}>
                    <div className="mt-6 font-mono text-[9.5px] uppercase tracking-[0.26em] text-[#66707e]">
                      Live figures from the personnel system
                    </div>
                  </Reveal>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ─── recruitment ─── */}
      <section id="recruitment" className="max-w-[1400px] mx-auto px-5 sm:px-10 py-24 sm:py-32">
        <SectionHead
          index="03"
          kicker="Recruitment"
          title="A Career in Service"
          sub={RECRUITMENT_INFO.intro}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.08] border border-white/[0.08] mb-20">
          {RECRUITMENT_INFO.steps.map((s, i) => (
            <Reveal key={s.title} delay={i * 90} className="bg-[#0c1017] h-full">
              <div className="p-7 sm:p-8 h-full flex flex-col">
                <div className="font-display text-[44px] font-extrabold leading-none text-white/[0.09] mb-8">0{i + 1}</div>
                <div className="text-[15px] font-semibold text-[#ece8df] mb-2">{s.title}</div>
                <div className="text-[13px] text-[#66707e] leading-relaxed">{s.body}</div>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-start">
          <Reveal>
            <div className="lp-index mb-6">Basic eligibility</div>
            <ul>
              {RECRUITMENT_INFO.eligibility.map((e) => (
                <li key={e} className="flex gap-4 py-4 border-t border-white/[0.08] text-[14px] text-[#a3adbb] leading-relaxed">
                  <span className="mt-[9px] w-1 h-1 rounded-full bg-[#8fb0d4] shrink-0" />{e}
                </li>
              ))}
              <li className="border-t border-white/[0.08]" />
            </ul>
          </Reveal>
          <Reveal delay={120}>
            <div className="border border-white/[0.1] bg-[#10151f] p-8 sm:p-10">
              <div className="lp-index mb-4">Ready to apply?</div>
              <h3 className="font-display text-[24px] font-bold text-[#ece8df] tracking-[-0.01em] mb-3">Interview applications are open</h3>
              <p className="text-[13.5px] text-[#66707e] leading-relaxed mb-8">
                {applicant?.open
                  ? 'Your application is already in the recruitment pipeline — track its status from your dashboard.'
                  : user && !isDevelopmentMode
                    ? 'Submit an interview application or check your applicant dashboard.'
                    : 'Sign in with Discord and verify SASP server membership to view your applicant dashboard or submit an interview application.'}
              </p>
              <div className="flex flex-wrap gap-3">
                {applicantCtas()}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ─── department · subdivisions + public roster ─── */}
      <section id="department" className="border-t border-white/[0.08] bg-[#0c1017]">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-10 py-24 sm:py-32">
          <SectionHead
            index="04"
            kicker="Department"
            title="Organized for the state"
            sub="SASP operates through specialized subdivisions, each with a defined mission across the state."
          />

          {subdivisions === null ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-white/[0.08] border border-white/[0.08]">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-[#0c1017] p-8">
                  <div className="h-3 w-24 bg-white/[0.06] rounded animate-pulse mb-4" />
                  <div className="h-6 w-40 bg-white/[0.06] rounded animate-pulse mb-3" />
                  <div className="h-3 w-full bg-white/[0.04] rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : subdivisions.length > 0 ? (
            <div className="border-t border-white/[0.08] mb-20">
              {subdivisions.map((s, i) => (
                <Reveal key={s.id} delay={(i % 8) * 40}>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-x-8 gap-y-3 py-7 border-b border-white/[0.08]">
                    <div className="md:col-span-1 font-display text-[15px] font-bold text-[#8fb0d4]">
                      {String(i + 1).padStart(2, '0')}
                    </div>
                    <div className="md:col-span-4">
                      <div className="font-display text-[24px] font-bold text-[#ece8df] tracking-[-0.01em]">{s.name}</div>
                    </div>
                    <div className="md:col-span-4">
                      {s.description && (
                        <p className="text-[13.5px] text-[#66707e] leading-relaxed">{s.description}</p>
                      )}
                    </div>
                    <div className="md:col-span-3">
                      {s.leaders && s.leaders.length > 0 && (
                        <div className="space-y-1.5 md:text-right">
                          {s.leaders.map((l) => (
                            <div key={`${l.name}-${l.title}`} className="flex items-baseline justify-between md:justify-end gap-3 text-[12px]">
                              <span className="text-[#a3adbb] font-medium truncate">{l.name}</span>
                              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#66707e] shrink-0">{l.title}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          ) : null}

          {roster === null ? (
            <div className="space-y-3">
              <div className="h-4 w-40 bg-white/[0.06] rounded animate-pulse" />
              {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-11 bg-white/[0.04] rounded animate-pulse" />)}
            </div>
          ) : roster.length > 0 && (
            <div>
              <Reveal className="flex items-end justify-between flex-wrap gap-3 mb-8">
                <div>
                  <div className="lp-index mb-3">Public roster</div>
                  <h3 className="font-display text-[26px] sm:text-[32px] font-bold text-[#ece8df] tracking-[-0.02em]">Our personnel</h3>
                </div>
                <div className="font-mono text-[9.5px] uppercase tracking-[0.24em] text-[#66707e]">Active members · public information only</div>
              </Reveal>
              <div className="space-y-12">
                {([
                  { key: 'lead', title: 'Lead Command' },
                  { key: 'high', title: 'High Command' },
                  { key: 'supervisors', title: 'Supervisors' },
                  { key: 'senior', title: 'Senior Troopers' },
                  { key: 'trooper2', title: 'Trooper II' },
                  { key: 'troopers', title: 'Troopers' },
                  { key: 'cadets', title: 'Cadet Corps' },
                  { key: 'other', title: 'Other personnel' },
                ] as const).map((g) => {
                  const members = roster.filter((p) => rosterGroup(p) === g.key).sort(badgeOrder)
                  if (members.length === 0) return null
                  return (
                    <div key={g.key}>
                      <div className="lp-index mb-4">{g.title} · {members.length}</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12">
                        {members.map((p, i) => (
                          <Reveal key={`${g.key}-${p.name}-${i}`} delay={(i % 10) * 24}>
                            <div className="flex items-baseline justify-between gap-4 py-3 border-t border-white/[0.07] last:border-b">
                              <div className="flex items-baseline gap-4 min-w-0">
                                <span className="font-mono text-[11px] font-semibold text-[#8fb0d4] w-10 shrink-0">#{p.callsign || '—'}</span>
                                <span className="text-[14px] font-medium text-[#ece8df] truncate">{p.name}</span>
                              </div>
                              <span className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#66707e] shrink-0">
                                {p.rank || 'Personnel'}
                              </span>
                            </div>
                          </Reveal>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ─── faq ─── */}
      <section className="max-w-[900px] mx-auto px-5 sm:px-10 py-24 sm:py-32">
        <SectionHead index="05" kicker="FAQ" title="Frequently asked questions" />
        <Accordion>
          {RECRUITMENT_INFO.faqs.map((f, i) => (
            <Reveal key={f.q} delay={i * 50}>
            <AccordionItem value={`faq-${i}`}>
              <AccordionTrigger>{f.q}</AccordionTrigger>
              <AccordionContent>{f.a}</AccordionContent>
            </AccordionItem>
            </Reveal>
          ))}
        </Accordion>
      </section>

      {/* ─── footer ─── */}
      <footer id="contact" className="border-t border-white/[0.08] bg-[#080a0f]">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-10 py-16 sm:py-20">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-12">
            <Reveal>
            <div>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-10 h-10 rounded-full border border-white/20 bg-white/[0.04] text-[#ece8df] flex items-center justify-center">
                  <Landmark size={18} strokeWidth={1.5} />
                </div>
                <div className="leading-tight">
                  <div className="font-display text-[13px] font-bold tracking-[0.14em] text-[#ece8df]">SAN ANDREAS STATE POLICE</div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.3em] text-[#66707e] mt-0.5">17th Street RP</div>
                </div>
              </div>
              <p className="text-[13px] text-[#66707e] leading-relaxed">
                Service. Integrity. Commitment.
              </p>
            </div>
            </Reveal>
            <Reveal delay={100}>
            <div>
              <div className="lp-index mb-5">Navigate</div>
              <div className="space-y-3">
                {navLinks.map((l) => (
                  <a key={l.href} href={l.href} className="block text-[13px] text-[#a3adbb] hover:text-[#ece8df] transition-colors">{l.label}</a>
                ))}
                <a href="#statistics" className="block text-[13px] text-[#a3adbb] hover:text-[#ece8df] transition-colors">Statistics</a>
              </div>
            </div>
            </Reveal>
            <Reveal delay={200}>
            <div>
              <div className="lp-index mb-5">Personnel &amp; recruitment</div>
              <div className="space-y-3">
                <Link to="/apply" className="flex items-center gap-2.5 text-[13px] text-[#a3adbb] hover:text-[#ece8df] transition-colors">
                  <ClipboardList size={14} className="text-[#66707e]" /> Apply for Interview
                </Link>
                <Link to="/recruitment" className="flex items-center gap-2.5 text-[13px] text-[#a3adbb] hover:text-[#ece8df] transition-colors">
                  <UserCheck size={14} className="text-[#66707e]" /> Applicant Dashboard
                </Link>
                <Link to="/login" className="flex items-center gap-2.5 text-[13px] text-[#a3adbb] hover:text-[#ece8df] transition-colors">
                  <Mail size={14} className="text-[#66707e]" /> Personnel Login
                </Link>
              </div>
            </div>
            </Reveal>
          </div>
          <div className="mt-14 pt-7 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#66707e]">
              © {new Date().getFullYear()} San Andreas State Police · 17th Street RP
            </div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#66707e]">
              Internal records restricted to authorized accounts
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
