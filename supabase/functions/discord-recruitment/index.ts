import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import {
  REQUIRED_GUILD_ID,
  clientIp,
  consumeRateLimit,
  discordAvatarUrl,
  discordInviteUrl,
  displayName,
  getCurrentGuildMember,
  getDiscordMe,
  jsonResponse,
  optionalEnv,
  refreshOAuthToken,
  sendDiscordChannel,
  sendDiscordDM,
  serviceClient,
} from '../_shared/discord.ts'

function bearerToken(req: Request): string {
  const header = req.headers.get('authorization') || ''
  return header.replace(/^Bearer\s+/i, '').trim()
}

async function readJson(req: Request): Promise<any> {
  try {
    return await req.json()
  } catch {
    return {}
  }
}

async function authenticatedUser(supabase: SupabaseClient, req: Request): Promise<any | null> {
  const token = bearerToken(req)
  if (!token) return null
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return null
  return data.user
}

async function applicantProfile(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('applicant_profiles')
    .select('*')
    .eq('supabase_user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

function guildId(): string {
  return optionalEnv('DISCORD_GUILD_ID') || REQUIRED_GUILD_ID
}

// Returns a usable Discord OAuth access token for the applicant, refreshing it
// when expired. Tokens live in applicant_discord_tokens (service-role only).
async function ensureAccessToken(
  supabase: SupabaseClient,
  profile: any,
): Promise<{ accessToken?: string; error?: string }> {
  const { data: tokenRow, error } = await supabase
    .from('applicant_discord_tokens')
    .select('access_token, refresh_token, expires_at')
    .eq('applicant_profile_id', profile.id)
    .maybeSingle()
  if (error) throw error
  if (!tokenRow?.access_token) {
    return { error: 'Discord session expired. Please sign in again.' }
  }
  const expiresAt = tokenRow.expires_at ? new Date(tokenRow.expires_at).getTime() : 0
  if (expiresAt - Date.now() > 60_000) return { accessToken: tokenRow.access_token }
  if (!tokenRow.refresh_token) {
    return { error: 'Discord session expired. Please sign in again.' }
  }
  try {
    const refreshed = await refreshOAuthToken(tokenRow.refresh_token)
    const expiresIn = typeof refreshed.expires_in === 'number' ? refreshed.expires_in : 604800
    await supabase.from('applicant_discord_tokens').update({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token || tokenRow.refresh_token,
      expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('applicant_profile_id', profile.id)
    return { accessToken: refreshed.access_token }
  } catch {
    return { error: 'Discord session expired. Please sign in again.' }
  }
}

async function refreshDiscordIdentity(
  supabase: SupabaseClient,
  profile: any,
): Promise<{ status: number; member: any | null; user: any | null; error?: string }> {
  const gid = guildId()
  const access = await ensureAccessToken(supabase, profile)
  if (!access.accessToken) {
    return { status: 0, member: null, user: null, error: access.error || 'Discord verification unavailable' }
  }

  // Membership is re-verified with the applicant's OAuth token
  // (guilds.members.read) — never trusted from the client.
  const user = await getDiscordMe(access.accessToken)
  const memberResult = await getCurrentGuildMember(access.accessToken, gid)
  if (memberResult.status !== 200 && memberResult.status !== 404) {
    return { status: memberResult.status, member: null, user, error: memberResult.error || 'Discord verification unavailable' }
  }

  const member = memberResult.member
  const membershipStatus = memberResult.status === 200 ? 'member' : 'not_member'
  const now = new Date().toISOString()
  const displayUser = user || member?.user || {
    id: profile.discord_user_id,
    username: profile.discord_username,
    global_name: profile.discord_global_name,
  }

  const { error } = await supabase.from('applicant_profiles').update({
    discord_username: user?.username || profile.discord_username || '',
    discord_global_name: user?.global_name || user?.username || profile.discord_global_name || '',
    server_nickname: membershipStatus === 'member'
      ? displayName(displayUser, member)
      : (user?.global_name || user?.username || profile.server_nickname || ''),
    avatar_url: discordAvatarUrl(displayUser, member, gid),
    guild_id: gid,
    membership_status: membershipStatus,
    membership_verified_at: membershipStatus === 'member' ? now : null,
    invite_url: await discordInviteUrl(gid),
    updated_at: now,
  }).eq('id', profile.id)
  if (error) throw error

  return { status: memberResult.status, member, user, error: undefined }
}

async function recheck(req: Request, supabase: SupabaseClient, user: any) {
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-recruitment:recheck:${user.id}:${ip}`, 30, 600))) {
    return jsonResponse({ ok: false, error: 'Too many membership checks. Please try again later.' }, 429)
  }
  const profile = await applicantProfile(supabase, user.id)
  if (!profile) return jsonResponse({ ok: false, error: 'Applicant profile not found.' }, 403)

  const result = await refreshDiscordIdentity(supabase, profile)
  if (result.error) {
    const expired = /sign in again/i.test(result.error)
    return jsonResponse({
      ok: false,
      error: expired ? result.error : 'Discord membership verification is temporarily unavailable. Please retry.',
    }, expired ? 401 : 502)
  }
  const updated = await applicantProfile(supabase, user.id)
  return jsonResponse({ ok: true, profile: updated })
}

async function submit(req: Request, supabase: SupabaseClient, user: any, body: any) {
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-recruitment:submit:${user.id}:${ip}`, 5, 3600))) {
    return jsonResponse({ ok: false, error: 'Too many application submissions. Please try again later.' }, 429)
  }

  const profile = await applicantProfile(supabase, user.id)
  if (!profile) return jsonResponse({ ok: false, error: 'Applicant profile not found.' }, 403)

  const verification = await refreshDiscordIdentity(supabase, profile)
  if (verification.error) {
    const expired = /sign in again/i.test(verification.error)
    return jsonResponse({
      ok: false,
      error: expired ? verification.error : 'Discord membership verification is temporarily unavailable. Please retry.',
    }, expired ? 401 : 502)
  }
  if (verification.status !== 200) {
    const invite = await discordInviteUrl(guildId())
    return jsonResponse({
      ok: false,
      error: 'You must be a member of the SASP Discord server to submit an application.',
      membership_status: 'not_member',
      invite_url: invite,
    }, 403)
  }

  const { data, error } = await supabase.rpc('applicant_submit_application_service', {
    p_supabase_user_id: user.id,
    p_age: body?.age,
    p_region: body?.region,
    p_timezone: body?.timezone,
    p_responses: body?.responses,
  })
  if (error) throw error
  if (!data?.ok) {
    return jsonResponse({ ok: false, error: data?.error || 'Application submission failed.' }, 400)
  }

  const display = displayName(
    verification.user || {
      id: profile.discord_user_id,
      username: profile.discord_username,
      global_name: profile.discord_global_name,
    },
    verification.member,
  )
  void sendDiscordDM(
    profile.discord_user_id,
    `Your SASP recruitment application ${data.reference} was submitted successfully. The recruitment team will review it and contact you on Discord if an interview is scheduled.`,
  )
  const channelId = optionalEnv('DISCORD_RECRUITMENT_CHANNEL_ID')
  if (channelId) {
    void sendDiscordChannel(
      channelId,
      `New SASP application ${data.reference} submitted by ${display} (@${profile.discord_username || 'unknown'} · ${profile.discord_user_id}).`,
    )
  }

  return jsonResponse(data)
}

// Staff-only action · DMs the applicant's Discord when their application or
// interview status changes. Callers must hold a user_profiles row (applicants
// never do), and the target Discord ID always comes from the applications row.
async function notify(req: Request, supabase: SupabaseClient, user: any, body: any) {
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-recruitment:notify:${user.id}:${ip}`, 20, 600))) {
    return jsonResponse({ ok: false, error: 'Too many notifications. Please try again later.' }, 429)
  }

  const { data: staffProfile } = await supabase
    .from('user_profiles')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!staffProfile) return jsonResponse({ ok: false, error: 'Staff access required.' }, 403)

  const applicationId = typeof body?.application_id === 'string' ? body.application_id : ''
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  if (!applicationId) return jsonResponse({ ok: false, error: 'application_id is required.' }, 400)
  if (!message) return jsonResponse({ ok: false, error: 'message is required.' }, 400)
  if (message.length > 1900) return jsonResponse({ ok: false, error: 'Message is too long (max 1900 characters).' }, 400)

  const { data: app, error } = await supabase
    .from('applications')
    .select('id, discord_id, discord_username, applicant_name')
    .eq('id', applicationId)
    .maybeSingle()
  if (error) throw error
  if (!app) return jsonResponse({ ok: false, error: 'Application not found.' }, 404)
  if (!app.discord_id) {
    return jsonResponse({ ok: false, error: 'This application has no Discord identity to message.' }, 400)
  }

  const sent = await sendDiscordDM(app.discord_id, message)
  if (!sent) {
    return jsonResponse({ ok: false, error: 'Discord DM could not be delivered — the applicant may have DMs disabled.' }, 502)
  }
  return jsonResponse({ ok: true, sent: true })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'authorization,content-type,x-client-info,apikey',
      },
    })
  }
  if (req.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405)

  try {
    const supabase = serviceClient()
    const user = await authenticatedUser(supabase, req)
    if (!user) return jsonResponse({ ok: false, error: 'Discord authentication required.' }, 401)

    const body = await readJson(req)
    const action = body?.action || new URL(req.url).searchParams.get('action')
    if (action === 'recheck') return await recheck(req, supabase, user)
    if (action === 'submit') return await submit(req, supabase, user, body)
    if (action === 'notify') return await notify(req, supabase, user, body)
    return jsonResponse({ ok: false, error: 'Unknown action' }, 404)
  } catch (error) {
    console.error('discord-recruitment failure', error)
    return jsonResponse({ ok: false, error: 'Recruitment request failed. Please try again.' }, 500)
  }
})
