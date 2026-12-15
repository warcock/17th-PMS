-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Schema v2: Recruitment
-- Applications, interviews, reviews, reapplication blacklist, trainee queue.
-- Apply AFTER supabase_schema.sql, supabase_v2_foundation.sql,
-- supabase_v2_dossier.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Applications ────────────────────────────────────────────────────────────

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  applicant_name text not null,
  discord_username text not null default '',
  discord_id text not null default '',
  applied_at timestamptz not null default now(),
  age int,
  region text not null default '',
  timezone text not null default '',
  status text not null default 'pending_review'
    check (status in ('pending_review','accepted','interviewee','trainee',
                      'denied','blacklisted','withdrawn')),
  responses jsonb not null default '{}'::jsonb,
  assigned_interviewer text not null default '',   -- personnel.id of interviewer
  final_decision text not null default '',
  decided_by text not null default '',
  decided_at timestamptz,
  cadet_id text references public.personnel(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists applications_status_idx on public.applications(status);
create index if not exists applications_discord_idx on public.applications(discord_id);

create table if not exists public.application_interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  interviewer_name text not null default '',
  scheduled_at timestamptz,
  completed_at timestamptz,
  result text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists appint_app_idx on public.application_interviews(application_id);

create table if not exists public.application_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  reviewer_name text not null default '',
  rating int check (rating is null or rating between 1 and 5),
  comments text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists apprev_app_idx on public.application_reviews(application_id);

-- ─── Applicant blacklist (14-day reapplication restriction) ─────────────────
-- Applicants who FAIL THE INTERVIEW are blacklisted for 14 days before they
-- may reapply. Application-stage denials carry no restriction — they may
-- reapply at any time. eligible_on is computed at denial time; remaining
-- time is always derived from real dates.

create table if not exists public.applicant_restrictions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications(id) on delete set null,
  applicant_name text not null,
  discord_id text not null default '',
  denied_on date not null,
  reason text not null default '',
  issued_by text not null default '',
  eligible_on date not null,
  active boolean not null default true,   -- false = manually lifted / expired record
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists restrictions_discord_idx on public.applicant_restrictions(discord_id);
create index if not exists restrictions_eligible_idx on public.applicant_restrictions(eligible_on);

-- ─── Trainee queue ───────────────────────────────────────────────────────────

create table if not exists public.trainee_queue (
  id uuid primary key default gen_random_uuid(),
  personnel_id text not null references public.personnel(id) on delete cascade,
  status text not null default 'waiting'
    check (status in ('waiting','in_training','completed','removed')),
  added_at timestamptz not null default now(),
  timezone text not null default '',
  availability text not null default '',
  notes text not null default '',
  assigned_fto_id text references public.personnel(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (personnel_id)   -- one queue entry per person; history preserved on status change
);
create index if not exists trainee_status_idx on public.trainee_queue(status);

-- ─── Row Level Security ──────────────────────────────────────────────────────

alter table public.applications enable row level security;
alter table public.application_interviews enable row level security;
alter table public.application_reviews enable row level security;
alter table public.applicant_restrictions enable row level security;
alter table public.trainee_queue enable row level security;

drop policy if exists "read applications" on public.applications;
create policy "read applications" on public.applications
  for select to authenticated using (public.has_permission('applications.view'));
drop policy if exists "create applications" on public.applications;
create policy "create applications" on public.applications
  for insert to authenticated
  with check (public.has_permission('applications.manage') or public.has_permission('applications.review'));
drop policy if exists "update applications" on public.applications;
create policy "update applications" on public.applications
  for update to authenticated
  using (public.has_permission('applications.review') or public.has_permission('applications.manage'))
  with check (public.has_permission('applications.review') or public.has_permission('applications.manage'));

drop policy if exists "read interviews" on public.application_interviews;
create policy "read interviews" on public.application_interviews
  for select to authenticated
  using (exists (select 1 from public.applications a
                 where a.id = application_id and public.has_permission('applications.view')));
drop policy if exists "manage interviews" on public.application_interviews;
create policy "manage interviews" on public.application_interviews
  for all to authenticated
  using (public.has_permission('applications.review'))
  with check (public.has_permission('applications.review'));

drop policy if exists "read reviews" on public.application_reviews;
create policy "read reviews" on public.application_reviews
  for select to authenticated
  using (exists (select 1 from public.applications a
                 where a.id = application_id and public.has_permission('applications.view')));
drop policy if exists "manage reviews" on public.application_reviews;
create policy "manage reviews" on public.application_reviews
  for all to authenticated
  using (public.has_permission('applications.review'))
  with check (public.has_permission('applications.review'));

drop policy if exists "read restrictions" on public.applicant_restrictions;
create policy "read restrictions" on public.applicant_restrictions
  for select to authenticated using (public.has_permission('blacklist.view'));
drop policy if exists "manage restrictions" on public.applicant_restrictions;
create policy "manage restrictions" on public.applicant_restrictions
  for all to authenticated
  using (public.has_permission('blacklist.manage'))
  with check (public.has_permission('blacklist.manage'));

drop policy if exists "read trainee queue" on public.trainee_queue;
create policy "read trainee queue" on public.trainee_queue
  for select to authenticated using (public.has_permission('trainees.view'));
drop policy if exists "manage trainee queue" on public.trainee_queue;
create policy "manage trainee queue" on public.trainee_queue
  for all to authenticated
  using (public.has_permission('trainees.manage'))
  with check (public.has_permission('trainees.manage'));
