-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Recruitment pipeline view for trainers
-- Supervisors+ and FTO members (trainees.view) can see WHO is moving through
-- recruitment — pending review, accepted/pending interview, interviewee,
-- trainee — WITHOUT access to application questionnaire responses.
--
-- Run AFTER supabase_v2_recruitment.sql and supabase_v2_application_pipeline.sql.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Supervisors+ get trainees.view ───────────────────────────────────────
-- Mirrors the client-side DEFAULT_RULE in src/lib/permissions.ts. FTO
-- subdivision members already receive trainees.view via is_fto_member().

insert into public.permission_rules (permission_key, scope_type, scope_value, allowed, note)
select 'trainees.view', 'role', 'supervisor', true,
       'Supervisors+ see the trainee pipeline'
where not exists (
  select 1 from public.permission_rules
  where permission_key = 'trainees.view'
    and scope_type = 'role'
    and scope_value = 'supervisor'
);

-- ─── 2. Privacy-safe pipeline function ──────────────────────────────────────
-- Returns only identity + stage fields. responses (the questionnaire answers)
-- are deliberately NOT exposed — full dossiers still require applications.view.

create or replace function public.recruitment_pipeline()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text := public.current_role();
begin
  if auth.uid() is null then
    return '[]'::jsonb;
  end if;

  -- gate: supervisors and above, or anyone holding trainees.view
  -- (FTO subdivision members, command, admin)
  if not (public.has_permission('trainees.view')
          or v_role in ('supervisor','high_command','command','admin')) then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id',               a.id,
        'name',             coalesce(
                              nullif(trim(a.responses ->> 'In-city name (IC)'), ''),
                              nullif(trim(a.responses ->> 'in_city_name'), ''),
                              a.applicant_name),
        'discord_username', a.discord_username,
        'status',           a.status,
        'applied_at',       a.applied_at,
        'personnel_id',     a.cadet_id,
        'training_status',  tq.status
      )
      order by a.applied_at desc
    )
    from public.applications a
    left join public.trainee_queue tq on tq.personnel_id = a.cadet_id
    where a.status in ('pending_review','accepted','interviewee','trainee')
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.recruitment_pipeline() from public;
grant execute on function public.recruitment_pipeline() to authenticated;
