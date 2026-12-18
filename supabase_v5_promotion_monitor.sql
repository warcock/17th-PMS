-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Promotion Eligibility Monitor
-- Global eligibility evaluation: 14-day rule, next-rank vacancies, active
-- strikes and LOA/status gates, scoped by role:
--   supervisor    → Trooper I→II, Trooper II→Senior Trooper
--   high_command  → + Senior Trooper→Sergeant
--   command       → + Sergeant→Lieutenant, Lieutenant→Captain
-- Apply AFTER supabase_v2_foundation.sql and supabase_v2_subdivision_positions.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Permission catalog ──────────────────────────────────────────────────────

insert into public.permissions (key, label, description, category, sort) values
  ('promotions.view', 'View promotion eligibility', 'See the promotion eligibility monitor, pathway lists and evaluation breakdowns.', 'Personnel', 28)
on conflict (key) do nothing;

-- supervisors and above may open the monitor; pathway scoping
-- (which rank transitions each role may see) is enforced by
-- public.promotion_pathway_scope() below and mirrored client-side in
-- src/lib/promotions.ts.
insert into public.permission_rules (permission_key, scope_type, scope_value, allowed, note) values
  ('promotions.view', 'role', 'supervisor',    true, 'Supervisors monitor junior-rank eligibility'),
  ('promotions.view', 'role', 'high_command', true, 'High Command baseline'),
  ('promotions.view', 'role', 'command',      true, 'Lead Command baseline')
on conflict (permission_key, scope_type, scope_value) do nothing;

-- ─── Pathway scope helper ────────────────────────────────────────────────────
-- Returns the highest promotion-pathway index a role may view
-- (pathways mirror PROMOTION_PATHWAYS in src/lib/promotions.ts):
--   0 Trooper I→II · 1 Trooper II→Senior Trooper · 2 Senior Trooper→Sergeant
--   3 Sergeant→Lieutenant · 4 Lieutenant→Captain
-- Mirrors visiblePathwayIndexes() client-side; server code that needs the
-- same contract should call this instead of re-deriving role logic.

create or replace function public.promotion_pathway_scope()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case public.current_role()
    when 'admin'        then 4
    when 'command'      then 4
    when 'high_command' then 2
    when 'supervisor'   then 1
    else -1
  end
$$;

revoke all on function public.promotion_pathway_scope() from public;
grant execute on function public.promotion_pathway_scope() to authenticated;
