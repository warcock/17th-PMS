import { isDevelopmentMode, supabase } from './supabase'
import type { ApplicantDashboard } from '../types/recruitment'

function functionsBase(): string {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  if (!url || isDevelopmentMode) throw new Error('Discord recruitment requires the live Supabase connection.')
  return `${url.replace(/\/$/, '')}/functions/v1`
}

export function startDiscordOAuth(returnTo = '/recruitment'): void {
  const url = `${functionsBase()}/discord-auth?action=start&return_to=${encodeURIComponent(returnTo)}`
  window.location.href = url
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

async function recruitmentRequest(action: 'recheck' | 'submit', payload: Record<string, unknown> = {}): Promise<any> {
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

export async function fetchApplicantDashboard(): Promise<ApplicantDashboard> {
  if (isDevelopmentMode) {
    return { ok: false, error: 'Applicant dashboard requires the live Supabase connection.' }
  }
  const { data, error } = await supabase.rpc('applicant_dashboard')
  if (error) throw error
  return (data || { ok: false, error: 'No applicant dashboard returned.' }) as ApplicantDashboard
}
