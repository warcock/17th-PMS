import { supabase, isDevelopmentMode } from './supabase'
import {
  Database,
  Personnel,
  Subdivision,
  CareerEvent,
  DisciplinaryRecord,
  PersonnelDocument,
  TrainingRecord,
  CadetRecord,
  PersonnelActionRequest,
  VacantPosition,
  AuditEntry,
  emptyDatabase,
} from '../types'
import { buildSeedDatabase } from './seed'

// ─── row mappers ─────────────────────────────────────────────────────────────

// Sensitive fields (discord/notes) live in personnel_private and
// are merged in at load time · only rows the user's RLS grants are returned.
const pRow = (p: Personnel) => ({
  id: p.id,
  kind: p.kind,
  callsign: p.callsign,
  full_name: p.fullName,
  rank: p.rank,
  position: p.position,
  join_date: p.joinDate,
  status: p.status,
  supervisor_id: p.supervisorId,
  created_at: p.createdAt,
  updated_at: p.updatedAt,
})

const privRow = (p: Personnel) => ({
  personnel_id: p.id,
  discord_username: p.discord,
  discord_user_id: p.discordId || null,
  notes: p.notes,
  source_notes: p.sourceNotes,
  updated_at: p.updatedAt,
})

const pFrom = (r: any): Personnel => ({
  id: r.id,
  kind: r.kind,
  callsign: r.callsign,
  fullName: r.full_name,
  rank: r.rank,
  position: r.position || '',
  joinDate: r.join_date,
  status: r.status,
  discord: '',
  discordId: '',
  supervisorId: r.supervisor_id,
  notes: '',
  sourceNotes: '',
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const sRow = (s: Subdivision) => ({
  id: s.id,
  name: s.name,
  description: s.description,
  min_rank: s.minRank,
  status: s.status,
  established_on: s.establishedOn,
  notes: s.notes,
})

const sFrom = (r: any): Subdivision => ({
  id: r.id,
  name: r.name,
  description: r.description || '',
  minRank: r.min_rank || '',
  status: r.status || 'Active',
  establishedOn: r.established_on,
  notes: r.notes || '',
  members: [],
  leadership: [],
})

const mRow = (subId: string, m: Subdivision['members'][number]) => ({
  subdivision_id: subId,
  personnel_id: m.personnelId,
  role: m.role,
  started_on: m.startedOn,
  ended_on: m.endedOn,
  notes: m.notes,
})

const lRow = (subId: string, l: Subdivision['leadership'][number]) => ({
  subdivision_id: subId,
  personnel_id: l.personnelId,
  title: l.title,
  started_on: l.startedOn,
  ended_on: l.endedOn,
})

const ceRow = (e: CareerEvent) => ({
  id: e.id,
  personnel_id: e.personnelId,
  type: e.type,
  event_date: e.date,
  title: e.title,
  description: e.description,
  previous_detail: e.previousDetail || '',
  new_detail: e.newDetail || '',
  authority: e.authority || '',
  par_id: e.parId || null,
  created_by: e.createdBy,
  created_at: e.createdAt,
})

const ceFrom = (r: any): CareerEvent => ({
  id: r.id,
  personnelId: r.personnel_id,
  type: r.type,
  date: r.event_date,
  title: r.title || '',
  description: r.description || '',
  previousDetail: r.previous_detail || '',
  newDetail: r.new_detail || '',
  authority: r.authority || '',
  parId: r.par_id || null,
  createdBy: r.created_by,
  createdAt: r.created_at,
})

const dRow = (d: DisciplinaryRecord) => ({
  id: d.id,
  personnel_id: d.personnelId,
  record_number: d.recordNumber,
  action_type: d.actionType,
  severity: d.severity,
  description: d.description,
  issued_by: d.issuedBy,
  issued_on: d.issuedOn,
  status: d.status,
  notes: d.notes,
  classification: d.classification || '',
  incident_date: d.incidentDate || null,
  approved_by: d.approvedBy || '',
  expires_on: d.expiresOn || null,
  appeal: d.appeal,
  created_at: d.createdAt,
})

const dFrom = (r: any): DisciplinaryRecord => ({
  id: r.id,
  personnelId: r.personnel_id,
  recordNumber: r.record_number,
  actionType: r.action_type,
  severity: r.severity,
  description: r.description || '',
  issuedBy: r.issued_by || '',
  issuedOn: r.issued_on,
  status: r.status,
  notes: r.notes || '',
  classification: r.classification || '',
  incidentDate: r.incident_date || undefined,
  approvedBy: r.approved_by || '',
  expiresOn: r.expires_on || undefined,
  appeal: r.appeal || null,
  createdAt: r.created_at,
})

const docRow = (d: PersonnelDocument) => ({
  id: d.id,
  personnel_id: d.personnelId,
  name: d.name,
  kind: d.kind,
  size: d.size,
  notes: d.notes,
  uploaded_at: d.uploadedAt,
  file_path: d.filePath || null,
})

const docFrom = (r: any): PersonnelDocument => ({
  id: r.id,
  personnelId: r.personnel_id,
  name: r.name,
  kind: r.kind,
  size: r.size || '·',
  notes: r.notes || '',
  uploadedAt: r.uploaded_at,
  filePath: r.file_path || '',
})

const trRow = (t: TrainingRecord) => ({
  id: t.id,
  cadet_id: t.cadetId,
  instructor_id: t.instructorId,
  training_date: t.date,
  category: t.category,
  result: t.result,
  notes: t.notes,
})

const trFrom = (r: any): TrainingRecord => ({
  id: r.id,
  cadetId: r.cadet_id,
  instructorId: r.instructor_id,
  date: r.training_date,
  category: r.category,
  result: r.result || '',
  notes: r.notes || '',
})

const crRow = (c: CadetRecord) => ({
  id: c.id,
  personnel_id: c.personnelId,
  fto_id: c.ftoId,
  started_on: c.startedOn,
  progress: c.progress,
  graduation_date: c.graduationDate,
  graduated: c.graduated,
})

const crFrom = (r: any): CadetRecord => ({
  id: r.id,
  personnelId: r.personnel_id,
  ftoId: r.fto_id,
  startedOn: r.started_on,
  progress: r.progress,
  graduationDate: r.graduation_date,
  graduated: r.graduated,
})

const parRow = (p: PersonnelActionRequest) => ({
  id: p.id,
  ref: p.ref,
  type: p.type,
  subject_id: p.subjectId,
  requester_id: p.requesterId,
  requester_name: p.requesterName,
  status: p.status,
  fields: p.fields,
  reason: p.reason,
  comments: p.comments,
  submitted_at: p.submittedAt,
  decided_at: p.decidedAt,
  decided_by: p.decidedBy,
  decision_note: p.decisionNote,
  completed_at: p.completedAt,
  created_at: p.createdAt,
  updated_at: p.updatedAt,
})

const parFrom = (r: any): PersonnelActionRequest => ({
  id: r.id,
  ref: r.ref,
  type: r.type,
  subjectId: r.subject_id,
  requesterId: r.requester_id,
  requesterName: r.requester_name || '',
  status: r.status,
  fields: r.fields || {},
  reason: r.reason || '',
  comments: r.comments || '',
  submittedAt: r.submitted_at,
  decidedAt: r.decided_at,
  decidedBy: r.decided_by,
  decisionNote: r.decision_note || '',
  approvals: [],
  attachments: [],
  completedAt: r.completed_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const apRow = (parId: string, a: PersonnelActionRequest['approvals'][number]) => ({
  par_id: parId,
  actor: a.by,
  action: a.action,
  note: a.note,
  at: a.at,
  level: a.level,
})

const atRow = (parId: string, a: PersonnelActionRequest['attachments'][number]) => ({
  par_id: parId,
  name: a.name,
  size: a.size,
  kind: a.kind || 'document',
  uploaded_at: a.uploadedAt,
})

const vacRow = (v: VacantPosition) => ({
  id: v.id,
  callsign: v.callsign,
  rank: v.rank,
  subdivision: v.subdivision,
  status: v.status,
  notes: v.notes,
})

const vacFrom = (r: any): VacantPosition => ({
  id: r.id,
  callsign: r.callsign || '',
  rank: r.rank || '',
  subdivision: r.subdivision || '',
  status: r.status || 'Vacant',
  notes: r.notes || '',
})

const audRow = (a: AuditEntry) => ({
  id: a.id,
  actor: a.actor,
  action: a.action,
  entity: a.entity,
  entity_id: a.entityId,
  summary: a.summary,
  before: a.before,
  after: a.after,
  at: a.at,
})

const audFrom = (r: any): AuditEntry => ({
  id: r.id,
  actor: r.actor || '',
  action: r.action,
  entity: r.entity,
  entityId: r.entity_id,
  summary: r.summary || '',
  before: r.before,
  after: r.after,
  at: r.at,
})

// ─── generic diff writer ─────────────────────────────────────────────────────

async function diffWrite<T extends { id: string }>(
  table: string,
  before: T[],
  after: T[],
  toRow: (v: T) => object,
  opts: { child?: boolean } = {}
) {
  const bMap = new Map(before.map((v) => [v.id, JSON.stringify(v)]))
  const aMap = new Map(after.map((v) => [v.id, v]))
  const removed = [...bMap.keys()].filter((id) => !aMap.has(id))
  const upserts: T[] = []
  for (const [id, v] of aMap) {
    if (bMap.get(id) !== JSON.stringify(v)) upserts.push(v)
  }
  if (removed.length) {
    await supabase.from(table).delete().in('id', removed)
  }
  if (upserts.length) {
    const { error } = await supabase.from(table).upsert(upserts.map(toRow))
    if (error) throw error
  }
  void opts
}

// subdivision children are keyed by subdivision_id, not id · handle separately
async function syncSubdivisions(before: Subdivision[], after: Subdivision[]) {
  const bMap = new Map(before.map((s) => [s.id, s]))
  const aMap = new Map(after.map((s) => [s.id, s]))
  const removed = [...bMap.keys()].filter((id) => !aMap.has(id))
  const upserts: Subdivision[] = []
  const changedChildren: string[] = []
  for (const [id, s] of aMap) {
    const b = bMap.get(id)
    if (!b || JSON.stringify(b) !== JSON.stringify(s)) {
      upserts.push(s)
      changedChildren.push(id)
    }
  }
  if (removed.length) {
    // deleting subdivision cascades to memberships/leadership via FK
    await supabase.from('subdivisions').delete().in('id', removed)
  }
  if (upserts.length) {
    const { error } = await supabase.from('subdivisions').upsert(upserts.map(sRow))
    if (error) throw error
  }
  // replace child rows for changed subdivisions
  const allChanged = [...changedChildren, ...removed]
  for (const subId of allChanged) {
    await supabase.from('subdivision_memberships').delete().eq('subdivision_id', subId)
    await supabase.from('subdivision_leadership').delete().eq('subdivision_id', subId)
  }
  const memberRows: object[] = []
  const leaderRows: object[] = []
  // Child rows are deleted and re-inserted wholesale, so ids only need to be
  // unique within the batch — but a bare personnel+startedOn key collides when
  // someone holds two titles or re-joins on the same day (Postgres rejects the
  // upsert with "cannot affect row a second time"). Include the full record
  // shape and suffix duplicates.
  const seenMemberIds = new Set<string>()
  const seenLeaderIds = new Set<string>()
  const uniqId = (seen: Set<string>, base: string) => {
    let id = base
    while (seen.has(id)) id += '~'
    seen.add(id)
    return id
  }
  for (const s of after) {
    if (!allChanged.includes(s.id)) continue
    for (const m of s.members) memberRows.push({ id: uniqId(seenMemberIds, `${s.id}:${m.personnelId}:${m.startedOn}:${m.endedOn ?? 'open'}`), ...mRow(s.id, m) })
    for (const l of s.leadership) leaderRows.push({ id: uniqId(seenLeaderIds, `${s.id}:${l.personnelId}:${l.title}:${l.startedOn}:${l.endedOn ?? 'open'}`), ...lRow(s.id, l) })
  }
  if (memberRows.length) {
    const { error } = await supabase.from('subdivision_memberships').upsert(memberRows)
    if (error) throw error
  }
  if (leaderRows.length) {
    const { error } = await supabase.from('subdivision_leadership').upsert(leaderRows)
    if (error) throw error
  }
}

async function syncParChildren(before: PersonnelActionRequest[], after: PersonnelActionRequest[]) {
  const bMap = new Map(before.map((p) => [p.id, p]))
  const changed: string[] = []
  for (const p of after) {
    const b = bMap.get(p.id)
    if (!b || JSON.stringify({ ...b, approvals: [], attachments: [] }) !== JSON.stringify({ ...p, approvals: [], attachments: [] })
      || JSON.stringify(b.approvals) !== JSON.stringify(p.approvals)
      || JSON.stringify(b.attachments) !== JSON.stringify(p.attachments)) {
      changed.push(p.id)
    }
  }
  const removed = before.filter((p) => !after.find((a) => a.id === p.id)).map((p) => p.id)
  for (const id of [...changed, ...removed]) {
    await supabase.from('par_approvals').delete().eq('par_id', id)
    await supabase.from('par_attachments').delete().eq('par_id', id)
  }
  const apRows: object[] = []
  const atRows: object[] = []
  for (const p of after) {
    if (!changed.includes(p.id)) continue
    p.approvals.forEach((a, i) => apRows.push({ id: `${p.id}-ap-${i}`, ...apRow(p.id, a) }))
    p.attachments.forEach((a, i) => atRows.push({ id: `${p.id}-at-${i}`, ...atRow(p.id, a) }))
  }
  if (apRows.length) {
    const { error } = await supabase.from('par_approvals').upsert(apRows)
    if (error) throw error
  }
  if (atRows.length) {
    const { error } = await supabase.from('par_attachments').upsert(atRows)
    if (error) throw error
  }
}

// personnel_private is keyed by personnel_id and only carries the sensitive
// fields · diff it independently of the personnel table.
async function syncPersonnelPrivate(before: Personnel[], after: Personnel[]) {
  const bMap = new Map(before.map((p) => [p.id, JSON.stringify({
    discord: p.discord, discordId: p.discordId, notes: p.notes, sourceNotes: p.sourceNotes,
  })]))
  const upserts: object[] = []
  const afterIds = new Set(after.map((p) => p.id))
  const removed: string[] = []
  for (const p of before) {
    if (!afterIds.has(p.id)) removed.push(p.id)
  }
  for (const p of after) {
    const sig = JSON.stringify({
      discord: p.discord, discordId: p.discordId, notes: p.notes, sourceNotes: p.sourceNotes,
    })
    if (!bMap.has(p.id) || bMap.get(p.id) !== sig) upserts.push(privRow(p))
  }
  if (removed.length) {
    await supabase.from('personnel_private').delete().in('personnel_id', removed)
  }
  if (upserts.length) {
    const { error } = await supabase.from('personnel_private').upsert(upserts)
    if (error) throw error
  }
}

// ─── public API ──────────────────────────────────────────────────────────────

export const supabaseStore = {
  async load(): Promise<Database | null> {
    if (isDevelopmentMode) return null
    const db = emptyDatabase()

    const [
      personnel, privateRows, subdivisions, memberships, leadership, career, discipline,
      documents, training, cadets, pars, approvals, attachments, vacant, audit, settings,
    ] = await Promise.all([
      supabase.from('personnel').select('*'),
      supabase.from('personnel_private').select('*'),
      supabase.from('subdivisions').select('*'),
      supabase.from('subdivision_memberships').select('*'),
      supabase.from('subdivision_leadership').select('*'),
      supabase.from('career_events').select('*'),
      supabase.from('disciplinary_records').select('*'),
      supabase.from('personnel_documents').select('*'),
      supabase.from('training_records').select('*'),
      supabase.from('cadet_records').select('*'),
      supabase.from('personnel_action_requests').select('*'),
      supabase.from('par_approvals').select('*'),
      supabase.from('par_attachments').select('*'),
      supabase.from('vacant_positions').select('*'),
      supabase.from('audit_logs').select('*').order('at', { ascending: false }).limit(2000),
      supabase.from('system_settings').select('*'),
    ])

    const privMap = new Map<string, any>()
    for (const r of privateRows.data || []) privMap.set(r.personnel_id, r)
    for (const r of personnel.data || []) {
      const p = pFrom(r)
      const priv = privMap.get(p.id)
      if (priv) {
        p.discord = priv.discord_username || ''
        p.discordId = priv.discord_user_id || ''
        p.notes = priv.notes || ''
        p.sourceNotes = priv.source_notes || ''
      }
      db.personnel.push(p)
    }
    for (const r of subdivisions.data || []) db.subdivisions.push(sFrom(r))
    for (const r of memberships.data || []) {
      const s = db.subdivisions.find((x) => x.id === r.subdivision_id)
      if (s) s.members.push({ personnelId: r.personnel_id, role: r.role || 'Member', startedOn: r.started_on, endedOn: r.ended_on, notes: r.notes || '' })
    }
    for (const r of leadership.data || []) {
      const s = db.subdivisions.find((x) => x.id === r.subdivision_id)
      if (s) s.leadership.push({ personnelId: r.personnel_id, title: r.title, startedOn: r.started_on, endedOn: r.ended_on })
    }
    for (const r of career.data || []) db.careerEvents.push(ceFrom(r))
    for (const r of discipline.data || []) db.disciplinaryRecords.push(dFrom(r))
    for (const r of documents.data || []) db.documents.push(docFrom(r))
    for (const r of training.data || []) db.trainingRecords.push(trFrom(r))
    for (const r of cadets.data || []) db.cadetRecords.push(crFrom(r))
    for (const r of pars.data || []) db.pars.push(parFrom(r))
    for (const r of approvals.data || []) {
      const p = db.pars.find((x) => x.id === r.par_id)
      if (p) p.approvals.push({ id: r.id, by: r.actor, action: r.action, note: r.note || '', at: r.at, level: r.level || 1 })
    }
    for (const r of attachments.data || []) {
      const p = db.pars.find((x) => x.id === r.par_id)
      if (p) p.attachments.push({ name: r.name, size: r.size || '·', uploadedAt: r.uploaded_at, kind: r.kind || 'document' })
    }
    for (const r of vacant.data || []) db.vacantPositions.push(vacFrom(r))
    for (const r of audit.data || []) db.audit.push(audFrom(r))

    const settingsRow = (settings.data || [])[0]
    if (settingsRow?.value) {
      db.settings = { ...db.settings, ...settingsRow.value }
      db.seq = { ...(settingsRow.value.seq || db.seq) }
    } else {
      const seed = buildSeedDatabase()
      db.seq = seed.seq
    }
    return db
  },

  async persist(after: Database, before: Database) {
    if (isDevelopmentMode) return

    // Writes run concurrently, but FK order is preserved in two tiers:
    // tier 1 is tables nothing else references; tier 2 waits for `personnel`
    // (and chains par children after their parent PARs) so child rows never
    // upsert ahead of the rows they point at.
    const personnelWrite = diffWrite('personnel', before.personnel, after.personnel, pRow)

    const independent = [
      // audit is best-effort · a denied write must not fail the whole persist
      diffWrite('audit_logs', before.audit.slice(0, 2000), after.audit.slice(0, 2000), audRow)
        .catch((e) => console.error('audit_logs sync failed (RLS?)', e)),
      supabase
        .from('system_settings')
        .upsert({ key: 'app', value: { ...after.settings, seq: after.seq } })
        .then(({ error }) => {
          if (error) throw error
        }),
    ]

    const personnelChildren = personnelWrite.then(() =>
      Promise.all([
        // personnel_private.personnel_id is an FK into personnel. Private rows
        // are RLS-gated per record, so a denied write must not fail the whole
        // persist — log and continue.
        syncPersonnelPrivate(before.personnel, after.personnel)
          .catch((e) => console.error('personnel_private sync failed (RLS?)', e)),
        syncSubdivisions(before.subdivisions, after.subdivisions),
        diffWrite('career_events', before.careerEvents, after.careerEvents, ceRow),
        diffWrite('disciplinary_records', before.disciplinaryRecords, after.disciplinaryRecords, dRow),
        diffWrite('personnel_documents', before.documents, after.documents, docRow),
        diffWrite('training_records', before.trainingRecords, after.trainingRecords, trRow),
        diffWrite('cadet_records', before.cadetRecords, after.cadetRecords, crRow),
        diffWrite('personnel_action_requests', before.pars, after.pars, parRow)
          .then(() => syncParChildren(before.pars, after.pars)),
        diffWrite('vacant_positions', before.vacantPositions, after.vacantPositions, vacRow),
      ])
    )

    await Promise.all([...independent, personnelChildren])
  },
}
