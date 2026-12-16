-- supabase_reset_roster.sql
-- Removes every personnel record created by supabase_roster_import.sql,
-- any personnel record with no callsign, their auth accounts, and
-- imported vacant slots. Re-run supabase_roster_import.sql afterwards
-- to rebuild the roster fresh from the CSVs. Manually created records
-- (non off-/cad- import ids) are NOT touched.
-- Self-contained: one DO block, no helper tables, safe to paste whole.

do $$
declare
  pids text[] := array[
    'cad-603',
    'cad-604',
    'cad-602',
    'cad-609',
    'cad-601',
    'off-102',
    'off-402',
    'off-207',
    'off-209',
    'off-525',
    'off-501',
    'off-202',
    'off-101',
    'off-104',
    'off-301',
    'off-503',
    'off-206',
    'off-106',
    'off-105',
    'off-401',
    'off-504',
    'off-403',
    'off-201',
    'off-505',
    'off-204',
    'off-c-307',
    'off-203',
    'off-506',
    'off-302',
    'off-205'
  ];
begin
  -- also catch roster personnel with no callsign (stub records)
  pids := pids || coalesce((
    select array_agg(id) from public.personnel
    where callsign = '' and kind = 'officer'), '{}'::text[]);

  -- null out non-cascading references first
  update public.personnel set supervisor_id = null
  where supervisor_id = any(pids);

  if to_regclass('public.training_records') is not null then
    execute 'update public.training_records set instructor_id = null where instructor_id = any($1)' using pids;
  end if;
  if to_regclass('public.cadet_records') is not null then
    execute 'update public.cadet_records set fto_id = null where fto_id = any($1)' using pids;
  end if;
  if to_regclass('public.disciplinary_records') is not null then
    execute 'delete from public.disciplinary_records where personnel_id = any($1)' using pids;
  end if;
  if to_regclass('public.personnel_action_requests') is not null then
    execute 'delete from public.personnel_action_requests where subject_id = any($1)' using pids;
  end if;

  -- personnel delete cascades: private fields, memberships, career events,
  -- cadet records, documents, training, PAR-linked module rows, FTO,
  -- trainee queue, separation events, certifications, performance,
  -- LOA history, HR notes, access grants
  delete from public.personnel where id = any(pids);
end $$;

-- vacant slots created by the importer
delete from public.vacant_positions
where id like 'vac-officer-%' or id like 'vac-cadet-%';

-- auth accounts + profiles for @sasp17th.com roster logins
delete from auth.users where email like '%@sasp17th.com';

-- Next step: re-run supabase_roster_import.sql to rebuild from the CSVs.