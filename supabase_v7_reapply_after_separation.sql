-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Reapply after separation
-- Personnel-linked applicant profiles were permanently blocked from
-- reapplying (reason 'personnel'), even after the member resigned or was
-- terminated — e.g. failed trainees could never reapply after their
-- restriction expired. Separated personnel now count as applicants again;
-- active restrictions and open applications still apply.
-- Apply AFTER supabase_v4_applicant_schedule_stages.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- True when a personnel record has left active service.
create or replace function public.personnel_is_separated(p_personnel_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.status in ('Resigned', 'Terminated')
       from public.personnel p
      where p.id = p_personnel_id),
    false)
$$;

revoke all on function public.personnel_is_separated(text) from public;
grant execute on function public.personnel_is_separated(text) to authenticated;

-- ─── applicant_dashboard() · same as v4 + separation awareness ───────────────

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
  v_personnel_separated boolean := false;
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

  -- Resigned/terminated personnel are applicants again — the personnel block
  -- below only applies while they still hold active service.
  v_personnel_separated := v_profile.personnel_id is not null
    and public.personnel_is_separated(v_profile.personnel_id);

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
  -- applications wins, and an ACTIVE personnel link always sees everything.
  -- Separated personnel fall back to their application-derived stage.
  if v_profile.personnel_id is not null and not v_personnel_separated then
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

  if v_profile.personnel_id is not null and not v_personnel_separated then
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
      'personnel_separated', v_personnel_separated,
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

-- ─── applicant_submit_application_service() · allow separated personnel ──────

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
  -- Active personnel can't apply; resigned/terminated members may reapply
  -- once any restriction has expired.
  if v_profile.personnel_id is not null
     and not public.personnel_is_separated(v_profile.personnel_id) then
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

-- ─── applicant_event_rsvp() · stage 3 only for ACTIVE personnel ──────────────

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
  if v_profile.personnel_id is not null
     and not public.personnel_is_separated(v_profile.personnel_id) then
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
