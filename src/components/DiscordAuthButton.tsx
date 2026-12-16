import { useState } from 'react'
import { startDiscordOAuth } from '../lib/discord'

export default function DiscordAuthButton({
  returnTo = '/recruitment',
  label = 'Continue with Discord',
  className = '',
}: {
  returnTo?: string
  label?: string
  className?: string
}) {
  const [error, setError] = useState('')

  const go = () => {
    setError('')
    try {
      startDiscordOAuth(returnTo)
    } catch (e: any) {
      setError(e?.message || 'Discord sign-in is unavailable right now.')
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={go}
        className="inline-flex items-center justify-center gap-2.5 rounded-md px-6 py-3 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#4752c4]"
        style={{ background: '#5865F2' }}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M20.317 4.369A19.79 19.79 0 0 0 15.885 3c-.245.438-.477.9-.657 1.386a18.27 18.27 0 0 0-5.464 0C9.588 3.9 9.356 3.438 9.11 3a19.79 19.79 0 0 0-4.43 1.369C2.37 9.113 1.645 13.759 2.01 18.352a19.9 19.9 0 0 0 6.073 3.076c.49-.668.927-1.376 1.301-2.12a12.94 12.94 0 0 1-2.055-.98c.172-.126.34-.255.5-.39a14.19 14.19 0 0 0 12.144 0c.16.135.328.264.5.39-.654.382-1.342.71-2.055.98.374.744.81 1.452 1.3 2.12a19.9 19.9 0 0 0 6.074-3.076c.421-5.274-.718-9.864-3.59-13.983ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.955 2.418-2.157 2.418Zm7.96 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
        </svg>
        {label}
      </button>
      {error && <div className="mt-2 text-[12px] text-brick">{error}</div>}
    </div>
  )
}
