-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — supervisor FTO file access
-- Grants supervisors read access to FTO reports and cadet checklists so
-- graduated cadets' training files stay reviewable above the FTO tier.
-- Apply AFTER supabase_v2_fto.sql.
-- ═══════════════════════════════════════════════════════════════════════════

insert into public.permission_rules (permission_key, scope_type, scope_value, allowed, note) values
  ('fto.reports.view',    'role', 'supervisor', true, 'Supervisors can review FTO training files'),
  ('fto.checklists.view','role', 'supervisor', true, 'Supervisors can review FTO training files')
on conflict (permission_key, scope_type, scope_value) do update set allowed = true, note = excluded.note;
