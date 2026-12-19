import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isDevelopmentMode, supabase } from '../lib/supabase'
import { fetchApplicantDashboard, recheckDiscordMembership, applicantUpdateNotice } from '../lib/discord'
import { withViewTransition } from '../lib/viewTransition'
import DiscordAuthButton from '../components/DiscordAuthButton'
import {
  ApplicantDashboard,
  ApplicantDashboardApplication,
  orderedApplicationResponses,
  APPLICATION_QUESTION_NUMBERS,
} from '../types/recruitment'
import ScheduleCalendar from '../components/ScheduleCalendar'
import EventDetailModal from '../components/EventDetailModal'
import { StatusChip, Modal } from '../components/ui'
import { Spinner } from '../components/ui/spinner'
import {
  AlertCircle, ArrowLeft, CalendarDays, CheckCircle2, Clock, ExternalLink, FileText,
  Landmark, LogOut, RefreshCw, UserCheck,
} from 'lucide-react'

/** Personnel belong in the staff system · bounced there through the same
 *  view transition the public site uses for page changes. */
function ToStaffDashboard() {
  const navigate = useNavigate()
  useEffect(() => {
    withViewTransition(() => navigate('/app', { replace: true }))
  }, [navigate])
  return null
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '·'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '·'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return d.toLocaleDateString(undefined, { dateStyle: 'medium' })
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || 'A'
}

function Sk({ className = '' }: { className?: string }) {
  return <div className={`rounded bg-line/60 animate-pulse ${className}`} />
}

// Dashboard-shaped skeleton · mirrors the profile card, eligibility strip,
// schedule card and applications/timeline grid.
function RecruitmentSkeleton() {
  return (
    <div className="min-h-screen text-ink grain" role="status" aria-label="Loading recruitment dashboard">
      <div className="fixed inset-0 -z-10">
        <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-ivory/70" />
      </div>
      <header className="border-b border-lineSoft bg-surface/80 backdrop-blur sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Sk className="w-9 h-9 rounded-md" />
            <div className="space-y-1.5">
              <Sk className="h-3.5 w-36" />
              <Sk className="h-2.5 w-24" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Sk className="h-8 w-16" />
            <Sk className="h-8 w-20" />
            <Sk className="h-8 w-20" />
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-5 py-10 sm:py-14">
        {/* discord identity card */}
        <section className="card !rounded-md p-6 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Sk className="w-20 h-20 rounded-full shrink-0" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <Sk className="h-3 w-28" />
              <Sk className="h-7 w-56 max-w-full" />
              <Sk className="h-3 w-72 max-w-full" />
              <Sk className="h-5 w-40" />
            </div>
            <Sk className="h-8 w-32 self-start sm:self-center" />
          </div>
        </section>
        {/* eligibility strip */}
        <section className="card !rounded-md p-5 sm:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1 space-y-2">
              <Sk className="h-3 w-36" />
              <Sk className="h-4 w-64 max-w-full" />
            </div>
            <Sk className="h-9 w-32" />
          </div>
        </section>
        {/* schedule card */}
        <section className="card !rounded-md p-6 sm:p-7 mb-6">
          <div className="flex items-center justify-between mb-5">
            <div className="space-y-2">
              <Sk className="h-3 w-20" />
              <Sk className="h-6 w-52" />
            </div>
            <Sk className="h-3 w-44 hidden sm:block" />
          </div>
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: 14 }).map((_, i) => <Sk key={i} className="h-20 rounded-md" />)}
          </div>
        </section>
        {/* applications + timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 card !rounded-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="space-y-2">
                <Sk className="h-3 w-32" />
                <Sk className="h-6 w-40" />
              </div>
              <Sk className="h-3 w-16" />
            </div>
            <div className="space-y-4">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="rounded-lg border border-lineSoft bg-ivory/40 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <Sk className="h-4 w-48" />
                    <Sk className="h-5 w-24 rounded-full" />
                  </div>
                  <Sk className="h-3 w-full" />
                  <Sk className="h-3 w-2/3" />
                </div>
              ))}
            </div>
          </section>
          <aside className="card !rounded-md p-6">
            <Sk className="h-3 w-28 mb-4" />
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Sk className="h-3.5 w-3/4" />
                  <Sk className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}

export default function Recruitment() {
  const { user, userProfile, loading: authLoading, signOut } = useAuth()
  const [data, setData] = useState<ApplicantDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rechecking, setRechecking] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const [viewing, setViewing] = useState<ApplicantDashboardApplication | null>(null)
  const [cursor, setCursor] = useState(() => new Date())
  const [viewingEventId, setViewingEventId] = useState<string | null>(null)
  const [rsvpError, setRsvpError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const dashboard = await fetchApplicantDashboard()
      if (!dashboard.ok) throw new Error(dashboard.error || 'Could not load your recruitment dashboard.')
      setData(dashboard)
      setNotice(applicantUpdateNotice(dashboard))
      setNoticeDismissed(false)
    } catch (e: any) {
      setError(e?.message || 'Could not load your recruitment dashboard.')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      setData(null)
      setLoading(false)
      return
    }
    void load()
  }, [authLoading, load, user])

  const recheck = async () => {
    setRechecking(true)
    setError('')
    try {
      await recheckDiscordMembership()
      await load()
    } catch (e: any) {
      setError(e?.message || 'Membership recheck failed.')
    } finally {
      setRechecking(false)
    }
  }

  if (authLoading || (user && loading)) {
    return <RecruitmentSkeleton />
  }

  if (!user) {
    return (
      <div className="min-h-screen text-cream grain">
        <div className="fixed inset-0 -z-10">
          <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-navyDeep/70" />
        </div>
        <header className="border-b border-cream/10 bg-navyDeep/60 backdrop-blur">
          <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-cream/10 text-cream flex items-center justify-center"><Landmark size={17} /></div>
              <div className="leading-tight">
                <div className="text-[13.5px] font-semibold tracking-tight">San Andreas State Police</div>
                <div className="text-[9.5px] uppercase tracking-micro text-cream/50">Recruitment</div>
              </div>
            </Link>
            <Link to="/" className="btn-ghost btn-sm !border-cream/20 !bg-cream/5 !text-cream/80 hover:!text-cream"><ArrowLeft size={13} /> Back</Link>
          </div>
        </header>
        <main className="max-w-2xl mx-auto px-5 py-16">
          <div className="card !rounded-md p-8 sm:p-10 text-center">
            <div className="eyebrow mb-2">Applicant portal</div>
            <h1 className="font-serif text-[30px] font-semibold tracking-tight mb-3">Sign in with Discord</h1>
            <p className="text-[14px] text-inkSoft leading-relaxed mb-7">
              SASP recruitment requires Discord authentication and membership in the official SASP Discord server.
              Your Discord ID is used as your permanent applicant identity.
            </p>
            <DiscordAuthButton returnTo="/recruitment" className="flex justify-center" />
            {isDevelopmentMode && <div className="mt-4 text-[12px] text-muted">Demo mode cannot authenticate with Discord.</div>}
          </div>
        </main>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="min-h-screen text-ink grain">
        <div className="fixed inset-0 -z-10">
          <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-ivory/70" />
        </div>
        <main className="max-w-2xl mx-auto px-5 py-16">
          <div className="card !rounded-md p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-brickSoft text-brick flex items-center justify-center mx-auto mb-4"><AlertCircle size={22} /></div>
            <h1 className="font-serif text-[24px] font-semibold mb-2">Dashboard unavailable</h1>
            <p className="text-[13.5px] text-muted mb-6">{error}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn-primary" onClick={() => void load()}>Retry</button>
              <DiscordAuthButton returnTo="/recruitment" label="Sign in with Discord again" />
              <button className="btn-ghost" onClick={() => void signOut()}>Sign out</button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (!data?.profile) return null
  const profile = data.profile
  const applications = [...(data.applications || [])].sort((a, b) => b.applied_at.localeCompare(a.applied_at))
  const history = [...(data.history || [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const restrictions = data.restrictions || []
  const eligibility = data.eligibility
  const isMember = profile.membership_status === 'member'
  // Separated personnel (resigned/terminated) count as applicants again —
  // the personnel block only applies while they still hold active service.
  const isLinkedPersonnel = (!!profile.personnel_id && profile.personnel_separated !== true) || eligibility?.reason === 'personnel'
  // Personnel belong in the staff system — the applicant portal (and its
  // schedule notices) is for non-personnel applicants only.
  if (userProfile) return <ToStaffDashboard />
  // Staged schedule visibility for non-personnel:
  //   0 · awaiting review (or no approved application) → no calendar
  //   1 · accepted / interviewee → interview events only
  //   2 · trainee → interview + academy events
  //   3 · personnel → all published events
  const isPersonnel = isLinkedPersonnel
  const scheduleStage = isPersonnel ? 3
    : applications.some((a) => a.status === 'trainee') ? 2
    : applications.some((a) => a.status === 'accepted' || a.status === 'interviewee') ? 1
    : 0
  const scheduleEvents = (data.events || []).filter((e) =>
    scheduleStage === 3 ? true
    : scheduleStage === 2 ? e.kind === 'interview' || e.kind === 'academy'
    : e.kind === 'interview')
  const showSchedule = scheduleStage >= 1
  const viewingEvent = viewingEventId ? scheduleEvents.find((e) => e.id === viewingEventId) || null : null

  const toggleAttend = async (attend: boolean) => {
    if (!viewingEvent) return
    setRsvpError('')
    try {
      const { data: result, error } = await supabase.rpc('applicant_event_rsvp', {
        p_event_id: viewingEvent.id,
        p_attending: attend,
      })
      if (error) throw error
      if (!result?.ok) throw new Error(result?.error || 'Could not update attendance.')
      await load()
    } catch (e: any) {
      setRsvpError(e?.message || 'Could not update attendance. Please try again.')
    }
  }

  return (
    <div className="min-h-screen text-ink grain">
      {/* backdrop · same precinct photo as the login/application pages */}
      <div className="fixed inset-0 -z-10">
        <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-ivory/70" />
      </div>
      <header className="border-b border-lineSoft bg-surface/80 backdrop-blur sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-navyDeep text-cream flex items-center justify-center"><Landmark size={17} /></div>
            <div className="leading-tight">
              <div className="text-[13.5px] font-semibold tracking-tight">San Andreas State Police</div>
              <div className="text-[9.5px] uppercase tracking-micro text-muted">Applicant dashboard</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/" className="btn-ghost btn-sm"><ArrowLeft size={13} /> Back</Link>
            <Link to="/apply" className="btn-ghost btn-sm">Application</Link>
            <button className="btn-ghost btn-sm" onClick={() => void signOut()}><LogOut size={13} /> Sign out</button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-10 sm:py-14">
        {error && (
          <div className="mb-5 rounded-lg border border-brick/20 bg-brickSoft/60 px-4 py-3 text-[13px] text-brick flex items-center gap-2">
            <AlertCircle size={15} /> {error}
          </div>
        )}

        <Modal
          open={!!notice && !noticeDismissed}
          onClose={() => setNoticeDismissed(true)}
          title="Application update"
        >
          <div className="flex items-start gap-2.5 text-[13.5px] text-ink leading-relaxed">
            <CheckCircle2 size={16} className="text-accent mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        </Modal>

        <section className="card !rounded-md p-6 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="w-20 h-20 rounded-full border border-lineSoft bg-ivory" />
            ) : (
              <div className="w-20 h-20 rounded-full bg-navyDeep text-cream flex items-center justify-center text-[22px] font-semibold">{initials(profile.server_nickname || profile.discord_username)}</div>
            )}
            <div className="min-w-0 flex-1">
              <div className="eyebrow mb-1">Discord identity</div>
              <h1 className="font-serif text-[28px] font-semibold tracking-tight truncate">{profile.server_nickname || profile.discord_global_name || profile.discord_username}</h1>
              <div className="text-[13px] text-muted mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {profile.discord_global_name && <span>Display name · {profile.discord_global_name}</span>}
                <span className="font-mono">@{profile.discord_username || 'unknown'}</span>
                <span className="font-mono text-[11px]">ID {profile.discord_user_id}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <StatusChip status={isMember ? 'Active' : profile.membership_status === 'not_member' ? 'Suspended' : 'Pending Review'} />
                <span className="text-[12px] text-muted">
                  {isMember ? `Verified ${formatDateTime(profile.membership_verified_at)}` : profile.membership_status === 'not_member' ? 'Not a server member' : 'Verification unavailable'}
                </span>
              </div>
            </div>
            <button className="btn-ghost btn-sm self-start sm:self-center" onClick={() => void recheck()} disabled={rechecking}>
              {rechecking ? <Spinner className="h-[13px] w-[13px]" /> : <RefreshCw size={13} />} Recheck membership
            </button>
          </div>
        </section>

        {!isMember && (
          <section className="card !rounded-md p-6 sm:p-8 mb-6 border-brick/30">
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-brickSoft text-brick flex items-center justify-center shrink-0"><AlertCircle size={20} /></div>
              <div className="flex-1">
                <h2 className="font-serif text-[22px] font-semibold">SASP Discord membership required</h2>
                <p className="text-[13.5px] text-inkSoft leading-relaxed mt-1">
                  {profile.membership_status === 'unknown'
                    ? 'Your Discord membership could not be verified right now. Recheck membership or try again later.'
                    : 'You authenticated with Discord, but you are not currently a member of the required SASP Discord server. Join the server, then recheck membership to continue your application.'}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href={profile.invite_url || 'https://discord.gg/UCYNfZkaSg'} target="_blank" rel="noreferrer" className="btn-primary">
                    <ExternalLink size={14} /> Join Discord Server
                  </a>
                  <button className="btn-ghost" onClick={() => void recheck()} disabled={rechecking}>I joined · recheck</button>
                </div>
              </div>
            </div>
          </section>
        )}

        {eligibility && (
          <section className="card !rounded-md p-5 sm:p-6 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1">
                <div className="eyebrow mb-1">Reapplication eligibility</div>
                {isLinkedPersonnel ? (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><AlertCircle size={16} className="text-brick" /> Personnel accounts cannot submit recruitment applications — use the staff dashboard instead.</div>
                ) : !isMember ? (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><AlertCircle size={16} className="text-brick" /> Join the SASP Discord server above to check your application eligibility.</div>
                ) : eligibility.can_apply ? (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><CheckCircle2 size={16} className="text-sage" /> You are eligible to submit a new application.</div>
                ) : eligibility.reason === 'open_application' ? (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><Clock size={16} className="text-amber" /> You already have an open application. You can view it below without submitting another.</div>
                ) : eligibility.permanent ? (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><AlertCircle size={16} className="text-brick" /> A permanent recruitment restriction is on file. Contact authorized staff if you believe this is incorrect.</div>
                ) : (
                  <div className="text-[14px] text-inkSoft flex items-center gap-2"><Clock size={16} className="text-amber" /> You can reapply on {formatDate(eligibility.eligible_on)} {eligibility.days_remaining} day{eligibility.days_remaining === 1 ? '' : 's'} remaining.</div>
                )}
              </div>
              {!isLinkedPersonnel && isMember && eligibility.can_apply && (
                <Link to="/apply" className="btn-primary"><FileText size={14} /> Start application</Link>
              )}
              {isMember && eligibility.reason === 'open_application' && applications.length > 0 && (
                <a href="#applications" className="btn-ghost lg:hidden"><UserCheck size={14} /> View applications</a>
              )}
            </div>
          </section>
        )}

        {showSchedule && (
          <section className="card !rounded-md p-6 sm:p-7 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
              <div>
                <div className="eyebrow mb-1">Schedule</div>
                <h2 className="font-serif text-[22px] font-semibold flex items-center gap-2">
                  <CalendarDays size={19} className="text-accent" /> {scheduleStage === 1 ? 'Interview schedule' : 'Interviews & academy'}
                </h2>
              </div>
              <span className="text-[12px] text-muted">Times shown in your local timezone</span>
            </div>
            <ScheduleCalendar
              events={scheduleEvents}
              cursor={cursor}
              onCursorChange={setCursor}
              onSelectEvent={(ev) => { setViewingEventId(ev.id); setRsvpError('') }}
              eventMeta={(ev) => {
                const parts: string[] = []
                if (ev.host) parts.push(`by ${ev.host}`)
                if (ev.location) parts.push(ev.location)
                if (ev.attendee_count) parts.push(`${ev.attendee_count} attending`)
                return parts.join(' · ')
              }}
            />
            {scheduleEvents.length === 0 && (
              <div className="mt-4 text-[12.5px] text-muted text-center">
                {scheduleStage === 1
                  ? 'No interview dates published yet — check back once your interview is scheduled.'
                  : 'No published events right now — check back as interview and academy dates are announced.'}
              </div>
            )}
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section id="applications" className="lg:col-span-2 card !rounded-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="eyebrow">Application history</div>
                <h2 className="font-serif text-[22px] font-semibold mt-1">Your applications</h2>
              </div>
              <span className="text-[12px] text-muted">{applications.length} record{applications.length === 1 ? '' : 's'}</span>
            </div>
            {applications.length === 0 ? (
              <div className="rounded-lg border border-dashed border-lineSoft bg-ivory/50 px-5 py-10 text-center">
                <FileText size={22} className="mx-auto text-muted mb-3" />
                <div className="text-[14px] font-semibold">No applications yet</div>
                <div className="text-[12.5px] text-muted mt-1">Submit your first SASP interview application when you are eligible.</div>
              </div>
            ) : (
              <div className="space-y-4">
                {applications.map((app) => <ApplicationCard key={app.id} app={app} onView={() => setViewing(app)} />)}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <section className="card !rounded-md p-6">
              <div className="eyebrow mb-4">Status timeline</div>
              {history.length === 0 ? (
                <div className="text-[13px] text-muted">No status updates yet.</div>
              ) : (
                <ol className="space-y-4">
                  {history.map((event) => (
                    <li key={event.id} className="relative pl-5">
                      <span className="absolute left-0 top-1.5 w-2 h-2 rounded-full bg-accent" />
                      <div className="text-[13px] font-semibold">{event.label}</div>
                      {event.note && <div className="text-[12px] text-muted mt-0.5">{event.note}</div>}
                      <div className="text-[11px] text-muted mt-0.5">{formatDateTime(event.created_at)}</div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {restrictions.length > 0 && (
              <section className="card !rounded-md p-6">
                <div className="eyebrow mb-4">Restrictions</div>
                <div className="space-y-3">
                  {restrictions.map((r) => (
                    <div key={r.id} className="rounded-lg border border-lineSoft bg-ivory/50 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-[13px] font-semibold">{r.permanent ? 'Permanent restriction' : 'Reapplication restriction'}</div>
                        <StatusChip status={r.active ? (r.permanent ? 'Permanent Restriction' : 'Active Restriction') : 'Expired'} />
                      </div>
                      <div className="text-[12px] text-muted mt-1.5">
                        Denied {formatDate(r.denied_on)} · {r.permanent ? 'No automatic eligibility date' : `Eligible ${formatDate(r.eligible_on)}`}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      </main>

      <ApplicationAnswersModal app={viewing} onClose={() => setViewing(null)} />
      <EventDetailModal
        event={viewingEvent}
        audience="applicant"
        attendees={(viewingEvent?.attendees || []).map((name, i) => ({ id: `staff-${i}`, name, status: 'going' as const }))}
        myStatus={viewingEvent?.my_status || null}
        onRsvp={toggleAttend}
        actionError={rsvpError || null}
        onClose={() => { setViewingEventId(null); setRsvpError('') }}
      />
    </div>
  )
}

function ApplicationCard({ app, onView }: { app: ApplicantDashboardApplication; onView: () => void }) {
  return (
    <article className="rounded-lg border border-lineSoft bg-ivory/40 p-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <div className="font-mono text-[12px] text-muted">{app.reference}</div>
          <div className="font-serif text-[18px] font-semibold mt-1">{app.status_label}</div>
          <div className="text-[12.5px] text-muted mt-1">Submitted {formatDateTime(app.applied_at)}</div>
        </div>
        <StatusChip status={app.status_label} />
      </div>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
        {app.interview_scheduled_at && (
          <div className="rounded-md bg-surface border border-lineSoft px-3 py-2">
            <div className="text-[10.5px] uppercase tracking-micro text-muted">Interview scheduled</div>
            <div className="text-inkSoft mt-0.5">{formatDateTime(app.interview_scheduled_at)}</div>
          </div>
        )}
        {app.interview_completed_at && (
          <div className="rounded-md bg-surface border border-lineSoft px-3 py-2">
            <div className="text-[10.5px] uppercase tracking-micro text-muted">Interview completed</div>
            <div className="text-inkSoft mt-0.5">{formatDateTime(app.interview_completed_at)}</div>
          </div>
        )}
        {app.decided_at && (
          <div className="rounded-md bg-surface border border-lineSoft px-3 py-2">
            <div className="text-[10.5px] uppercase tracking-micro text-muted">Decision date</div>
            <div className="text-inkSoft mt-0.5">{formatDate(app.decided_at)}</div>
          </div>
        )}
      </div>
      {app.applicant_message && (
        <div className="mt-4 rounded-md border border-accent/20 bg-accentSoft/50 px-3.5 py-2.5 text-[13px] text-inkSoft whitespace-pre-wrap break-words">
          {app.applicant_message}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <button className="btn-ghost btn-sm" onClick={onView}><FileText size={13} /> View submitted answers</button>
      </div>
    </article>
  )
}

function ApplicationAnswersModal({ app, onClose }: { app: ApplicantDashboardApplication | null; onClose: () => void }) {
  const responses = orderedApplicationResponses(app?.responses)
  return (
    <Modal open={!!app} onClose={onClose} title={app ? `Application ${app.reference}` : ''}>
      {app && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={app.status_label} />
            <span className="text-[12px] text-muted">Submitted {formatDateTime(app.applied_at)}</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-[12.5px]">
            <div className="rounded-md bg-ivory border border-lineSoft px-3 py-2">
              <div className="text-[10.5px] uppercase tracking-micro text-muted">Age</div>
              <div className="text-inkSoft mt-0.5">{app.age ?? '·'}</div>
            </div>
            <div className="rounded-md bg-ivory border border-lineSoft px-3 py-2">
              <div className="text-[10.5px] uppercase tracking-micro text-muted">Region</div>
              <div className="text-inkSoft mt-0.5">{app.region || '·'}</div>
            </div>
            <div className="rounded-md bg-ivory border border-lineSoft px-3 py-2">
              <div className="text-[10.5px] uppercase tracking-micro text-muted">Timezone</div>
              <div className="text-inkSoft mt-0.5">{app.timezone || '·'}</div>
            </div>
          </div>
          {app.applicant_message && (
            <div className="rounded-md border border-accent/20 bg-accentSoft/50 px-3.5 py-2.5 text-[13px] text-inkSoft whitespace-pre-wrap break-words">
              {app.applicant_message}
            </div>
          )}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-3">Your answers</div>
            {responses.length === 0 ? (
              <div className="text-[13px] text-muted">No responses recorded.</div>
            ) : (
              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
                {responses.map(([q, a]) => {
                  const qnum = APPLICATION_QUESTION_NUMBERS[q]
                  return (
                    <div key={q}>
                      <div className="text-[12px] font-medium text-muted mb-1">{qnum ? `${qnum}. ` : ''}{q}</div>
                      <div className="text-[13.5px] text-inkSoft whitespace-pre-wrap break-words">{a}</div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
