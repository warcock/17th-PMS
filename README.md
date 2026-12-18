# SASP Personnel Management System

Personnel administration platform for the **San Andreas State Police (SASP)** — 17th Street RP.

Designed as a **modern institutional archive**: a light, editorial interface built around interactive personnel dossiers — physical-inspired file folders that open into document-style records — plus a complete Personnel Action Request (PAR) workflow.

## Stack

- **React 18 + TypeScript + Vite**
- **Tailwind CSS** — warm-paper institutional palette, Fraunces display serif + Inter
- **Supabase** (PostgreSQL + Auth + RLS) — optional; app runs fully in demo mode without it
- **GSAP** — dossier open/close choreography, archive stagger
- **Motion** — modal/drawer/page transitions
- **Lenis** — smooth scrolling (respects `prefers-reduced-motion`)
- **Recharts** — dashboard visualizations
- **Lucide React** — iconography

## Quick start (demo mode)

```bash
npm install
npm run dev
```

Open http://localhost:5173, click **Enter demo workspace** on the sign-in screen. The app loads the seeded SASP roster (21 officers, 8 cadets, 63+ vacant billets) and persists all changes to `localStorage`. Everything is fully functional — create records, submit and approve PARs, manage subdivisions — but data stays in this browser and is clearly labeled **DEMO MODE**.

## Production setup (Supabase)

1. Create a Supabase project.
2. In the SQL editor, run **`supabase_schema.sql`** (tables, indexes, RLS policies, integrity triggers).
3. Create `.env` (or set Vercel/Netlify env vars):

   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

4. Create users via Supabase Auth, then set roles in `user_profiles`:

   ```sql
   insert into public.user_profiles (user_id, display_name, role)
   values ('<auth-user-uuid>', 'Display Name', 'admin'); -- viewer|supervisor|command|admin
   ```

5. `npm run dev` / `npm run build` — the app automatically switches to the Supabase data source.

## Features

### Personnel records

- **Personnel archive** — folder-wall dossier browser (GSAP-choreographed) + searchable register view
- **Dossiers** — personal record, assignment & units, career timeline, disciplinary record, documents, PARs, cadet training file
- **Resigned personnel & cadet graduates** — archived records preserved with full history
- **Subdivisions** — membership and leadership tracked as independent records with needs-leader detection

### Personnel Action Requests (PARs)

- Request types: LOA, transfer, resignation, promotion, demotion, termination (+ configurable "other")
- Full lifecycle: draft → submitted → review → approved/rejected → completed
- Approval history, attachments, decision notes, and controlled completion that updates personnel records and career timelines

### Recruitment pipeline

- **Public application** (`/apply`) — Discord-verified applications with animated submission, applicant self-service dashboard (`/recruitment`)
- **Application review** — dossier view per applicant with Discord profile, application history, and reapplication restrictions
- **Stage-gated decisions** — accept → interview → pass/fail, each with optional notes and a message saved to the applicant's dashboard (+ Discord DM when enabled)
- **Interview outcomes** — pass converts the applicant to a trainee and queues them for field training; fail issues a timed reapplication blacklist
- **Blacklist** — reapplication restrictions with eligible-on dates, early lifts, and permanent bans
- **Trainee list** — waiting-time tracking, timezone-aware scheduling, FTO assignment
- **Cadet program** — training records, progress, callsign issuance (601–615), graduation to sworn officer with history preserved
- **FTO checklists & reports** — field-training officer evaluation workflows
- **Practice tests** — cadet exam/quiz administration
- **Recruitment calendar** — shared week view of interviews & academy events with host, location, and attendee RSVP; visible to approved applicants and staff

### Department operations

- **Dashboard** — editorial command overview: ledger stats, rank distribution, subdivision strength, pending PARs, recent activity
- **Disciplinary register** — warnings, strikes, suspensions, IA cases with severity/status/appeals
- **Career & activity register** — full timestamped personnel event history
- **Trooper SOPs & resource guide** — published department documentation
- **Audit log** — append-only record of administrative changes

### Platform

- **Roles** — viewer / supervisor / command / admin with granular permissions enforced by Supabase RLS
- **Discord integration** — OAuth sign-in for staff and applicants, membership verification, applicant DMs
- **Demo mode** — fully functional offline workspace seeded from the roster CSVs, persisted to `localStorage`

## Data import

The seed dataset is built from the supplied roster CSVs via `data/initial_import.json` → `src/lib/seed.ts`. It preserves names, callsigns, ranks, join dates, subdivisions, and disciplinary/timeline entries verbatim; vacant roster slots are kept strictly separate from personnel. No records are fabricated — missing fields stay blank.

## Project structure

```
src/
├── components/   Layout, UI primitives (Modal, Drawer, chips, fields)
├── contexts/     AuthContext (Supabase Auth + demo mode)
├── lib/          store (data layer), seed (import transform + lookups),
│                 actions (domain mutations), supabaseStore (remote adapter)
├── pages/        Dashboard, PersonnelArchive, Dossier, Pars, ParNew,
│                 ParDetail, Applications, ApplicationDossier, Recruitment,
│                 RecruitmentCalendar, Trainees, Cadets, GraduatedCadets,
│                 FtoChecklists, FtoReports, PracticeTests, Subdivisions,
│                 Sops, Discipline, Career, Audit, Permissions, Settings,
│                 Apply, Login, Landing
└── types/        Domain model
data/initial_import.json   Seed dataset from roster CSVs
supabase_schema.sql        Full schema + RLS
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |
