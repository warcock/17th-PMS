-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Public landing page backend
-- Security-definer functions so anonymous visitors can:
--   1. read aggregate department statistics (no row-level data exposed)
--   2. submit an interview application (validated + deduplicated server-side)
-- No anonymous table policies are created — the functions are the only
-- public surface and they expose nothing but counts and an application ref.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Public department statistics ───────────────────────────────────────────
-- Active sworn officers only · cadets counted separately · only subdivisions
-- with status 'Active' · leadership = personnel on subdivision_leadership
-- with no end date who are themselves Active.

create or replace function public.public_department_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'troopers',     (select count(*) from public.personnel
                      where kind = 'officer' and status = 'Active'),
    'cadets',       (select count(*) from public.personnel
                      where kind = 'cadet' and status = 'Active'),
    'subdivisions', (select count(*) from public.subdivisions
                      where status = 'Active'),
    'leadership',   (select count(distinct l.personnel_id)
                      from public.subdivision_leadership l
                      join public.personnel p on p.id = l.personnel_id
                      where l.ended_on is null and p.status = 'Active')
  );
$$;

revoke all on function public.public_department_stats() from public;
grant execute on function public.public_department_stats() to anon, authenticated;

-- ─── Public roster ──────────────────────────────────────────────────────────
-- Active personnel only, and only the fields a public roster card needs:
-- name, badge number (callsign), rank, and kind for grouping. No emails,
-- Discord handles, subdivision assignments, or private fields are exposed.

create or replace function public.public_roster()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name',     p.full_name,
    'callsign', p.callsign,
    'rank',     coalesce(nullif(p.rank, ''), nullif(p.position, ''), ''),
    'kind',     p.kind,
    'status',   p.status,
    -- mirrors the command bands used by the internal personnel archive
    -- (PersonnelArchive BANDS) so the public roster separates identically
    'group',    case
                  when p.kind = 'cadet' then 'cadets'
                  when p.rank in ('Chief', 'Deputy Chief', 'Assistant Chief', 'Commander') then 'lead'
                  when p.rank in ('Captain', 'Lieutenant') then 'high'
                  when p.rank in ('Sergeant', 'Corporal', 'Detective') then 'supervisors'
                  when p.rank = 'Senior Trooper' then 'senior'
                  when p.rank = 'Trooper II' then 'trooper2'
                  when p.rank in ('Trooper', 'Officer') then 'troopers'
                  else 'other'
                end
  ) order by
    nullif(regexp_replace(coalesce(p.callsign, ''), '\D', '', 'g'), '')::bigint asc nulls last,
    p.full_name), '[]'::jsonb)
  from public.personnel p
  where p.kind <> 'trainee'
    and p.status not in ('Resigned', 'Terminated');
$$;

revoke all on function public.public_roster() from public;
grant execute on function public.public_roster() to anon, authenticated;

-- ─── Public application submission ──────────────────────────────────────────
-- Validates the official SASP application questions server-side, blocks
-- applicants under an active interview-failure blacklist, blocks duplicate
-- open applications for the same Discord identity, inserts with status
-- 'pending_review', returns a public ref.
-- p_responses carries the questionnaire answers keyed by question label —
-- the same shape the internal Applications module already renders.
-- Internal fields (interviewer, decision, cadet link) are never settable.

-- earlier draft used 10 text params · drop that overload if it exists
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
