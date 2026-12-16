import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { exchangeDiscordSession } from '../lib/discord'
import { supabase } from '../lib/supabase'
import { Landmark, AlertCircle, Loader2 } from 'lucide-react'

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
      try {
        const session = await exchangeDiscordSession(code)
        if (!alive) return
        if (!session.ok || !session.access_token || !session.refresh_token) {
          setError(session.error || 'Discord sign-in failed.')
          setBusy(false)
          return
        }
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
        })
        if (!alive) return
        if (sessionError) {
          setError(sessionError.message || 'Could not start your recruitment session.')
          setBusy(false)
          return
        }
        navigate(session.next || '/recruitment', { replace: true })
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
            <Loader2 size={22} className="mx-auto mb-4 animate-spin text-accent" />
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
