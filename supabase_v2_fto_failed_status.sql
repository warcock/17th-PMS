-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — checklist 'failed' status
-- Allows a cadet checklist to be marked failed when the final ride-along
-- evaluation is not passed and no retry is granted.
-- Apply AFTER supabase_v2_fto.sql.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.fto_cadet_checklists
  drop constraint if exists fto_cadet_checklists_status_check;

alter table public.fto_cadet_checklists
  add constraint fto_cadet_checklists_status_check
  check (status in ('in_progress', 'completed', 'failed'));
