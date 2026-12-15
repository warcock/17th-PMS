-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Cadet practice tests
-- practice_tests / practice_questions / practice_attempts.
-- Questions are seeded from the Department SOPs (17th LEO SOP, 11/24/2026).
-- Safe to re-run: seeds upsert on stable keys.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.practice_tests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'General',
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.practice_questions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.practice_tests(id) on delete cascade,
  position int not null,
  question text not null,
  options jsonb not null,          -- ["option a", "option b", ...]
  correct_index int not null,      -- index into options
  explanation text not null default '',
  unique (test_id, position)
);

create table if not exists public.practice_attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.practice_tests(id) on delete cascade,
  personnel_id text,
  user_id uuid,
  score int not null,
  total int not null,
  answers jsonb not null,          -- { "<question_id>": <chosen option index> }
  taken_at timestamptz not null default now()
);
create index if not exists practice_attempts_test_idx on public.practice_attempts(test_id);
create index if not exists practice_attempts_personnel_idx on public.practice_attempts(personnel_id);

-- ─── RLS ────────────────────────────────────────────────────────────────────

alter table public.practice_tests enable row level security;
alter table public.practice_questions enable row level security;
alter table public.practice_attempts enable row level security;

-- Tests & questions: readable by anyone with practice_tests.view.
drop policy if exists practice_tests_select on public.practice_tests;
create policy practice_tests_select on public.practice_tests
  for select to authenticated using (public.has_permission('practice_tests.view'));
drop policy if exists practice_questions_select on public.practice_questions;
create policy practice_questions_select on public.practice_questions
  for select to authenticated using (public.has_permission('practice_tests.view'));

-- Test management: administrators only.
drop policy if exists practice_tests_write on public.practice_tests;
create policy practice_tests_write on public.practice_tests
  for all to authenticated
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');
drop policy if exists practice_questions_write on public.practice_questions;
create policy practice_questions_write on public.practice_questions
  for all to authenticated
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');

-- Attempts: anyone signed in may record their own attempt; all members with
-- practice_tests.view may review attempt history.
drop policy if exists practice_attempts_select on public.practice_attempts;
create policy practice_attempts_select on public.practice_attempts
  for select to authenticated using (public.has_permission('practice_tests.view'));
drop policy if exists practice_attempts_insert on public.practice_attempts;
create policy practice_attempts_insert on public.practice_attempts
  for insert to authenticated
  with check (user_id = auth.uid());

-- Realtime for live attempt/history updates.
do $$
declare t text;
begin
  foreach t in array array['practice_tests','practice_questions','practice_attempts'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ─── Seed tests ─────────────────────────────────────────────────────────────

insert into public.practice_tests (id, title, category, description) values
  ('11111111-1111-4111-8111-111111111111', 'SASP SOP Foundations', 'Administration',
   'Core department policy: chain of command, activity requirements, LOA, promotions, radio discipline, and scene conduct.'),
  ('22222222-2222-4222-8222-222222222222', 'Use of Force & Pursuits', 'Field Operations',
   'Deadly force standards, de-escalation, pursuit protocol, spike strips, PIT maneuvers, and traffic stops.'),
  ('33333333-3333-4333-8333-333333333333', 'Processing, Reports & Discipline', 'Processing',
   'Booking, Miranda, report writing, evidence handling, the strike system, and Internal Affairs.')
on conflict (id) do nothing;

insert into public.practice_questions
  (test_id, position, question, options, correct_index, explanation)
values
  -- ── Test 1: Foundations ────────────────────────────────────────────────
  ('11111111-1111-4111-8111-111111111111', 1,
   'What is the highest priority during a hostage situation?',
   '["Securing the perpetrator","The preservation of life","Recovering department equipment","Negotiating money or weapons"]'::jsonb,
   1, 'SOP 3.13: the preservation of life is the highest priority during hostage situations.'),
  ('11111111-1111-4111-8111-111111111111', 2,
   'What is the weekly activity requirement for non-supervisory personnel?',
   '["2 hours","4 hours","7 hours","Exempt"]'::jsonb,
   1, 'SOP 2.6.5: non-supervisory personnel must maintain 4 hours per week; supervisors and command require 7.'),
  ('11111111-1111-4111-8111-111111111111', 3,
   'How often are weekly activity requirements checked?',
   '["Daily","Every Monday","Every Friday","Monthly"]'::jsonb,
   2, 'SOP 2.6.5: activity requirements shall be checked every Friday.'),
  ('11111111-1111-4111-8111-111111111111', 4,
   'What is the minimum time-in-rank requirement for promotion from Trooper to Trooper II?',
   '["3 days","7 days","14 days","30 days"]'::jsonb,
   1, 'SOP 2.7: Trooper → Trooper II and Deputy → Senior Deputy require 7 days; all other promotions require 14 days.'),
  ('11111111-1111-4111-8111-111111111111', 5,
   'When are cadets eligible for a Leave of Absence (LOA)?',
   '["After 30 days of service","Anytime, like standard officers","Only with Lead Command approval","Never"]'::jsonb,
   2, 'SOP 2.6.4: cadets are not eligible for LOA unless approved by Lead Command.'),
  ('11111111-1111-4111-8111-111111111111', 6,
   'Who may authorize unmarked vehicles?',
   '["Any supervisor","High Command only","Command Staff","Line officers with 1 year of service"]'::jsonb,
   2, 'SOP 2.2.2: Command Staff may authorize unmarked, specialty, pursuit, or subdivision vehicles.'),
  ('11111111-1111-4111-8111-111111111111', 7,
   'What must officers do before transmitting on the radio?',
   '["Identify their rank","Listen before transmitting","Use 10-codes only","Wait for dispatch approval"]'::jsonb,
   1, 'SOP 3.1: officers shall listen before transmitting and keep communications clear and concise.'),
  ('11111111-1111-4111-8111-111111111111', 8,
   'A supervisor is unavailable and authorization is required. Who provides it?',
   '["The next highest-ranking available officer","The senior-most cadet on scene","No one — wait for Command","Any line officer"]'::jsonb,
   0, 'SOP 2.1.1: if no supervisor is available, the next highest-ranking available officer assumes the responsibility.'),

  -- ── Test 2: Use of Force & Pursuits ────────────────────────────────────
  ('22222222-2222-4222-8222-222222222222', 1,
   'Deadly force may only be used when an officer reasonably believes the suspect poses…',
   '["A threat of property damage","An immediate threat of death or serious bodily injury","Any threat while on patrol","A threat after a warning shot"]'::jsonb,
   1, 'SOP 3.3.1: deadly force requires a reasonable belief of an immediate threat of death or serious bodily injury.'),
  ('22222222-2222-4222-8222-222222222222', 2,
   'Which of the following is explicitly prohibited?',
   '["Verbal commands before escalation","Warning shots","Identifying your target before firing","Avoiding crossfire"]'::jsonb,
   1, 'SOP 3.3.4: warning shots are prohibited; officers must identify their target and avoid crossfire.'),
  ('22222222-2222-4222-8222-222222222222', 3,
   'Which is NOT required before performing a PIT maneuver?',
   '["Public safety conditions reasonably allow","Vehicle speed under 80 MPH","The five-minute timer has elapsed","The suspect is compliant and handcuffed"]'::jsonb,
   3, 'SOP 3.8.3 requires public safety, speed under 80 MPH, the 5-minute timer, and supervisory authorization — not suspect compliance.'),
  ('22222222-2222-4222-8222-222222222222', 4,
   'Which statement about spike strips is correct?',
   '["Any officer may deploy them at any time","They may not be deployed beneath or beside stationary vehicles","They never need to be removed","They require no authorization"]'::jsonb,
   1, 'SOP 3.8.2: trained personnel only, safe conditions, supervisory authorization, never beneath/beside stationary vehicles, verbally announced, removed when safe.'),
  ('22222222-2222-4222-8222-222222222222', 5,
   'Upon initiating a pursuit, the primary unit must notify responding units of all EXCEPT…',
   '["Vehicle description","Occupant count","Current location","The suspect''s home address"]'::jsonb,
   3, 'SOP 3.8: notify vehicle description, occupant count, current location, and direction of travel.'),
  ('22222222-2222-4222-8222-222222222222', 6,
   'A vehicle search during a traffic stop requires which of the following?',
   '["A supervisor''s verbal approval","Consent, probable cause, or another lawful exception","The driver''s license","A completed report first"]'::jsonb,
   1, 'SOP 3.9: vehicle searches require consent, probable cause, or another lawful exception.'),
  ('22222222-2222-4222-8222-222222222222', 7,
   'During a pursuit, suspects may only be handcuffed when they are…',
   '["Fleeing on foot","Compliant, detained, incapacitated, or otherwise safely under officer control","Surrendering verbally","Ordered to exit the vehicle"]'::jsonb,
   1, 'SOP 3.8: suspects may only be handcuffed when compliant, detained, incapacitated, or otherwise safely under officer control.'),
  ('22222222-2222-4222-8222-222222222222', 8,
   'Which tactic is NOT listed under de-escalation?',
   '["Communication","Distance and cover","Immediate tackle","Tactical repositioning"]'::jsonb,
   2, 'SOP 3.4: communication, distance, cover, patience, and tactical repositioning — tackling an armed individual is separately prohibited under 3.2.'),

  -- ── Test 3: Processing, Reports & Discipline ───────────────────────────
  ('33333333-3333-4333-8333-333333333333', 1,
   'Within how long must an arrest report be completed and submitted?',
   '["12 hours","24 hours","48 hours","One week"]'::jsonb,
   1, 'SOP 5.2.2: all arrest reports must be completed and submitted within twenty-four (24) hours of the arrest.'),
  ('33333333-3333-4333-8333-333333333333', 2,
   'What is the consequence of failing to advise Miranda Rights?',
   '["The arrest is automatically invalid","Statements may be deemed inadmissible and the officer/department may face civil liability","No consequence","Immediate termination"]'::jsonb,
   1, 'SOP 5.1.2: failure does not automatically invalidate the arrest, but statements may be inadmissible and expose the officer/department to civil liability.'),
  ('33333333-3333-4333-8333-333333333333', 3,
   'All individuals being processed must be offered which of the following?',
   '["Only food","Food, water, and medical assistance","Only an attorney","A phone call"]'::jsonb,
   1, 'SOP 5.1.3: food, water, and medical assistance must be offered; requests for medical assistance and legal representation handled per state law.'),
  ('33333333-3333-4333-8333-333333333333', 4,
   'Evidence may be removed from an evidence locker only with authorization from…',
   '["Any supervisor","High Command","Lead Command","The reporting officer"]'::jsonb,
   2, 'SOP 4.2: evidence shall not be removed from an evidence locker without authorization from Lead Command.'),
  ('33333333-3333-4333-8333-333333333333', 5,
   'How many active strikes result in termination?',
   '["2","3","4","5"]'::jsonb,
   2, 'SOP 6.2: four (4) strikes result in termination from the department.'),
  ('33333333-3333-4333-8333-333333333333', 6,
   'For how long do strikes remain active?',
   '["7–14 days","14–30 days","30–60 days","Permanently"]'::jsonb,
   1, 'SOP 6.2: strikes remain active a minimum of 14 days and a maximum of 30 days, set case-by-case.'),
  ('33333333-3333-4333-8333-333333333333', 7,
   'Before issuing formal disciplinary action, the issuing member must obtain approval from…',
   '["Any peer officer","A member at least one rank above their own","Internal Affairs only","No approval is needed"]'::jsonb,
   1, 'SOP 6.1: approval from a member at least one rank above is required; terminations need High Command or Lead Command.'),
  ('33333333-3333-4333-8333-333333333333', 8,
   'Which violation classification results in immediate termination?',
   '["F — Excessive Force","K — Distributing Police Gear","M — Improper Use of Radio","N — Inactive While on Duty"]'::jsonb,
   1, 'SOP 6.3: K (distributing police gear), T (releasing classified documents), Z (other criminal actions), and ZZ (prolonged unauthorized inactivity) carry termination.'),
  ('33333333-3333-4333-8333-333333333333', 9,
   'Who may sign off FTO training requirements?',
   '["Any senior officer","Only certified FTOs for trainees of their own department","Non-FTO officers with 2 years of service","Any Command member"]'::jsonb,
   1, 'SOP 7.1: FTOs only sign off their own department''s trainees; non-FTO officers are not authorized to sign off any requirements.'),
  ('33333333-3333-4333-8333-333333333333', 10,
   'During an active scene, OOC arguments and rule discussions are…',
   '["Encouraged for clarity","Prohibited","Required for fairness","Allowed if brief"]'::jsonb,
   1, 'SOP 3.16: OOC arguments, rule discussions, and administrative debates during active scenes are prohibited; the scene continues and the matter is addressed afterward.')
on conflict (test_id, position) do update set
  question = excluded.question,
  options = excluded.options,
  correct_index = excluded.correct_index,
  explanation = excluded.explanation;
