// ─── SASP Personnel Management System · domain model ─────────────────────────

export type PersonnelKind = 'officer' | 'cadet' | 'trainee'
export type PersonnelStatus =
  | 'Active'
  | 'LOA'
  | 'Suspended'
  | 'Inactive'
  | 'Resigned'
  | 'Terminated'
  | 'Transferred'
  | 'Unknown'

export type Severity = 'Minor' | 'Moderate' | 'Major' | 'Critical'
export type DisciplineStatus = 'Active' | 'Appealed' | 'Overturned' | 'Expired' | 'Resolved'

export type ParType =
  | 'loa'
  | 'transfer'
  | 'resignation'
  | 'promotion'
  | 'demotion'
  | 'suspension'
  | 'termination'
  | 'reinstatement'
  | 'other'

export type ParStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'info_requested'
  | 'approved'
  | 'rejected'
  | 'withdrawn'
  | 'completed'

export type UserRole = 'viewer' | 'supervisor' | 'high_command' | 'command' | 'admin'

// ─── Core records ────────────────────────────────────────────────────────────

export interface Personnel {
  id: string
  kind: PersonnelKind
  callsign: string
  fullName: string
  rank: string
  position: string
  joinDate: string | null // ISO yyyy-mm-dd
  status: PersonnelStatus
  discord: string
  /** Immutable Discord user ID (snowflake) · personnel_private.discord_user_id · used for Discord SSO/notifications. */
  discordId: string
  supervisorId: string | null
  notes: string
  sourceNotes: string
  createdAt: string
  updatedAt: string
}

export interface SubdivisionMember {
  personnelId: string
  role: string // e.g. "Officer", "Detective", "Instructor"
  startedOn: string
  endedOn: string | null
  notes: string
}

export interface SubdivisionLeader {
  personnelId: string
  title: string // e.g. "Supervisor", "Lead"
  startedOn: string
  endedOn: string | null
}

// The only subdivision leadership positions. Everyone else on a unit is a member.
export const SUBDIVISION_LEADER_TITLES = ['Supervisor', 'Lead'] as const
export const isSubdivisionLeaderTitle = (t: string) =>
  (SUBDIVISION_LEADER_TITLES as readonly string[]).includes(t)

export interface Subdivision {
  id: string
  name: string
  description: string
  minRank: string
  status: 'Active' | 'Inactive' | 'Forming'
  establishedOn: string | null
  notes: string
  members: SubdivisionMember[]
  leadership: SubdivisionLeader[]
}

export type CareerEventType =
  | 'appointment'
  | 'academy_enrollment'
  | 'academy_graduation'
  | 'academy_failed'
  | 'promotion'
  | 'demotion'
  | 'transfer'
  | 'subdivision_appointment'
  | 'subdivision_joined'
  | 'subdivision_departed'
  | 'leadership_appointment'
  | 'leave'
  | 'return'
  | 'resignation'
  | 'termination'
  | 'suspension'
  | 'reinstatement'
  | 'other'

export interface CareerEvent {
  id: string
  personnelId: string
  type: CareerEventType
  date: string // ISO
  title: string
  description: string
  previousDetail?: string // previous rank or assignment, where applicable
  newDetail?: string      // new rank or assignment, where applicable
  authority?: string      // issuing / approving authority
  parId?: string | null   // related PAR reference
  createdBy: string | null
  createdAt: string
}

export interface DisciplinaryRecord {
  id: string
  personnelId: string
  recordNumber: string
  actionType: string // Verbal Warning, Written Warning, Strike, Suspension, IA Case, Other
  severity: Severity
  description: string
  issuedBy: string
  issuedOn: string // ISO
  status: DisciplineStatus
  notes: string
  // formal strike-document fields · optional for legacy records
  classification?: string
  incidentDate?: string // ISO date the incident occurred
  approvedBy?: string
  expiresOn?: string // ISO date the penalty expires
  appeal: {
    filedOn: string
    outcome: string
    resolvedOn: string | null
  } | null
  createdAt: string
}

export interface PersonnelDocument {
  id: string
  personnelId: string
  name: string
  kind: 'document' | 'training' | 'review' | 'par' | 'evidence' | 'other'
  size: string
  notes: string
  uploadedAt: string
  /** Storage path in the personnel-docs bucket; empty for record-only entries. */
  filePath?: string
}

export interface TrainingRecord {
  id: string
  cadetId: string
  instructorId: string | null
  date: string
  category: string
  result: string
  notes: string
}

export interface CadetRecord {
  id: string
  personnelId: string // links to Personnel with kind='cadet'
  ftoId: string | null
  startedOn: string | null
  progress: number | null // 0-100, null when not tracked
  graduationDate: string | null
  graduated: boolean
}

// ─── PAR system ──────────────────────────────────────────────────────────────

export interface ParApproval {
  id: string
  by: string // display name or user id
  action: 'submitted' | 'review_started' | 'info_requested' | 'approved' | 'rejected' | 'completed' | 'withdrawn'
  note: string
  at: string
  level: number
}

export interface ParAttachment {
  name: string
  size: string
  uploadedAt: string
  kind?: string // 'document' | 'discipline' | 'report' | 'ia_case' | 'par' | 'other'
}

export interface PersonnelActionRequest {
  id: string
  ref: string // e.g. PAR-2026-0007
  type: ParType
  subjectId: string // personnel the action applies to
  requesterId: string | null // auth user id or personnel id
  requesterName: string
  status: ParStatus
  fields: Record<string, string>
  reason: string
  comments: string
  submittedAt: string | null
  decidedAt: string | null
  decidedBy: string | null
  decisionNote: string
  approvals: ParApproval[]
  attachments: ParAttachment[]
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

// ─── Misc ────────────────────────────────────────────────────────────────────

export interface VacantPosition {
  id: string
  callsign: string
  rank: string
  subdivision: string
  status: string
  notes: string
}

export interface AuditEntry {
  id: string
  actor: string
  action: string
  entity: string
  entityId: string | null
  summary: string
  before: unknown
  after: unknown
  at: string
}

export interface SystemSettings {
  subdivisions: string[] // configurable catalog
  parTypesEnabled: ParType[]
  requireSecondApproval: boolean
}

// ─── Aggregate database ──────────────────────────────────────────────────────

export interface Database {
  personnel: Personnel[]
  subdivisions: Subdivision[]
  careerEvents: CareerEvent[]
  disciplinaryRecords: DisciplinaryRecord[]
  documents: PersonnelDocument[]
  trainingRecords: TrainingRecord[]
  cadetRecords: CadetRecord[]
  pars: PersonnelActionRequest[]
  vacantPositions: VacantPosition[]
  audit: AuditEntry[]
  settings: SystemSettings
  seq: { par: number; parYear: number; doc: number }
}

// ─── Roles & permissions ─────────────────────────────────────────────────────

export const ROLE_LABELS: Record<UserRole, string> = {
  viewer: 'Viewer',
  supervisor: 'Supervisor',
  high_command: 'High Command',
  command: 'Lead Command',
  admin: 'Administrator',
}

export const PAR_TYPE_LABELS: Record<ParType, string> = {
  loa: 'Leave of Absence',
  transfer: 'Transfer',
  resignation: 'Resignation',
  promotion: 'Promotion Recommendation',
  demotion: 'Demotion Recommendation',
  suspension: 'Suspension',
  termination: 'Termination Request',
  reinstatement: 'Reinstatement',
  other: 'Other Action',
}

export const PAR_STATUS_LABELS: Record<ParStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  info_requested: 'Info Requested',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  completed: 'Completed',
}

export const CAREER_EVENT_LABELS: Record<CareerEventType, string> = {
  appointment: 'Joined SASP',
  academy_enrollment: 'Academy enrollment',
  academy_graduation: 'Academy graduation',
  academy_failed: 'Academy failure',
  promotion: 'Promotion',
  demotion: 'Demotion',
  transfer: 'Transfer',
  subdivision_appointment: 'Subdivision appointment',
  subdivision_joined: 'Joined subdivision',
  subdivision_departed: 'Left subdivision',
  leadership_appointment: 'Leadership appointment',
  leave: 'Leave of absence',
  return: 'Return from leave',
  resignation: 'Resignation',
  termination: 'Termination',
  suspension: 'Suspension',
  reinstatement: 'Reinstatement',
  other: 'Other',
}

// PAR types restricted to elevated roles
export const ELEVATED_PAR_TYPES: ParType[] = ['promotion', 'demotion', 'suspension', 'termination', 'reinstatement']

// Source rosters sometimes stuff role labels into the rank column
// (Game Warden, BCSO Officer…). These are positions, not ranks.
const NON_RANK_LABELS = new Set([
  'game warden', 'undersheriff', 'undersherrif', 'supervisor',
  'bcso officer', 'air-1 lead', 'role',
])
export function isRankLabel(rank: string): boolean {
  return !NON_RANK_LABELS.has(rank.trim().toLowerCase())
}

export function can(role: UserRole, action: string): boolean {
  const rank: Record<UserRole, number> = { viewer: 0, supervisor: 1, high_command: 2, command: 3, admin: 4 }
  const need: Record<string, UserRole> = {
    'personnel.view': 'viewer',
    'personnel.edit': 'supervisor',
    'discipline.view': 'supervisor',
    'discipline.manage': 'supervisor',
    'par.submit': 'viewer',
    'par.review': 'supervisor',
    'par.approve': 'high_command',
    'par.complete': 'high_command',
    'subdivisions.manage': 'high_command',
    'ranks.manage': 'admin',
    'settings.manage': 'admin',
    'audit.view': 'supervisor',
    'cadets.manage': 'supervisor',
  }
  return rank[role] >= rank[need[action] ?? 'admin']
}

export function emptyDatabase(): Database {
  return {
    personnel: [],
    subdivisions: [],
    careerEvents: [],
    disciplinaryRecords: [],
    documents: [],
    trainingRecords: [],
    cadetRecords: [],
    pars: [],
    vacantPositions: [],
    audit: [],
    settings: {
      subdivisions: ['SWAT', 'MBU', 'HR', 'IA', 'AIR-1', 'HSIU', 'K9'],
      parTypesEnabled: ['loa', 'transfer', 'resignation', 'promotion', 'demotion', 'suspension', 'termination', 'reinstatement', 'other'],
      requireSecondApproval: false,
    },
    seq: { par: 0, parYear: new Date().getFullYear(), doc: 0 },
  }
}
