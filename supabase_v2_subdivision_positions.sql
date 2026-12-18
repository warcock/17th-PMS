-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Subdivision positions
-- Subdivision leadership is limited to 'Supervisor' and 'Lead'.
-- Any active appointment under another title is ended, a career event is
-- recorded, and the officer is returned to the subdivision's member roster
-- (a membership row is inserted only if they aren't already an active member).
-- Safe to re-run · idempotent.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Career events for the ended appointments (before the rows are closed).
insert into public.career_events
  (id, personnel_id, type, event_date, title, description, previous_detail, new_detail, authority)
select
  'evt-pos-' || l.id,
  l.personnel_id,
  'other',
  current_date,
  'Returned to ' || s.name || ' roster',
  'Subdivision position "' || l.title || '" is not a valid leadership role; returned to the member roster.',
  l.title || ' · ' || s.name,
  '',
  ''
from public.subdivision_leadership l
join public.subdivisions s on s.id = l.subdivision_id
where l.ended_on is null
  and l.title not in ('Supervisor', 'Lead')
on conflict (id) do nothing;

-- 2) Return those officers to the member roster where they aren't already members.
insert into public.subdivision_memberships
  (id, subdivision_id, personnel_id, role, started_on, ended_on, notes)
select distinct on (l.subdivision_id, l.personnel_id)
  'mem-pos-' || l.id,
  l.subdivision_id,
  l.personnel_id,
  'Member',
  l.started_on,
  null,
  'Returned to member roster (invalid leadership title)'
from public.subdivision_leadership l
where l.ended_on is null
  and l.title not in ('Supervisor', 'Lead')
  and not exists (
    select 1
    from public.subdivision_memberships m
    where m.subdivision_id = l.subdivision_id
      and m.personnel_id = l.personnel_id
      and m.ended_on is null
  )
on conflict (id) do nothing;

-- 3) End the invalid leadership appointments.
update public.subdivision_leadership l
set ended_on = current_date
where l.ended_on is null
  and l.title not in ('Supervisor', 'Lead');
