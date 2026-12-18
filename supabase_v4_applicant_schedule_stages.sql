-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Applicant schedule visibility v4
-- Staged recruitment-calendar visibility for applicants:
--   stage 0 · awaiting review / no approved application → no events
--   stage 1 · accepted or interviewee (pre-trainee)    → interview events only
--   stage 2 · trainee                                  → interview + academy
--   stage 3 · linked personnel                          → all published events
-- The same stage gates applicant_event_rsvp so applicants can only respond
-- to events their dashboard actually shows them.
-- Apply AFTER supabase_v3_recruitment_calendar.sql.
-- ═══════════════════════════════════════════════════════════════════════════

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
  v_stage int := 0;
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

  -- Schedule stage: highest pipeline stage across this applicant's
  -- applications wins, and a linked personnel record always sees everything.
  if v_profile.personnel_id is not null then
    v_stage := 3;
  elsif exists (
    select 1 from public.applications a
    where (a.discord_id = v_profile.discord_user_id
           or a.applicant_profile_id = v_profile.id)
      and a.status = 'trainee'
  ) then
    v_stage := 2;
  elsif exists (
    select 1 from public.applications a
    where (a.discord_id = v_profile.discord_user_id
           or a.applicant_profile_id = v_profile.id)
      and a.status in ('accepted', 'interviewee')
  ) then
    v_stage := 1;
  end if;

  -- Shared recruitment calendar · stage-gated event kinds:
  --   1 → interview only · 2 → interview + academy · 3 → everything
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
        'timezone', e.timezone,
        'status', e.status,
        'rsvp_enabled', e.rsvp_enabled,
        'max_attendees', e.max_attendees,
        'attendee_count', (
          select count(*) from public.recruitment_event_attendees at
          where at.event_id = e.id and at.status in ('going','attended','awaiting')
        ),
        'attendees', (
          select coalesce(jsonb_agg(at.display_name order by at.created_at), '[]'::jsonb)
          from public.recruitment_event_attendees at
          where at.event_id = e.id and at.attendee_key like 'staff:%'
        ),
        'my_status', (
          select at.status from public.recruitment_event_attendees at
          where at.event_id = e.id
            and at.attendee_key = 'app:' || v_profile.discord_user_id
          limit 1
        )
      ) as row_data
    from public.recruitment_events e
    where e.published
      and e.status = 'scheduled'
      and e.starts_at >= now() - interval '7 days'
      and e.starts_at <= now() + interval '60 days'
      and (
        v_stage = 3
        or (v_stage = 2 and e.kind in ('interview', 'academy'))
        or (v_stage = 1 and e.kind = 'interview')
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

-- ─── Applicant RSVP v3 ───────────────────────────────────────────────────────
-- Same 2-arg contract; the event must additionally be a kind the caller's
-- schedule stage is allowed to see (see applicant_dashboard above).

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
  v_stage int := 0;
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

  -- Same stage calculation as applicant_dashboard.
  if v_profile.personnel_id is not null then
    v_stage := 3;
  elsif exists (
    select 1 from public.applications a
    where (a.discord_id = v_profile.discord_user_id
           or a.applicant_profile_id = v_profile.id)
      and a.status = 'trainee'
  ) then
    v_stage := 2;
  elsif exists (
    select 1 from public.applications a
    where (a.discord_id = v_profile.discord_user_id
           or a.applicant_profile_id = v_profile.id)
      and a.status in ('accepted', 'interviewee')
  ) then
    v_stage := 1;
  end if;

  -- Stage 0 (awaiting review / denied / withdrawn) matches no kind, so the
  -- approved-application requirement is enforced implicitly.
  if not exists (
    select 1 from public.recruitment_events e
    where e.id = p_event_id and e.published and e.status = 'scheduled' and e.rsvp_enabled
      and (
        v_stage = 3
        or (v_stage = 2 and e.kind in ('interview', 'academy'))
        or (v_stage = 1 and e.kind = 'interview')
      )
  ) then
    return jsonb_build_object('ok', false, 'error', 'Event is not open for responses.');
  end if;

  v_key := 'app:' || v_profile.discord_user_id;
  v_name := coalesce(nullif(v_profile.server_nickname, ''),
                     nullif(v_profile.discord_global_name, ''),
                     nullif(v_profile.discord_username, ''),
                     'Applicant');

  if p_attending then
    insert into public.recruitment_event_attendees (event_id, attendee_key, display_name, status, updated_at)
    values (p_event_id, v_key, v_name, 'going', now())
    on conflict (event_id, attendee_key)
    do update set status = 'going', display_name = excluded.display_name, updated_at = now();
  else
    delete from public.recruitment_event_attendees
    where event_id = p_event_id and attendee_key = v_key;
  end if;

  return jsonb_build_object('ok', true, 'attending', p_attending);
end;
$$;

revoke all on function public.applicant_event_rsvp(uuid, boolean) from public;
grant execute on function public.applicant_event_rsvp(uuid, boolean) to authenticated;
