import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { discordAuthFunctionUrl } from '../lib/discord'
import { Landmark, AlertCircle } from 'lucide-react'
import { Spinner } from '../components/ui/spinner'

/**
 * Public OAuth redirect target registered with Discord
 * (https://<site>/auth/discord/callback). Discord lands the browser here with
 * ?code&state; we immediately forward to the discord-auth Edge Function which
 * validates state, exchanges the code, and redirects to /auth/discord?code=…
 */
export default function DiscordOAuthForward() {
  const [params] = useSearchParams()
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const forward: Record<string, string> = {}
      for (const key of ['code', 'state', 'error', 'error_description']) {
        const value = params.get(key)
        if (value) forward[key] = value
      }
      window.location.replace(discordAuthFunctionUrl('callback', forward))
    } catch (e: any) {
      setError(e?.message || 'Discord sign-in is unavailable right now.')
    }
  }, [params])

  return (
    <div className="min-h-screen bg-navyDeep text-cream flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-md border border-cream/15 bg-surface p-8 text-center">
        <div className="w-12 h-12 rounded-lg bg-navyDeep text-cream flex items-center justify-center mx-auto mb-5">
          <Landmark size={22} />
        </div>
        {error ? (
          <>
            <div className="w-12 h-12 rounded-full bg-brickSoft text-brick flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={22} />
            </div>
            <div className="text-[16px] font-semibold text-ink">Sign-in failed</div>
            <div className="text-[13px] text-muted mt-2 leading-relaxed">{error}</div>
          </>
        ) : (
          <>
            <Spinner className="mx-auto mb-4 h-[22px] w-[22px] text-accent" />
            <div className="text-[15px] font-semibold">Continuing Discord sign-in…</div>
          </>
        )}
      </div>
    </div>
  )
}
