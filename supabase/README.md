# SASP Discord recruitment — deployment notes

## Database

Apply migrations in the Supabase SQL editor in this order (existing files first):

1. `supabase_schema.sql`
2. `supabase_v2_foundation.sql`
3. `supabase_v2_dossier.sql`
4. `supabase_v2_recruitment.sql`
5. `supabase_v2_application_pipeline.sql`
6. `supabase_v2_public_landing.sql` (if not already applied)
7. `supabase_v2_discord_recruitment.sql` ← Discord applicant profiles, OAuth
   state/session handoff, applicant-safe dashboard RPC, and verified submission.

The Discord migration retires the anonymous `public_submit_application` RPC.
All new applications must go through the Discord-authenticated Edge Function.

## Edge Function secrets

Set server-side only (never `VITE_*`):

```bash
supabase secrets set \
  DISCORD_CLIENT_ID=... \
  DISCORD_CLIENT_SECRET=... \
  APP_BASE_URL=https://your-public-site.example.com \
  DISCORD_BOT_TOKEN=...                  # optional: DM/channel notifications only \
  DISCORD_RECRUITMENT_CHANNEL_ID=...     # optional staff channel
```

- `DISCORD_GUILD_ID` defaults to `1423708431881211916`.
- `DISCORD_REDIRECT_URI` defaults to `<APP_BASE_URL>/auth/discord/callback`
  (the public-site OAuth landing route).
- `APP_BASE_URL` is the public frontend origin used for OAuth redirects
  (use `http://localhost:5173` for local dev).
- `DISCORD_BOT_TOKEN` is **optional**. Guild membership is verified with the
  applicant's own OAuth token (`identify guilds.members.read` scope), so the
  bot does not need to be in the server. The token is only used for optional
  Discord DM / staff-channel notifications.

## Discord application

In the Discord Developer Portal, add the OAuth2 redirect URI on the PUBLIC
site origin (this is what Discord displays on the consent screen):

```
https://your-public-site.example.com/auth/discord/callback
```

The frontend route forwards `code`/`state` to the Edge Function, which completes
the exchange and redirects to `/auth/discord?code=…`. `DISCORD_REDIRECT_URI`
can override this; otherwise it is built from `APP_BASE_URL`.

The OAuth flow requests `identify guilds.members.read`. Membership is checked
server-side via `GET /users/@me/guilds/{guild}/member` using the applicant's
token; the returned member object supplies the server nickname and guild avatar.
OAuth tokens are stored in `applicant_discord_tokens` (service-role only, no
client policies) and refreshed automatically for re-checks and submissions.

## Deploy functions

`discord-auth` handles browser redirects and the one-time session-code exchange,
so it must run without gateway JWT verification:

```bash
supabase functions deploy discord-auth --no-verify-jwt
supabase functions deploy discord-recruitment
```

`discord-recruitment` expects the applicant's Supabase access token in the
`Authorization: Bearer` header (sent automatically by `src/lib/discord.ts`).

## Frontend

Only the existing Supabase vars are required:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```
