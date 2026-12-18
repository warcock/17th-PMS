import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { fetchApplicantDashboard, applicantUpdateNotice, LANDING_DISCORD_RETURN } from '../lib/discord'
import type { ApplicantDashboardProfile } from '../types/recruitment'
import {
  Landmark, Menu, X, ArrowRight, ShieldCheck, Users, Network, Star,
  ClipboardList, MessageSquare, UserCheck, FileCheck, ChevronDown, Mail, UserRound,
} from 'lucide-react'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '../components/ui/accordion'
import { Modal } from '../components/ui'
import DiscordAuthButton from '../components/DiscordAuthButton'

// ─── Public recruitment copy · kept here so it can be edited without
// touching layout. Do not state official requirements that aren't confirmed.
const RECRUITMENT_INFO = {
  intro:
    'SASP recruits cadets throughout the year. If you are interested in serving San Andreas ' +
    'as a sworn member of the department, the first step is an interview application.',
  steps: [
    { icon: ClipboardList, title: 'Submit an application', body: 'Sign in with Discord, verify SASP server membership, then complete the interview application.' },
    { icon: MessageSquare, title: 'Recruitment review', body: 'The recruitment team reviews every submission and may reach out on Discord for additional information.' },
    { icon: UserCheck, title: 'Interview', body: 'Selected applicants are invited to an interview with department leadership.' },
    { icon: FileCheck, title: 'Decision & onboarding', body: 'Accepted applicants enter the trainee program and, upon completion, the cadet pipeline.' },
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

export default function Landing() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [stats, setStats] = useState<DeptStats | null>(null)
  const [statsState, setStatsState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [roster, setRoster] = useState<RosterEntry[] | null>(null)
  const { user, userProfile } = useAuth()
  // Discord-authenticated applicant state · hides the OAuth button for signed-in
  // applicants and surfaces an open application instead of a second Apply CTA.
  const [applicant, setApplicant] = useState<{ open: boolean; label: string } | null>(null)
  const [applicantProfile, setApplicantProfile] = useState<ApplicantDashboardProfile | null>(null)
  const [personnelRank, setPersonnelRank] = useState('')
  const [personnelName, setPersonnelName] = useState('')
  const [personnelCallsign, setPersonnelCallsign] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const isPersonnel = !isDevelopmentMode && !!userProfile

  // Personnel chip → staff dashboard · View Transitions API morphs the chip
  // into the sidebar identity block in Layout (shared view-transition-name).
  const goStaffDashboard = (e: React.MouseEvent) => {
    e.preventDefault()
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (doc.startViewTransition) {
      doc.startViewTransition(() => flushSync(() => navigate('/app')))
    } else {
      navigate('/app')
    }
  }

  useEffect(() => {
    if (isDevelopmentMode || !user) {
      setApplicant(null)
      setApplicantProfile(null)
      setNotice(null)
      return
    }
    let alive = true
    fetchApplicantDashboard()
      .then((d) => {
        if (!alive) return
        if (d.ok && d.profile) {
          const open = (d.applications || []).find((a) => ['pending_review', 'interviewee'].includes(a.status))
          setApplicant(open ? { open: true, label: open.status_label } : { open: false, label: '' })
          setApplicantProfile(d.profile ?? null)
          setNotice(isPersonnel ? null : applicantUpdateNotice(d))
          setNoticeDismissed(false)
        } else {
          setApplicant(null)
          setApplicantProfile(null)
          setNotice(null)
        }
      })
      .catch(() => {
        if (alive) setApplicant(null)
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

  const navLinks = [
    { label: 'About', href: '#about' },
    { label: 'Statistics', href: '#statistics' },
    { label: 'Roster', href: '#roster' },
    { label: 'Recruitment', href: '#recruitment' },
    { label: 'Contact', href: '#contact' },
  ]

  return (
    <div className="min-h-screen bg-ivory text-ink grain">
      {/* ─── nav ─── */}
      <header className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${scrolled ? 'bg-ivory/95 backdrop-blur border-b border-lineSoft shadow-sm' : 'bg-transparent'}`}>
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-navyDeep text-cream flex items-center justify-center">
              <Landmark size={17} />
            </div>
            <div className="leading-tight">
              <div className="text-[13.5px] font-semibold tracking-tight">San Andreas State Police</div>
              <div className="text-[9.5px] uppercase tracking-micro text-muted">17th Street RP</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} className="text-[13px] font-medium text-inkSoft hover:text-ink transition-colors">{l.label}</a>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            {!isPersonnel && (
              <Link to="/apply" className="btn-primary btn-sm !px-4 !py-2">Apply for Interview</Link>
            )}
            {userProfile ? (
              <Link to="/app" onClick={goStaffDashboard} className="btn-ghost btn-sm !px-4 !py-2">Staff dashboard</Link>
            ) : (
              <Link to="/login" className="btn-ghost btn-sm !px-4 !py-2">Personnel Login</Link>
            )}
            {applicantProfile && (
              <Link
                to={isPersonnel ? '/app' : '/recruitment'}
                title={`Discord ID ${applicantProfile.discord_user_id}`}
                onClick={isPersonnel ? goStaffDashboard : undefined}
                style={isPersonnel ? ({ viewTransitionName: 'staff-chip' } as React.CSSProperties) : undefined}
                className="flex items-center gap-2.5 rounded-md border border-lineSoft bg-surface px-1.5 py-1 hover:border-accent/40 transition-colors"
              >
                {applicantProfile.avatar_url ? (
                  <img src={applicantProfile.avatar_url} alt="" className="w-8 h-8 rounded-[4px] object-cover" />
                ) : (
                  <div className="w-8 h-8 rounded-[4px] bg-navyDeep text-cream flex items-center justify-center text-[11px] font-semibold">
                    {(applicantProfile.server_nickname || applicantProfile.discord_username || 'A').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="leading-tight text-left">
                  <span className="block text-[12.5px] font-semibold text-ink max-w-[140px] truncate">
                    {applicantProfile.server_nickname || applicantProfile.discord_global_name || applicantProfile.discord_username}
                  </span>
                  <span className="block text-[10px] text-muted font-mono">
                    {[personnelRank, `@${applicantProfile.discord_username}`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </Link>
            )}
            {!applicantProfile && isPersonnel && personnelName && (
              <Link
                to="/app"
                onClick={goStaffDashboard}
                style={{ viewTransitionName: 'staff-chip' } as React.CSSProperties}
                className="flex items-center gap-2.5 rounded-md border border-lineSoft bg-surface px-1.5 py-1 hover:border-accent/40 transition-colors"
              >
                <div className="w-8 h-8 rounded-[4px] bg-navyDeep text-cream flex items-center justify-center text-[11px] font-semibold">
                  {personnelName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <span className="leading-tight text-left">
                  <span className="block text-[12.5px] font-semibold text-ink max-w-[140px] truncate">{personnelName}</span>
                  <span className="block text-[10px] text-muted font-mono">
                    {[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).join(' · ') || 'Personnel'}
                  </span>
                </span>
              </Link>
            )}
          </div>

          <button className="md:hidden p-2 text-ink" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-lineSoft bg-ivory px-5 py-4 space-y-1">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className="block py-2.5 text-[14px] font-medium text-inkSoft">{l.label}</a>
            ))}
            <div className="pt-3 flex flex-col gap-2">
              {!applicantProfile && isPersonnel && personnelName && (
                <div className="px-1 pb-1 text-[12.5px] font-medium text-ink">
                  {personnelName}
                  <span className="text-muted font-normal">{[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).length ? ` · ${[personnelRank, personnelCallsign && `#${personnelCallsign}`].filter(Boolean).join(' · ')}` : ''}</span>
                </div>
              )}
              {!isPersonnel && (
                <Link to="/apply" onClick={() => setMenuOpen(false)} className="btn-primary justify-center">Apply for Interview</Link>
              )}
              {applicantProfile && !isPersonnel && (
                <Link to="/recruitment" onClick={() => setMenuOpen(false)} className="btn-ghost justify-center">
                  Recruitment dashboard{applicantProfile.server_nickname ? ` · ${applicantProfile.server_nickname}` : ''}
                </Link>
              )}
              {userProfile ? (
                <Link to="/app" onClick={(e) => { setMenuOpen(false); goStaffDashboard(e) }} className="btn-ghost justify-center">Staff dashboard</Link>
              ) : (
                <Link to="/login" onClick={() => setMenuOpen(false)} className="btn-ghost justify-center">Personnel Login</Link>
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
      <section className="relative min-h-[88vh] flex items-center overflow-hidden">
        <div className="absolute inset-0">
          <img src="/login-bg.webp" alt="" className="w-full h-full object-cover hero-zoom" />
          <div className="absolute inset-0 bg-navyDeep/75" />
          <div className="absolute inset-0 bg-gradient-to-t from-navyDeep/80 via-navyDeep/30 to-navyDeep/40" />
        </div>
        <div className="relative max-w-6xl mx-auto px-5 sm:px-8 py-28 w-full">
          <div className="max-w-2xl">
            <Reveal immediate delay={0}>
              <div className="inline-flex items-center gap-2 rounded-sm border border-cream/25 bg-cream/10 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-micro text-cream/90 mb-7">
                <ShieldCheck size={12} /> Official department portal · 17th Street RP
              </div>
            </Reveal>
            <Reveal immediate delay={90}>
              <h1 className="font-serif text-[44px] sm:text-[64px] leading-[1.02] font-semibold text-cream tracking-tight">
                San Andreas<br />State Police
              </h1>
            </Reveal>
            <Reveal immediate delay={180}>
              <p className="mt-4 text-[19px] sm:text-[22px] text-cream/85 font-medium tracking-tight">
                Service. Integrity. Commitment.
              </p>
            </Reveal>
            <Reveal immediate delay={260}>
              <p className="mt-4 text-[14.5px] text-cream/65 leading-relaxed max-w-xl">
                Dedicated to protecting the people of San Andreas through professionalism,
                accountability, and public service.
              </p>
            </Reveal>
            <Reveal immediate delay={340}>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                {applicant?.open ? (
                  <>
                    <Link to="/recruitment" className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Track application - {applicant.label} <ArrowRight size={15} />
                    </Link>
                    <Link to="/apply" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Application details
                    </Link>
                  </>
                ) : isPersonnel ? (
                  <>
                    <Link to="/app" onClick={goStaffDashboard} className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Staff dashboard <ArrowRight size={15} />
                    </Link>
                    <a href="#about" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Learn About SASP
                    </a>
                  </>
                ) : user && !isDevelopmentMode ? (
                  <>
                    <Link to="/apply" className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Apply for Interview <ArrowRight size={15} />
                    </Link>
                    {applicant && (
                      <Link to="/recruitment" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                        Applicant dashboard
                      </Link>
                    )}
                    <a href="#about" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Learn About SASP
                    </a>
                  </>
                ) : (
                  <>
                    <DiscordAuthButton returnTo={LANDING_DISCORD_RETURN} label="Continue with Discord" />
                    <Link to="/apply" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Apply for Interview <ArrowRight size={15} />
                    </Link>
                    <a href="#about" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Learn About SASP
                    </a>
                  </>
                )}
              </div>
            </Reveal>
          </div>
        </div>
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-cream/50">
          <ChevronDown size={20} className="animate-bounce" />
        </div>
      </section>

      {/* ─── about ─── */}
      <section id="about" className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-10 lg:gap-16">
          <Reveal className="lg:col-span-2">
            <div className="eyebrow mb-3">About the department</div>
            <h2 className="font-serif text-[30px] sm:text-[36px] font-semibold tracking-tight leading-tight">
              A department built on accountability and service.
            </h2>
          </Reveal>
          <Reveal delay={120} className="lg:col-span-3">
          <div className="space-y-5 text-[14.5px] leading-relaxed text-inkSoft">
            <p>
              The San Andreas State Police is the primary statewide law enforcement agency of San Andreas.
              SASP troopers serve communities across the state — responding to calls for service, enforcing
              the law, and upholding the professional standards the public expects of a state police agency.
            </p>
            <p>
              Our mission is simple: protect the people of San Andreas with integrity, hold ourselves to
              the highest standards of conduct, and earn the trust of the communities we serve every day.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
              {[
                { t: 'Integrity', d: 'Every member is held to the same professional standard.' },
                { t: 'Accountability', d: 'Actions are documented, reviewed, and subject to oversight.' },
                { t: 'Service', d: 'Public safety is the measure of everything we do.' },
              ].map((v, i) => (
                <Reveal key={v.t} delay={i * 90}>
                  <div className="border-l-2 border-accent pl-4 h-full">
                    <div className="text-[13px] font-semibold text-ink">{v.t}</div>
                    <div className="text-[12.5px] text-muted mt-1 leading-relaxed">{v.d}</div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
          </Reveal>
        </div>
      </section>

      {/* ─── statistics ─── */}
      <section id="statistics" className="border-y border-lineSoft bg-surface">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14">
          <Reveal className="flex items-end justify-between flex-wrap gap-3 mb-8">
            <div>
              <div className="eyebrow mb-2">Department statistics</div>
              <h2 className="font-serif text-[26px] sm:text-[30px] font-semibold tracking-tight">Serving San Andreas</h2>
            </div>
            <div className="text-[11.5px] text-muted">Live figures from the personnel system</div>
          </Reveal>

          {statsState === 'loading' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-lineSoft border border-lineSoft rounded-md overflow-hidden">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="bg-surface px-6 py-8">
                  <div className="h-9 w-16 bg-ivory rounded animate-pulse mb-3" />
                  <div className="h-3 w-24 bg-ivory rounded animate-pulse" />
                </div>
              ))}
            </div>
          )}

          {statsState === 'error' && (
            <div className="rounded-md border border-lineSoft bg-ivory px-6 py-8 text-center">
              <div className="text-[13.5px] font-medium text-inkSoft">Department statistics are temporarily unavailable.</div>
              <div className="text-[12px] text-muted mt-1">Please check back later.</div>
            </div>
          )}

          {statsState === 'ok' && stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-lineSoft border border-lineSoft rounded-md overflow-hidden">
              {([
                { label: 'Active Troopers', value: stats.troopers, icon: ShieldCheck },
                { label: 'Active Cadets', value: stats.cadets, icon: Users },
                { label: 'Active Subdivisions', value: stats.subdivisions, icon: Network },
                { label: 'Department Leadership', value: stats.leadership, icon: Star },
              ]).map((s, i) => (
                <Reveal key={s.label} delay={i * 80} className="bg-surface">
                  <div className="px-6 py-8 h-full">
                    <s.icon size={18} className="text-accent mb-4" />
                    <div className="font-serif text-[34px] font-semibold leading-none text-ink">{s.value}</div>
                    <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mt-2.5">{s.label}</div>
                  </div>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ─── roster ─── */}
      {roster === null ? (
        <section id="roster" className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <Reveal className="mb-8">
            <div className="eyebrow mb-2">Department roster</div>
            <h2 className="font-serif text-[26px] sm:text-[30px] font-semibold tracking-tight">Our personnel</h2>
          </Reveal>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="border border-lineSoft rounded-md bg-surface overflow-hidden">
                <div className="aspect-[4/5] bg-ivory animate-pulse" />
                <div className="p-3.5 space-y-2">
                  <div className="h-2 w-16 bg-ivory rounded animate-pulse" />
                  <div className="h-4 w-24 bg-ivory rounded animate-pulse" />
                  <div className="h-2.5 w-14 bg-ivory rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : roster.length > 0 && (
        <section id="roster" className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <Reveal className="mb-8">
            <div className="eyebrow mb-2">Department roster</div>
            <h2 className="font-serif text-[26px] sm:text-[30px] font-semibold tracking-tight">Our personnel</h2>
            <p className="text-[13px] text-muted mt-2">Active members of the San Andreas State Police.</p>
          </Reveal>
          <div className="space-y-10">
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
                  <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-4">
                    {g.title} · {members.length}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {members.map((p, i) => (
                      <Reveal key={`${g.key}-${p.name}-${i}`} delay={(i % 10) * 30} className="h-full">
                        <div className="border border-lineSoft rounded-md bg-surface overflow-hidden h-full hover:border-accent/40 transition-colors">
                          <div className="aspect-[4/5] bg-ivory border-b border-lineSoft flex items-center justify-center">
                            <UserRound size={44} strokeWidth={1.25} className="text-muted/60" />
                          </div>
                          <div className="p-3.5">
                            <div className="text-[10px] font-semibold uppercase tracking-micro text-accent truncate">{p.rank || 'Personnel'}</div>
                            <div className="font-serif text-[15px] font-semibold tracking-tight mt-0.5 truncate">{p.name}</div>
                            <div className="text-[12px] font-mono font-semibold text-inkSoft mt-1">#{p.callsign || '—'}</div>
                            {p.status && p.status !== 'Active' && (
                              <div className="text-[10px] font-medium uppercase tracking-micro text-muted mt-0.5">{p.status}</div>
                            )}
                          </div>
                        </div>
                      </Reveal>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ─── recruitment ─── */}
      <section id="recruitment" className="bg-navyDeep text-cream">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24">
          <Reveal className="max-w-2xl mb-12">
            <div className="eyebrow !text-cream/50 mb-3">Recruitment</div>
            <h2 className="font-serif text-[30px] sm:text-[36px] font-semibold tracking-tight leading-tight">
              Join the San Andreas State Police
            </h2>
            <p className="mt-4 text-[14.5px] text-cream/65 leading-relaxed">{RECRUITMENT_INFO.intro}</p>
          </Reveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-14">
            {RECRUITMENT_INFO.steps.map((s, i) => (
              <Reveal key={s.title} delay={i * 90} className="h-full">
                <div className="border border-cream/15 rounded-md p-5 h-full">
                  <div className="flex items-center justify-between mb-4">
                    <s.icon size={18} className="text-cream/80" />
                    <span className="font-serif text-[22px] font-semibold text-cream/25">0{i + 1}</span>
                  </div>
                  <div className="text-[13.5px] font-semibold mb-1.5">{s.title}</div>
                  <div className="text-[12.5px] text-cream/55 leading-relaxed">{s.body}</div>
                </div>
              </Reveal>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
            <Reveal>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-micro text-cream/50 mb-4">Basic eligibility</div>
              <ul className="space-y-3">
                {RECRUITMENT_INFO.eligibility.map((e) => (
                  <li key={e} className="flex gap-3 text-[13.5px] text-cream/75 leading-relaxed">
                    <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-cream/50 shrink-0" />{e}
                  </li>
                ))}
              </ul>
            </div>
            </Reveal>
            <Reveal delay={120} className="h-full">
            <div className="border border-cream/15 rounded-md p-6 sm:p-8 flex flex-col items-start h-full">
              <div className="text-[11px] font-semibold uppercase tracking-micro text-cream/50 mb-3">Ready to apply?</div>
              <h3 className="font-serif text-[22px] font-semibold mb-2">Interview applications are open</h3>
              <p className="text-[13px] text-cream/60 leading-relaxed mb-6">
                {applicant?.open
                  ? 'Your application is already in the recruitment pipeline — track its status from your dashboard.'
                  : user && !isDevelopmentMode
                    ? 'Submit an interview application or check your applicant dashboard.'
                    : 'Sign in with Discord and verify SASP server membership to view your applicant dashboard or submit an interview application.'}
              </p>
              <div className="flex flex-wrap gap-3">
                {applicant?.open ? (
                  <>
                    <Link to="/recruitment" className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Track application · {applicant.label} <ArrowRight size={15} />
                    </Link>
                    <Link to="/apply" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Application details
                    </Link>
                  </>
                ) : isPersonnel ? (
                  <>
                    <Link to="/app" onClick={goStaffDashboard} className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Staff dashboard <ArrowRight size={15} />
                    </Link>
                    {applicant && (
                      <Link to="/recruitment" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                        Applicant dashboard
                      </Link>
                    )}
                  </>
                ) : user && !isDevelopmentMode ? (
                  <>
                    <Link to="/apply" className="inline-flex items-center gap-2 bg-cream text-navyDeep font-semibold text-[13.5px] px-6 py-3 rounded-md hover:bg-white transition-colors">
                      Apply for Interview <ArrowRight size={15} />
                    </Link>
                    {applicant && (
                      <Link to="/recruitment" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                        Applicant dashboard
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    <DiscordAuthButton returnTo={LANDING_DISCORD_RETURN} label="Continue with Discord" />
                    <Link to="/apply" className="inline-flex items-center gap-2 border border-cream/35 text-cream font-medium text-[13.5px] px-6 py-3 rounded-md hover:bg-cream/10 transition-colors">
                      Apply for Interview <ArrowRight size={15} />
                    </Link>
                  </>
                )}
              </div>
            </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ─── faq ─── */}
      <section className="max-w-3xl mx-auto px-5 sm:px-8 py-20">
        <Reveal className="text-center">
          <div className="eyebrow mb-3">FAQ</div>
          <h2 className="font-serif text-[28px] font-semibold tracking-tight mb-10">Frequently asked questions</h2>
        </Reveal>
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
      <footer id="contact" className="bg-navyDeep text-cream">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-10">
            <Reveal>
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-md bg-cream/10 text-cream flex items-center justify-center">
                  <Landmark size={17} />
                </div>
                <div className="leading-tight">
                  <div className="text-[13.5px] font-semibold">San Andreas State Police</div>
                  <div className="text-[9.5px] uppercase tracking-micro text-cream/50">17th Street RP</div>
                </div>
              </div>
              <p className="text-[12.5px] text-cream/50 leading-relaxed">
                Service. Integrity. Commitment.
              </p>
            </div>
            </Reveal>
            <Reveal delay={100}>
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-micro text-cream/50 mb-4">Navigate</div>
              <div className="space-y-2.5">
                {navLinks.map((l) => (
                  <a key={l.href} href={l.href} className="block text-[13px] text-cream/70 hover:text-cream transition-colors">{l.label}</a>
                ))}
              </div>
            </div>
            </Reveal>
            <Reveal delay={200}>
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-micro text-cream/50 mb-4">Personnel &amp; recruitment</div>
              <div className="space-y-2.5">
                <Link to="/apply" className="flex items-center gap-2 text-[13px] text-cream/70 hover:text-cream transition-colors">
                  <ClipboardList size={13} /> Apply for Interview
                </Link>
                <Link to="/recruitment" className="flex items-center gap-2 text-[13px] text-cream/70 hover:text-cream transition-colors">
                  <UserCheck size={13} /> Applicant Dashboard
                </Link>
                <Link to="/login" className="flex items-center gap-2 text-[13px] text-cream/70 hover:text-cream transition-colors">
                  <Mail size={13} /> Personnel Login
                </Link>
              </div>
            </div>
            </Reveal>
          </div>
          <div className="mt-12 pt-6 border-t border-cream/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11.5px] text-cream/40">
              © {new Date().getFullYear()} San Andreas State Police · 17th Street RP. All rights reserved.
            </div>
            <div className="text-[11.5px] text-cream/40">
              Internal personnel records are restricted to authorized SASP accounts.
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
