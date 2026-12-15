-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Subdivision SOPs
-- sop_sections gains an optional subdivision_id:
--   NULL            → department-wide SOP (visible to anyone with sops.view)
--   '<subdivision>' → subdivision SOP (visible only to active members of
--                     that subdivision, enforced by is_subdivision_member)
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.sop_sections
  add column if not exists subdivision_id text;

create index if not exists sop_sections_subdivision_idx
  on public.sop_sections(subdivision_id);

-- Replace the read policy: department SOPs need sops.view; subdivision SOPs
-- additionally require active membership of that subdivision.
drop policy if exists sop_sections_select on public.sop_sections;
create policy sop_sections_select on public.sop_sections
  for select to authenticated
  using (
    public.has_permission('sops.view')
    and (
      subdivision_id is null
      or public.is_subdivision_member(subdivision_id)
    )
  );
