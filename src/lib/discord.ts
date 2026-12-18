import { isDevelopmentMode, supabase } from './supabase'
import type { ApplicantDashboard } from '../types/recruitment'

function functionsBase(): string {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  if (!url || isDevelopmentMode) throw new Error('Discord recruitment requires the live Supabase connection.')
  return `${url.replace(/\/$/, '')}/functions/v1`
}

/** Landing-page Discord sign-in. The callback sends employees to /app and everyone else to /applications. */
export const LANDING_DISCORD_RETURN = '/auth/landing'

export function startDiscordOAuth(returnTo = '/recruitment'): void {
  const params = new URLSearchParams({
    action: 'start',
    return_to: returnTo,
    site: window.location.origin,
  })
  window.location.href = `${functionsBase()}/discord-auth?${params.toString()}`
}

/** URL of the discord-auth Edge Function with query params (OAuth forwarding). */
export function discordAuthFunctionUrl(action: string, params: Record<string, string> = {}): string {
  const url = new URL(`${functionsBase()}/discord-auth`)
  url.searchParams.set('action', action)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.toString()
}

export interface DiscordSessionExchange {
  ok: boolean
  access_token?: string
  refresh_token?: string
  token_type?: string
  expires_in?: number
  next?: string
  error?: string
}

export async function exchangeDiscordSession(code: string): Promise<DiscordSessionExchange> {
  const res = await fetch(`${functionsBase()}/discord-auth?action=exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.ok) {
    return { ok: false, error: data?.error || 'Discord sign-in failed. Please try again.' }
  }
  return data as DiscordSessionExchange
}

async function accessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (error || !token) throw new Error('Your Discord session has expired. Please sign in again.')
  return token
}

async function recruitmentRequest(action: 'recheck' | 'submit' | 'notify', payload: Record<string, unknown> = {}): Promise<any> {
  const token = await accessToken()
  const res = await fetch(`${functionsBase()}/discord-recruitment`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ action, ...payload }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.ok === false) {
    const error = new Error(data?.error || 'Recruitment request failed.') as Error & {
      membership_status?: string
      invite_url?: string
      data?: unknown
    }
    error.data = data
    throw error
  }
  return data
}

export async function recheckDiscordMembership(): Promise<any> {
  return await recruitmentRequest('recheck')
}

export interface ApplicantApplicationPayload {
  age: number
  region: string
  timezone: string
  responses: Record<string, string>
}

export async function submitApplicantApplication(payload: ApplicantApplicationPayload): Promise<{ ok: boolean; id?: string; reference?: string }> {
  return await recruitmentRequest('submit', payload as unknown as Record<string, unknown>)
}

/** Staff-only · DMs the applicant's Discord about an application status change. */
export async function notifyApplicantDiscord(applicationId: string, message: string): Promise<void> {
  await recruitmentRequest('notify', { application_id: applicationId, message })
}

export async function fetchApplicantDashboard(): Promise<ApplicantDashboard> {
  if (isDevelopmentMode) {
    return { ok: false, error: 'Applicant dashboard requires the live Supabase connection.' }
  }
  const { data, error } = await supabase.rpc('applicant_dashboard')
  if (error) throw error
  return (data || { ok: false, error: 'No applicant dashboard returned.' }) as ApplicantDashboard
}

function lastSeenKey(discordUserId: string): string {
  return `sasp.applicant.lastseen.${discordUserId}`
}

/**
 * Compares the dashboard payload against the last-seen snapshot stored in
 * localStorage. Returns a human-readable notice when the applicant's
 * application status (or interview schedule) changed since their previous
 * visit, otherwise null. Always records the new snapshot.
 */
export function applicantUpdateNotice(data: ApplicantDashboard): string | null {
  if (!data.ok || !data.profile?.discord_user_id) return null
  // Linked ACTIVE personnel use the staff recruitment calendar — applicant-style
  // "schedule updated" notices don't apply to them. Separated personnel
  // (resigned/terminated) are applicants again, so notices resume for them.
  if ((data.profile.personnel_id && !data.profile.personnel_separated) || data.eligibility?.reason === 'personnel') return null
  const uid = data.profile.discord_user_id
  const apps = data.applications || []
  const history = [...(data.history || [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const latest = history[history.length - 1] || null
  const signature = JSON.stringify({
    apps: apps.map((a) => [a.id, a.status, a.decided_at, a.interview_scheduled_at, a.interview_completed_at]),
    events: (data.events || []).map((e) => [e.id, e.starts_at, e.ends_at]),
    latest: latest ? [latest.status, latest.created_at] : null,
    latestAt: latest?.created_at || null,
  })
  try {
    const prev = window.localStorage.getItem(lastSeenKey(uid))
    window.localStorage.setItem(lastSeenKey(uid), signature)
    if (prev && prev !== signature) {
      // A change with no new history event means the interview/academy
      // schedule itself was updated.
      let prevLatestAt: string | null = null
      try { prevLatestAt = JSON.parse(prev)?.latestAt ?? null } catch { /* ignore */ }
      if (latest && latest.created_at !== prevLatestAt) {
        return `Your application status was updated — ${latest.label}.${latest.note ? ` ${latest.note}` : ''}`
      }
      return 'Your interview & academy schedule was updated — check the calendar below.'
    }
  } catch { /* storage unavailable */ }
  return null
}
