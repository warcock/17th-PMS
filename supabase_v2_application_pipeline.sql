-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Application pipeline v2 migration
-- Replaces the granular application statuses with the recruitment pipeline:
--
--   pending_review → accepted → interviewee → trainee
--   denied (application stage · reapply anytime)
--   blacklisted (failed interview · 14-day reapplication restriction)
--   withdrawn
--
-- Run AFTER supabase_v2_recruitment.sql and supabase_v2_public_landing.sql.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Migrate existing status values ───────────────────────────────────────
-- Old pipeline: submitted/under_review → pending_review
--               awaiting_interview → accepted (approved, pending interview)
--               interview_scheduled/interview_completed → interviewee
--               accepted → trainee (old "Accept" auto-converted to trainee)
--               denied/withdrawn unchanged

update public.applications
set status = case status
  when 'submitted'            then 'pending_review'
  when 'under_review'         then 'pending_review'
  when 'awaiting_interview'   then 'accepted'
  when 'interview_scheduled'  then 'interviewee'
  when 'interview_completed'  then 'interviewee'
  else status
end
where status in ('submitted','under_review','awaiting_interview',
                 'interview_scheduled','interview_completed');

-- old "Accept" auto-converted to a trainee · only rows that actually linked
-- a cadet_id are trainees; 'accepted' is otherwise a valid pipeline status
update public.applications set status = 'trainee'
where status = 'accepted' and cadet_id is not null;

-- restrictions created by the old flow were all application-stage denials,
-- which no longer carry a blacklist · lift them so those applicants can
-- reapply immediately (manually added restrictions have application_id null
-- and are untouched)
update public.applicant_restrictions r
set active = false
from public.applications a
where r.application_id = a.id and a.status = 'denied';

-- ─── 2. Replace the status check constraint ──────────────────────────────────
-- Drop EVERY check constraint on applications — the original may have a
-- different name than applications_status_check, and Postgres allows several
-- check constraints to coexist (an unnamed leftover would keep rejecting
-- the new statuses even after adding the correct one).

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.applications'::regclass and contype = 'c'
  loop
    execute format('alter table public.applications drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.applications
  add constraint applications_status_check
  check (status in ('pending_review','accepted','interviewee','trainee',
                    'denied','blacklisted','withdrawn'));

alter table public.applications alter column status set default 'pending_review';

-- ─── 3. public_submit_application · blacklist guard + new open statuses ──────
-- Identical to supabase_v2_public_landing.sql — duplicated here so existing
-- databases get the updated function without re-running the whole file.

drop function if exists public.public_submit_application(
  text, text, text, int, text, text, text, text, text, text
);

create or replace function public.public_submit_application(
  p_applicant_name   text,
  p_discord_username text,
  p_discord_id       text,
  p_age              int,
  p_region           text,
  p_timezone         text,
  p_responses        jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_ref      text;
  v_dup      int;
  v_resp     jsonb := coalesce(p_responses, '{}'::jsonb);
  -- response keys are the official question labels (same shape the internal
  -- Applications dossier renders)
  c_ic       constant text := 'In-city name (IC)';
  c_why      constant text := 'Why do you want to join SASP?';
  c_explain  constant text := 'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?';
  c_rec      constant text := 'Are you capable of recording your gameplay sessions? This is required for all officers.';
  c_interview constant text := 'You might be required to do an in City interview, do you accept that?';
  c_rp       constant text := 'Do you accept RP over Ruleplay and Win conditions?';
  c_ack      constant text := 'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?';
  v_why      text;
  v_words    int;
  v_yesno    text;
begin
  -- core fields
  if p_applicant_name is null or length(trim(p_applicant_name)) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Full name is required.');
  end if;
  if p_discord_username is null or length(trim(p_discord_username)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Discord name is required.');
  end if;
  if p_discord_id is null or length(trim(p_discord_id)) < 5 then
    return jsonb_build_object('ok', false, 'error', 'Discord ID is required.');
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

  -- questionnaire · required answers (accept question-label keys, with
  -- snake_case fallbacks for older clients)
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

  -- yes/no acknowledgements must be explicit
  foreach v_yesno in array array[c_rec, c_interview, c_rp, c_ack] loop
    if coalesce(v_resp ->> v_yesno, '') not in ('Yes', 'No') then
      return jsonb_build_object('ok', false, 'error', 'Please answer all required yes/no questions.');
    end if;
  end loop;

  -- payload sanity · no single answer may exceed 5000 chars
  if exists (select 1 from jsonb_each_text(v_resp) r where length(r.value) > 5000) then
    return jsonb_build_object('ok', false, 'error', 'One or more answers exceed the maximum length.');
  end if;

  -- blacklist guard · interview failures restrict reapplication for 14 days;
  -- application-stage denials carry no restriction and may reapply anytime
  if exists (
    select 1 from public.applicant_restrictions r
    where r.active
      and r.eligible_on > current_date
      and (r.discord_id = trim(p_discord_id)
           or lower(r.applicant_name) = lower(trim(p_applicant_name)))
  ) then
    return jsonb_build_object('ok', false, 'error',
      'Your application is currently restricted. Applicants who do not pass the interview must wait before reapplying.');
  end if;

  -- duplicate guard · same Discord ID or username with an open application
  select count(*) into v_dup
  from public.applications a
  where (a.discord_id = trim(p_discord_id)
         or lower(a.discord_username) = lower(trim(p_discord_username)))
    and a.status not in ('denied', 'withdrawn', 'blacklisted');
  if v_dup > 0 then
    return jsonb_build_object('ok', false, 'error',
      'An application is already on file for this Discord account.');
  end if;

  insert into public.applications (
    applicant_name, discord_username, discord_id, applied_at, age,
    region, timezone, status, responses
  ) values (
    -- display name is the in-city name; Discord name stays in discord_*
    coalesce(nullif(trim(v_resp ->> c_ic), ''),
             nullif(trim(v_resp ->> 'in_city_name'), ''),
             trim(p_applicant_name)),
    trim(p_discord_username), trim(p_discord_id), now(), p_age,
    trim(p_region), trim(p_timezone), 'pending_review', v_resp
  )
  returning id into v_id;

  v_ref := 'SASP-APP-' || to_char(now(), 'YYYY') || '-' || upper(substr(v_id::text, 1, 8));

  return jsonb_build_object('ok', true, 'id', v_id, 'ref', v_ref);
end;
$$;

revoke all on function public.public_submit_application(
  text, text, text, int, text, text, jsonb
) from public;
grant execute on function public.public_submit_application(
  text, text, text, int, text, text, jsonb
) to anon, authenticated;

-- ─── 4. Realtime ─────────────────────────────────────────────────────────────
-- Lets the sidebar badge and dashboard widget live-update when an application
-- is submitted or its status changes. Safe to re-run (duplicate adds error
-- harmlessly in the SQL editor — ignore "already member" style messages, or
-- guard with the DO block below).

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'applications'
  ) then
    alter publication supabase_realtime add table public.applications;
  end if;
end $$;
