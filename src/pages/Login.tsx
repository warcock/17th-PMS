import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isDevelopmentMode } from '../lib/supabase'
import DiscordAuthButton from '../components/DiscordAuthButton'
import { withViewTransition } from '../lib/viewTransition'
import {
  Landmark, Eye, EyeOff, ArrowLeft,
} from 'lucide-react'

export default function Login() {
  const { signIn, isDevelopment } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [showResetInfo, setShowResetInfo] = useState(false)
  const [busy, setBusy] = useState(false)

  const dev = isDevelopmentMode || isDevelopment

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(email || 'demo@sasp.local', password || 'demo')
      withViewTransition(() => navigate('/app'))
    } catch (err: any) {
      setError(err.message || 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  const forgot = () => {
    setError('')
    setShowResetInfo(true)
  }

  return (
    <div className="min-h-screen relative bg-navyDeep flex items-center justify-center p-4 sm:p-6 pt-24 overflow-hidden">
      {/* backdrop · precinct photo */}
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: 'url(/login-bg.webp)' }}
        aria-hidden="true"
      />
      <div className="absolute inset-0 bg-navyDeep/70" aria-hidden="true" />
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_220px_rgb(5_15_28/0.7)]" aria-hidden="true" />

      {/* top bar · same as the application page */}
      <header className="absolute top-0 inset-x-0 z-40 border-b border-cream/10 bg-navyDeep/60 backdrop-blur">
        <div className="max-w-3xl mx-auto px-5 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-sm bg-cream/10 text-cream flex items-center justify-center">
              <Landmark size={17} />
            </div>
            <div className="leading-tight">
              <div className="font-display text-[13px] font-bold tracking-[0.14em] text-cream">San Andreas State Police</div>
              <div className="font-mono text-[9px] uppercase tracking-[0.3em] text-cream/50 mt-0.5">Personnel system</div>
            </div>
          </Link>
          <Link to="/" className="btn-ghost btn-sm !border-cream/20 !bg-cream/5 !text-cream/80 hover:!text-cream"><ArrowLeft size={13} /> Back</Link>
        </div>
      </header>

      {/* centered sign-in card */}
      <div className="relative w-full max-w-sm">
        <div className="rounded-sm border border-cream/15 bg-surface shadow-[0_24px_80px_rgb(0_0_0/0.45)] p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-7">
            <div className="w-11 h-11 rounded-lg bg-navyDeep text-cream flex items-center justify-center">
              <Landmark size={20} />
            </div>
            <div>
              <div className="font-display text-[17px] font-bold tracking-[0.08em]">SASP Personnel</div>
              <div className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted">San Andreas State Police</div>
            </div>
          </div>

          <div className="eyebrow mb-2">Restricted system</div>
          <h2 className="text-[24px] font-semibold tracking-tight mb-1.5">Sign in</h2>
          <p className="text-[13px] text-muted mb-6">Authorized SASP personnel only. All access is logged.</p>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@sasp.local" autoComplete="email" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label !mb-0">Password</label>
                <button type="button" onClick={forgot} className="text-[11px] font-medium text-cream/60 hover:text-cream transition-colors">
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  className="input !pr-10"
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink transition-colors"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            {showResetInfo && (
              <div className="text-[12.5px] text-inkSoft bg-accentSoft/60 border border-accent/25 rounded-lg px-3.5 py-2.5">
                Forgot your password? Please contact <span className="font-semibold text-ink">.warcock</span> on Discord or the site administrator for a password reset.
              </div>
            )}
            {error && <div className="text-[12.5px] text-brick bg-brickSoft/60 border border-brick/20 rounded-lg px-3.5 py-2.5">{error}</div>}
            <button type="submit" className="btn-primary w-full justify-center py-2.5" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          {!dev && (
            <div className="mt-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1 bg-line" />
                <span className="text-[10.5px] uppercase tracking-micro text-muted">or</span>
                <div className="h-px flex-1 bg-line" />
              </div>
              <DiscordAuthButton
                returnTo="/app"
                label="Continue with Discord"
                className="flex justify-center"
              />
              <p className="mt-3 text-center text-[11px] text-muted leading-relaxed">
                Discord sign-in requires a linked personnel account.
              </p>
            </div>
          )}

          {dev && (
            <div className="mt-6 rounded-xl border border-amber/25 bg-amberSoft/50 px-4 py-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-micro text-amber mb-1">Demo mode</div>
              <p className="text-[12px] text-amber/90 leading-relaxed mb-2.5">
                No Supabase credentials configured. You can enter with any credentials · the demo workspace loads with seeded roster data stored locally in this browser.
              </p>
              <button
                onClick={async () => { await signIn('demo@sasp.local', 'demo'); withViewTransition(() => navigate('/app')) }}
                className="text-[12.5px] font-semibold text-amber underline underline-offset-2 hover:text-ink transition-colors"
              >
                Enter demo workspace →
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 text-center text-[10.5px] text-cream/50">
          17th Street RP · San Andreas State Police · Internal use only
        </div>
      </div>
    </div>
  )
}
