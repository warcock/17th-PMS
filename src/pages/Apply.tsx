import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isDevelopmentMode } from '../lib/supabase'
import {
  fetchApplicantDashboard,
  recheckDiscordMembership,
  submitApplicantApplication,
} from '../lib/discord'
import DiscordAuthButton from '../components/DiscordAuthButton'
import { withViewTransition } from '../lib/viewTransition'
import { Spinner } from '../components/ui/spinner'
import FoldSend from '../components/FoldSend'
import { ApplicantDashboard } from '../types/recruitment'
import {
  Landmark, ArrowLeft, CheckCircle2, AlertCircle, RefreshCw, ExternalLink, FileText,
} from 'lucide-react'

// ─── Official SASP interview application · question order matches the
// department's standard form. Discord identity is verified server-side and is
// not editable on this form.
const QUESTIONS = {
  discord: 'What is your Discord Name and ID?',
  age: 'What is your (Out of Character) Age?',
  inCityName: 'In-city name (IC)',
  region: 'What region are you in? (North America / Europe / Asia etc…)',
  timezone: 'Timezone',
  whyJoin: 'Why do you want to join SASP?',
  leExperience: 'Do you have any previous police roleplay experience? If so, please elaborate.',
  otherCharacter: 'Do you have another character in city? If yes, is he/she a criminal or gang member? What is their name? If your soul is in a gang, what gang are they affiliated with?',
  recording: 'Are you capable of recording your gameplay sessions? This is required for all officers.',
  interviewAccept: 'You might be required to do an in City interview, do you accept that?',
  rpRules: 'Do you accept RP over Ruleplay and Win conditions?',
  rulesAck: 'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?',
  rulesExplanation: 'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?',
} as const

// UTC offsets in 30-minute steps · stored as "UTC+7" style values so the
// trainee queue's local-time helpers can resolve them
const TIMEZONES = (() => {
  const out: string[] = []
  for (let m = -12 * 60; m <= 14 * 60; m += 30) {
    const sign = m < 0 ? '-' : '+'
    const abs = Math.abs(m)
    const h = Math.floor(abs / 60)
    const mm = abs % 60
    out.push(`UTC${sign}${h}${mm ? `:${String(mm).padStart(2, '0')}` : ''}`)
  }
  return out
})()

const YES_NO = ['Yes', 'No'] as const

// public recruitment surfaces share the landing page's near-black identity
const PANEL = 'border border-white/[0.1] bg-[#10151f] rounded-sm'
const BTN_P = 'inline-flex items-center gap-2 bg-[#ece8df] text-[#0a0c11] font-semibold text-[13px] px-5 py-2.5 rounded-sm hover:bg-white transition-colors'
const BTN_G = 'inline-flex items-center gap-2 border border-white/20 text-[#ece8df] font-medium text-[13px] px-5 py-2.5 rounded-sm hover:bg-white/5 hover:border-white/35 transition-colors'
const KICKER = 'font-mono text-[10.5px] uppercase tracking-[0.3em] text-[#66707e]'
const QLABEL = 'block text-[13.5px] font-medium text-[#ece8df] mb-2 leading-snug'

interface FormState {
  age: string
  inCityName: string
  region: string
  whyJoin: string
  leExperience: string
  otherCharacter: string
  recording: string
  interviewAccept: string
  rpRules: string
  rulesAck: string
  rulesExplanation: string
  timezone: string
}

const EMPTY: FormState = {
  age: '', inCityName: '', region: '', timezone: '',
  whyJoin: '', leExperience: '', otherCharacter: '',
  recording: '', interviewAccept: '', rpRules: '', rulesAck: '', rulesExplanation: '',
}

function wordCount(s: string) {
  return s.trim() ? s.trim().split(/\s+/).length : 0
}

/** Applicants with an application already in the pipeline are sent to their
 *  recruitment dashboard through the public site's view transition. */
function ToRecruitmentDashboard() {
  const navigate = useNavigate()
  useEffect(() => {
    withViewTransition(() => navigate('/recruitment', { replace: true }))
  }, [navigate])
  return null
}

export default function Apply() {
  const { user, userProfile, personnelId, loading: authLoading } = useAuth()
  const [dashboard, setDashboard] = useState<ApplicantDashboard | null>(null)
  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [dashboardError, setDashboardError] = useState('')
  const [rechecking, setRechecking] = useState(false)

  const [form, setForm] = useState<FormState>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [serverError, setServerError] = useState('')
  const [submitted, setSubmitted] = useState<{ ref: string } | null>(null)
  const resultRef = useRef<{ ref: string } | null>(null)

  const loadDashboard = useCallback(async () => {
    setDashboardLoading(true)
    setDashboardError('')
    try {
      const data = await fetchApplicantDashboard()
      if (!data.ok) throw new Error(data.error || 'Could not load your applicant profile.')
      setDashboard(data)
    } catch (e: any) {
      setDashboard(null)
      setDashboardError(e?.message || 'Could not load your applicant profile.')
    } finally {
      setDashboardLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user || isDevelopmentMode) {
      setDashboard(null)
      setDashboardLoading(false)
      return
    }
    void loadDashboard()
  }, [authLoading, loadDashboard, user])

  const recheck = async () => {
    setRechecking(true)
    setDashboardError('')
    try {
      await recheckDiscordMembership()
      await loadDashboard()
    } catch (e: any) {
      setDashboardError(e?.message || 'Membership recheck failed.')
    } finally {
      setRechecking(false)
    }
  }

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setErrors((er) => ({ ...er, [k]: undefined }))
  }

  const profile = dashboard?.profile
  const eligibility = dashboard?.eligibility
  const isMember = profile?.membership_status === 'member'
  // Separated personnel (resigned/terminated) may reapply — the personnel
  // block only applies while they still hold active service.
  const isPersonnel = (!!personnelId || !!userProfile?.personnel_id) && dashboard?.profile?.personnel_separated !== true

  const validate = (): boolean => {
    const er: typeof errors = {}
    const age = parseInt(form.age, 10)
    if (!form.age || isNaN(age) || age < 18 || age > 120) er.age = 'Applicants must be at least 18 years old.'
    if (!form.inCityName.trim()) er.inCityName = 'Enter the name your character uses in the city.'
    if (!form.region.trim()) er.region = 'Enter your region (e.g. North America, Europe, Asia).'
    if (!form.timezone) er.timezone = 'Select your timezone.'
    const words = wordCount(form.whyJoin)
    if (words < 40) er.whyJoin = `Minimum 40 words — you have ${words}.`
    if (!form.recording) er.recording = 'Please answer.'
    if (!form.interviewAccept) er.interviewAccept = 'Please answer.'
    if (!form.rpRules) er.rpRules = 'Please answer.'
    if (!form.rulesAck) er.rulesAck = 'Please answer.'
    if (form.rulesExplanation.trim().length < 40) er.rulesExplanation = 'Please explain each rule in your own words.'
    setErrors(er)
    return Object.keys(er).length === 0
  }

  // Returns a promise so FoldSend can drive its fold/send animation states.
  // On success the reference is stashed in resultRef; the caller decides when
  // to swap to the confirmation screen (after the animation finishes).
  const sendApplication = async (): Promise<void> => {
    setServerError('')
    resultRef.current = null
    if (!validate()) throw new Error('validation failed')
    if (!profile || !isMember) {
      setServerError('Discord authentication and SASP server membership are required before submitting.')
      throw new Error('not verified')
    }
    if (!eligibility?.can_apply) {
      setServerError(eligibility?.reason === 'personnel'
        ? 'SASP personnel cannot submit recruitment applications.'
        : 'You are not currently eligible to submit a new application.')
      throw new Error('not eligible')
    }
    try {
      const data = await submitApplicantApplication({
        age: parseInt(form.age, 10),
        region: form.region.trim(),
        timezone: form.timezone,
        responses: {
          [QUESTIONS.discord]: `${profile.discord_global_name || profile.discord_username} · @${profile.discord_username} · ID ${profile.discord_user_id}`,
          [QUESTIONS.age]: form.age,
          [QUESTIONS.inCityName]: form.inCityName.trim(),
          [QUESTIONS.region]: form.region.trim(),
          [QUESTIONS.timezone]: form.timezone,
          [QUESTIONS.whyJoin]: form.whyJoin.trim(),
          [QUESTIONS.leExperience]: form.leExperience.trim() || 'None',
          [QUESTIONS.otherCharacter]: form.otherCharacter.trim() || 'None',
          [QUESTIONS.recording]: form.recording,
          [QUESTIONS.interviewAccept]: form.interviewAccept,
          [QUESTIONS.rpRules]: form.rpRules,
          [QUESTIONS.rulesAck]: form.rulesAck,
          [QUESTIONS.rulesExplanation]: form.rulesExplanation.trim(),
        },
      })
      resultRef.current = { ref: data.reference || 'Submitted' }
    } catch (e: any) {
      const data = e?.data
      if (data?.membership_status === 'not_member') {
        setServerError('You must be a member of the SASP Discord server to submit an application.')
      } else {
        setServerError(e?.message || 'Submission failed. Please try again.')
      }
      throw e
    }
  }

  // Enter-key submission path — same flow, swaps to confirmation immediately.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await sendApplication()
      if (resultRef.current) setSubmitted(resultRef.current)
    } catch { /* errors surfaced via field errors / serverError */ }
  }

  const err = (k: keyof FormState) => errors[k] && (
    <div className="text-[11.5px] text-brick mt-1 flex items-center gap-1"><AlertCircle size={11} />{errors[k]}</div>
  )

  const yesNo = (k: 'recording' | 'interviewAccept' | 'rpRules' | 'rulesAck', label: string, q: number) => (
    <div>
      <div className={QLABEL}>
        <span className="text-[#66707e] font-mono text-[11px] mr-2">{q}.</span>{label}
      </div>
      <div className="flex gap-2">
        {YES_NO.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => { setForm((f) => ({ ...f, [k]: v })); setErrors((er) => ({ ...er, [k]: undefined })) }}
            className={`px-5 py-2 rounded-sm border text-[12.5px] font-medium transition-colors ${
              form[k] === v
                ? 'border-[#8fb0d4]/60 bg-[#8fb0d4]/10 text-[#ece8df]'
                : 'border-white/15 bg-white/[0.03] text-[#a3adbb] hover:border-white/30 hover:text-[#ece8df]'
            }`}
          >
            {v}
          </button>
        ))}
      </div>
      {err(k)}
    </div>
  )

  const gate = () => {
    if (authLoading || dashboardLoading) {
      return (
        <div className={`${PANEL} p-12 text-center`}>
          <Spinner className="mx-auto mb-4 h-[22px] w-[22px] text-[#8fb0d4]" />
          <div className="text-[13.5px] text-[#a3adbb]">Verifying your Discord applicant profile…</div>
        </div>
      )
    }

    if (!user || isDevelopmentMode || !dashboard) {
      return (
        <div className={`${PANEL} p-8 sm:p-12 text-center`}>
          <div className={`${KICKER} mb-3`}>Discord verification</div>
          <h2 className="font-display text-[26px] font-extrabold tracking-[-0.01em] text-[#ece8df] mb-3">Continue with Discord</h2>
          <p className="text-[14px] text-[#a3adbb] leading-relaxed max-w-md mx-auto mb-7">
            SASP recruitment requires Discord sign-in and membership in the official SASP Discord server.
            {dashboardError ? ` ${dashboardError}` : ''}
          </p>
          <DiscordAuthButton returnTo="/apply" className="flex justify-center" />
          {dashboardError && !user && <div className="mt-3 text-[12px] text-[#66707e]">If you already signed in, your session may have expired.</div>}
        </div>
      )
    }

    if (isPersonnel) {
      return (
        <div className={`${PANEL} p-8 sm:p-12 text-center`}>
          <div className="w-12 h-12 rounded-full bg-[#8fb0d4]/10 text-[#8fb0d4] flex items-center justify-center mx-auto mb-5"><Landmark size={22} /></div>
          <div className={`${KICKER} mb-3`}>Personnel account</div>
          <h2 className="font-display text-[26px] font-extrabold tracking-[-0.01em] text-[#ece8df] mb-3">You're already SASP personnel</h2>
          <p className="text-[14px] text-[#a3adbb] leading-relaxed max-w-md mx-auto mb-7">
            Interview applications are for recruitment candidates only. Your personnel account
            already has access to the staff dashboard.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/app" className={BTN_P}><ExternalLink size={14} /> Staff dashboard</Link>
            <Link to="/" className={BTN_G}>Back to home</Link>
          </div>
        </div>
      )
    }

    if (!isMember) {
      const invite = profile?.invite_url || 'https://discord.gg/UCYNfZkaSg'
      return (
        <div className={`${PANEL} p-8 sm:p-10`}>
          <div className="flex flex-col sm:flex-row gap-6">
            {profile?.avatar_url && <img src={profile.avatar_url} alt="" className="w-20 h-20 rounded-full border border-white/15 bg-white/[0.04] shrink-0" />}
            <div className="flex-1">
              <div className={`${KICKER} mb-3`}>Membership required</div>
              <h2 className="font-display text-[24px] font-extrabold tracking-[-0.01em] text-[#ece8df]">Join the SASP Discord server</h2>
              <p className="text-[14px] text-[#a3adbb] leading-relaxed mt-3">
                {profile?.membership_status === 'unknown'
                  ? 'Your Discord account is authenticated, but SASP server membership could not be verified right now. Recheck membership or try again later.'
                  : `Your Discord account is authenticated${profile?.server_nickname ? ` as ${profile.server_nickname}` : ''}, but you are not a member of the required SASP Discord server. Membership is verified server-side before an application can be submitted.`}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href={invite} target="_blank" rel="noreferrer" className={BTN_P}><ExternalLink size={14} /> Join Discord Server</a>
                <button className={BTN_G} onClick={() => void recheck()} disabled={rechecking}>
                  {rechecking ? <Spinner className="h-[13px] w-[13px]" /> : <RefreshCw size={13} />} I joined · recheck
                </button>
                <Link to="/recruitment" className={BTN_G}>View dashboard</Link>
              </div>
            </div>
          </div>
        </div>
      )
    }

    if (!eligibility?.can_apply) {
      // already submitted · send them straight to their recruitment dashboard
      if (eligibility?.reason === 'open_application') {
        return <ToRecruitmentDashboard />
      }
      return (
        <div className={`${PANEL} p-8 sm:p-12 text-center`}>
          <div className="w-12 h-12 rounded-full bg-[#d4a050]/10 text-[#d4a050] flex items-center justify-center mx-auto mb-5"><AlertCircle size={22} /></div>
          <div className={`${KICKER} mb-3`}>Application status</div>
          <h2 className="font-display text-[26px] font-extrabold tracking-[-0.01em] text-[#ece8df] mb-3">You cannot submit right now</h2>
          <p className="text-[14px] text-[#a3adbb] leading-relaxed max-w-md mx-auto mb-7">
            {eligibility?.reason === 'personnel'
              ? 'SASP personnel cannot submit recruitment applications — use your staff dashboard instead.'
              : eligibility?.permanent
                ? 'A permanent recruitment restriction is on file for this Discord account.'
                : `Your next eligible application date is ${eligibility?.eligible_on ? new Date(eligibility.eligible_on + 'T00:00:00Z').toLocaleDateString() : 'pending'}${eligibility?.days_remaining ? ` (${eligibility.days_remaining} day${eligibility.days_remaining === 1 ? '' : 's'} remaining)` : ''}.`}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/recruitment" className={BTN_P}><FileText size={14} /> View recruitment dashboard</Link>
            <DiscordAuthButton returnTo="/apply" label="Re-authenticate Discord" />
          </div>
        </div>
      )
    }

    return null
  }

  const canRenderForm = !authLoading && !dashboardLoading && !!user && !isDevelopmentMode && !isPersonnel && !!dashboard && isMember && !!eligibility?.can_apply

  return (
    <div className="min-h-screen text-ink grain">
      {/* hero backdrop · same precinct photo treatment as the login page */}
      <div className="fixed inset-0 -z-10">
        <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-[#080a0f]/88" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#080a0f]/70 via-[#080a0f]/30 to-[#080a0f]" />
        <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_220px_rgb(4_6_10/0.75)]" />
      </div>

      <header className="border-b border-white/[0.08] bg-[#080a0f]/70 backdrop-blur sticky top-0 z-40">
        <div className="max-w-3xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-cream/10 text-cream flex items-center justify-center">
              <Landmark size={17} />
            </div>
            <div className="leading-tight">
              <div className="text-[13.5px] font-semibold tracking-tight text-cream">San Andreas State Police</div>
              <div className="text-[9.5px] uppercase tracking-micro text-cream/50">Interview application</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            {user && !isDevelopmentMode && (
              <Link to="/recruitment" className="inline-flex items-center gap-1.5 border border-white/15 bg-white/5 text-[#a3adbb] hover:text-[#ece8df] hover:border-white/30 transition-colors rounded px-2.5 py-1.5 text-[12px] font-medium">Dashboard</Link>
            )}
            <Link to="/" className="inline-flex items-center gap-1.5 border border-white/15 bg-white/5 text-[#a3adbb] hover:text-[#ece8df] hover:border-white/30 transition-colors rounded px-2.5 py-1.5 text-[12px] font-medium"><ArrowLeft size={13} /> Back</Link>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-12 sm:py-16">
        {submitted ? (
          <div className={`${PANEL} p-10 sm:p-14 text-center`}>
            <div className="w-14 h-14 rounded-full bg-[#6eb482]/10 text-[#8fd3ae] flex items-center justify-center mx-auto mb-6">
              <CheckCircle2 size={26} />
            </div>
            <div className={KICKER}>Application received</div>
            <h1 className="font-display text-[30px] font-extrabold tracking-[-0.01em] text-[#ece8df] mt-2 mb-3">Thank you for applying</h1>
            <p className="text-[14px] text-[#a3adbb] leading-relaxed max-w-md mx-auto mb-6">
              Your interview application has been submitted and is now under review by the SASP
              recruitment team. Keep your application reference handy — you may be contacted on
              Discord regarding next steps.
            </p>
            <div className="inline-block border border-white/[0.12] bg-white/[0.04] rounded-sm px-6 py-4 mb-8">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#66707e] mb-1">Application reference</div>
              <div className="font-mono text-[18px] font-semibold text-[#ece8df] tracking-wide">{submitted.ref}</div>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/recruitment" className={BTN_P}>View recruitment dashboard</Link>
              <Link to="/" className={BTN_G}>Return to SASP home</Link>
            </div>
          </div>
        ) : canRenderForm && profile ? (
          <>
            <div className="mb-8">
              <div className={`${KICKER} mb-3`}>01 — Recruitment</div>
              <h1 className="font-display text-[34px] font-extrabold tracking-[-0.02em] text-[#ece8df]">Interview application</h1>
              <p className="text-[14px] text-[#a3adbb] mt-3 leading-relaxed max-w-xl">
                Signed in as <span className="text-[#ece8df] font-medium">{profile.server_nickname || profile.discord_global_name || profile.discord_username}</span>.
                Please answer every question honestly and completely. Your application is reviewed
                only by authorized recruitment staff — it is never visible to the public.
              </p>
            </div>

            <form onSubmit={submit} className={`${PANEL} p-6 sm:p-9 space-y-8`} noValidate>
              {/* 1 · verified Discord identity */}
              <div className="rounded-sm border border-white/[0.08] bg-white/[0.03] px-4 py-3.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#ece8df] mb-1">
                  <CheckCircle2 size={14} className="text-[#8fd3ae]" />
                  <span><span className="text-[#66707e] font-mono text-[11px] mr-1.5">1.</span>Discord identity verified</span>
                </div>
                <div className="text-[12.5px] text-[#66707e] font-mono">
                  {profile.discord_global_name || profile.discord_username} · @{profile.discord_username} · ID {profile.discord_user_id}
                  {profile.server_nickname ? ` · Server nickname ${profile.server_nickname}` : ''}
                </div>
              </div>

              {/* 2 · age */}
              <div className="sm:max-w-[220px]">
                <label className={QLABEL} htmlFor="f-age"><span className="text-[#66707e] font-mono text-[11px] mr-2">2.</span>What is your (Out of Character) Age?</label>
                <input id="f-age" className="input" type="number" min={18} max={120} value={form.age} onChange={set('age')} placeholder="e.g. 24" />
                {err('age')}
              </div>

              {/* 3 · IC name */}
              <div>
                <label className={QLABEL} htmlFor="f-inCityName"><span className="text-[#66707e] font-mono text-[11px] mr-2">3.</span>What is your IC (In city name)?</label>
                <input id="f-inCityName" className="input" value={form.inCityName} onChange={set('inCityName')} placeholder="Character name used in the city" maxLength={80} />
                {err('inCityName')}
              </div>

              {/* 4 · region */}
              <div>
                <label className={QLABEL} htmlFor="f-region"><span className="text-[#66707e] font-mono text-[11px] mr-2">4.</span>What region are you in? (North America / Europe / Asia etc…)</label>
                <input id="f-region" className="input" value={form.region} onChange={set('region')} placeholder="e.g. Europe" maxLength={80} />
                {err('region')}
              </div>

              {/* timezone (not on the paper form · feeds trainee scheduling) */}
              <div className="sm:max-w-[320px]">
                <label className={QLABEL} htmlFor="f-timezone">Timezone</label>
                <select id="f-timezone" className="input" value={form.timezone} onChange={set('timezone')}>
                  <option value="">Select timezone…</option>
                  {TIMEZONES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                </select>
                {err('timezone')}
              </div>

              {/* 5 · why join */}
              <div>
                <label className={QLABEL} htmlFor="f-whyJoin"><span className="text-[#66707e] font-mono text-[11px] mr-2">5.</span>Why do you want to join SASP? <span className="text-[#66707e] font-normal">(40 words minimum)</span></label>
                <textarea id="f-whyJoin" className="input min-h-[130px] resize-y" value={form.whyJoin} onChange={set('whyJoin')} placeholder="Tell the recruitment team about your interest in serving with SASP…" maxLength={4000} />
                <div className="flex items-center justify-between mt-1">
                  {err('whyJoin') || <span />}
                  <span className={`text-[11px] font-mono ${wordCount(form.whyJoin) >= 40 ? 'text-sage' : 'text-muted'}`}>
                    {wordCount(form.whyJoin)}/40 words min · {form.whyJoin.length}/4000
                  </span>
                </div>
              </div>

              {/* 6 · previous RP experience */}
              <div>
                <label className={QLABEL} htmlFor="f-leExperience"><span className="text-[#66707e] font-mono text-[11px] mr-2">6.</span>Do you have any previous police roleplay experience? If so, please elaborate.</label>
                <textarea id="f-leExperience" className="input min-h-[90px] resize-y" value={form.leExperience} onChange={set('leExperience')} placeholder="Departments, cities, or units you've served in…" maxLength={2000} />
                <div className="text-[10.5px] text-muted/70 mt-1 text-right font-mono">{form.leExperience.length}/2000</div>
              </div>

              {/* 7 · other character */}
              <div>
                <label className={QLABEL} htmlFor="f-otherCharacter"><span className="text-[#66707e] font-mono text-[11px] mr-2">7.</span>Do you have another character in city? If yes, is he/she a criminal or gang member? What is their name? If your soul is in a gang, what gang are they affiliated with?</label>
                <textarea id="f-otherCharacter" className="input min-h-[80px] resize-y" value={form.otherCharacter} onChange={set('otherCharacter')} placeholder="Answer 'no' if it doesn't apply…" maxLength={1500} />
                <div className="text-[10.5px] text-muted/70 mt-1 text-right font-mono">{form.otherCharacter.length}/1500</div>
              </div>

              {/* 8–11 · yes/no acknowledgements */}
              <div className="space-y-5 border-t border-white/[0.08] pt-7">
                {yesNo('recording', QUESTIONS.recording, 8)}
                {yesNo('interviewAccept', QUESTIONS.interviewAccept, 9)}
                {yesNo('rpRules', QUESTIONS.rpRules, 10)}
                {yesNo('rulesAck', QUESTIONS.rulesAck, 11)}
              </div>

              {/* 12 · rules explanation */}
              <div>
                <label className={QLABEL} htmlFor="f-rulesExplanation"><span className="text-[#66707e] font-mono text-[11px] mr-2">12.</span>Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?</label>
                <textarea id="f-rulesExplanation" className="input min-h-[140px] resize-y" value={form.rulesExplanation} onChange={set('rulesExplanation')} placeholder="Explain each term in your own words…" maxLength={4000} />
                <div className="flex items-center justify-between mt-1">
                  {err('rulesExplanation') || <span />}
                  <span className="text-[10.5px] text-muted/70 font-mono">{form.rulesExplanation.length}/4000</span>
                </div>
              </div>

              {serverError && (
                <div className="text-[12.5px] text-brick bg-brickSoft/60 border border-brick/20 rounded-lg px-3.5 py-2.5">
                  {serverError}
                </div>
              )}

              <div className="flex items-center justify-between gap-4 pt-2 flex-wrap">
                <div className="text-[11.5px] text-[#66707e]">
                  By submitting you confirm the information provided is accurate.
                </div>
                <FoldSend
                  label="Submit application"
                  pendingLabel="Submitting"
                  successLabel="Application sent"
                  retryLabel="Try again"
                  background="#16304f"
                  color="#fafafa"
                  successColor="#8cd8b6"
                  width={196}
                  height={46}
                  resetDelay={2600}
                  onSend={sendApplication}
                  // let the "Application sent" state finish its animation
                  // before swapping to the confirmation screen
                  onSuccess={() => {
                    const ref = resultRef.current
                    if (!ref) return
                    window.setTimeout(() => setSubmitted(ref), 2000)
                  }}
                />
              </div>
            </form>
          </>
        ) : (
          gate()
        )}
      </main>
    </div>
  )
}
