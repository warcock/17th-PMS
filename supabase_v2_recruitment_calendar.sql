-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Recruitment calendar
-- Shared interview & academy schedule. Staff manage events on the
-- /recruitment-calendar page; approved applicants see the published events
-- on their /recruitment dashboard via applicant_dashboard().
-- Apply AFTER supabase_v2_recruitment.sql and
-- supabase_v2_discord_recruitment.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Permissions ─────────────────────────────────────────────────────────────

insert into public.permissions (key, label, description, category, sort) values
  ('recruitment_events.view',   'View recruitment calendar', 'See the shared interview & academy schedule.',        'Recruitment', 47),
  ('recruitment_events.manage', 'Manage recruitment calendar','Create and edit interview & academy events.',       'Recruitment', 48)
on conflict (key) do nothing;

insert into public.permission_rules (permission_key, scope_type, scope_value, allowed, note) values
  ('recruitment_events.view',   'role', 'supervisor', true, 'Supervisors+ see the recruitment schedule'),
  ('recruitment_events.view',   'role', 'high_command', true, 'High Command baseline'),
  ('recruitment_events.view',   'role', 'command',     true, 'Lead Command baseline'),
  ('recruitment_events.manage', 'role', 'high_command', true, 'High Command baseline'),
  ('recruitment_events.manage', 'role', 'command',     true, 'Lead Command baseline')
on conflict (permission_key, scope_type, scope_value) do nothing;

-- ─── Events table ────────────────────────────────────────────────────────────

create table if not exists public.recruitment_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('interview','academy')),
  title text not null default '',
  host text not null default '',
  description text not null default '',
  location text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  application_id uuid references public.applications(id) on delete set null,
  published boolean not null default true,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recruitment_events_start_idx on public.recruitment_events(starts_at);
create index if not exists recruitment_events_app_idx on public.recruitment_events(application_id);

-- Databases that ran an earlier draft of this migration lack `host`.
alter table public.recruitment_events
  add column if not exists host text not null default '';

-- Who's attending · attendee_key is 'staff:<auth user id>' for personnel and
-- 'app:<discord user id>' for applicants (who RSVP through an RPC).
create table if not exists public.recruitment_event_attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.recruitment_events(id) on delete cascade,
  attendee_key text not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists recruitment_event_attendees_unique
  on public.recruitment_event_attendees(event_id, attendee_key);
create index if not exists recruitment_event_attendees_event_idx
  on public.recruitment_event_attendees(event_id);

alter table public.recruitment_events enable row level security;
alter table public.recruitment_event_attendees enable row level security;

drop policy if exists "read recruitment events" on public.recruitment_events;
create policy "read recruitment events" on public.recruitment_events
  for select to authenticated
  using (public.has_permission('recruitment_events.view'));

drop policy if exists "manage recruitment events" on public.recruitment_events;
create policy "manage recruitment events" on public.recruitment_events
  for all to authenticated
  using (public.has_permission('recruitment_events.manage'))
  with check (public.has_permission('recruitment_events.manage'));

drop policy if exists "read event attendees" on public.recruitment_event_attendees;
create policy "read event attendees" on public.recruitment_event_attendees
  for select to authenticated
  using (public.has_permission('recruitment_events.view'));

drop policy if exists "manage event attendees" on public.recruitment_event_attendees;
create policy "manage event attendees" on public.recruitment_event_attendees
  for all to authenticated
  using (public.has_permission('recruitment_events.view'))
  with check (public.has_permission('recruitment_events.view'));

-- ─── Applicant dashboard: add the shared schedule ────────────────────────────
-- Identical to the discord-recruitment definition plus an `events` array.
-- Events are only returned when the applicant holds an approved application
-- (accepted / interviewee / trainee) — pending and denied applicants get [].

create or replace function public.applicant_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.applicant_profiles%rowtype;
  v_apps jsonb;
  v_history jsonb;
  v_restrictions jsonb;
  v_events jsonb;
  v_open int;
  v_block record;
  v_can_apply boolean := true;
  v_reason text := '';
  v_eligible_on date;
  v_permanent boolean := false;
  v_days int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated.');
  end if;

  select * into v_profile
  from public.applicant_profiles
  where supabase_user_id = v_uid;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No applicant profile found.');
  end if;

  select coalesce(jsonb_agg(row_data order by applied_at desc), '[]'::jsonb)
  into v_apps
  from (
    select a.applied_at,
      jsonb_build_object(
        'id', a.id,
        'reference', a.reference,
        'applied_at', a.applied_at,
        'status', a.status,
        'status_label', public.applicant_public_status(a.id, a.status),
        'applicant_message', nullif(a.applicant_message, ''),
        'age', a.age,
        'region', a.region,
        'timezone', a.timezone,
        'responses', a.responses,
        'decided_at', a.decided_at,
        'interview_scheduled_at', (
          select max(i.scheduled_at) from public.application_interviews i
          where i.application_id = a.id and i.completed_at is null
        ),
        'interview_completed_at', (
          select max(i.completed_at) from public.application_interviews i
          where i.application_id = a.id and i.completed_at is not null
        ),
        'cadet_id', a.cadet_id
      ) as row_data
    from public.applications a
    where a.discord_id = v_profile.discord_user_id
       or a.applicant_profile_id = v_profile.id
  ) s;

  select coalesce(jsonb_agg(row_data order by created_at), '[]'::jsonb)
  into v_history
  from (
    select h.created_at,
      jsonb_build_object(
        'id', h.id,
        'status', h.status,
        'label', case h.status
          when 'submitted' then 'Submitted'
          when 'under_review' then 'Under Review'
          when 'awaiting_interview' then 'Awaiting Interview'
          when 'interview_scheduled' then 'Interview Scheduled'
          when 'interview_completed' then 'Interview Completed'
          when 'accepted' then 'Accepted'
          when 'denied' then 'Denied'
          when 'withdrawn' then 'Withdrawn'
          else initcap(replace(h.status, '_', ' '))
        end,
        'note', h.public_note,
        'created_at', h.created_at
      ) as row_data
    from public.application_status_history h
    where h.applicant_profile_id = v_profile.id
       or h.application_id in (
         select a.id from public.applications a
         where a.discord_id = v_profile.discord_user_id
            or a.applicant_profile_id = v_profile.id
       )
  ) s;

  select coalesce(jsonb_agg(row_data order by denied_on desc, created_at desc), '[]'::jsonb)
  into v_restrictions
  from (
    select r.denied_on, r.created_at,
      jsonb_build_object(
        'id', r.id,
        'denied_on', r.denied_on,
        'eligible_on', r.eligible_on,
        'permanent', r.permanent,
        'active', r.active,
        'created_at', r.created_at
      ) as row_data
    from public.applicant_restrictions r
    where r.discord_id = v_profile.discord_user_id
       or r.applicant_profile_id = v_profile.id
  ) s;

  -- Shared recruitment calendar · only applicants whose application has been
  -- approved (accepted / interviewee / trainee) see scheduled events.
  select coalesce(jsonb_agg(row_data order by starts_at), '[]'::jsonb)
  into v_events
  from (
    select e.starts_at,
      jsonb_build_object(
        'id', e.id,
        'kind', e.kind,
        'title', e.title,
        'host', e.host,
        'description', e.description,
        'location', e.location,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'attendees', (
          select coalesce(jsonb_agg(at.display_name order by at.created_at), '[]'::jsonb)
          from public.recruitment_event_attendees at
          where at.event_id = e.id
        ),
        'attending', exists (
          select 1 from public.recruitment_event_attendees at
          where at.event_id = e.id
            and at.attendee_key = 'app:' || v_profile.discord_user_id
        )
      ) as row_data
    from public.recruitment_events e
    where e.published
      and e.starts_at >= now() - interval '7 days'
      and e.starts_at <= now() + interval '60 days'
      and exists (
        select 1 from public.applications a
        where (a.discord_id = v_profile.discord_user_id
               or a.applicant_profile_id = v_profile.id)
          and a.status in ('accepted', 'interviewee', 'trainee')
      )
  ) s;

  select count(*) into v_open
  from public.applications a
  where (a.discord_id = v_profile.discord_user_id or a.applicant_profile_id = v_profile.id)
    and a.status not in ('denied', 'withdrawn', 'blacklisted');

  if v_profile.personnel_id is not null then
    v_can_apply := false;
    v_reason := 'personnel';
  elsif v_open > 0 then
    v_can_apply := false;
    v_reason := 'open_application';
  else
    select r.permanent, r.eligible_on
    into v_block
    from public.applicant_restrictions r
    where r.active
      and (r.permanent or r.eligible_on > current_date)
      and (
        r.discord_id = v_profile.discord_user_id
        or r.applicant_profile_id = v_profile.id
        or (coalesce(r.discord_id, '') = '' and lower(r.applicant_name) in (
          lower(v_profile.discord_global_name),
          lower(v_profile.discord_username),
          lower(v_profile.server_nickname)
        ))
      )
    order by r.permanent desc, r.eligible_on desc nulls first
    limit 1;

    if found then
      v_can_apply := false;
      v_reason := 'restricted';
      v_permanent := coalesce(v_block.permanent, false);
      v_eligible_on := v_block.eligible_on;
      if v_permanent then
        v_days := 0;
      else
        v_days := greatest(0, (v_eligible_on - current_date));
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'discord_user_id', v_profile.discord_user_id,
      'discord_username', v_profile.discord_username,
      'discord_global_name', v_profile.discord_global_name,
      'server_nickname', v_profile.server_nickname,
      'avatar_url', v_profile.avatar_url,
      'guild_id', v_profile.guild_id,
      'membership_status', v_profile.membership_status,
      'membership_verified_at', v_profile.membership_verified_at,
      'invite_url', v_profile.invite_url,
      'personnel_id', v_profile.personnel_id,
      'first_authenticated_at', v_profile.first_authenticated_at,
      'last_authenticated_at', v_profile.last_authenticated_at
    ),
    'applications', v_apps,
    'history', v_history,
    'restrictions', v_restrictions,
    'events', v_events,
    'eligibility', jsonb_build_object(
      'can_apply', v_can_apply,
      'reason', v_reason,
      'eligible_on', v_eligible_on,
      'permanent', v_permanent,
      'days_remaining', v_days,
      'open_applications', v_open
    )
  );
end;
$$;

revoke all on function public.applicant_dashboard() from public;
grant execute on function public.applicant_dashboard() to authenticated;

-- ─── Applicant RSVP ──────────────────────────────────────────────────────────
-- Approved applicants toggle their attendance on published events. Identity
-- always comes from applicant_profiles — never from client input.

create or replace function public.applicant_event_rsvp(p_event_id uuid, p_attending boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.applicant_profiles%rowtype;
  v_key text;
  v_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated.');
  end if;

  select * into v_profile
  from public.applicant_profiles
  where supabase_user_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No applicant profile found.');
  end if;

  -- Same gate as the dashboard calendar: an approved application is required.
  if not exists (
    select 1 from public.applications a
    where (a.discord_id = v_profile.discord_user_id
           or a.applicant_profile_id = v_profile.id)
      and a.status in ('accepted', 'interviewee', 'trainee')
  ) then
    return jsonb_build_object('ok', false, 'error', 'Schedule access requires an approved application.');
  end if;

  if not exists (
    select 1 from public.recruitment_events e
    where e.id = p_event_id and e.published
  ) then
    return jsonb_build_object('ok', false, 'error', 'Event not found.');
  end if;

  v_key := 'app:' || v_profile.discord_user_id;
  v_name := coalesce(nullif(v_profile.server_nickname, ''),
                     nullif(v_profile.discord_global_name, ''),
                     nullif(v_profile.discord_username, ''),
                     'Applicant');

  if p_attending then
    insert into public.recruitment_event_attendees (event_id, attendee_key, display_name)
    values (p_event_id, v_key, v_name)
    on conflict (event_id, attendee_key) do nothing;
  else
    delete from public.recruitment_event_attendees
    where event_id = p_event_id and attendee_key = v_key;
  end if;

  return jsonb_build_object('ok', true, 'attending', p_attending);
end;
$$;

revoke all on function public.applicant_event_rsvp(uuid, boolean) from public;
grant execute on function public.applicant_event_rsvp(uuid, boolean) to authenticated;
