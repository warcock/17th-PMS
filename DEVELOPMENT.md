# SASP Personnel Management System — Development Status

## Architecture (rebuilt)

- **Theme**: light "modern institutional archive" — warm paper neutrals, Fraunces serif display + Inter, muted navy accents. No dark sidebar.
- **Data layer** (`src/lib/`):
  - `types/index.ts` — full domain model (personnel, subdivisions w/ separate membership+leadership, career events, discipline, documents, cadets, PARs, vacancies, audit, settings) + role/permission matrix.
  - `seed.ts` — transforms `data/initial_import.json` (roster CSVs) into the domain model. Preserves source values verbatim; never invents memberships, leadership, or history.
  - `store.tsx` — `DatabaseProvider` + `useDatabase()`/`mutate()`. StrictMode-safe synchronous mutations with automatic audit entries. Persists to `localStorage` in demo mode, or delegates diff-writes to `supabaseStore`.
  - `supabaseStore.ts` — loads/persists the same `Database` shape against the normalized schema in `supabase_schema.sql`.
  - `actions.ts` — domain operations: personnel CRUD, subdivision membership/leadership, career events, discipline, documents, cadet training/graduation, full PAR lifecycle (`createPar` → `parTransition` → `completePar` applies personnel changes + career events).
- **Pages**: Dashboard (editorial ledger + Recharts), PersonnelArchive (GSAP folder wall + register), Dossier (immersive file view, GSAP open/close, index tabs), Pars/ParNew/ParDetail (document register + workflow), Cadets, Subdivisions, Discipline, Career, Audit, Settings, Login.

## Modes

- **Demo mode** (no/placeholder Supabase env): full app, admin role, localStorage persistence (`sasp-pms-v2` key), clearly labeled in UI.
- **Supabase mode**: set `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`, run `supabase_schema.sql` then `supabase_v2_foundation.sql`, create `user_profiles` rows with roles (and `personnel_id` links).

## v2 foundation (phase 1)

- `supabase_v2_foundation.sql` — `permissions` catalog, `permission_rules` matrix (role / subdivision / user / everyone scopes, resolved user → subdivision → role → everyone; admins implicit), `my_permissions()` / `has_permission()` / `current_personnel_id()` / `is_subdivision_member()` helpers, `user_profiles.personnel_id` link, RLS on new tables, `log_sensitive_access()`.
- `src/lib/permissions.ts` — catalog mirror, `usePermissions()` (RPC `my_permissions`), `usePermissionMatrix()` + rule CRUD (localStorage in demo mode).
- Navigation is grouped (Command / Recruitment / Training / Department / Archives / Administration), collapsible, and permission-filtered; new module routes are guarded client-side by `RequirePerm` (RLS is the real enforcement).
- New modules persist via direct Supabase calls, not the in-memory `Database` diff store.

## v2 dossier (phase 2)

- `supabase_v2_dossier.sql` — `personnel_private` (sensitive fields moved out of `personnel`, RLS via `has_personnel_access`), `personnel_access_grants`, `has_personnel_access()` / `is_hr_or_ia_member()` / `access_rank()`, career_events extended (previous/new detail, authority, par_id), `certification_types` + `personnel_certifications`, `personnel_performance_records`, `personnel_loa_history`, `hr_notes` + `hr_note_revisions`; tightened RLS on career_events, disciplinary_records, personnel_documents, training_records, cadet_records.
- `src/lib/moduleDb.ts` — `useModuleTable()` generic CRUD (Supabase in prod, localStorage in demo) + `checkPersonnelAccess()`.
- `src/types/records.ts` — snake_case row types for the new tables.
- `supabaseStore.ts` — loads/persists `personnel_private` merged into `Personnel`; career event new columns mapped.
- Dossier gains tabs: Certifications, Performance & PARs (merged chronological w/ PAR links), Leave history, HR notes (permission-gated, revision history), employee-history fields (prev→new, authority, PAR link), record-access lock screen, and an access-grants panel (`users.manage`).

## v2 recruitment (phase 3)

- `supabase_v2_recruitment.sql` — `applications`, `application_interviews`, `application_reviews`, `applicant_restrictions` (14-day reapplication), `trainee_queue` (unique per personnel); RLS via applications.*/blacklist.*/trainees.* permissions.
- `src/types/recruitment.ts` — row types + labels + derived helpers (waiting duration, IANA timezone local time/UTC offset, restriction eligibility/status — all real date math).
- Pages: `Applications` (folder-card queue + new application), `ApplicationDossier` (workflow statuses, interviewer assignment, interview/review history, accept→cadet conversion preserving history, deny→auto 14-day restriction), `Trainees` (live waiting duration, timezone + local time, FTO assignment, status flow), `Blacklist` (auto-expiring restrictions, remaining days, manual lift).

## v2 FTO / training (phase 4)

- `supabase_v2_fto.sql` — `is_fto_member()` (subdivision-name match on FTO/field training, NOT rank) + `is_assigned_fto()` helpers; `my_permissions()` extended so FTO members auto-receive `fto.reports.view` / `fto.checklists.view` / `trainees.view` (manage still requires explicit matrix grants); `fto_reports`, `fto_checklist_templates` + `_items`, `fto_cadet_checklists` (unique per cadet) + `fto_checklist_items`; RLS on `fto.*` / `settings.manage` permissions.
- `src/types/fto.ts` — row types + `FTO_AREAS` evaluation checklist.
- Pages: `FtoReports` (per-cadet report history, areas-evaluated chips, observations/strengths/improvements/recommendations, attachments by name), `FtoChecklists` (template admin gated by `settings.manage`, generate per-cadet checklist from template, item completion with date/FTO, comments + eval notes, progress bar).
- Trooper SOPs, Resource Guide, Cadet Practice Tests remain labeled `ModulePlaceholder` routes.

## v2 resigned archive (phase 5)

- `supabase_v2_archive.sql` — `separation_events` table (type, dates, reason, PAR link, authority, reinstatement fields), personnel status check extended with `Resigned`/`Terminated`, personnel read policy now hides separated rows unless `resigned.view`.
- `PersonnelStatus` union + status chip styles extended.
- `ResignedPersonnel` page — searchable archive, separation history, open-dossier links, authorized reinstatement (status → Active + career event + closes separation record).
- `Dossier` — "Separate…" action for `resigned.manage` holders (type/date/reason/PAR/authority → status + career event + separation_events row); dossier opens are logged via `log_sensitive_access` RPC into `audit_logs` (Supabase mode).
- `completePar` — resignation/termination PARs now set `Resigned`/`Terminated` (was `Inactive`) and ParDetail writes the `separation_events` row on completion.

## Roster import (real data)

- `scripts/build_roster_import.py` — parses the 9 "17th Street LEO Roster" CSVs from `~/Downloads` and emits `supabase_roster_import.sql` (subdivisions, personnel + `personnel_private`, memberships, career events, cadet records, vacancies, `auth.users`/`identities`/`user_profiles`). Re-run after CSV changes.
- Credentials: `namefirstnamelastname@sasp17th.com`, password = join-date digits + last-promo-date digits (e.g. `419202611132026`). Full list in `scripts/import_report.txt`. Profiles default to `viewer` role — promote via Permissions/users admin as needed.
- Subdivision-only people (unit rosters incl. BCSO/Game Warden entries) get personnel files but no login. Vacant callsign slots become `vacant_positions`.
- Roles are rank-mapped: Chief → `admin`, Assistant Chief / Deputy Chief / Commander / *Command positions → `command`, everyone else → `viewer`.

## Lead Command access

- `supabase_v2_command_access.sql` — grants every permission-catalog key to the `command` role (Lead Command = full access). Apply after the foundation migration.
- `permissions.ts` — demo-mode defaults mirror the same grants; `computePermissions` now lets a deny rule win over an allow at the same scope priority.

## High Command tier

- `supabase_v2_high_command.sql` — adds `high_command` role (between `command` and `supervisor` in `role_rank`), grants every permission EXCEPT `applications.*`/`blacklist.*`. Apply after `supabase_v2_command_access.sql`.
- Importer maps "High Command" position → `high_command`; Lead Command track → `command`; Chief → `admin`.

## Trooper hours

- `supabase_v2_hours.sql` — `trooper_hours` table (personnel, ISO `week_start` Monday, hours + minutes, note, `logged_by`). RLS: read = `personnel.view`, insert = `personnel.edit`; immutable log (no update/delete). Powers the Dashboard "Top troopers" leaderboard — shared across supervisors, cumulative per ISO week.
- `supabase_v2_par_access.sql` — `par.submit` granted to `viewer` (all ranks can request PARs); PAR RLS moved to the permission matrix; cadet-subject PARs restricted to transfer/resignation/other.

## Recruitment calendar

- `supabase_v2_recruitment_calendar.sql` — `recruitment_events` (interview/academy, host, optional linked application, published flag) + `recruitment_event_attendees` (RSVP, keyed `staff:<uid>` / `app:<discord id>`); new `recruitment_events.view`/`manage` permissions; `applicant_dashboard()` extended with `events` (host, attendees, attending) gated on an approved application; `applicant_event_rsvp()` RPC for applicant RSVPs. Apply after `supabase_v2_discord_recruitment.sql`.
- `supabase_v3_recruitment_calendar.sql` — six event categories (interview/academy/training/orientation/meeting/other), `title`, `timezone`, `status`/`cancelled_*`, `max_attendees`, `rsvp_enabled`, `assigned_to`; attendee `status` (going/not_going/awaiting/attended/absent/excused); refreshed `applicant_dashboard()` (title, tz, status, RSVP fields, staff-only attendee names, `my_status`, hides cancelled) and `applicant_event_rsvp()` (rejects cancelled/RSVP-disabled events). Apply after the v2 calendar migration.
- `src/components/ScheduleCalendar.tsx` — shared month/week/agenda calendar (multi-day events, prev/next/Today, date jump, day sheet). `src/components/EventDetailModal.tsx` — event details, RSVP, staff attendance management, edit/cancel/delete actions.
- `RecruitmentCalendar` page (`/recruitment-calendar`, `recruitment_events.view`) — staff manage events (create/edit form with conflict warnings, linked-application interview sync), RSVP, and mark attendance. Applicant `/recruitment` dashboard shows the same calendar once their application is approved.

## Verified

- `npm run build` (tsc + vite) clean.
- Seed transform + PAR lifecycle smoke-tested: LOA completion flips status + writes career events; promotion updates rank; subdivision membership/leadership independent.

## Known boundaries

- Document "attachments" store metadata (name/size/kind); binary upload to Supabase Storage is schema-ready but not wired in demo mode.
- Supabase `persist()` does diff-based writes per table; child collections (PAR approvals/attachments, subdivision members/leadership) are replaced per changed parent.

## Promotion eligibility monitor

- `supabase_v5_promotion_monitor.sql` — `promotions.view` permission (supervisor+) + `promotion_pathway_scope()` helper encoding the role→pathway ceiling. Apply after `supabase_v2_foundation.sql`.
- `src/lib/promotions.ts` — live eligibility engine: 14-day wait from latest `promotion` career event, next-rank vacancies from `vacant_positions`, active strikes (`Strike` actionType, Active/Appealed only), LOA/status gates; cadets/trainees/separated excluded. `visiblePathwayIndexes()` scopes pathways by role (supervisor → HC → command).
- `src/components/PromotionMonitor.tsx` — `usePromotionMonitor()` hook + header medal button with eligible-count badge and grouped drawer; links to `/promotions` (`Promotions.tsx`) for filters, search, sort and per-personnel evaluation breakdown.
- Promotion recommendations deep-link into `ParNew` (`?type=promotion&subject=&rank=&note=`); `ParDetail` revalidates pending promotion PARs live and flags members who became ineligible.

## Field resource guide + officers test

- `supabase_v6_field_reference_test.sql` — seeds the "Field Operations Reference" practice test (15 questions: case law, penal-code thresholds, 10-codes, Miranda, use-of-force levels). Apply after `supabase_v2_practice_tests.sql`.
- `src/lib/fieldReference.ts` + `src/components/ResourceGuide.tsx` — case law (Garnier/Garner, Miranda, Mimms, Carroll, Maryland v. Wilson, Terry, Houghton), RS/PC/BRD continuum, speed limits, 10-codes, Miranda warnings, 5-level use-of-force, VCB/UTL/TVI/PIT, Code 0 statuses; live search.
- `src/lib/practiceSeed.ts` — demo-mode seed for the same test.
- `/resources` page (`src/pages/Resources.tsx`, `resources.view`) + Resource Guide tab inside Practice Tests.

## Dashboard layout

- Adaptive right rail: org chart pulls up under "Personnel hours" when recruitment is hidden and activity is empty; "Latest disciplinary entries" moved into the right rail under Recruitment pipeline; bottom org grid only renders when it has content.
- `ui.tsx` — `useScrollLock`/`lockPageScroll` (counter-based) wired into `Drawer` + `Modal`; `window.__lenis` exposed in `App.tsx` so overlays stop Lenis smooth-scroll. `ScrollFade` now only teases real scroll containers and uses a content-peek fade + chevron instead of a text label.

## Shared personnel picker

- `src/components/PersonnelPicker.tsx` — register-style picker (search, banded groups, avatar/badge/rank/status rows) extracted from Subdivisions; reused by FTO Checklists/Reports cadet panels and the dossier's Assignment & units subdivision selects (`SubdivisionPicker`).
- FTO cadet lists restricted to `status === 'Active'` — terminated/resigned/LOA/suspended cadets hidden from pickers, deep-links and checklist auto-provisioning.

## Dossier badge URLs

- `seed.ts` — `personByRef()` resolves internal id / callsign / bare badge; `personnelPath()` builds canonical `/personnel/<callsign>` links; `stripPersonnelPrefix()`.
- `Dossier.tsx` canonicalizes the URL param via `navigate(replace)`; all dossier links across the app emit badge-number URLs.

## Reapply after separation (v7)

- `supabase_v7_reapply_after_separation.sql` — `personnel_is_separated()` (Resigned/Terminated only); `applicant_dashboard()`, `applicant_submit_application_service()` and `applicant_event_rsvp()` only apply the personnel block / stage-3 access while the linked record is active. Separated members get `personnel_separated` in the dashboard payload and flow through normal restriction eligibility (14-day blacklist still applies). Apply after `supabase_v4_applicant_schedule_stages.sql`.
- `discord-auth` edge function — separated personnel get staff `user_profiles` link/role stripped (no bounce to the PMS); if a newer ACTIVE record exists for the same Discord identity (rehire), links are re-pointed to it. Deploy with `supabase functions deploy discord-auth`.
- Client: `Recruitment.tsx`/`Apply.tsx`/`discord.ts` respect `personnel_separated` — separated members see the applicant dashboard and can reapply once eligible.
