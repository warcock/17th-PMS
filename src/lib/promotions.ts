import { Database, Personnel, UserRole } from '../types'

// ─── Promotion eligibility engine ────────────────────────────────────────────
// Computes the four promotion requirements from live records:
//   A · active sworn officer (not cadet/trainee, not on LOA, not separated)
//   B · 14 full days since the latest recorded promotion (career history)
//   C · at least one authorized vacancy in the NEXT rank only
//   D · zero active strikes (disciplinary records explicitly typed "Strike"
//       and still Active/Appealed · expired/overturned/resolved don't count)

export const PROMOTION_WAIT_DAYS = 14

// Canonical promotion ladder · ranks are matched case-insensitively and
// 'Trooper' is treated as the junior rung (Trooper I) since the department
// roster uses both labels for the entry grade.
const LADDER = [
  { key: 'trooper i', label: 'Trooper I', aliases: ['trooper i', 'trooper', 'trooper 1', 'trooper one'] },
  { key: 'trooper ii', label: 'Trooper II', aliases: ['trooper ii', 'trooper 2', 'trooper two'] },
  { key: 'senior trooper', label: 'Senior Trooper', aliases: ['senior trooper'] },
  { key: 'corporal', label: 'Corporal', aliases: ['corporal'] },
  { key: 'sergeant', label: 'Sergeant', aliases: ['sergeant'] },
  { key: 'lieutenant', label: 'Lieutenant', aliases: ['lieutenant'] },
  { key: 'captain', label: 'Captain', aliases: ['captain'] },
  { key: 'commander', label: 'Commander', aliases: ['commander'] },
  { key: 'deputy chief', label: 'Deputy Chief', aliases: ['deputy chief'] },
  { key: 'assistant chief', label: 'Assistant Chief', aliases: ['assistant chief'] },
  { key: 'chief', label: 'Chief', aliases: ['chief'] },
] as const

export interface PromotionPathway {
  index: number
  fromRank: string
  toRank: string
}

export const PROMOTION_PATHWAYS: PromotionPathway[] = LADDER.slice(0, -1).map((r, i) => ({
  index: i,
  fromRank: r.label,
  toRank: LADDER[i + 1].label,
}))

/** Ladder index for a rank label, or -1 when the rank isn't on the ladder. */
export function rankIndex(rank: string): number {
  const r = (rank || '').trim().toLowerCase()
  if (!r) return -1
  return LADDER.findIndex((l) => l.key === r || (l.aliases as readonly string[]).includes(r))
}

/** Rank one rung above (+1) or below (-1) on the promotion ladder.
 *  Null when the rank isn't on the ladder or there's no rung that way. */
export function adjacentRank(rank: string, dir: 1 | -1 = 1): string | null {
  const i = rankIndex(rank)
  if (i < 0) return null
  const j = i + dir
  return j >= 0 && j < LADDER.length ? LADDER[j].label : null
}

const ROLE_RANK: Record<UserRole, number> = { viewer: 0, supervisor: 1, high_command: 2, command: 3, admin: 4 }

/**
 * Which promotion pathways a role may see · mirrors department policy:
 *   Supervisor      → Trooper I→II, Trooper II→Senior Trooper
 *   High Command    → + Senior Trooper→Sergeant
 *   Lead Command    → + Sergeant→Lieutenant, Lieutenant→Captain
 *   Admin           → all pathways
 */
export function visiblePathwayIndexes(role: UserRole): number[] {
  const r = ROLE_RANK[role] ?? 0
  if (r >= ROLE_RANK.command) return PROMOTION_PATHWAYS.map((p) => p.index)
  if (r === ROLE_RANK.high_command) return [0, 1, 2]
  if (r === ROLE_RANK.supervisor) return [0, 1]
  return []
}

// ─── Evaluation types ────────────────────────────────────────────────────────

export interface EligibilityFailure {
  key: 'leave' | 'inactive' | 'waiting' | 'verify' | 'strikes' | 'vacancy'
  label: string
  detail: string
}

export interface PromotionEvaluation {
  personnel: Personnel
  pathway: PromotionPathway
  lastPromotionDate: string | null
  daysSincePromotion: number | null
  eligibleOn: string | null // last promotion + 14 days
  activeStrikes: number
  strikeRecords: { id: string; recordNumber: string; actionType: string; issuedOn: string }[]
  vacancies: number
  onLeave: boolean
  failures: EligibilityFailure[]
  /** Open promotion PAR already in flight for this member. */
  pendingParId: string | null
  eligible: boolean
}

interface LoaLike {
  personnel_id: string
  status: string
  actual_return: string | null
}

const DAY = 86400000
const dayDiff = (fromISO: string, toISO: string) =>
  Math.floor((Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO.slice(0, 10)}T00:00:00Z`)) / DAY)
const addDaysISO = (iso: string, days: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const ACTIVE_LOA_STATUSES = new Set(['approved', 'active'])
const PENDING_PAR_STATUSES = new Set(['submitted', 'under_review', 'info_requested', 'approved'])
const ACTIVE_STRIKE_STATUSES = new Set(['Active', 'Appealed'])

/**
 * Evaluate every sworn officer on the promotion ladder.
 * Separated personnel (Resigned/Terminated) are excluded entirely — they are
 * archived, not candidates. Everyone else appears with all applicable
 * failure reasons so reviewers see the full picture.
 */
export function evaluatePromotions(
  db: Database,
  opts: { loaRows?: LoaLike[]; today?: string } = {}
): PromotionEvaluation[] {
  const today = opts.today || new Date().toISOString().slice(0, 10)

  const loaActive = new Set(
    (opts.loaRows || [])
      .filter((l) => ACTIVE_LOA_STATUSES.has(l.status) && !l.actual_return)
      .map((l) => l.personnel_id)
  )

  // vacancies per ladder index · only unfilled authorized positions count,
  // matched on the NEXT rank specifically
  const vacanciesByRank = new Map<number, number>()
  for (const v of db.vacantPositions) {
    if (!/vacant/i.test(v.status || '')) continue
    const idx = rankIndex(v.rank)
    if (idx < 0) continue
    vacanciesByRank.set(idx, (vacanciesByRank.get(idx) || 0) + 1)
  }

  const strikesByPid = new Map<string, PromotionEvaluation['strikeRecords']>()
  for (const d of db.disciplinaryRecords) {
    if (!/strike/i.test(d.actionType || '')) continue
    if (!ACTIVE_STRIKE_STATUSES.has(d.status)) continue
    const list = strikesByPid.get(d.personnelId) || []
    list.push({ id: d.id, recordNumber: d.recordNumber, actionType: d.actionType, issuedOn: d.issuedOn })
    strikesByPid.set(d.personnelId, list)
  }

  const promoDateByPid = new Map<string, string>()
  for (const e of db.careerEvents) {
    if (e.type !== 'promotion' || !e.date) continue
    const cur = promoDateByPid.get(e.personnelId)
    if (!cur || e.date > cur) promoDateByPid.set(e.personnelId, e.date)
  }

  const pendingParByPid = new Map<string, string>()
  for (const par of db.pars) {
    if (par.type !== 'promotion' || !PENDING_PAR_STATUSES.has(par.status)) continue
    if (!pendingParByPid.has(par.subjectId)) pendingParByPid.set(par.subjectId, par.id)
  }

  const out: PromotionEvaluation[] = []
  for (const p of db.personnel) {
    if (p.kind !== 'officer') continue // cadets & trainees never appear
    if (p.status === 'Resigned' || p.status === 'Terminated') continue
    const idx = rankIndex(p.rank)
    if (idx < 0 || idx >= LADDER.length - 1) continue // unranked or at top of ladder
    const pathway = PROMOTION_PATHWAYS[idx]

    const failures: EligibilityFailure[] = []

    // A · active service
    const onLeave = p.status === 'LOA' || loaActive.has(p.id)
    if (onLeave) {
      failures.push({ key: 'leave', label: 'On Leave', detail: 'Approved leave of absence on file.' })
    } else if (p.status !== 'Active') {
      failures.push({ key: 'inactive', label: 'Inactive', detail: `Personnel status is ${p.status} — not active service.` })
    }

    // B · 14-day wait since last promotion
    const lastPromo = promoDateByPid.get(p.id) || null
    let daysSince: number | null = null
    let eligibleOn: string | null = null
    if (!lastPromo) {
      failures.push({
        key: 'verify', label: 'Verification Required',
        detail: 'No promotion date in career history — administrative review needed before the wait can be computed.',
      })
    } else {
      daysSince = dayDiff(lastPromo, today)
      eligibleOn = addDaysISO(lastPromo, PROMOTION_WAIT_DAYS)
      if (daysSince < PROMOTION_WAIT_DAYS) {
        failures.push({
          key: 'waiting', label: 'Waiting Period',
          detail: `${daysSince} of ${PROMOTION_WAIT_DAYS} days elapsed · eligible ${eligibleOn}.`,
        })
      }
    }

    // D · active strikes
    const strikes = strikesByPid.get(p.id) || []
    if (strikes.length > 0) {
      failures.push({
        key: 'strikes', label: 'Active Strikes',
        detail: `${strikes.length} active ${strikes.length === 1 ? 'strike' : 'strikes'} on record (${strikes.map((s) => s.recordNumber).filter(Boolean).join(', ') || 'see disciplinary record'}).`,
      })
    }

    // C · vacancy in the NEXT rank only
    const vacancies = vacanciesByRank.get(idx + 1) || 0
    if (vacancies === 0) {
      failures.push({
        key: 'vacancy', label: 'No Vacancy',
        detail: `No authorized ${pathway.toRank} position is currently vacant.`,
      })
    }

    out.push({
      personnel: p,
      pathway,
      lastPromotionDate: lastPromo,
      daysSincePromotion: daysSince,
      eligibleOn,
      activeStrikes: strikes.length,
      strikeRecords: strikes,
      vacancies,
      onLeave,
      failures,
      pendingParId: pendingParByPid.get(p.id) || null,
      eligible: failures.length === 0,
    })
  }
  return out
}

/** Sort: fully eligible first, then longest-waiting (most days since promotion). */
export function sortEvaluations(list: PromotionEvaluation[]): PromotionEvaluation[] {
  return [...list].sort((a, b) =>
    Number(b.eligible) - Number(a.eligible) ||
    (b.daysSincePromotion ?? -1) - (a.daysSincePromotion ?? -1) ||
    a.personnel.fullName.localeCompare(b.personnel.fullName)
  )
}

/** Status chip label for an evaluation · 'Eligible' or the first failure family. */
export function evalStatus(e: PromotionEvaluation): { label: string; tone: 'sage' | 'amber' | 'brick' | 'muted' | 'accent' } {
  if (e.eligible) return { label: 'Eligible', tone: 'sage' }
  const keys = new Set(e.failures.map((f) => f.key))
  if (keys.has('strikes')) return { label: 'Active Strikes', tone: 'brick' }
  if (keys.has('leave')) return { label: 'On Leave', tone: 'amber' }
  if (keys.has('inactive')) return { label: 'Inactive', tone: 'muted' }
  if (keys.has('verify')) return { label: 'Verification Required', tone: 'accent' }
  if (keys.has('waiting')) return { label: 'Waiting Period', tone: 'amber' }
  return { label: 'No Vacancy', tone: 'muted' }
}
