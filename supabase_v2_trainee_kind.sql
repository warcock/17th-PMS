-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — 'trainee' personnel kind
-- Recruitment pipeline: application → trainee (queue) → cadet → officer.
-- Apply AFTER supabase_schema.sql.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.personnel
  drop constraint if exists personnel_kind_check;

alter table public.personnel
  add constraint personnel_kind_check
  check (kind in ('officer', 'cadet', 'trainee'));
