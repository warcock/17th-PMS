-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Discord recruitment authentication
-- Applicant profiles, OAuth state/session handoff, membership verification
-- support, applicant-safe dashboard RPC, and submission enforcement.
--
-- Run AFTER the recruitment migrations (supabase_v2_recruitment.sql and
-- supabase_v2_application_pipeline.sql). Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── Applicant profiles ──────────────────────────────────────────────────────
-- Discord user id is the permanent external identity. Usernames/nicknames are
-- display data only and are refreshed on every verified login.

create table if not exists public.applicant_profiles (
  id uuid primary key default gen_random_uuid(),
  supabase_user_id uuid not null unique references auth.users(id) on delete cascade,
  discord_user_id text not null unique,
  auth_email text not null default '',
  discord_username text not null default '',
  discord_global_name text not null default '',
  server_nickname text not null default '',
  avatar_url text not null default '',
  guild_id text not null default '1423708431881211916',
  membership_status text not null default 'unknown'
    check (membership_status in ('member','not_member','unknown')),
  membership_verified_at timestamptz,
  invite_url text not null default '',
  personnel_id text references public.personnel(id) on delete set null,
  first_authenticated_at timestamptz not null default now(),
  last_authenticated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists applicant_profiles_discord_idx on public.applicant_profiles(discord_user_id);
create index if not exists applicant_profiles_user_idx on public.applicant_profiles(supabase_user_id);
create index if not exists applicant_profiles_personnel_idx on public.applicant_profiles(personnel_id);

-- canonical server invite shown to applicants
update public.applicant_profiles
set invite_url = 'https://discord.gg/UCYNfZkaSg'
where invite_url is distinct from 'https://discord.gg/UCYNfZkaSg';

alter table public.applicant_profiles enable row level security;

drop policy if exists "applicants read own profile" on public.applicant_profiles;
create policy "applicants read own profile" on public.applicant_profiles
  for select to authenticated using (supabase_user_id = auth.uid());
drop policy if exists "staff read applicant profiles" on public.applicant_profiles;
create policy "staff read applicant profiles" on public.applicant_profiles
  for select to authenticated
  using (public.has_permission('applications.view')
         or public.has_permission('applications.review')
         or public.has_permission('applications.manage'));
-- No authenticated insert/update/delete policies: OAuth Edge Functions use the
-- service role after Discord verification, so clients cannot forge profiles.

-- ─── OAuth state + one-time session handoff ──────────────────────────────────
-- Service-role only tables. States and session codes are stored hashed.

create table if not exists public.discord_oauth_states (
  state_hash text primary key,
  return_to text not null default '/recruitment',
  app_base_url text,
  created_ip text not null default '',
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.discord_oauth_states
  add column if not exists app_base_url text;

create index if not exists discord_oauth_states_expiry_idx on public.discord_oauth_states(expires_at);

create table if not exists public.discord_session_codes (
  code_hash text primary key,
  supabase_user_id uuid not null references auth.users(id) on delete cascade,
  return_to text not null default '/recruitment',
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists discord_session_codes_expiry_idx on public.discord_session_codes(expires_at);

create table if not exists public.edge_rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

alter table public.discord_oauth_states enable row level security;
alter table public.discord_session_codes enable row level security;
alter table public.edge_rate_limits enable row level security;
-- No policies: only the service role / SECURITY DEFINER helpers can touch these.

-- ─── Fixed-window rate limiter for Edge Functions ────────────────────────────

create or replace function public.consume_rate_limit(
  p_key text,
  p_limit int,
  p_window_seconds int
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1)
  );
  v_count int;
begin
  insert into public.edge_rate_limits (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start)
  do update set count = public.edge_rate_limits.count + 1
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;

revoke all on function public.consume_rate_limit(text, int, int) from public;
grant execute on function public.consume_rate_limit(text, int, int) to service_role;

-- ─── Applicant-visible application status history ────────────────────────────
-- Public statuses are intentionally separate from the internal recruitment
-- pipeline so staff-only states never leak to applicants.

create table if not exists public.application_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  applicant_profile_id uuid references public.applicant_profiles(id) on delete set null,
  status text not null check (status in (
    'submitted','under_review','awaiting_interview','interview_scheduled',
    'interview_completed','accepted','denied','withdrawn'
  )),
  public_note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists app_status_history_app_idx on public.application_status_history(application_id, created_at);
create index if not exists app_status_history_profile_idx on public.application_status_history(applicant_profile_id);

alter table public.application_status_history enable row level security;
-- Applicants read history through applicant_dashboard(); staff read applications
-- through the existing dossier. No direct client policies are required.

alter table public.applications
  add column if not exists applicant_profile_id uuid references public.applicant_profiles(id) on delete set null,
  add column if not exists reference text,
  add column if not exists discord_nickname text not null default '',
  add column if not exists discord_global_name text not null default '',
  add column if not exists avatar_url text not null default '',
  add column if not exists applicant_message text not null default '';

create index if not exists applications_profile_idx on public.applications(applicant_profile_id);
create index if not exists applications_reference_idx on public.applications(reference);

-- Legacy rows did not store the generated ref; derive a stable unique legacy
-- reference from the application id. New submissions use next_application_reference().
update public.applications
set reference = 'SASP-APP-' || upper(replace(id::text, '-', ''))
where reference is null;

alter table public.applications alter column reference set not null;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'applications_reference_key'
  ) then
    alter table public.applications
      add constraint applications_reference_key unique (reference);
  end if;
end $$;

create sequence if not exists public.application_reference_seq;

create or replace function public.next_application_reference()
returns text
language sql
volatile
set search_path = public
as $$
  select 'SASP-APP-' || to_char(now(), 'YYYY') || '-'
         || lpad(nextval('public.application_reference_seq')::text, 6, '0');
$$;

revoke all on function public.next_application_reference() from public;
grant execute on function public.next_application_reference() to service_role;

-- Permanent/manual restrictions and lift metadata.
alter table public.applicant_restrictions
  add column if not exists applicant_profile_id uuid references public.applicant_profiles(id) on delete set null,
  add column if not exists permanent boolean not null default false,
  add column if not exists lifted_at timestamptz,
  add column if not exists lifted_by text not null default '';

create index if not exists restrictions_profile_idx on public.applicant_restrictions(applicant_profile_id);

-- ─── Status-history triggers ────────────────────────────────────────────────

create or replace function public.application_history_status(p_internal text)
returns text
language sql
immutable
as $$
  select case p_internal
    when 'pending_review' then 'under_review'
    when 'accepted'      then 'awaiting_interview'
    when 'interviewee'   then null
    when 'trainee'       then 'accepted'
    when 'denied'        then 'denied'
    when 'blacklisted'   then 'denied'
    when 'withdrawn'     then 'withdrawn'
    else null
  end;
$$;

create or replace function public.trg_applications_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_note   text;
begin
  if TG_OP = 'INSERT' then
    insert into public.application_status_history
      (application_id, applicant_profile_id, status, public_note)
    values (new.id, new.applicant_profile_id, 'submitted', 'Application submitted.');
    return new;
  end if;

  if new.status is distinct from old.status then
    v_status := public.application_history_status(new.status);
    v_note := case new.status
      when 'pending_review' then 'Application is under review.'
      when 'accepted'       then 'Application accepted; awaiting interview.'
      when 'trainee'        then 'Application accepted.'
      when 'denied'         then 'Application denied.'
      when 'blacklisted'    then 'Application denied after interview.'
      when 'withdrawn'      then 'Application withdrawn.'
      else null
    end;
    if v_status is not null then
      insert into public.application_status_history
        (application_id, applicant_profile_id, status, public_note)
      values (new.id, new.applicant_profile_id, v_status, coalesce(v_note, 'Status updated.'));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists applications_status_history_trigger on public.applications;
create trigger applications_status_history_trigger
  after insert or update of status on public.applications
  for each row execute function public.trg_applications_status_history();

create or replace function public.trg_application_interviews_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app public.applications%rowtype;
  v_status text;
  v_note text;
begin
  if TG_OP = 'INSERT' then
    select * into v_app from public.applications where id = new.application_id;
    if new.completed_at is not null then
      v_status := 'interview_completed';
      v_note := 'Interview completed.';
    elsif new.scheduled_at is not null then
      v_status := 'interview_scheduled';
      v_note := 'Interview scheduled for '
        || to_char(new.scheduled_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.';
    else
      return new;
    end if;
  elsif TG_OP = 'UPDATE' then
    if new.completed_at is distinct from old.completed_at and new.completed_at is not null then
      select * into v_app from public.applications where id = new.application_id;
      v_status := 'interview_completed';
      v_note := 'Interview completed.';
    elsif new.scheduled_at is distinct from old.scheduled_at
          and new.scheduled_at is not null
          and new.completed_at is null then
      select * into v_app from public.applications where id = new.application_id;
      v_status := 'interview_scheduled';
      v_note := 'Interview scheduled for '
        || to_char(new.scheduled_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.';
    else
      return new;
    end if;
  else
    return new;
  end if;

  if v_app.id is not null then
    insert into public.application_status_history
      (application_id, applicant_profile_id, status, public_note)
    values (v_app.id, v_app.applicant_profile_id, v_status, v_note);
  end if;
  return new;
end;
$$;

drop trigger if exists application_interviews_status_history_trigger on public.application_interviews;
create trigger application_interviews_status_history_trigger
  after insert or update of scheduled_at, completed_at on public.application_interviews
  for each row execute function public.trg_application_interviews_history();

-- ─── Applicant identity gate ────────────────────────────────────────────────
-- Discord-authenticated users do not get user_profiles rows, so they must not
-- inherit staff permissions through the generic "everyone" rules.

create or replace function public.is_staff_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_profiles where user_id = auth.uid());
$$;

create or replace function public.my_permissions()
returns setof text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_subs text[];
  v_key text;
  v_allowed boolean;
begin
  if v_uid is null then return; end if;
  -- Applicant-only Discord accounts have no user_profiles row and therefore
  -- hold no internal PMS permissions.
  if not exists (select 1 from public.user_profiles where user_id = v_uid) then
    return;
  end if;
  v_role := public.current_role();
  if v_role = 'admin' then
    return query select key from public.permissions;
    return;
  end if;
  select coalesce(array_agg(distinct subdivision_id), '{}') into v_subs
    from public.subdivision_memberships
    where personnel_id = public.current_personnel_id() and ended_on is null;

  for v_key in select key from public.permissions loop
    select r.allowed into v_allowed
    from public.permission_rules r
    where r.permission_key = v_key
      and (
        (r.scope_type = 'user'        and r.scope_value = v_uid::text)
        or (r.scope_type = 'subdivision' and r.scope_value = any (v_subs))
        or (r.scope_type = 'role'       and r.scope_value = v_role)
        or (r.scope_type = 'everyone'   and r.scope_value = '')
      )
    order by case r.scope_type
               when 'user' then 4 when 'subdivision' then 3
               when 'role' then 2 else 1 end desc
    limit 1;
    if coalesce(v_allowed, false) then
      return next v_key;
    end if;
  end loop;
end $$;

-- Tighten authenticated read surfaces that previously trusted "any login".
-- Applicants are authenticated but have no user_profiles row / permissions.

drop policy if exists "read personnel" on public.personnel;
create policy "read personnel" on public.personnel
  for select to authenticated using (public.has_permission('personnel.view'));

drop policy if exists "read subdivisions" on public.subdivisions;
create policy "read subdivisions" on public.subdivisions
  for select to authenticated using (public.has_permission('subdivisions.view'));

drop policy if exists "read memberships" on public.subdivision_memberships;
create policy "read memberships" on public.subdivision_memberships
  for select to authenticated using (public.has_permission('subdivisions.view'));

drop policy if exists "read leadership" on public.subdivision_leadership;
create policy "read leadership" on public.subdivision_leadership
  for select to authenticated using (public.has_permission('subdivisions.view'));

drop policy if exists "read par approvals" on public.par_approvals;
create policy "read par approvals" on public.par_approvals
  for select to authenticated using (public.is_staff_user());

drop policy if exists "read par attachments" on public.par_attachments;
create policy "read par attachments" on public.par_attachments
  for select to authenticated using (public.is_staff_user());

drop policy if exists "read vacancies" on public.vacant_positions;
create policy "read vacancies" on public.vacant_positions
  for select to authenticated using (public.has_permission('personnel.view'));

drop policy if exists "read settings" on public.system_settings;
create policy "read settings" on public.system_settings
  for select to authenticated using (public.is_staff_user());

drop policy if exists "users write app settings" on public.system_settings;
create policy "users write app settings" on public.system_settings
  for insert to authenticated
  with check (key = 'app' and public.is_staff_user());

drop policy if exists "users update app settings" on public.system_settings;
create policy "users update app settings" on public.system_settings
  for update to authenticated
  using (key = 'app' and public.is_staff_user())
  with check (key = 'app' and public.is_staff_user());

drop policy if exists "append audit" on public.audit_logs;
create policy "append audit" on public.audit_logs
  for insert to authenticated with check (public.is_staff_user());

drop policy if exists "read permissions" on public.permissions;
create policy "read permissions" on public.permissions
  for select to authenticated using (public.is_staff_user());

drop policy if exists "read permission rules" on public.permission_rules;
create policy "read permission rules" on public.permission_rules
  for select to authenticated using (public.is_staff_user());

drop policy if exists "read cert types" on public.certification_types;
create policy "read cert types" on public.certification_types
  for select to authenticated using (public.is_staff_user());

-- ─── Applicant-safe public status helper ────────────────────────────────────

create or replace function public.applicant_public_status(p_application_id uuid, p_status text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_completed timestamptz;
  v_scheduled timestamptz;
begin
  if p_status = 'interviewee' then
    select max(completed_at) into v_completed
      from public.application_interviews
      where application_id = p_application_id and completed_at is not null;
    if v_completed is not null then return 'Interview Completed'; end if;
    select max(scheduled_at) into v_scheduled
      from public.application_interviews
      where application_id = p_application_id and completed_at is null;
    if v_scheduled is not null then return 'Interview Scheduled'; end if;
    return 'Awaiting Interview';
  end if;

  return case p_status
    when 'pending_review' then 'Under Review'
    when 'accepted'       then 'Awaiting Interview'
    when 'trainee'        then 'Accepted'
    when 'denied'         then 'Denied'
    when 'blacklisted'    then 'Denied'
    when 'withdrawn'      then 'Withdrawn'
    else 'Under Review'
  end;
end;
$$;

revoke all on function public.applicant_public_status(uuid, text) from public;
grant execute on function public.applicant_public_status(uuid, text) to authenticated;

-- ─── Applicant dashboard RPC ────────────────────────────────────────────────
-- Returns only applicant-visible fields. Internal reviewer comments, PAR data,
-- HR notes, evaluations, and other applicants' rows are never selected.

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

-- ─── Authenticated applicant submission RPC ─────────────────────────────────
-- Service-role only: the Discord Recruitment Edge Function re-verifies guild
-- membership immediately before calling this. Clients cannot call it directly,
-- and Discord identity fields always come from applicant_profiles.

create or replace function public.applicant_submit_application_service(
  p_supabase_user_id uuid,
  p_age int,
  p_region text,
  p_timezone text,
  p_responses jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.applicant_profiles%rowtype;
  v_id uuid;
  v_ref text;
  v_dup int;
  v_resp jsonb := coalesce(p_responses, '{}'::jsonb);
  c_ic constant text := 'In-city name (IC)';
  c_why constant text := 'Why do you want to join SASP?';
  c_explain constant text := 'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?';
  c_rec constant text := 'Are you capable of recording your gameplay sessions? This is required for all officers.';
  c_interview constant text := 'You might be required to do an in City interview, do you accept that?';
  c_rp constant text := 'Do you accept RP over Ruleplay and Win conditions?';
  c_ack constant text := 'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?';
  v_why text;
  v_words int;
  v_yesno text;
begin
  select * into v_profile
  from public.applicant_profiles
  where supabase_user_id = p_supabase_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Applicant profile not found.');
  end if;
  if v_profile.membership_status <> 'member' or v_profile.membership_verified_at is null then
    return jsonb_build_object('ok', false, 'error', 'Discord server membership must be verified before applying.');
  end if;
  if v_profile.personnel_id is not null then
    return jsonb_build_object('ok', false, 'error', 'SASP personnel cannot submit recruitment applications.');
  end if;

  if p_age is null or p_age < 18 or p_age > 120 then
    return jsonb_build_object('ok', false, 'error', 'Applicants must be at least 18 years old.');
  end if;
  if p_region is null or length(trim(p_region)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Region is required.');
  end if;
  if p_timezone is null or length(trim(p_timezone)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Timezone is required.');
  end if;
  if length(trim(coalesce(v_resp ->> c_ic, v_resp ->> 'in_city_name', ''))) = 0 then
    return jsonb_build_object('ok', false, 'error', 'In-city name is required.');
  end if;

  v_why := trim(coalesce(v_resp ->> c_why, v_resp ->> 'why_join', ''));
  v_words := coalesce(array_length(regexp_split_to_array(v_why, '\s+'), 1), 0);
  if v_words < 40 then
    return jsonb_build_object('ok', false, 'error',
      'Your "why join" answer needs at least 40 words (currently ' || v_words || ').');
  end if;
  if length(trim(coalesce(v_resp ->> c_explain, v_resp ->> 'rules_explanation', ''))) < 40 then
    return jsonb_build_object('ok', false, 'error',
      'Please explain the OOC, VDM, RDM, Meta-gaming, and Power-gaming rules.');
  end if;
  foreach v_yesno in array array[c_rec, c_interview, c_rp, c_ack] loop
    if coalesce(v_resp ->> v_yesno, '') not in ('Yes', 'No') then
      return jsonb_build_object('ok', false, 'error', 'Please answer all required yes/no questions.');
    end if;
  end loop;
  if exists (select 1 from jsonb_each_text(v_resp) r where length(r.value) > 5000) then
    return jsonb_build_object('ok', false, 'error', 'One or more answers exceed the maximum length.');
  end if;

  if exists (
    select 1 from public.applicant_restrictions r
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
  ) then
    return jsonb_build_object('ok', false, 'error',
      'Your application is currently restricted. Please check your recruitment dashboard for eligibility.');
  end if;

  select count(*) into v_dup
  from public.applications a
  where (a.discord_id = v_profile.discord_user_id or a.applicant_profile_id = v_profile.id)
    and a.status not in ('denied', 'withdrawn', 'blacklisted');
  if v_dup > 0 then
    return jsonb_build_object('ok', false, 'error', 'An application is already on file for this Discord account.');
  end if;

  insert into public.applications (
    applicant_name, discord_username, discord_id, discord_nickname,
    discord_global_name, avatar_url, applicant_profile_id, applied_at,
    age, region, timezone, status, responses, reference, created_by
  ) values (
    coalesce(nullif(trim(v_resp ->> c_ic), ''),
             nullif(trim(v_resp ->> 'in_city_name'), ''),
             nullif(v_profile.discord_global_name, ''),
             nullif(v_profile.discord_username, ''),
             'Applicant'),
    v_profile.discord_username,
    v_profile.discord_user_id,
    v_profile.server_nickname,
    v_profile.discord_global_name,
    v_profile.avatar_url,
    v_profile.id,
    now(),
    p_age,
    trim(p_region),
    trim(p_timezone),
    'pending_review',
    v_resp,
    public.next_application_reference(),
    p_supabase_user_id
  )
  returning id, reference into v_id, v_ref;

  return jsonb_build_object('ok', true, 'id', v_id, 'reference', v_ref);
end;
$$;

revoke all on function public.applicant_submit_application_service(uuid, int, text, text, jsonb) from public;
revoke all on function public.applicant_submit_application_service(uuid, int, text, text, jsonb) from anon;
revoke all on function public.applicant_submit_application_service(uuid, int, text, text, jsonb) from authenticated;
grant execute on function public.applicant_submit_application_service(uuid, int, text, text, jsonb) to service_role;

-- ─── Discord OAuth tokens (service-role only) ────────────────────────────────
-- Membership re-checks reuse the applicant's OAuth token (guilds.members.read)
-- so the bot does not need to be in the guild. Tokens are NEVER readable by
-- clients: no RLS policies are created, so only the service role can touch them.

create table if not exists public.applicant_discord_tokens (
  applicant_profile_id uuid primary key references public.applicant_profiles(id) on delete cascade,
  access_token text not null default '',
  refresh_token text not null default '',
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.applicant_discord_tokens enable row level security;
-- No policies: service-role Edge Functions only.

-- Retire the anonymous public submission path. The Discord-authenticated Edge
-- Function is now the only submission route.
drop function if exists public.public_submit_application(
  text, text, text, int, text, text, jsonb
);

-- ─── Discord ↔ personnel SSO link ────────────────────────────────────────────
-- personnel_private.discord_user_id stores the immutable Discord ID so a
-- verified Discord sign-in can resolve the personnel record. discord_username
-- remains as a fallback match for records that have not been backfilled yet.

alter table public.personnel_private
  add column if not exists discord_user_id text;

create index if not exists personnel_private_discord_user_idx
  on public.personnel_private(discord_user_id);
