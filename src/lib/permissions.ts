import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, isDevelopmentMode } from './supabase'
import { useAuth } from '../contexts/AuthContext'
import { useDatabase } from './store'

// ─── Permission catalog ──────────────────────────────────────────────────────
// Mirrors the `permissions` table seeded by supabase_v2_foundation.sql.
// The database is authoritative in production; this is the dev-mode fallback
// and the shape used by the admin matrix UI.

export interface PermissionDef {
  key: string
  label: string
  description: string
  category: string
  sort: number
}

export const PERMISSIONS: PermissionDef[] = [
  { key: 'dashboard.view',         label: 'View dashboard',             description: 'Access the command overview page.',                            category: 'Command',        sort: 10 },
  { key: 'personnel.view',         label: 'View personnel files',       description: 'Open personnel dossiers and the personnel archive.',             category: 'Personnel',      sort: 20 },
  { key: 'personnel.edit',         label: 'Edit personnel files',       description: 'Modify personnel records and dossier fields.',                   category: 'Personnel',      sort: 21 },
  { key: 'personnel.personal',     label: 'View personal information',  description: 'View private personal information on a record.',                category: 'Personnel',      sort: 22 },
  { key: 'personnel.history_edit', label: 'Edit employee history',      description: 'Add or amend career/history timeline events.',                  category: 'Personnel',      sort: 23 },
  { key: 'discipline.view',        label: 'View disciplinary records',  description: 'Read disciplinary history on personnel records.',               category: 'Personnel',      sort: 24 },
  { key: 'discipline.manage',      label: 'Manage disciplinary records',description: 'Create, edit, and resolve disciplinary records.',                category: 'Personnel',      sort: 25 },
  { key: 'hr_notes.view',          label: 'View HR notes',              description: 'Read internal HR notes on personnel records.',                  category: 'Personnel',      sort: 26 },
  { key: 'hr_notes.edit',          label: 'Edit HR notes',              description: 'Create and modify internal HR notes.',                          category: 'Personnel',      sort: 27 },
  { key: 'promotions.view',        label: 'View promotion eligibility', description: 'See the promotion eligibility monitor and pathway lists.',        category: 'Personnel',      sort: 28 },
  { key: 'par.submit',             label: 'Submit PARs',                description: 'Create and submit personnel action requests.',                  category: 'PARs',            sort: 30 },
  { key: 'par.review',             label: 'Review PARs',                description: 'Review submitted PARs and request information.',                category: 'PARs',            sort: 31 },
  { key: 'par.approve',            label: 'Approve PARs',               description: 'Approve or reject PARs.',                                        category: 'PARs',            sort: 32 },
  { key: 'par.manage',             label: 'Manage PARs',                description: 'Full PAR administration including completion.',                 category: 'PARs',            sort: 33 },
  { key: 'applications.view',      label: 'View applications',          description: 'Open applicant dossiers and the application queue.',            category: 'Recruitment',     sort: 40 },
  { key: 'applications.review',    label: 'Review applications',        description: 'Score, comment on, and decide applications.',                    category: 'Recruitment',     sort: 41 },
  { key: 'applications.manage',    label: 'Manage applications',        description: 'Configure application workflow and interviewer assignments.',   category: 'Recruitment',     sort: 42 },
  { key: 'trainees.view',          label: 'View trainee list',          description: 'See personnel waiting for field training.',                      category: 'Recruitment',     sort: 43 },
  { key: 'trainees.manage',        label: 'Manage trainee list',        description: 'Add trainees, assign FTOs, and update training status.',         category: 'Recruitment',     sort: 44 },
  { key: 'blacklist.view',         label: 'View blacklist',             description: 'View interview reapplication restrictions.',                      category: 'Recruitment',     sort: 45 },
  { key: 'blacklist.manage',       label: 'Manage blacklist',           description: 'Create and lift reapplication restrictions.',                     category: 'Recruitment',     sort: 46 },
  { key: 'recruitment_events.view',   label: 'View recruitment calendar', description: 'See the shared interview & academy schedule.',                category: 'Recruitment',     sort: 47 },
  { key: 'recruitment_events.manage', label: 'Manage recruitment calendar', description: 'Create and edit interview & academy events.',             category: 'Recruitment',     sort: 48 },
  { key: 'cadets.manage',          label: 'Manage cadets',              description: 'Edit cadet records and training progress.',                      category: 'Training',       sort: 50 },
  { key: 'fto.reports.view',       label: 'View FTO reports',           description: 'Read field training officer reports.',                           category: 'Training',       sort: 51 },
  { key: 'fto.reports.manage',     label: 'Manage FTO reports',         description: 'Create and update FTO reports for assigned cadets.',             category: 'Training',       sort: 52 },
  { key: 'fto.checklists.view',    label: 'View FTO checklists',        description: 'Read per-cadet training checklists.',                             category: 'Training',       sort: 53 },
  { key: 'fto.checklists.manage',  label: 'Manage FTO checklists',      description: 'Update checklist items for assigned cadets.',                      category: 'Training',       sort: 54 },
  { key: 'practice_tests.view',    label: 'View practice tests',        description: 'Access cadet practice examinations.',                              category: 'Training',       sort: 55 },
  { key: 'subdivisions.view',      label: 'View subdivisions',          description: 'Browse subdivision structure and membership.',                    category: 'Department',     sort: 60 },
  { key: 'subdivisions.manage',    label: 'Manage subdivisions',        description: 'Create subdivisions and edit membership.',                       category: 'Department',     sort: 61 },
  { key: 'sops.view',              label: 'View Trooper SOPs',          description: 'Access standard operating procedure documents.',                 category: 'Department',     sort: 62 },
  { key: 'resources.view',         label: 'View resource guide',        description: 'Access the internal resource guide.',                            category: 'Department',     sort: 63 },
  { key: 'career.view',            label: 'View career activity',       description: 'Browse the department-wide career event feed.',                  category: 'Department',     sort: 64 },
  { key: 'resigned.view',          label: 'View resigned archive',      description: 'Open archived dossiers of resigned personnel.',                 category: 'Archives',       sort: 70 },
  { key: 'resigned.manage',        label: 'Manage resigned archive',    description: 'Archive and reinstate personnel.',                              category: 'Archives',       sort: 71 },
  { key: 'audit.view',             label: 'View audit log',             description: 'Read the administrative audit log.',                             category: 'Administration', sort: 80 },
  { key: 'permissions.manage',     label: 'Manage permissions',         description: 'Edit the permission matrix and role grants.',                   category: 'Administration', sort: 81 },
  { key: 'users.manage',           label: 'Manage users',               description: 'Link user accounts to personnel and set profile roles.',          category: 'Administration', sort: 82 },
  { key: 'settings.manage',        label: 'Manage system settings',     description: 'Change system configuration and catalogs.',                      category: 'Administration', sort: 83 },
]

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key)

export const USER_ROLES = ['viewer', 'supervisor', 'high_command', 'command', 'admin'] as const
export type RuleScopeType = 'role' | 'subdivision' | 'user' | 'everyone'

export interface PermissionRule {
  id: string
  permissionKey: string
  scopeType: RuleScopeType
  scopeValue: string
  allowed: boolean
  note: string
}

// Defaults mirror the seed data in supabase_v2_foundation.sql.
export const DEFAULT_RULES: PermissionRule[] = [
  { id: 'r-dashboard',      permissionKey: 'dashboard.view',         scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: 'All signed-in users' },
  { id: 'r-personnel-view', permissionKey: 'personnel.view',         scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: 'Record privacy tightened in dossier phase' },
  { id: 'r-personnel-edit', permissionKey: 'personnel.edit',         scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-personnel-pers', permissionKey: 'personnel.personal',     scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-personnel-hist', permissionKey: 'personnel.history_edit', scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-discipline-view',permissionKey: 'discipline.view',        scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-discipline-mgr', permissionKey: 'discipline.manage',      scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-hr-view',        permissionKey: 'hr_notes.view',          scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-hr-edit',        permissionKey: 'hr_notes.edit',          scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-promos',         permissionKey: 'promotions.view',        scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: 'Supervisors+ monitor promotion eligibility' },
  { id: 'r-par-submit',     permissionKey: 'par.submit',             scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-par-submit-viewer', permissionKey: 'par.submit',          scopeType: 'role',        scopeValue: 'viewer',    allowed: true,  note: 'All ranks may submit PARs' },
  { id: 'r-par-review',     permissionKey: 'par.review',             scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: 'Supervisors review submitted PARs' },
  { id: 'r-par-approve',    permissionKey: 'par.approve',            scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-par-manage',     permissionKey: 'par.manage',             scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-app-view',       permissionKey: 'applications.view',      scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-app-review',     permissionKey: 'applications.review',    scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-app-manage',     permissionKey: 'applications.manage',    scopeType: 'role',        scopeValue: 'admin',      allowed: true,  note: '' },
  { id: 'r-blacklist-view', permissionKey: 'blacklist.view',         scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-blacklist-mgr',  permissionKey: 'blacklist.manage',       scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-recev-view',     permissionKey: 'recruitment_events.view',   scopeType: 'role',    scopeValue: 'supervisor', allowed: true,  note: 'Supervisors+ see the recruitment schedule' },
  { id: 'r-cadets',         permissionKey: 'cadets.manage',          scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-trainees-view',  permissionKey: 'trainees.view',          scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: 'Supervisors+ see the trainee pipeline' },
  { id: 'r-fto-view-sup',   permissionKey: 'fto.reports.view',       scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: 'Supervisors can review FTO training files' },
  { id: 'r-fto-cl-view-sup',permissionKey: 'fto.checklists.view',    scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: 'Supervisors can review FTO training files' },
  { id: 'r-tests',          permissionKey: 'practice_tests.view',    scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: '' },
  { id: 'r-subs-view',      permissionKey: 'subdivisions.view',      scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: '' },
  { id: 'r-subs-mgr',       permissionKey: 'subdivisions.manage',    scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-sops',           permissionKey: 'sops.view',              scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: '' },
  { id: 'r-resources',      permissionKey: 'resources.view',         scopeType: 'everyone',    scopeValue: '',           allowed: true,  note: '' },
  { id: 'r-career',         permissionKey: 'career.view',            scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-resigned-view',  permissionKey: 'resigned.view',          scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-resigned-mgr',   permissionKey: 'resigned.manage',        scopeType: 'role',        scopeValue: 'command',    allowed: true,  note: '' },
  { id: 'r-audit',          permissionKey: 'audit.view',             scopeType: 'role',        scopeValue: 'supervisor', allowed: true,  note: '' },
  { id: 'r-perms',          permissionKey: 'permissions.manage',     scopeType: 'role',        scopeValue: 'admin',      allowed: true,  note: '' },
  { id: 'r-users',          permissionKey: 'users.manage',           scopeType: 'role',        scopeValue: 'admin',      allowed: true,  note: '' },
  { id: 'r-settings',       permissionKey: 'settings.manage',        scopeType: 'role',        scopeValue: 'admin',      allowed: true,  note: '' },
]

// Lead Command holds every permission (mirrors supabase_v2_command_access.sql).
// Only added for keys that don't already have a 'command' role rule, so admin
// deny/allow overrides remain unambiguous.
for (const p of PERMISSIONS) {
  if (!DEFAULT_RULES.some((r) => r.permissionKey === p.key && r.scopeType === 'role' && r.scopeValue === 'command')) {
    DEFAULT_RULES.push({
      id: `r-cmd-${p.key}`, permissionKey: p.key, scopeType: 'role',
      scopeValue: 'command', allowed: true, note: 'Lead Command baseline',
    })
  }
}

// High Command: everything except applications.* and blacklist.*
// (mirrors supabase_v2_high_command.sql).
const HIGH_COMMAND_EXCLUDE = new Set([
  'applications.view', 'applications.review', 'applications.manage',
  'blacklist.view', 'blacklist.manage',
])
for (const p of PERMISSIONS) {
  if (HIGH_COMMAND_EXCLUDE.has(p.key)) continue
  if (!DEFAULT_RULES.some((r) => r.permissionKey === p.key && r.scopeType === 'role' && r.scopeValue === 'high_command')) {
    DEFAULT_RULES.push({
      id: `r-hicmd-${p.key}`, permissionKey: p.key, scopeType: 'role',
      scopeValue: 'high_command', allowed: true, note: 'High Command baseline',
    })
  }
}

const DEV_RULES_KEY = 'sasp-permission-rules-v1'

function loadDevRules(): PermissionRule[] {
  try {
    const raw = localStorage.getItem(DEV_RULES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as PermissionRule[]
    }
  } catch { /* fall through to defaults */ }
  return DEFAULT_RULES.map((r) => ({ ...r }))
}

function saveDevRules(rules: PermissionRule[]) {
  try { localStorage.setItem(DEV_RULES_KEY, JSON.stringify(rules)) } catch { /* ignore */ }
}

// ─── Data access (direct Supabase calls; dev-mode localStorage fallback) ─────

export async function fetchPermissionRules(): Promise<PermissionRule[]> {
  if (isDevelopmentMode) return loadDevRules()
  const { data, error } = await supabase.from('permission_rules').select('*')
  if (error) throw error
  return (data || []).map((r: any) => ({
    id: r.id,
    permissionKey: r.permission_key,
    scopeType: r.scope_type,
    scopeValue: r.scope_value || '',
    allowed: r.allowed,
    note: r.note || '',
  }))
}

export async function upsertPermissionRule(rule: PermissionRule): Promise<void> {
  if (isDevelopmentMode) {
    const rules = loadDevRules()
    const i = rules.findIndex((r) => r.id === rule.id)
    if (i >= 0) rules[i] = rule; else rules.push(rule)
    saveDevRules(rules)
    return
  }
  const { error } = await supabase.from('permission_rules').upsert({
    id: rule.id,
    permission_key: rule.permissionKey,
    scope_type: rule.scopeType,
    scope_value: rule.scopeValue,
    allowed: rule.allowed,
    note: rule.note,
  })
  if (error) throw error
}

export async function deletePermissionRule(id: string): Promise<void> {
  if (isDevelopmentMode) {
    saveDevRules(loadDevRules().filter((r) => r.id !== id))
    return
  }
  const { error } = await supabase.from('permission_rules').delete().eq('id', id)
  if (error) throw error
}

/**
 * Resolve granted permission keys client-side from the rules table.
 * Mirrors public.my_permissions() in supabase_v2_foundation.sql:
 * first match wins in priority order user > subdivision > role > everyone;
 * admins implicitly hold everything.
 */
export function computePermissions(
  rules: PermissionRule[],
  role: string,
  userId: string | null,
  subdivisionIds: string[]
): Set<string> {
  if (role === 'admin') return new Set(PERMISSION_KEYS)
  const out = new Set<string>()
  for (const p of PERMISSIONS) {
    const matches = rules
      .filter((r) => r.permissionKey === p.key && r.allowed !== undefined)
      .filter((r) =>
        (r.scopeType === 'user' && r.scopeValue === userId) ||
        (r.scopeType === 'subdivision' && subdivisionIds.includes(r.scopeValue)) ||
        (r.scopeType === 'role' && r.scopeValue === role) ||
        (r.scopeType === 'everyone' && r.scopeValue === '')
      )
      .sort((a, b) => scopeRank(b.scopeType) - scopeRank(a.scopeType))
    // Highest-priority scope wins; within that scope a deny beats an allow.
    if (matches.length) {
      const topRank = scopeRank(matches[0].scopeType)
      const top = matches.filter((m) => scopeRank(m.scopeType) === topRank)
      if (top.some((m) => m.allowed) && !top.some((m) => !m.allowed)) out.add(p.key)
    }
  }
  return out
}

function scopeRank(s: RuleScopeType): number {
  return s === 'user' ? 4 : s === 'subdivision' ? 3 : s === 'role' ? 2 : 1
}

/**
 * Returns the user's permission set, or null when the RPC is unavailable
 * (e.g. v2 migration not yet applied) so callers can fall back.
 */
export async function fetchMyPermissions(): Promise<Set<string> | null> {
  if (isDevelopmentMode) return new Set(PERMISSION_KEYS)
  const { data, error } = await supabase.rpc('my_permissions')
  if (error) {
    console.warn('my_permissions RPC unavailable, falling back to local rule evaluation:', error.message)
    return null
  }
  return new Set((data || []) as string[])
}

/** Fallback evaluation used when the RPC is missing · needs rules + identity. */
export async function fetchFallbackPermissions(
  role: string,
  userId: string | null,
  personnelId: string | null,
  subdivisions: { id: string; name: string; members: { personnelId: string; endedOn: string | null }[] }[]
): Promise<Set<string>> {
  let rules: PermissionRule[]
  try {
    rules = await fetchPermissionRules()
  } catch {
    rules = DEFAULT_RULES
  }
  const subIds = personnelId
    ? subdivisions
        .filter((s) => s.members.some((m) => m.personnelId === personnelId && !m.endedOn))
        .map((s) => s.id)
    : []
  const perms = computePermissions(rules, role, userId, subIds)
  // Mirror the SQL baseline: FTO subdivision members auto-get view permissions.
  const ftoSubIds = new Set(
    subdivisions
      .filter((s) => /fto|field training/i.test(s.name))
      .filter((s) => s.members.some((m) => m.personnelId === personnelId && !m.endedOn))
      .map((s) => s.id)
  )
  const isFto = personnelId != null && ftoSubIds.size > 0
  if (isFto) {
    for (const k of ['fto.reports.view', 'fto.checklists.view', 'trainees.view']) perms.add(k)
  }
  return perms
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

/** Current user's granted permission keys (server-resolved in production). */
export function usePermissions() {
  const [permissions, setPermissions] = useState<Set<string> | null>(null)
  const { user, role, personnelId } = useAuth()
  const { db } = useDatabase()

  const refresh = useCallback(async () => {
    const remote = await fetchMyPermissions()
    if (remote) {
      setPermissions(remote)
    } else {
      setPermissions(await fetchFallbackPermissions(role, user?.id ?? null, personnelId, db?.subdivisions ?? []))
    }
  }, [role, user?.id, personnelId, db?.subdivisions])

  useEffect(() => { void refresh() }, [refresh])

  return useMemo(() => ({
    permissions,
    loading: permissions === null,
    can: (key: string) => permissions?.has(key) ?? false,
    refresh,
  }), [permissions, refresh])
}

/** Admin-side access to the permission matrix. */
export function usePermissionMatrix() {
  const [rules, setRules] = useState<PermissionRule[] | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    try { setRules(await fetchPermissionRules()) } finally { setLoading(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const save = useCallback(async (rule: PermissionRule) => {
    await upsertPermissionRule(rule)
    await refresh()
  }, [refresh])

  const remove = useCallback(async (id: string) => {
    await deletePermissionRule(id)
    await refresh()
  }, [refresh])

  return { rules, loading, refresh, save, remove }
}
