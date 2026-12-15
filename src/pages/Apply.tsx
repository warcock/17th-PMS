import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import FoldSend from '../components/FoldSend'
import { Landmark, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react'

// ─── Official SASP interview application · question order matches the
// department's standard form. Answers are stored in applications.responses
// keyed by these labels so they render in the internal dossier.
const QUESTIONS = {
  inCityName: 'In-city name (IC)',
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

interface FormState {
  discordName: string
  discordId: string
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
  discordName: '', discordId: '', age: '', inCityName: '', region: '', timezone: '',
  whyJoin: '', leExperience: '', otherCharacter: '',
  recording: '', interviewAccept: '', rpRules: '', rulesAck: '', rulesExplanation: '',
}

function wordCount(s: string) {
  return s.trim() ? s.trim().split(/\s+/).length : 0
}

export default function Apply() {
  const [form, setForm] = useState<FormState>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [serverError, setServerError] = useState('')
  const [submitted, setSubmitted] = useState<{ ref: string } | null>(null)
  const resultRef = useRef<{ ref: string } | null>(null)

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setErrors((er) => ({ ...er, [k]: undefined }))
  }

  const validate = (): boolean => {
    const er: typeof errors = {}
    if (!form.discordName.trim()) er.discordName = 'Enter your Discord name.'
    if (form.discordId.trim().length < 5) er.discordId = 'Enter your Discord user ID (right-click profile → Copy User ID).'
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
    if (isDevelopmentMode) {
      setServerError('Applications require the live Supabase connection. Demo mode cannot submit.')
      throw new Error('demo mode')
    }
    const { data, error } = await supabase.rpc('public_submit_application', {
      p_applicant_name: form.discordName.trim(),
      p_discord_username: form.discordName.trim(),
      p_discord_id: form.discordId.trim(),
      p_age: parseInt(form.age, 10),
      p_region: form.region.trim(),
      p_timezone: form.timezone,
      p_responses: {
        'What is your Discord Name and ID?': `${form.discordName.trim()} · ID ${form.discordId.trim()}`,
        'What is your (Out of Character) Age?': form.age,
        [QUESTIONS.inCityName]: form.inCityName.trim(),
        'What region are you in? (North America / Europe / Asia etc…)': form.region.trim(),
        'Timezone': form.timezone,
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
    if (error) {
      setServerError(error.message || 'Submission failed. Please try again.')
      throw error
    }
    if (!data?.ok) {
      setServerError(data?.error || 'Submission failed. Please try again.')
      throw new Error('rejected')
    }
    resultRef.current = { ref: data.ref }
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
      <div className="text-[13px] font-medium text-ink mb-2">
        <span className="text-muted font-mono text-[11px] mr-1.5">{q}.</span>{label}
      </div>
      <div className="flex gap-2">
        {YES_NO.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => { setForm((f) => ({ ...f, [k]: v })); setErrors((er) => ({ ...er, [k]: undefined })) }}
            className={`px-4 py-1.5 rounded-md border text-[12.5px] font-medium transition-colors ${
              form[k] === v
                ? 'border-navy bg-navyDeep text-cream'
                : 'border-line bg-surface text-inkSoft hover:border-muted'
            }`}
          >
            {v}
          </button>
        ))}
      </div>
      {err(k)}
    </div>
  )

  return (
    <div className="min-h-screen text-ink grain">
      {/* hero backdrop · same precinct photo treatment as the login page */}
      <div className="fixed inset-0 -z-10">
        <img src="/login-bg.webp" alt="" className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-navyDeep/70" />
        <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_220px_rgb(5_15_28/0.7)]" />
      </div>

      <header className="border-b border-cream/10 bg-navyDeep/60 backdrop-blur sticky top-0 z-40">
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
          <Link to="/" className="btn-ghost btn-sm !border-cream/20 !bg-cream/5 !text-cream/80 hover:!text-cream"><ArrowLeft size={13} /> Back</Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-12 sm:py-16">
        {submitted ? (
          <div className="card !rounded-md p-10 sm:p-14 text-center">
            <div className="w-14 h-14 rounded-full bg-sageSoft text-sage flex items-center justify-center mx-auto mb-6">
              <CheckCircle2 size={26} />
            </div>
            <div className="eyebrow mb-2">Application received</div>
            <h1 className="font-serif text-[30px] font-semibold tracking-tight mb-3">Thank you for applying</h1>
            <p className="text-[14px] text-inkSoft leading-relaxed max-w-md mx-auto mb-6">
              Your interview application has been submitted and is now under review by the SASP
              recruitment team. Keep your application reference handy — you may be contacted on
              Discord regarding next steps.
            </p>
            <div className="inline-block border border-lineSoft bg-ivory rounded-md px-6 py-4 mb-8">
              <div className="text-[10.5px] font-semibold uppercase tracking-micro text-muted mb-1">Application reference</div>
              <div className="font-mono text-[18px] font-semibold text-navy tracking-wide">{submitted.ref}</div>
            </div>
            <div>
              <Link to="/" className="btn-ghost">Return to SASP home</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-8">
              <div className="eyebrow mb-2 !text-cream/50">Recruitment</div>
              <h1 className="font-serif text-[32px] font-semibold tracking-tight text-cream">Interview application</h1>
              <p className="text-[13.5px] text-cream/60 mt-2 leading-relaxed">
                Please answer every question honestly and completely. Your application is reviewed
                only by authorized recruitment staff — it is never visible to the public.
              </p>
            </div>

            <form onSubmit={submit} className="card !rounded-md p-6 sm:p-8 space-y-7" noValidate>
              {/* 1 · Discord name & ID */}
              <div>
                <div className="text-[13px] font-semibold text-ink mb-3">
                  <span className="text-muted font-mono text-[11px] mr-1.5">1.</span>What is your Discord Name and ID?
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label" htmlFor="f-discordName">Discord name</label>
                    <input id="f-discordName" className="input" value={form.discordName} onChange={set('discordName')} placeholder="e.g. .warcock" autoComplete="off" maxLength={64} />
                    {err('discordName')}
                  </div>
                  <div>
                    <label className="label" htmlFor="f-discordId">Discord ID</label>
                    <input id="f-discordId" className="input" value={form.discordId} onChange={set('discordId')} placeholder="e.g. 677879580639625216" autoComplete="off" maxLength={32} />
                    {err('discordId')}
                  </div>
                </div>
              </div>

              {/* 2 · age */}
              <div className="sm:max-w-[220px]">
                <label className="label" htmlFor="f-age">2. What is your (Out of Character) Age?</label>
                <input id="f-age" className="input" type="number" min={18} max={120} value={form.age} onChange={set('age')} placeholder="e.g. 24" />
                {err('age')}
              </div>

              {/* 3 · IC name */}
              <div>
                <label className="label" htmlFor="f-inCityName">3. What is your IC (In city name)?</label>
                <input id="f-inCityName" className="input" value={form.inCityName} onChange={set('inCityName')} placeholder="Character name used in the city" maxLength={80} />
                {err('inCityName')}
              </div>

              {/* 4 · region */}
              <div>
                <label className="label" htmlFor="f-region">4. What region are you in? (North America / Europe / Asia etc…)</label>
                <input id="f-region" className="input" value={form.region} onChange={set('region')} placeholder="e.g. Europe" maxLength={80} />
                {err('region')}
              </div>

              {/* timezone (not on the paper form · feeds trainee scheduling) */}
              <div className="sm:max-w-[320px]">
                <label className="label" htmlFor="f-timezone">Timezone</label>
                <select id="f-timezone" className="input" value={form.timezone} onChange={set('timezone')}>
                  <option value="">Select timezone…</option>
                  {TIMEZONES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                </select>
                {err('timezone')}
              </div>

              {/* 5 · why join */}
              <div>
                <label className="label" htmlFor="f-whyJoin">5. Why do you want to join SASP? (40 words minimum)</label>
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
                <label className="label" htmlFor="f-leExperience">6. Do you have any previous police roleplay experience? If so, please elaborate.</label>
                <textarea id="f-leExperience" className="input min-h-[90px] resize-y" value={form.leExperience} onChange={set('leExperience')} placeholder="Departments, cities, or units you've served in…" maxLength={2000} />
                <div className="text-[10.5px] text-muted/70 mt-1 text-right font-mono">{form.leExperience.length}/2000</div>
              </div>

              {/* 7 · other character */}
              <div>
                <label className="label" htmlFor="f-otherCharacter">7. Do you have another character in city? If yes, is he/she a criminal or gang member? What is their name? If your soul is in a gang, what gang are they affiliated with?</label>
                <textarea id="f-otherCharacter" className="input min-h-[80px] resize-y" value={form.otherCharacter} onChange={set('otherCharacter')} placeholder="Answer 'no' if it doesn't apply…" maxLength={1500} />
                <div className="text-[10.5px] text-muted/70 mt-1 text-right font-mono">{form.otherCharacter.length}/1500</div>
              </div>

              {/* 8–11 · yes/no acknowledgements */}
              <div className="space-y-5 border-t border-lineSoft pt-6">
                {yesNo('recording', QUESTIONS.recording, 8)}
                {yesNo('interviewAccept', QUESTIONS.interviewAccept, 9)}
                {yesNo('rpRules', QUESTIONS.rpRules, 10)}
                {yesNo('rulesAck', QUESTIONS.rulesAck, 11)}
              </div>

              {/* 12 · rules explanation */}
              <div>
                <label className="label" htmlFor="f-rulesExplanation">12. Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?</label>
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
                <div className="text-[11.5px] text-muted">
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
                  onSend={sendApplication}
                  onSuccess={() => { if (resultRef.current) setSubmitted(resultRef.current) }}
                />
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  )
}
