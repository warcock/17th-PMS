import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import {
  REQUIRED_GUILD_ID,
  anonClient,
  clientIp,
  consumeRateLimit,
  discordAvatarUrl,
  discordInviteUrl,
  displayName,
  env,
  getCurrentGuildMember,
  jsonResponse,
  optionalEnv,
  randomPassword,
  randomToken,
  serviceClient,
  sha256Hex,
} from '../_shared/discord.ts'

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize'
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token'
const DISCORD_ME_URL = 'https://discord.com/api/users/@me'

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { location } })
}

function requestOrigin(req: Request): string {
  const origin = new URL(req.url).origin
  // The edge runtime can report http internally; public Supabase endpoints are
  // always https (Discord rejects http redirect URIs).
  if (origin.startsWith('http://') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
    return `https://${origin.slice('http://'.length)}`
  }
  return origin
}

// Frontend origin for post-OAuth redirects. Set APP_BASE_URL (or PUBLIC_SITE_URL)
// to the public site origin, e.g. https://sasp.example.com or http://localhost:5173.
function appBaseUrl(req: Request): string {
  const configured = optionalEnv('APP_BASE_URL') || optionalEnv('PUBLIC_SITE_URL')
  return (configured || requestOrigin(req)).replace(/\/+$/, '')
}

// Local development override · when the flow starts from a localhost origin
// (explicit ?site= param from the frontend, or Origin/Referer header), keep
// the whole OAuth round-trip on localhost instead of bouncing the developer
// to the production APP_BASE_URL.
function localhostBaseParam(value: string | null): string | null {
  if (!value) return null
  try {
    const u = new URL(value)
    if ((u.protocol === 'http:' || u.protocol === 'https:') &&
        (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')) {
      return `${u.protocol}//${u.host}`
    }
  } catch { /* malformed value */ }
  return null
}

function localhostOrigin(req: Request): string | null {
  for (const header of [req.headers.get('origin'), req.headers.get('referer')]) {
    if (!header) continue
    try {
      const u = new URL(header)
      if ((u.protocol === 'http:' || u.protocol === 'https:') &&
          (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')) {
        return `${u.protocol}//${u.host}`
      }
    } catch { /* malformed header */ }
  }
  return null
}

function siteBaseUrl(req: Request): string {
  return (localhostOrigin(req) || appBaseUrl(req)).replace(/\/+$/, '')
}

function callbackUriFor(base: string): string {
  return optionalEnv('DISCORD_REDIRECT_URI') || `${base}/auth/discord/callback`
}

function safeReturnTo(value: string | null): string {
  if (value && value.startsWith('/') && !value.startsWith('//')) return value
  return '/recruitment'
}

function authErrorRedirect(req: Request, code: string): Response {
  return redirect(`${siteBaseUrl(req)}/auth/discord?error=${encodeURIComponent(code)}`)
}

async function readJson(req: Request): Promise<any> {
  try {
    return await req.json()
  } catch {
    return {}
  }
}

async function start(req: Request, url: URL): Promise<Response> {
  if (req.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405)
  const supabase = serviceClient()
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-auth:start:${ip}`, 20, 600))) {
    return jsonResponse({ ok: false, error: 'Too many authentication attempts. Please try again later.' }, 429)
  }

  const state = randomToken(24)
  const stateHash = await sha256Hex(state)
  const returnTo = safeReturnTo(url.searchParams.get('return_to'))
  const base = localhostBaseParam(url.searchParams.get('site')) || siteBaseUrl(req)
  const { error } = await supabase.from('discord_oauth_states').insert({
    state_hash: stateHash,
    return_to: returnTo,
    app_base_url: base,
    created_ip: ip,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  })
  if (error) throw error

  const authorize = new URL(DISCORD_AUTHORIZE_URL)
  authorize.searchParams.set('client_id', env('DISCORD_CLIENT_ID'))
  authorize.searchParams.set('redirect_uri', callbackUriFor(base))
  authorize.searchParams.set('response_type', 'code')
  authorize.searchParams.set('scope', 'identify guilds.members.read')
  authorize.searchParams.set('state', state)
  return redirect(authorize.toString())
}

async function exchangeDiscordCode(code: string, callbackUrl: string): Promise<{ me: any; token: any }> {
  const body = new URLSearchParams({
    client_id: env('DISCORD_CLIENT_ID'),
    client_secret: env('DISCORD_CLIENT_SECRET'),
    grant_type: 'authorization_code',
    code,
    redirect_uri: callbackUrl,
  })
  const tokenRes = await fetch(DISCORD_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!tokenRes.ok) {
    const text = await tokenRes.text().catch(() => '')
    throw new Error(`Discord token exchange failed (${tokenRes.status}) ${text.slice(0, 200)}`)
  }
  const token = await tokenRes.json()
  if (!token?.access_token) throw new Error('Discord token exchange returned no access token')

  const meRes = await fetch(DISCORD_ME_URL, {
    headers: { authorization: `Bearer ${token.access_token}` },
  })
  if (!meRes.ok) throw new Error(`Discord identity lookup failed (${meRes.status})`)
  const me = await meRes.json()
  if (!me?.id || !/^\d{17,20}$/.test(String(me.id)) || me.bot) {
    throw new Error('Discord returned an invalid user identity')
  }
  if (!token?.access_token) throw new Error('Discord token exchange returned no access token')
  return { me, token }
}

async function createDiscordAuthUser(
  supabase: SupabaseClient,
  email: string,
  discordId: string,
  me: any,
): Promise<string> {
  const password = randomPassword()
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { provider: 'discord', discord_user_id: discordId },
    user_metadata: {
      discord_username: me.username || '',
      discord_global_name: me.global_name || me.username || '',
      discord_avatar: me.avatar || '',
    },
  })
  if (!error && data.user) return data.user.id

  const { data: list, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (!listError) {
    const existing = (list?.users || []).find((u: any) => u.email === email)
    if (existing) return existing.id
  }
  throw error || new Error('Failed to create applicant auth user')
}

async function ensureProfileAndSessionCode(
  supabase: SupabaseClient,
  me: any,
  member: any | null,
  membershipStatus: 'member' | 'not_member' | 'unknown',
  returnTo: string,
  oauthToken: any,
): Promise<string> {
  const discordId = String(me.id)
  const guildId = optionalEnv('DISCORD_GUILD_ID') || REQUIRED_GUILD_ID
  const email = `discord_${discordId}@sasp-discord.local`

  const { data: existing, error: existingError } = await supabase
    .from('applicant_profiles')
    .select('id, supabase_user_id')
    .eq('discord_user_id', discordId)
    .maybeSingle()
  if (existingError) throw existingError

  let supabaseUserId: string | null = existing?.supabase_user_id || null
  if (supabaseUserId) {
    const { data: authUser, error: authError } = await supabase.auth.admin.getUserById(supabaseUserId)
    if (authError || !authUser.user) supabaseUserId = null
  }
  if (!supabaseUserId) {
    supabaseUserId = await createDiscordAuthUser(supabase, email, discordId, me)
  }

  const now = new Date().toISOString()
  const verifiedAt = membershipStatus === 'member' ? now : null
  const { data: profileRow, error: profileError } = await supabase.from('applicant_profiles').upsert({
    supabase_user_id: supabaseUserId,
    discord_user_id: discordId,
    auth_email: email,
    discord_username: me.username || '',
    discord_global_name: me.global_name || me.username || '',
    server_nickname: displayName(me, member),
    avatar_url: discordAvatarUrl(me, member, guildId),
    guild_id: guildId,
    membership_status: membershipStatus,
    membership_verified_at: verifiedAt,
    invite_url: await discordInviteUrl(guildId),
    last_authenticated_at: now,
    updated_at: now,
  }, { onConflict: 'discord_user_id' })
    .select('id, personnel_id')
    .single()
  if (profileError) throw profileError
  const profileId = profileRow?.id || null
  const linkedPersonnelId = (profileRow as any)?.personnel_id || null

  // OAuth tokens are stored service-role only (applicant_discord_tokens has no
  // client policies) so later membership re-checks can reuse them.
  if (profileId && oauthToken?.access_token) {
    const expiresIn = typeof oauthToken.expires_in === 'number' ? oauthToken.expires_in : 604800
    const { error: tokenError } = await supabase.from('applicant_discord_tokens').upsert({
      applicant_profile_id: profileId,
      access_token: oauthToken.access_token,
      refresh_token: oauthToken.refresh_token || '',
      expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      updated_at: now,
    }, { onConflict: 'applicant_profile_id' })
    if (tokenError) throw tokenError
  }

  // If this Discord identity resolves to a personnel record, mirror the link
  // and grant the applicant auth user a staff user_profiles row so Discord
  // sign-in works as full SSO (no password needed). Failures here must not
  // block the applicant login itself.
  try {
    await ensurePersonnelAccess(supabase, discordId, me.username, supabaseUserId, profileId, linkedPersonnelId)
  } catch (error) {
    console.error('Discord personnel SSO link failed', error)
  }

  const sessionCode = randomToken(32)
  const sessionHash = await sha256Hex(sessionCode)
  const { error: sessionError } = await supabase.from('discord_session_codes').insert({
    code_hash: sessionHash,
    supabase_user_id: supabaseUserId,
    return_to: returnTo,
    expires_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
  })
  if (sessionError) throw sessionError
  return sessionCode
}

const ROLE_RANK: Record<string, number> = { admin: 4, command: 3, high_command: 2, supervisor: 1, viewer: 0 }

function normalizeDiscordName(value: string): string {
  return (value || '').trim().replace(/^@+/, '').toLowerCase()
}

// Resolves the authenticated Discord user to a personnel record and grants the
// applicant auth user a staff user_profiles row, making Discord sign-in a full
// SSO into the PMS. Link precedence: applicant_profiles.personnel_id (set by
// conversion/staff), personnel_private.discord_user_id (immutable), then
// personnel_private.discord_username (case-insensitive fallback).
async function ensurePersonnelAccess(
  supabase: SupabaseClient,
  discordId: string,
  discordUsername: string,
  supabaseUserId: string,
  profileId: string | null,
  linkedPersonnelId: string | null,
): Promise<void> {
  let personnelId: string | null = linkedPersonnelId || null

  // Existing staff link: this auth user may already be tied to a personnel
  // record through user_profiles even when the applicant profile isn't.
  if (!personnelId) {
    const { data: staffRow, error: staffError } = await supabase
      .from('user_profiles')
      .select('personnel_id')
      .eq('user_id', supabaseUserId)
      .maybeSingle()
    if (staffError) throw staffError
    personnelId = staffRow?.personnel_id || null
  }

  const { data: privRows, error: privError } = await supabase
    .from('personnel_private')
    .select('personnel_id, discord_username, discord_user_id')
  if (privError) throw privError

  const rows = privRows || []
  if (!personnelId) {
    personnelId = rows.find((r: any) => r.discord_user_id === discordId)?.personnel_id || null
  }
  const uname = normalizeDiscordName(discordUsername)
  if (!personnelId && uname) {
    const matches = rows
      .filter((r: any) => normalizeDiscordName(r.discord_username) === uname)
      .map((r: any) => r.personnel_id)
    if (matches.length > 1) {
      // Ambiguous username (e.g. stale duplicate records) — prefer officers.
      const { data: kinds, error: kindError } = await supabase
        .from('personnel')
        .select('id, kind')
        .in('id', matches)
      if (kindError) throw kindError
      personnelId = (kinds || []).find((k: any) => k.kind === 'officer')?.id || matches[0]
    } else {
      personnelId = matches[0] || null
    }
  }
  if (!personnelId) return

  // Persist the link both directions so later lookups resolve instantly.
  if (profileId) {
    await supabase.from('applicant_profiles')
      .update({ personnel_id: personnelId })
      .eq('id', profileId)
      .is('personnel_id', null)
  }
  // Grab the immutable Discord ID whenever it isn't already stored, and keep
  // the handle in sync with the verified OAuth username so future sign-ins
  // keep matching even if the member renamed on Discord.
  await supabase.from('personnel_private')
    .update({ discord_user_id: discordId })
    .eq('personnel_id', personnelId)
    .is('discord_user_id', null)
  if (uname) {
    await supabase.from('personnel_private')
      .update({ discord_username: uname })
      .eq('personnel_id', personnelId)
      .neq('discord_username', uname)
  }

  // Inherit the highest role held by any existing staff account for this
  // personnel record; default to viewer when none exists yet.
  const { data: roleRows, error: roleError } = await supabase
    .from('user_profiles')
    .select('role')
    .eq('personnel_id', personnelId)
  if (roleError) throw roleError
  const role = (roleRows || [])
    .map((r: any) => r.role)
    .sort((a: string, b: string) => (ROLE_RANK[b] ?? 0) - (ROLE_RANK[a] ?? 0))[0] || 'viewer'

  let person: any = null
  {
    const { data, error } = await supabase
      .from('personnel')
      .select('id, full_name, status, kind')
      .eq('id', personnelId)
      .maybeSingle()
    if (error) throw error
    person = data
  }

  const isSeparated = (s?: string | null) => s === 'Resigned' || s === 'Terminated'

  // Separated personnel (resigned/terminated) are applicants again — unless a
  // newer ACTIVE record exists for the same Discord identity (rehire), in
  // which case re-link to it. Truly separated members get any staff
  // link/role stripped so Discord sign-in doesn't bounce them into the PMS.
  // Reinstatement re-links on the next sign-in via personnel_private.discord_user_id.
  if (isSeparated(person?.status)) {
    const candidates = new Set<string>()
    for (const r of rows) {
      if (r.discord_user_id === discordId) candidates.add(r.personnel_id)
      if (uname && normalizeDiscordName(r.discord_username) === uname) candidates.add(r.personnel_id)
    }
    candidates.delete(personnelId)
    let active: any = null
    if (candidates.size) {
      const { data: cands, error: candError } = await supabase
        .from('personnel')
        .select('id, full_name, status, kind')
        .in('id', [...candidates])
      if (candError) throw candError
      const actives = (cands || []).filter((c: any) => !isSeparated(c.status))
      active = actives.find((c: any) => c.kind === 'officer') || actives[0] || null
    }
    if (!active) {
      await supabase.from('user_profiles')
        .update({ personnel_id: null, role: 'viewer' })
        .eq('user_id', supabaseUserId)
        .eq('personnel_id', personnelId)
      return
    }
    personnelId = active.id
    person = active
    if (profileId) {
      await supabase.from('applicant_profiles')
        .update({ personnel_id: personnelId })
        .eq('id', profileId)
    }
  }

  const { error: upsertError } = await supabase.from('user_profiles').upsert({
    user_id: supabaseUserId,
    personnel_id: personnelId,
    role,
    display_name: person?.full_name || discordUsername || 'Personnel',
  }, { onConflict: 'user_id' })
  if (upsertError) throw upsertError
}

async function callback(req: Request, url: URL): Promise<Response> {
  if (req.method !== 'GET') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405)
  const supabase = serviceClient()
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-auth:callback:${ip}`, 30, 600))) {
    return authErrorRedirect(req, 'rate_limited')
  }

  if (url.searchParams.get('error')) return authErrorRedirect(req, 'oauth_denied')
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state) return authErrorRedirect(req, 'missing_params')

  const stateHash = await sha256Hex(state)
  const { data: stateRow, error: stateError } = await supabase
    .from('discord_oauth_states')
    .select('state_hash, return_to, app_base_url, expires_at, used_at')
    .eq('state_hash', stateHash)
    .maybeSingle()
  if (stateError) throw stateError
  if (!stateRow || stateRow.used_at || new Date(stateRow.expires_at).getTime() < Date.now()) {
    return authErrorRedirect(req, 'invalid_state')
  }

  const { data: consumed, error: consumeError } = await supabase
    .from('discord_oauth_states')
    .update({ used_at: new Date().toISOString() })
    .eq('state_hash', stateHash)
    .is('used_at', null)
    .select('state_hash')
  if (consumeError) throw consumeError
  if (!consumed?.length) return authErrorRedirect(req, 'invalid_state')

  // The site origin captured at /start is authoritative so the token exchange
  // redirect_uri and the final redirect match the authorize request exactly —
  // including localhost during local development.
  const base = (typeof stateRow.app_base_url === 'string' && stateRow.app_base_url)
    ? stateRow.app_base_url.replace(/\/+$/, '')
    : siteBaseUrl(req)
  const callbackUrl = callbackUriFor(base)

  let exchanged: { me: any; token: any }
  try {
    exchanged = await exchangeDiscordCode(code, callbackUrl)
  } catch (error) {
    console.error('Discord OAuth exchange failed', error)
    return authErrorRedirect(req, 'token_exchange')
  }
  const { me, token } = exchanged

  const guildId = optionalEnv('DISCORD_GUILD_ID') || REQUIRED_GUILD_ID
  // Membership is verified with the user's own OAuth token (guilds.members.read
  // scope) — the bot does not need to be in the guild for verification.
  const memberResult = await getCurrentGuildMember(token.access_token, guildId)
  const membershipStatus = memberResult.status === 200
    ? 'member'
    : (memberResult.status === 404 ? 'not_member' : 'unknown')

  try {
    const sessionCode = await ensureProfileAndSessionCode(
      supabase,
      me,
      memberResult.member,
      membershipStatus,
      safeReturnTo(stateRow.return_to),
      token,
    )
    return redirect(`${base}/auth/discord?code=${encodeURIComponent(sessionCode)}`)
  } catch (error) {
    console.error('Discord applicant profile/session failed', error)
    return authErrorRedirect(req, 'profile_failed')
  }
}

async function exchange(req: Request): Promise<Response> {
  if (req.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed' }, 405)
  const supabase = serviceClient()
  const ip = clientIp(req)
  if (!(await consumeRateLimit(supabase, `discord-auth:exchange:${ip}`, 30, 600))) {
    return jsonResponse({ ok: false, error: 'Too many session exchanges. Please try again.' }, 429)
  }

  const body = await readJson(req)
  const code = typeof body?.code === 'string' ? body.code.trim() : ''
  if (!code) return jsonResponse({ ok: false, error: 'Missing session code.' }, 400)

  const codeHash = await sha256Hex(code)
  const { data: sessionRow, error: sessionError } = await supabase
    .from('discord_session_codes')
    .select('supabase_user_id, return_to, expires_at, used_at')
    .eq('code_hash', codeHash)
    .maybeSingle()
  if (sessionError) throw sessionError
  if (!sessionRow || sessionRow.used_at || new Date(sessionRow.expires_at).getTime() < Date.now()) {
    return jsonResponse({ ok: false, error: 'This sign-in link expired. Please authenticate with Discord again.' }, 400)
  }

  const { data: consumed, error: consumeError } = await supabase
    .from('discord_session_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('code_hash', codeHash)
    .is('used_at', null)
    .select('supabase_user_id')
  if (consumeError) throw consumeError
  if (!consumed?.length) {
    return jsonResponse({ ok: false, error: 'This sign-in link was already used.' }, 400)
  }

  const { data: profile, error: profileError } = await supabase
    .from('applicant_profiles')
    .select('auth_email')
    .eq('supabase_user_id', sessionRow.supabase_user_id)
    .maybeSingle()
  if (profileError) throw profileError
  if (!profile?.auth_email) {
    return jsonResponse({ ok: false, error: 'Applicant profile is incomplete. Please authenticate again.' }, 400)
  }

  const password = randomPassword()
  const { error: updateError } = await supabase.auth.admin.updateUserById(sessionRow.supabase_user_id, { password })
  if (updateError) throw updateError

  const auth = anonClient()
  const { data: signIn, error: signInError } = await auth.auth.signInWithPassword({
    email: profile.auth_email,
    password,
  })
  if (signInError || !signIn.session) {
    console.error('Discord applicant Supabase sign-in failed', signInError)
    return jsonResponse({ ok: false, error: 'Could not create your recruitment session. Please try again.' }, 500)
  }

  return jsonResponse({
    ok: true,
    access_token: signIn.session.access_token,
    refresh_token: signIn.session.refresh_token,
    token_type: signIn.session.token_type,
    expires_in: signIn.session.expires_in,
    next: safeReturnTo(sessionRow.return_to),
  })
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

  try {
    const url = new URL(req.url)
    const action = url.searchParams.get('action')
    if (action === 'start') return await start(req, url)
    if (action === 'callback') return await callback(req, url)
    if (action === 'exchange') return await exchange(req)
    return jsonResponse({ ok: false, error: 'Unknown action' }, 404)
  } catch (error) {
    console.error('discord-auth failure', error)
    return jsonResponse({ ok: false, error: 'Discord authentication failed. Please try again.' }, 500)
  }
})
