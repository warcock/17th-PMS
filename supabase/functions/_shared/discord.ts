import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

export const DISCORD_API = 'https://discord.com/api/v10'
export const REQUIRED_GUILD_ID = '1423708431881211916'

export function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

export function optionalEnv(name: string): string {
  return Deno.env.get(name) || ''
}

export function serviceClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function anonClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'authorization,content-type,x-client-info,apikey',
    },
  })
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown'
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomToken(bytes = 32): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomPassword(): string {
  return `${randomToken(24)}Aa1!`
}

export async function consumeRateLimit(
  supabase: SupabaseClient,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })
  if (error) throw error
  return data === true
}

export async function discordFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return await fetch(`${DISCORD_API}${path}`, init)
}

export interface GuildMemberResult {
  status: number
  member: any | null
  error?: string
}

export async function getGuildMember(guildId: string, userId: string): Promise<GuildMemberResult> {
  try {
    const res = await discordFetch(`/guilds/${guildId}/members/${userId}`, {
      headers: { authorization: `Bot ${env('DISCORD_BOT_TOKEN')}` },
    })
    if (res.status === 200) {
      return { status: 200, member: await res.json() }
    }
    if (res.status === 404) {
      return { status: res.status, member: null }
    }
    const text = await res.text().catch(() => '')
    return { status: res.status, member: null, error: `Discord guild member lookup failed (${res.status}) ${text.slice(0, 160)}` }
  } catch (error) {
    return { status: 0, member: null, error: error instanceof Error ? error.message : 'Discord request failed' }
  }
}

export async function getDiscordUser(userId: string): Promise<any | null> {
  try {
    const res = await discordFetch(`/users/${userId}`, {
      headers: { authorization: `Bot ${env('DISCORD_BOT_TOKEN')}` },
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

// ─── OAuth-token (user-context) Discord API ─────────────────────────────────
// Used for guild membership verification via the `guilds.members.read` scope.
// No bot presence in the guild is required.

export async function getDiscordMe(accessToken: string): Promise<any | null> {
  try {
    const res = await fetch(`${DISCORD_API}/users/@me`, {
      headers: { authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function getCurrentGuildMember(accessToken: string, guildId: string): Promise<GuildMemberResult> {
  try {
    const res = await fetch(`${DISCORD_API}/users/@me/guilds/${guildId}/member`, {
      headers: { authorization: `Bearer ${accessToken}` },
    })
    if (res.status === 200) {
      return { status: 200, member: await res.json() }
    }
    if (res.status === 404) {
      return { status: 404, member: null }
    }
    const text = await res.text().catch(() => '')
    return { status: res.status, member: null, error: `Discord membership lookup failed (${res.status}) ${text.slice(0, 160)}` }
  } catch (error) {
    return { status: 0, member: null, error: error instanceof Error ? error.message : 'Discord request failed' }
  }
}

export async function refreshOAuthToken(refreshToken: string): Promise<any> {
  const body = new URLSearchParams({
    client_id: env('DISCORD_CLIENT_ID'),
    client_secret: env('DISCORD_CLIENT_SECRET'),
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  const res = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Discord token refresh failed (${res.status}) ${text.slice(0, 200)}`)
  }
  return await res.json()
}

function defaultAvatarIndex(user: any): number {
  try {
    const id = BigInt(user.id)
    if (user.discriminator && user.discriminator !== '0') {
      return Number(BigInt(user.discriminator) % 5n)
    }
    return Number((id >> 22n) % 6n)
  } catch {
    return 0
  }
}

export function discordAvatarUrl(user: any, member: any | null = null, guildId = REQUIRED_GUILD_ID): string {
  if (member?.avatar && user?.id) {
    return `https://cdn.discordapp.com/guilds/${guildId}/users/${user.id}/avatars/${member.avatar}.png`
  }
  if (user?.avatar && user?.id) {
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
  }
  return `https://cdn.discordapp.com/embed/avatars/${defaultAvatarIndex(user || { id: '0' })}.png`
}

export function displayName(user: any, member: any | null = null): string {
  return member?.nick || user?.global_name || user?.username || 'Applicant'
}

export async function discordInviteUrl(_guildId = REQUIRED_GUILD_ID): Promise<string> {
  return optionalEnv('DISCORD_INVITE_URL') || 'https://discord.gg/UCYNfZkaSg'
}

export async function sendDiscordDM(userId: string, content: string): Promise<boolean> {
  try {
    const channelRes = await discordFetch('/users/@me/channels', {
      method: 'POST',
      headers: {
        authorization: `Bot ${env('DISCORD_BOT_TOKEN')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ recipient_id: userId }),
    })
    if (!channelRes.ok) {
      console.warn(`discord DM channel create failed for ${userId}: ${channelRes.status} ${await channelRes.text().catch(() => '')}`)
      return false
    }
    const channel = await channelRes.json()
    const messageRes = await discordFetch(`/channels/${channel.id}/messages`, {
      method: 'POST',
      headers: {
        authorization: `Bot ${env('DISCORD_BOT_TOKEN')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ content: content.slice(0, 1900) }),
    })
    if (!messageRes.ok) {
      console.warn(`discord DM send failed for ${userId}: ${messageRes.status} ${await messageRes.text().catch(() => '')}`)
      return false
    }
    return true
  } catch (e) {
    console.warn(`discord DM error for ${userId}:`, e)
    return false
  }
}

export async function sendDiscordChannel(channelId: string, content: string): Promise<boolean> {
  try {
    const res = await discordFetch(`/channels/${channelId}/messages`, {
      method: 'POST',
      headers: {
        authorization: `Bot ${env('DISCORD_BOT_TOKEN')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ content: content.slice(0, 1900) }),
    })
    return res.ok
  } catch {
    return false
  }
}
