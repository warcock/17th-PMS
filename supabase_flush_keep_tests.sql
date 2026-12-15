-- supabase_flush_keep_tests.sql
-- Deletes ALL real roster/trooper data and keeps only the six test
-- subjects created by supabase_test_accounts.sql (ids 'test-%',
-- auth users a1000000-0000-4000-8000-000000000001..006).
--
-- KEPT:
--   personnel / personnel_private / cadet_records  -> id like 'test-%'
--   user_profiles + auth.users                     -> the six @sasp.test accounts
--   config/seed: permissions, permission_rules, system_settings,
--     certification_types, subdivisions, fto_checklist_templates(+items)
--
-- WIPED: every other personnel record and everything attached to it
-- (memberships, career events, documents, training, FTO reports and
-- cadet checklists, PARs, separations, certifications, performance,
-- LOA history, HR notes, access grants, trooper hours, trainee queue
-- entries), plus applications, blacklist restrictions, vacant slots,
-- audit log, and all non-test login accounts.
--
-- WARNING: deletes all auth.users except the six test accounts — every
-- roster login (@sasp17th.com) is gone. Re-run supabase_roster_import.sql
-- + supabase_test_accounts.sql to restore.

begin;

-- ─── standalone transactional tables (not personnel-scoped) ───
delete from public.applicant_restrictions;
delete from public.application_reviews;
delete from public.application_interviews;
delete from public.applications;

-- audit_logs has an immutability trigger — disable it just for this delete
alter table public.audit_logs disable trigger audit_no_delete;
delete from public.audit_logs;
alter table public.audit_logs enable trigger audit_no_delete;

delete from public.vacant_positions;
delete from public.trooper_hours;

-- ─── PARs on non-test subjects (children cascade via par_id) ───
delete from public.personnel_action_requests where subject_id not like 'test-%';

-- ─── non-cascading personnel references ───
update public.personnel set supervisor_id = null
where supervisor_id is not null and supervisor_id not like 'test-%';
update public.training_records set instructor_id = null
where instructor_id is not null and instructor_id not like 'test-%';
update public.cadet_records set fto_id = null
where fto_id is not null and fto_id not like 'test-%';
delete from public.disciplinary_records
where personnel_id not like 'test-%';

-- ─── personnel · cascades every dependent record ───
-- (private fields, memberships, leadership, career events, documents,
--  training, cadet records + fto links, PARs where it is subject via
--  remaining rows above, FTO reports/checklists, trainee queue,
--  separation events, certifications, performance, LOA, HR notes,
--  access grants, trooper hours)
delete from public.personnel where id not like 'test-%';

-- ─── auth accounts · keep only the six test users ───
delete from public.user_profiles
where user_id not in (
  'a1000000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-000000000002',
  'a1000000-0000-4000-8000-000000000003',
  'a1000000-0000-4000-8000-000000000004',
  'a1000000-0000-4000-8000-000000000005',
  'a1000000-0000-4000-8000-000000000006'
);
delete from auth.users
where id not in (
  'a1000000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-000000000002',
  'a1000000-0000-4000-8000-000000000003',
  'a1000000-0000-4000-8000-000000000004',
  'a1000000-0000-4000-8000-000000000005',
  'a1000000-0000-4000-8000-000000000006'
);

commit;

-- Verify:
--   select id, full_name, rank from public.personnel;          -- 6 test rows
--   select email, role from public.user_profiles
--     join auth.users on auth.users.id = user_profiles.user_id; -- 6 test logins
--   select count(*) from public.personnel_action_requests;     -- test-subject PARs only
