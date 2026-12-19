-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Public subdivisions showcase
-- Security-definer function so anonymous visitors can read Active subdivision
-- names/descriptions plus current leader names+titles (both already public via
-- public_roster). No membership lists, notes, or private fields are exposed.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.public_subdivisions()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',          s.id,
    'name',        s.name,
    'description', s.description,
    'leaders',     coalesce((
      select jsonb_agg(jsonb_build_object(
               'name',  p.full_name,
               'title', l.title
             ) order by l.started_on)
      from public.subdivision_leadership l
      join public.personnel p on p.id = l.personnel_id
      where l.subdivision_id = s.id
        and l.ended_on is null
        and p.status = 'Active'
    ), '[]'::jsonb)
  ) order by s.name), '[]'::jsonb)
  from public.subdivisions s
  where s.status = 'Active';
$$;

revoke all on function public.public_subdivisions() from public;
grant execute on function public.public_subdivisions() to anon, authenticated;
