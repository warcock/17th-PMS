import {
  Database,
  Personnel,
  PersonnelActionRequest,
  ParType,
  ParStatus,
  Subdivision,
  CareerEventType,
  PersonnelStatus,
  PersonnelDocument,
  DisciplinaryRecord,
  VacantPosition,
  isSubdivisionLeaderTitle,
} from '../types'
import { nowISO, todayISO, personById, eventsFor } from './seed'
import { callsignFor } from './callsignDirectory'

let counter = 0
function uid(prefix: string) {
  counter++
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

// ─── Personnel ───────────────────────────────────────────────────────────────

export function createPersonnel(db: Database, p: Partial<Personnel>): Personnel {
  const rec: Personnel = {
    id: uid(p.kind === 'cadet' ? 'cad' : 'off'),
    kind: p.kind || 'officer',
    callsign: p.callsign || '',
    fullName: p.fullName || '',
    rank: p.rank || '',
    position: p.position || '',
    joinDate: p.joinDate || null,
    status: p.status || 'Active',
    discord: p.discord || '',
    discordId: p.discordId || '',
    supervisorId: p.supervisorId || null,
    notes: p.notes || '',
    sourceNotes: 'Manual entry',
    createdAt: nowISO(),
    updatedAt: nowISO(),
  }
  db.personnel.push(rec)
  if (rec.kind === 'cadet') {
    db.cadetRecords.push({
      id: uid('cr'),
      personnelId: rec.id,
      ftoId: null,
      startedOn: rec.joinDate,
      progress: null,
      graduationDate: null,
      graduated: false,
    })
  }
  db.careerEvents.push({
    id: uid('evt'),
    personnelId: rec.id,
    type: 'appointment',
    date: rec.joinDate || todayISO(),
    title: rec.kind === 'cadet' ? 'Cadet appointment' : 'Personnel appointment',
    description: `Record created for ${rec.fullName}.`,
    createdBy: null,
    createdAt: nowISO(),
  })
  return rec
}

export function updatePersonnel(db: Database, id: string, patch: Partial<Personnel>) {
  const p = personById(db, id)
  if (!p) return
  const before = { ...p }
  Object.assign(p, patch, { updatedAt: nowISO() })
  // record notable changes as career/audit handled by caller
  void before
}

// ─── Career events ───────────────────────────────────────────────────────────

export function addCareerEvent(
  db: Database, personnelId: string, type: CareerEventType, date: string,
  title: string, description: string, createdBy: string | null = null,
  extra?: { previousDetail?: string; newDetail?: string; authority?: string; parId?: string | null }
) {
  db.careerEvents.push({
    id: uid('evt'),
    personnelId,
    type,
    date,
    title,
    description,
    previousDetail: extra?.previousDetail || '',
    newDetail: extra?.newDetail || '',
    authority: extra?.authority || '',
    parId: extra?.parId || null,
    createdBy,
    createdAt: nowISO(),
  })
}

// ─── Subdivisions ────────────────────────────────────────────────────────────

export function createSubdivision(db: Database, name: string, description = ''): Subdivision {
  const s: Subdivision = {
    id: uid('sub'),
    name,
    description,
    minRank: '',
    status: 'Active',
    establishedOn: todayISO(),
    notes: '',
    members: [],
    leadership: [],
  }
  db.subdivisions.push(s)
  if (!db.settings.subdivisions.includes(name)) db.settings.subdivisions.push(name)
  return s
}

export function updateSubdivision(db: Database, id: string, patch: Partial<Subdivision>) {
  const s = db.subdivisions.find((x) => x.id === id)
  if (s) Object.assign(s, patch)
}

export function addMember(db: Database, subId: string, personnelId: string, role = 'Member') {
  const s = db.subdivisions.find((x) => x.id === subId)
  if (!s) return
  if (s.members.some((m) => m.personnelId === personnelId && !m.endedOn)) return
  s.members.push({ personnelId, role, startedOn: todayISO(), endedOn: null, notes: '' })
  addCareerEvent(db, personnelId, 'subdivision_appointment', todayISO(), `Joined ${s.name}`, `Appointed to ${s.name} as ${role}.`)
}

export function removeMember(db: Database, subId: string, personnelId: string) {
  const s = db.subdivisions.find((x) => x.id === subId)
  if (!s) return
  const m = s.members.find((x) => x.personnelId === personnelId && !x.endedOn)
  if (m) {
    m.endedOn = todayISO()
    addCareerEvent(db, personnelId, 'other', todayISO(), `Left ${s.name}`, `Removed from ${s.name}.`)
  }
}

export function appointLeader(db: Database, subId: string, personnelId: string, title: string, authority?: string | null) {
  const s = db.subdivisions.find((x) => x.id === subId)
  if (!s) return
  // end any current holder of same title
  for (const l of s.leadership) {
    if (l.title === title && !l.endedOn) l.endedOn = todayISO()
  }
  s.leadership.push({ personnelId, title, startedOn: todayISO(), endedOn: null })
  addCareerEvent(db, personnelId, 'leadership_appointment', todayISO(), `${title} · ${s.name}`, `Appointed ${title} of ${s.name}.`, authority || null, { authority: authority || '', newDetail: `${title} · ${s.name}` })
}

export function removeLeader(db: Database, subId: string, personnelId: string, title: string, authority?: string | null) {
  const s = db.subdivisions.find((x) => x.id === subId)
  if (!s) return
  const l = s.leadership.find((x) => x.personnelId === personnelId && x.title === title && !x.endedOn)
  if (l) {
    l.endedOn = todayISO()
    addCareerEvent(db, personnelId, 'other', todayISO(), `Ended ${title} · ${s.name}`, `Leadership appointment as ${title} of ${s.name} ended.`, authority || null, { authority: authority || '', previousDetail: `${title} · ${s.name}` })
  }
}

// Subdivision leadership is limited to Supervisor/Lead. Any active appointment
// under another title is ended and the officer returns to the member roster.
// Idempotent · safe to run on every load; returns true when it changed anything.
export function normalizeSubdivisionLeadership(db: Database): boolean {
  let changed = false
  for (const s of db.subdivisions) {
    for (const l of s.leadership) {
      if (l.endedOn || isSubdivisionLeaderTitle(l.title)) continue
      changed = true
      l.endedOn = todayISO()
      addCareerEvent(db, l.personnelId, 'other', todayISO(), `Returned to ${s.name} roster`, `Subdivision position "${l.title}" is not a valid leadership role; returned to the member roster.`, null, { previousDetail: `${l.title} · ${s.name}` })
      if (!s.members.some((m) => m.personnelId === l.personnelId && !m.endedOn)) {
        s.members.push({ personnelId: l.personnelId, role: 'Member', startedOn: l.startedOn || todayISO(), endedOn: null, notes: '' })
        addCareerEvent(db, l.personnelId, 'subdivision_joined', todayISO(), `Joined ${s.name}`, `Returned to ${s.name} as Member.`)
      }
    }
  }
  return changed
}

// ─── Disciplinary ────────────────────────────────────────────────────────────

export function addDisciplinaryRecord(db: Database, d: Partial<DisciplinaryRecord>): DisciplinaryRecord {
  const rec: DisciplinaryRecord = {
    id: uid('disc'),
    personnelId: d.personnelId || '',
    recordNumber: d.recordNumber || `DR-${db.disciplinaryRecords.length + 1}`,
    actionType: d.actionType || 'Other',
    severity: d.severity || 'Moderate',
    description: d.description || '',
    issuedBy: d.issuedBy || 'Staff',
    issuedOn: d.issuedOn || todayISO(),
    status: d.status || 'Active',
    notes: d.notes || '',
    classification: d.classification || '',
    incidentDate: d.incidentDate || undefined,
    approvedBy: d.approvedBy || '',
    expiresOn: d.expiresOn || undefined,
    appeal: d.appeal || null,
    createdAt: nowISO(),
  }
  db.disciplinaryRecords.push(rec)
  return rec
}

// ─── Documents ───────────────────────────────────────────────────────────────

export function addDocument(db: Database, personnelId: string, name: string, kind: PersonnelDocument['kind'], size = '·', notes = '', filePath = ''): PersonnelDocument {
  const doc: PersonnelDocument = {
    id: uid('doc'),
    personnelId,
    name,
    kind,
    size,
    notes,
    uploadedAt: nowISO(),
    filePath,
  }
  db.documents.push(doc)
  return doc
}

export function removeDocument(db: Database, docId: string) {
  const i = db.documents.findIndex((d) => d.id === docId)
  if (i >= 0) db.documents.splice(i, 1)
}

// ─── Cadets ──────────────────────────────────────────────────────────────────

export function addTrainingRecord(db: Database, cadetId: string, category: string, result: string, date: string, notes = '', instructorId: string | null = null) {
  db.trainingRecords.push({
    id: uid('tr'),
    cadetId,
    instructorId,
    date,
    category,
    result,
    notes,
  })
}

export function updateCadetRecord(db: Database, personnelId: string, patch: Partial<import('../types').CadetRecord>) {
  const c = db.cadetRecords.find((x) => x.personnelId === personnelId)
  if (c) Object.assign(c, patch)
}

// ─── Callsign ranges by rank ────────────────────────────────────────────────
// Callsigns encode rank: cadets 601–615, troopers 521–540 / 501–520,
// senior troopers 401–415, corporals 307–312, sergeants 301–306,
// lieutenants 206–210, captains 201–205, commanders 104–106, exec 101–103.
const CALLSIGN_RANGES: Array<{ match: RegExp; lo: number; hi: number }> = [
  { match: /assistant chief/, lo: 102, hi: 102 },
  { match: /deputy chief/, lo: 103, hi: 103 },
  { match: /\bchief\b/, lo: 101, hi: 101 },
  { match: /commander/, lo: 104, hi: 106 },
  { match: /captain/, lo: 201, hi: 205 },
  { match: /lieutenant/, lo: 206, hi: 210 },
  { match: /sergeant/, lo: 301, hi: 306 },
  { match: /corporal/, lo: 307, hi: 312 },
  { match: /senior trooper/, lo: 401, hi: 415 },
  { match: /trooper ii/, lo: 501, hi: 520 },
  { match: /trooper|officer/, lo: 521, hi: 540 },
  { match: /cadet/, lo: 601, hi: 615 },
]

function callsignRangeFor(rank: string): { lo: number; hi: number } | null {
  const r = rank.toLowerCase()
  const hit = CALLSIGN_RANGES.find((x) => x.match.test(r))
  return hit ? { lo: hit.lo, hi: hit.hi } : null
}

/**
 * Assign the lowest unissued callsign in the rank's range.
 * Keeps the current callsign when it's already inside the target range;
 * does nothing when the range is full or the rank has no range.
 */
/** Callsign numbers currently held · resigned/terminated release theirs. */
export function issuedCallsigns(db: Database, excludePersonnelId?: string): Set<string> {
  const out = new Set<string>()
  for (const x of db.personnel) {
    if (x.id === excludePersonnelId) continue
    if (x.status === 'Resigned' || x.status === 'Terminated') continue
    if (x.callsign) out.add(x.callsign)
  }
  for (const v of db.vacantPositions) {
    if (v.callsign) out.add(v.callsign)
  }
  return out
}

export function assign_callsign_for_rank(db: Database, personnelId: string, newRank: string): void {
  const p = personById(db, personnelId)
  if (!p) return
  const range = callsignRangeFor(newRank)
  if (!range) return
  const cur = parseInt(p.callsign || '', 10)
  if (!isNaN(cur) && cur >= range.lo && cur <= range.hi) return
  // issued = callsigns still held by serving personnel + vacant slots.
  // resigned/terminated records release their number for reuse.
  const issued = new Set<number>()
  for (const x of db.personnel) {
    if (x.status === 'Resigned' || x.status === 'Terminated') continue
    const n = parseInt(x.callsign || '', 10)
    if (!isNaN(n)) issued.add(n)
  }
  for (const v of db.vacantPositions) {
    const n = parseInt(v.callsign || '', 10)
    if (!isNaN(n)) issued.add(n)
  }
  for (let n = range.lo; n <= range.hi; n++) {
    if (!issued.has(n)) {
      p.callsign = String(n)
      p.updatedAt = nowISO()
      return
    }
  }
}

/** Convert a cadet into a sworn officer, preserving all history. */
export function graduateCadet(db: Database, personnelId: string, rank = 'Officer'): Personnel | null {
  const p = personById(db, personnelId)
  if (!p || p.kind !== 'cadet') return null
  const cr = db.cadetRecords.find((c) => c.personnelId === personnelId)
  p.kind = 'officer'
  // auto-assign callsign/rank from the roster directory (SASP Roster +
  // SASP Cadets CSVs) · names not in either are ignored.
  // Only officer-roster entries apply post-graduation — a 6xx cadet
  // callsign is released so it can be re-issued to the next cadet.
  const dir = callsignFor(p.fullName)
  if (dir?.source === 'roster') {
    p.callsign = dir.callsign
    p.rank = dir.rank || rank
  } else {
    p.rank = rank
  }
  p.status = 'Active'
  // roster miss · fall back to the lowest unissued callsign in the new rank's range
  assign_callsign_for_rank(db, personnelId, p.rank)
  p.updatedAt = nowISO()
  if (cr) {
    cr.graduated = true
    cr.graduationDate = todayISO()
  }
  addCareerEvent(db, personnelId, 'other', todayISO(), 'Graduation', `Completed cadet training; commissioned as ${rank}.`)
  return p
}

// ─── PARs ────────────────────────────────────────────────────────────────────

export function nextParRef(db: Database): string {
  const year = new Date().getFullYear()
  if (db.seq.parYear !== year) {
    db.seq.parYear = year
    db.seq.par = 0
  }
  // never go below the highest existing ref · the persisted counter can drift
  const prefix = `PAR-${year}-`
  let maxRef = 0
  for (const p of db.pars) {
    if (p.ref?.startsWith(prefix)) {
      const n = parseInt(p.ref.slice(prefix.length), 10)
      if (!isNaN(n) && n > maxRef) maxRef = n
    }
  }
  db.seq.par = Math.max(db.seq.par, maxRef) + 1
  return `PAR-${year}-${String(db.seq.par).padStart(4, '0')}`
}

export function createPar(
  db: Database,
  input: {
    type: ParType
    subjectId: string
    requesterName: string
    fields: Record<string, string>
    reason: string
    comments: string
    attachments: PersonnelActionRequest['attachments']
    submit: boolean
  }
): PersonnelActionRequest {
  const now = nowISO()
  const par: PersonnelActionRequest = {
    id: uid('par'),
    ref: nextParRef(db),
    type: input.type,
    subjectId: input.subjectId,
    requesterId: null,
    requesterName: input.requesterName,
    status: input.submit ? 'submitted' : 'draft',
    fields: input.fields,
    reason: input.reason,
    comments: input.comments,
    submittedAt: input.submit ? now : null,
    decidedAt: null,
    decidedBy: null,
    decisionNote: '',
    approvals: input.submit
      ? [{ id: uid('ap'), by: input.requesterName, action: 'submitted', note: '', at: now, level: 1 }]
      : [],
    attachments: input.attachments,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  db.pars.push(par)
  return par
}

export function removePar(db: Database, parId: string) {
  const i = db.pars.findIndex((p) => p.id === parId)
  if (i >= 0) db.pars.splice(i, 1)
}

export function parTransition(
  db: Database,
  parId: string,
  action: 'review_started' | 'info_requested' | 'approved' | 'rejected' | 'withdrawn',
  actor: string,
  note = ''
): PersonnelActionRequest | null {
  const par = db.pars.find((p) => p.id === parId)
  if (!par) return null
  const now = nowISO()
  const statusMap: Record<typeof action, ParStatus> = {
    review_started: 'under_review',
    info_requested: 'info_requested',
    approved: 'approved',
    rejected: 'rejected',
    withdrawn: 'withdrawn',
  }
  par.status = statusMap[action]
  par.updatedAt = now
  if (action === 'approved' || action === 'rejected') {
    par.decidedAt = now
    par.decidedBy = actor
    par.decisionNote = note
  }
  par.approvals.push({ id: uid('ap'), by: actor, action, note, at: now, level: par.approvals.length + 1 })
  return par
}

/**
 * Complete an approved PAR · applies the personnel change and records career events.
 * Returns a human-readable summary of what changed.
 */
export function completePar(db: Database, parId: string, actor: string): { ok: boolean; message: string } {
  const par = db.pars.find((p) => p.id === parId)
  if (!par) return { ok: false, message: 'PAR not found' }
  if (par.status !== 'approved') return { ok: false, message: 'Only approved PARs can be completed' }
  const p = personById(db, par.subjectId)
  if (!p) return { ok: false, message: 'Subject personnel not found' }
  const now = todayISO()
  const f = par.fields
  let summary = ''

  const setStatus = (s: PersonnelStatus) => {
    p.status = s
    p.updatedAt = nowISO()
  }

  switch (par.type) {
    case 'loa': {
      setStatus('LOA')
      const start = f.startDate || now
      const end = f.returnDate || ''
      addCareerEvent(db, p.id, 'leave', start, 'Leave of absence', par.reason || f.reason || 'Approved LOA.', actor)
      if (end) addCareerEvent(db, p.id, 'return', end, 'Scheduled return from leave', 'Expected return per approved LOA.', actor)
      summary = `Placed ${p.fullName} on LOA${end ? ` until ${end}` : ''}.`
      break
    }
    case 'transfer': {
      const dest = f.destination || ''
      // inter-department transfer · end all SASP subdivision memberships and
      // leadership, then mark the member as transferred out
      for (const s of db.subdivisions) {
        for (const m of s.members) {
          if (m.personnelId === p.id && !m.endedOn) {
            m.endedOn = f.effectiveDate || now
          }
        }
        for (const l of s.leadership) {
          if (l.personnelId === p.id && !l.endedOn) l.endedOn = f.effectiveDate || now
        }
      }
      setStatus('Transferred')
      addCareerEvent(db, p.id, 'transfer', f.effectiveDate || now, `Transferred to ${dest || 'external agency'}`, par.reason, actor)
      summary = `Transferred ${p.fullName} to ${dest || 'external agency'} · SASP memberships ended.`
      break
    }
    case 'resignation': {
      setStatus('Resigned')
      for (const s of db.subdivisions) {
        for (const m of s.members) {
          if (m.personnelId === p.id && !m.endedOn) m.endedOn = f.effectiveDate || now
        }
        for (const l of s.leadership) {
          if (l.personnelId === p.id && !l.endedOn) l.endedOn = f.effectiveDate || now
        }
      }
      addCareerEvent(db, p.id, 'resignation', f.effectiveDate || now, 'Resignation', par.reason, actor,
        { authority: f.authority || '', parId: par.id })
      summary = `Archived ${p.fullName} (resignation) · record preserved.`
      break
    }
    case 'promotion': {
      const newRank = f.recommendedRank || f.newRank || ''
      if (newRank) {
        addCareerEvent(db, p.id, 'promotion', now, `Promoted to ${newRank}`, par.reason, actor)
        p.rank = newRank
        p.updatedAt = nowISO()
        assign_callsign_for_rank(db, p.id, newRank)
      }
      summary = newRank ? `Promoted ${p.fullName} to ${newRank}.` : `Promotion PAR for ${p.fullName} completed (rank unchanged · no target rank provided).`
      break
    }
    case 'demotion': {
      const newRank = f.proposedRank || f.newRank || ''
      if (newRank) {
        addCareerEvent(db, p.id, 'demotion', now, `Demoted to ${newRank}`, par.reason, actor)
        p.rank = newRank
        p.updatedAt = nowISO()
        assign_callsign_for_rank(db, p.id, newRank)
      }
      summary = newRank ? `Demoted ${p.fullName} to ${newRank}.` : `Demotion PAR for ${p.fullName} completed (rank unchanged).`
      break
    }
    case 'suspension': {
      setStatus('Suspended')
      const dur = f.duration ? ` · ${f.duration}` : ''
      addCareerEvent(db, p.id, 'suspension', f.startDate || f.effectiveDate || now,
        `Suspension${dur}`, par.reason, actor,
        { authority: f.authority || f.approver || '', parId: par.id })
      summary = `Suspended ${p.fullName}${dur}.`
      break
    }
    case 'reinstatement': {
      const newRank = f.newRank || f.proposedRank || ''
      const dest = f.destination || f.division || ''
      if (newRank) p.rank = newRank
      if (dest) {
        for (const s of db.subdivisions) {
          for (const m of s.members) if (m.personnelId === p.id && !m.endedOn) m.endedOn = now
        }
        const target = db.subdivisions.find((s) => s.name.toLowerCase() === dest.toLowerCase())
        if (target) addMember(db, target.id, p.id, f.newRole || 'Member')
      }
      setStatus('Active')
      p.updatedAt = nowISO()
      addCareerEvent(db, p.id, 'reinstatement', now,
        `Reinstated${newRank ? ` as ${newRank}` : ''}${dest ? ` · ${dest}` : ''}`,
        par.reason, actor, { authority: f.authority || f.approver || '', parId: par.id })
      summary = `Reinstated ${p.fullName} to active duty.`
      break
    }
    case 'termination': {
      setStatus('Terminated')
      for (const s of db.subdivisions) {
        for (const m of s.members) {
          if (m.personnelId === p.id && !m.endedOn) m.endedOn = now
        }
        for (const l of s.leadership) {
          if (l.personnelId === p.id && !l.endedOn) l.endedOn = now
        }
      }
      addCareerEvent(db, p.id, 'termination', now, 'Termination', par.reason, actor,
        { authority: f.authority || '', parId: par.id })
      summary = `Terminated ${p.fullName} · record moved to the resigned archive.`
      break
    }
    default: {
      addCareerEvent(db, p.id, 'other', now, `PAR ${par.ref} completed`, par.reason || 'Personnel action completed.', actor)
      summary = `Completed ${par.ref} for ${p.fullName}.`
    }
  }

  par.status = 'completed'
  par.completedAt = nowISO()
  par.updatedAt = nowISO()
  par.approvals.push({ id: uid('ap'), by: actor, action: 'completed', note: summary, at: nowISO(), level: par.approvals.length + 1 })
  return { ok: true, message: summary }
}

// ─── Vacant positions ────────────────────────────────────────────────────────

export function addVacantPosition(db: Database, v: Partial<VacantPosition>): VacantPosition {
  const rec: VacantPosition = {
    id: uid('vac'),
    callsign: v.callsign || '',
    rank: v.rank || '',
    subdivision: v.subdivision || '',
    status: v.status || 'Vacant',
    notes: v.notes || '',
  }
  db.vacantPositions.push(rec)
  return rec
}

// ─── helpers used by UI ──────────────────────────────────────────────────────

export function parCounts(db: Database) {
  const open = db.pars.filter((p) => ['submitted', 'under_review', 'info_requested', 'approved'].includes(p.status))
  return {
    total: db.pars.length,
    pending: db.pars.filter((p) => ['submitted', 'under_review', 'info_requested'].includes(p.status)).length,
    awaitingApproval: db.pars.filter((p) => p.status === 'approved').length,
    completed: db.pars.filter((p) => p.status === 'completed').length,
    open,
  }
}

export { eventsFor }
