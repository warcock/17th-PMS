import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { exchangeDiscordSession, DiscordSessionExchange, LANDING_DISCORD_RETURN } from '../lib/discord'
import { supabase } from '../lib/supabase'
import { Landmark, AlertCircle } from 'lucide-react'
import { Spinner } from '../components/ui/spinner'

// Session codes are single-use. React StrictMode double-invokes effects in
// dev, which would consume the code twice — share one exchange promise per
// code and cache the resulting session so a refresh can't re-spend it.
const exchangePromises = new Map<string, Promise<DiscordSessionExchange>>()

function sessionCacheKey(code: string): string {
  return `discord_session_${code}`
}

async function applySession(session: DiscordSessionExchange): Promise<string | null> {
  const { error } = await supabase.auth.setSession({
    access_token: session.access_token!,
    refresh_token: session.refresh_token!,
  })
  return error ? error.message : null
}

/** Landing sign-in resolves after the session exists, once we know whether this Discord account is linked personnel. */
async function destinationFor(next: string | undefined): Promise<string> {
  const target = next || '/recruitment'
  if (target !== LANDING_DISCORD_RETURN) return target
  const { data: auth } = await supabase.auth.getSession()
  const userId = auth.session?.user?.id
  if (!userId) return '/applications'
  const { data, error } = await supabase
    .from('user_profiles')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data) return '/applications'
  return '/app'
}

export default function DiscordCallback() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    const run = async () => {
      const oauthError = params.get('error')
      const code = params.get('code')
      if (oauthError) {
        setError('Discord authorization was cancelled or denied.')
        setBusy(false)
        return
      }
      if (!code) {
        setError('Missing Discord sign-in code.')
        setBusy(false)
        return
      }

      // Already exchanged (StrictMode remount or refresh) · reuse cached session.
      try {
        const cached = window.sessionStorage.getItem(sessionCacheKey(code))
        if (cached) {
          const session = JSON.parse(cached) as DiscordSessionExchange
          const err = await applySession(session)
          if (!alive) return
          if (err) {
            setError(err)
            setBusy(false)
            return
          }
          navigate(await destinationFor(session.next), { replace: true })
          return
        }
      } catch { /* corrupted cache · fall through to exchange */ }

      let exchangePromise = exchangePromises.get(code)
      if (!exchangePromise) {
        exchangePromise = exchangeDiscordSession(code)
        exchangePromises.set(code, exchangePromise)
        const cleanup = () => exchangePromises.delete(code)
        exchangePromise.then(cleanup, cleanup)
      }

      try {
        const session = await exchangePromise
        if (!alive) return
        if (!session.ok || !session.access_token || !session.refresh_token) {
          setError(session.error || 'Discord sign-in failed.')
          setBusy(false)
          return
        }
        try {
          window.sessionStorage.setItem(sessionCacheKey(code), JSON.stringify(session))
        } catch { /* storage unavailable */ }
        const sessionError = await applySession(session)
        if (!alive) return
        if (sessionError) {
          setError(sessionError)
          setBusy(false)
          return
        }
        navigate(await destinationFor(session.next), { replace: true })
      } catch (e: any) {
        if (alive) {
          setError(e?.message || 'Discord sign-in failed.')
          setBusy(false)
        }
      }
    }
    void run()
    return () => { alive = false }
  }, [navigate, params])

  return (
    <div className="min-h-screen bg-navyDeep text-cream flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-md border border-cream/15 bg-surface p-8 text-center shadow-[0_24px_80px_rgb(0_0_0/0.45)]">
        <div className="w-12 h-12 rounded-lg bg-navyDeep text-cream flex items-center justify-center mx-auto mb-5">
          <Landmark size={22} />
        </div>
        {busy ? (
          <>
            <Spinner className="mx-auto mb-4 h-[22px] w-[22px] text-accent" />
            <div className="text-[15px] font-semibold">Finishing Discord sign-in…</div>
            <div className="text-[12.5px] text-muted mt-1">Verifying your SASP Discord membership.</div>
          </>
        ) : error ? (
          <>
            <div className="w-12 h-12 rounded-full bg-brickSoft text-brick flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={22} />
            </div>
            <div className="text-[16px] font-semibold text-ink">Sign-in failed</div>
            <div className="text-[13px] text-muted mt-2 leading-relaxed">{error}</div>
            <div className="mt-6 flex flex-col gap-2">
              <Link to="/apply" className="btn-primary justify-center">Back to application</Link>
              <Link to="/" className="btn-ghost justify-center">Return home</Link>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
