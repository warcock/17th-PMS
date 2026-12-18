// ─── Schema v2 recruitment row types (snake_case = table shape) ──────────────

export type ApplicationStatus =
  | 'pending_review' | 'accepted' | 'interviewee' | 'trainee'
  | 'denied' | 'blacklisted' | 'withdrawn'

export interface ApplicationRow {
  id: string
  applicant_name: string
  discord_username: string
  discord_id: string
  applied_at: string
  age: number | null
  region: string
  timezone: string
  status: ApplicationStatus
  responses: Record<string, string>
  assigned_interviewer: string
  final_decision: string
  decided_by: string
  decided_at: string | null
  cadet_id: string | null
  applicant_profile_id?: string | null
  reference?: string
  discord_nickname?: string
  discord_global_name?: string
  avatar_url?: string
  applicant_message?: string
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ApplicationInterviewRow {
  id: string
  application_id: string
  interviewer_name: string
  scheduled_at: string | null
  completed_at: string | null
  result: string
  notes: string
  created_at: string
}

export interface ApplicationReviewRow {
  id: string
  application_id: string
  reviewer_name: string
  rating: number | null
  comments: string
  created_at: string
}

export interface ApplicantRestrictionRow {
  id: string
  application_id: string | null
  applicant_profile_id?: string | null
  applicant_name: string
  discord_id: string
  denied_on: string
  reason: string
  issued_by: string
  eligible_on: string
  active: boolean
  permanent?: boolean
  lifted_at?: string | null
  lifted_by?: string
  notes: string
  created_at: string
}

export interface ApplicantProfileRow {
  id: string
  supabase_user_id: string
  discord_user_id: string
  auth_email?: string
  discord_username: string
  discord_global_name: string
  server_nickname: string
  avatar_url: string
  guild_id: string
  membership_status: 'member' | 'not_member' | 'unknown'
  membership_verified_at: string | null
  invite_url: string
  personnel_id: string | null
  first_authenticated_at: string
  last_authenticated_at: string
  created_at: string
  updated_at: string
}

export type TraineeStatus = 'waiting' | 'in_training' | 'completed' | 'removed'

export interface TraineeQueueRow {
  id: string
  personnel_id: string
  status: TraineeStatus
  added_at: string
  timezone: string
  availability: string
  notes: string
  assigned_fto_id: string | null
  started_at: string | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

// ─── Labels & derived helpers ────────────────────────────────────────────────

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending_review: 'Pending Review',
  accepted: 'Accepted',
  interviewee: 'Interviewee',
  trainee: 'Trainee',
  denied: 'Denied',
  blacklisted: 'Blacklisted',
  withdrawn: 'Withdrawn',
}

export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  'pending_review', 'accepted', 'interviewee', 'trainee',
  'denied', 'blacklisted', 'withdrawn',
]

export const TRAINEE_STATUS_LABELS: Record<TraineeStatus, string> = {
  waiting: 'Waiting', in_training: 'In Training', completed: 'Completed', removed: 'Removed',
}

/** Human waiting duration, e.g. "45 minutes", "2 days", "3 weeks". */
export function waitingDuration(fromISO: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(fromISO).getTime()
  if (ms < 0) return 'just now'
  const mins = Math.floor(ms / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'}`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return `${weeks} week${weeks === 1 ? '' : 's'}`
  const months = Math.floor(days / 30)
  return `${months} month${months === 1 ? '' : 's'}`
}

/** Parse "UTC+7" / "GMT-5:30" style offsets → minutes east of UTC. Null if not an offset. */
function utcOffsetMinutes(tz: string): number | null {
  const m = /^(?:UTC|GMT)\s*([+-])?(\d{1,2})(?::?(\d{2}))?$/i.exec(tz.trim())
  if (!m) return null
  const sign = m[1] === '-' ? -1 : 1
  return sign * (parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10))
}

/** Normalize an offset string to canonical "UTC+7" / "UTC-5:30". */
function canonicalOffset(tz: string): string | null {
  const mins = utcOffsetMinutes(tz)
  if (mins === null) return null
  const sign = mins < 0 ? '-' : '+'
  const abs = Math.abs(mins)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`
}

/** Local time in a timezone or UTC offset, e.g. "14:32". Empty when invalid. */
export function timezoneLocalTime(tz: string, now: Date = new Date()): string {
  if (!tz) return ''
  const off = utcOffsetMinutes(tz)
  try {
    if (off !== null) {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
        .format(new Date(now.getTime() + off * 60000))
    }
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now)
  } catch {
    return ''
  }
}

/** UTC offset label for a timezone or offset string, e.g. "UTC+7" or "UTC-5". */
export function utcOffsetLabel(tz: string, now: Date = new Date()): string {
  if (!tz) return ''
  const canon = canonicalOffset(tz)
  if (canon) return canon
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(now)
    const name = parts.find((p) => p.type === 'timeZoneName')?.value || ''
    return name.startsWith('GMT') ? name.replace('GMT', 'UTC') : name
  } catch {
    return ''
  }
}

export const IC_NAME_RESPONSE_KEY = 'In-city name (IC)'

// Canonical question order matching the public /apply form. responses is a
// jsonb column, which does not preserve insertion order, so the dossier sorts
// by this list; unrecognized keys (older/alternate submissions) append after.
// Keys are stored WITHOUT the "N." prefix — the number is added at render.
export const APPLICATION_QUESTION_ORDER: string[] = [
  'What is your Discord Name and ID?',
  'What is your (Out of Character) Age?',
  IC_NAME_RESPONSE_KEY,
  'What region are you in? (North America / Europe / Asia etc…)',
  'Timezone',
  'Why do you want to join SASP?',
  'Do you have any previous police roleplay experience? If so, please elaborate.',
  'Do you have another character in city? If yes, is he/she a criminal or gang member? What is their name? If your soul is in a gang, what gang are they affiliated with?',
  'Are you capable of recording your gameplay sessions? This is required for all officers.',
  'You might be required to do an in City interview, do you accept that?',
  'Do you accept RP over Ruleplay and Win conditions?',
  'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?',
  'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?',
]

/** Strip a leading "N." question-number prefix from a stored response key. */
export function normalizeApplicationQuestion(key: string): string {
  return key.replace(/^\d+\.\s*/, '')
}

/** Application responses sorted in the order the questions were asked.
 *  Keys are normalized (leading "N." stripped) so old and new submissions
 *  match the same canonical labels. */
export function orderedApplicationResponses(
  responses: Record<string, string> | null | undefined,
): [string, string][] {
  const rank = (k: string) => {
    const i = APPLICATION_QUESTION_ORDER.indexOf(normalizeApplicationQuestion(k))
    return i === -1 ? APPLICATION_QUESTION_ORDER.length : i
  }
  return Object.entries(responses || {})
    .filter(([, v]) => v)
    .map(([k, v]) => [normalizeApplicationQuestion(k), v] as [string, string])
    .sort((a, b) => rank(a[0]) - rank(b[0]))
}

// ─── Review flags ────────────────────────────────────────────────────────────
// Question numbers match the public /apply form labels. Reviewers see these
// answers highlighted in red on the dossier when they fail a sanity check.

// Question number shown before each answer · keys are the normalized
// (unnumbered) response labels. 'Timezone' is not a numbered form question.
export const APPLICATION_QUESTION_NUMBERS: Record<string, string> = {
  'What is your Discord Name and ID?': '1',
  'What is your (Out of Character) Age?': '2',
  [IC_NAME_RESPONSE_KEY]: '3',
  'What region are you in? (North America / Europe / Asia etc…)': '4',
  'Why do you want to join SASP?': '5',
  'Do you have any previous police roleplay experience? If so, please elaborate.': '6',
  'Do you have another character in city? If yes, is he/she a criminal or gang member? What is their name? If your soul is in a gang, what gang are they affiliated with?': '7',
  'Are you capable of recording your gameplay sessions? This is required for all officers.': '8',
  'You might be required to do an in City interview, do you accept that?': '9',
  'Do you accept RP over Ruleplay and Win conditions?': '10',
  'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?': '11',
  'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?': '12',
}

const YES_NO_KEYS = new Set([
  'Are you capable of recording your gameplay sessions? This is required for all officers.',
  'You might be required to do an in City interview, do you accept that?',
  'Do you accept RP over Ruleplay and Win conditions?',
  'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?',
])

const AGE_KEY = 'What is your (Out of Character) Age?'
const REGION_KEY = 'What region are you in? (North America / Europe / Asia etc…)'
const RULES_KEY = 'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?'
const REGION_OK = /north america|south america|central america|europe|asia|africa|oceania|antarctica/i

/** Returns a red-flag reason when an answer fails a review sanity check. */
export function applicationResponseFlag(key: string, value: string): string | null {
  if (YES_NO_KEYS.has(key) && value.trim().toLowerCase() === 'no') return 'Must be Yes'
  if (key === AGE_KEY) {
    const n = parseInt(value, 10)
    if (!isNaN(n) && n < 18) return 'Underage'
  }
  if (key === REGION_KEY && !REGION_OK.test(value)) return 'Invalid region'
  if (key === RULES_KEY && value.trim().length < 120) return 'Possibly incomplete'
  return null
}

/** Display name for an applicant — prefers the in-city (IC) name from the
 *  questionnaire, falling back to the submitted Discord name. */
export function applicantDisplayName(a: { applicant_name: string; responses?: Record<string, string> | null }): string {
  const ic = a.responses?.[IC_NAME_RESPONSE_KEY] ?? a.responses?.['in_city_name']
  return typeof ic === 'string' && ic.trim() ? ic.trim() : a.applicant_name
}

export const RESTRICTION_DAYS = 14

export function restrictionEligibleOn(deniedOn: string): string {
  const d = new Date(deniedOn + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + RESTRICTION_DAYS)
  return d.toISOString().slice(0, 10)
}

export type RestrictionDisplay = 'Active Restriction' | 'Eligible to Reapply' | 'Expired' | 'Permanent Restriction'

export function restrictionStatus(r: ApplicantRestrictionRow, now: Date = new Date()): RestrictionDisplay {
  if (!r.active) return 'Expired'
  if (r.permanent) return 'Permanent Restriction'
  const today = now.toISOString().slice(0, 10)
  return today >= r.eligible_on ? 'Eligible to Reapply' : 'Active Restriction'
}

export function restrictionDaysRemaining(r: ApplicantRestrictionRow, now: Date = new Date()): number {
  if (r.permanent) return 0
  const ms = new Date(r.eligible_on + 'T00:00:00Z').getTime() - now.getTime()
  return Math.max(0, Math.ceil(ms / 86400000))
}

// ─── Recruitment calendar (interviews, academy & scheduling) ─────────────────

export type RecruitmentEventKind =
  | 'interview' | 'academy' | 'training' | 'orientation' | 'meeting' | 'other'

export type RecruitmentEventStatus = 'scheduled' | 'cancelled'

export type RecruitmentAttendeeStatus =
  | 'going' | 'not_going' | 'awaiting' | 'attended' | 'absent' | 'excused'

export const RECRUITMENT_EVENT_KIND_LABELS: Record<RecruitmentEventKind, string> = {
  interview: 'Interview',
  academy: 'Academy',
  training: 'Training',
  orientation: 'Orientation',
  meeting: 'Meeting',
  other: 'Other',
}

export const RECRUITMENT_EVENT_KINDS: RecruitmentEventKind[] = [
  'interview', 'academy', 'training', 'orientation', 'meeting', 'other',
]

export const RECRUITMENT_ATTENDEE_STATUS_LABELS: Record<RecruitmentAttendeeStatus, string> = {
  going: 'Going',
  not_going: 'Not going',
  awaiting: 'Awaiting response',
  attended: 'Attended',
  absent: 'Absent',
  excused: 'Excused',
}

export interface RecruitmentEventRow {
  id: string
  kind: RecruitmentEventKind
  title: string
  host: string
  assigned_to: string
  description: string
  location: string
  starts_at: string
  ends_at: string | null
  timezone: string
  status: RecruitmentEventStatus
  cancelled_at: string | null
  cancelled_by: string
  max_attendees: number | null
  rsvp_enabled: boolean
  application_id: string | null
  published: boolean
  created_by: string
  created_at: string
  updated_at: string
}

export interface RecruitmentEventAttendeeRow {
  id: string
  event_id: string
  attendee_key: string
  display_name: string
  status: RecruitmentAttendeeStatus
  created_at: string
  updated_at: string
}

export interface ApplicantDashboardEvent {
  id: string
  kind: RecruitmentEventKind
  title: string
  host: string
  description: string
  location: string
  starts_at: string
  ends_at: string | null
  timezone: string
  status: RecruitmentEventStatus
  rsvp_enabled: boolean
  max_attendees: number | null
  attendee_count: number
  attendees: string[]
  my_status: RecruitmentAttendeeStatus | null
}

// ─── Applicant portal (Discord-authenticated) ────────────────────────────────

export type ApplicantPublicStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Awaiting Interview'
  | 'Interview Scheduled'
  | 'Interview Completed'
  | 'Accepted'
  | 'Denied'
  | 'Withdrawn'

export interface ApplicantDashboardApplication {
  id: string
  reference: string
  applied_at: string
  status: ApplicationStatus
  status_label: ApplicantPublicStatus
  applicant_message: string | null
  age: number | null
  region: string | null
  timezone: string | null
  responses: Record<string, string> | null
  decided_at: string | null
  interview_scheduled_at: string | null
  interview_completed_at: string | null
  cadet_id: string | null
}

export interface ApplicantDashboardHistoryEvent {
  id: string
  status: string
  label: string
  note: string
  created_at: string
}

export interface ApplicantDashboardRestriction {
  id: string
  denied_on: string
  eligible_on: string
  permanent: boolean
  active: boolean
  created_at: string
}

export interface ApplicantDashboardProfile {
  id: string
  discord_user_id: string
  discord_username: string
  discord_global_name: string
  server_nickname: string
  avatar_url: string
  guild_id: string
  membership_status: 'member' | 'not_member' | 'unknown'
  membership_verified_at: string | null
  invite_url: string
  personnel_id: string | null
  /** True when the linked personnel record is Resigned/Terminated — they may reapply. */
  personnel_separated?: boolean
  first_authenticated_at: string
  last_authenticated_at: string
}

export interface ApplicantEligibility {
  can_apply: boolean
  reason: 'open_application' | 'restricted' | 'personnel' | ''
  eligible_on: string | null
  permanent: boolean
  days_remaining: number
  open_applications: number
}

export interface ApplicantDashboard {
  ok: boolean
  error?: string
  profile?: ApplicantDashboardProfile
  applications?: ApplicantDashboardApplication[]
  history?: ApplicantDashboardHistoryEvent[]
  restrictions?: ApplicantDashboardRestriction[]
  events?: ApplicantDashboardEvent[]
  eligibility?: ApplicantEligibility
}
