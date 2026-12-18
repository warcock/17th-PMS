import initialData from '../../data/initial_import.json'
import {
  Database,
  Personnel,
  Subdivision,
  CareerEvent,
  DisciplinaryRecord,
  PersonnelDocument,
  TrainingRecord,
  PersonnelActionRequest,
  emptyDatabase,
} from '../types'

// ─── date helpers ────────────────────────────────────────────────────────────

/** Accepts "M/D/YYYY", "YYYY-MM-DD", or arbitrary display strings; returns ISO or null. */
export function toISODate(input: string | null | undefined): string | null {
  if (!input) return null
  const s = input.trim()
  if (!s) return null
  // already ISO
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s)
  if (us) {
    const [, m, d, y] = us
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const parsed = new Date(s)
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return null
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '·'
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

export function nowISO(): string {
  return new Date().toISOString()
}

// ─── seed ────────────────────────────────────────────────────────────────────

interface RawPersonnel {
  id: string
  type: string
  callsign: string
  name: string
  rank: string
  position?: string
  joinDate?: string
  trainingDate?: string
  serviceDays?: string
  trainingDays?: string
  lastPromotionDate?: string
  daysSincePromotion?: string
  discord?: string
  department?: string
  activity?: string
  subdivisions?: string[]
  notes?: string
  disciplinary?: Array<{
    recordId: string
    violation: string
    severity: string
    action: string
    date: string
    status: string
    notes: string
  }>
  trainingRecords?: Array<{ category: string; result: string; date: string; notes: string }>
  timeline?: Array<{ title: string; date: string; description: string }>
  createdFrom: string
}

function mapStatus(raw: string | undefined, kind: 'officer' | 'cadet'): Personnel['status'] {
  const v = (raw || '').toLowerCase()
  if (kind === 'cadet') return 'Active'
  if (v === 'loa') return 'LOA'
  if (v === 'inactive' || v === 'former') return 'Inactive'
  if (v === 'suspended') return 'Suspended'
  if (v === 'active') return 'Active'
  return 'Unknown'
}

export function buildSeedDatabase(): Database {
  const db = emptyDatabase()
  const raw = initialData as unknown as {
    officers: RawPersonnel[]
    cadets: RawPersonnel[]
    subdivisions: string[]
    vacantPositions: Array<{ callsign: string; rank: string; status: string; subdivision?: string }>
    vacantCadets: Array<{ callsign: string; rank: string; status: string }>
  }

  const allRaw: RawPersonnel[] = [...(raw.officers || []), ...(raw.cadets || [])]
  const memberOf = new Map<string, string[]>()

  for (const p of allRaw) {
    memberOf.set(p.id, p.subdivisions || [])
  }

  for (const p of allRaw) {
    const kind: Personnel['kind'] = p.type === 'cadet' ? 'cadet' : 'officer'
    const personnel: Personnel = {
      id: p.id,
      kind,
      callsign: p.callsign || '',
      fullName: p.name || '',
      rank: p.rank || (kind === 'cadet' ? 'Cadet' : ''),
      position: p.position || (kind === 'cadet' ? p.department || '' : ''),
      joinDate: toISODate(p.joinDate || p.trainingDate),
      status: mapStatus(p.activity, kind),
      discord: p.discord || '',
      discordId: '',
      supervisorId: null,
      notes: p.notes || '',
      sourceNotes: p.createdFrom || '',
      createdAt: nowISO(),
      updatedAt: nowISO(),
    }
    db.personnel.push(personnel)

    // subdivision memberships (members only · leadership is never inferred)
    for (const subName of memberOf.get(p.id) || []) {
      let sub = db.subdivisions.find((s) => s.name === subName)
      if (!sub) {
        sub = {
          id: `sub-${subName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: subName,
          description: '',
          minRank: '',
          status: 'Active',
          establishedOn: null,
          notes: '',
          members: [],
          leadership: [],
        }
        db.subdivisions.push(sub)
      }
      if (!sub.members.some((m) => m.personnelId === p.id)) {
        sub.members.push({
          personnelId: p.id,
          role: 'Member',
          startedOn: personnel.joinDate || todayISO(),
          endedOn: null,
          notes: '',
        })
      }
    }

    // career events from source timeline (verbatim, type=other unless obvious)
    for (const ev of p.timeline || []) {
      const t = (ev.title || '').toLowerCase()
      const type: CareerEvent['type'] =
        t.includes('promot') ? 'promotion'
        : t.includes('transfer') ? 'transfer'
        : t.includes('leave') || t.includes('loa') ? 'leave'
        : t.includes('resign') ? 'resignation'
        : t.includes('terminat') ? 'termination'
        : t.includes('appoint') ? 'subdivision_appointment'
        : 'other'
      db.careerEvents.push({
        id: `evt-${p.id}-${db.careerEvents.length}`,
        personnelId: p.id,
        type,
        date: toISODate(ev.date) || todayISO(),
        title: ev.title || 'Event',
        description: ev.description || '',
        createdBy: null,
        createdAt: nowISO(),
      })
    }
    // initial appointment event
    if (personnel.joinDate) {
      db.careerEvents.push({
        id: `evt-${p.id}-appt`,
        personnelId: p.id,
        type: kind === 'cadet' ? 'appointment' : 'appointment',
        date: personnel.joinDate,
        title: kind === 'cadet' ? 'Cadet appointment' : 'Commissioned / appointed',
        description: `Initial ${kind === 'cadet' ? 'cadet' : 'personnel'} record created from ${p.createdFrom || 'roster'}.`,
        createdBy: null,
        createdAt: nowISO(),
      })
    }

    // disciplinary records from source
    for (const d of p.disciplinary || []) {
      db.disciplinaryRecords.push({
        id: `disc-${p.id}-${d.recordId || db.disciplinaryRecords.length}`,
        personnelId: p.id,
        recordNumber: d.recordId || `DR-${db.disciplinaryRecords.length + 1}`,
        actionType: d.action || d.violation || 'Other',
        severity: (['Minor', 'Moderate', 'Major', 'Critical'].includes(d.severity) ? d.severity : 'Moderate') as DisciplinaryRecord['severity'],
        description: d.violation || '',
        issuedBy: 'Roster import',
        issuedOn: toISODate(d.date) || todayISO(),
        status: (['Active', 'Appealed', 'Overturned', 'Expired', 'Resolved'].includes(d.status) ? d.status : 'Active') as DisciplinaryRecord['status'],
        notes: d.notes || '',
        appeal: null,
        createdAt: nowISO(),
      })
    }

    // cadet records
    if (kind === 'cadet') {
      db.cadetRecords.push({
        id: `cad-${p.id}`,
        personnelId: p.id,
        ftoId: null,
        startedOn: toISODate(p.trainingDate || p.joinDate),
        progress: null,
        graduationDate: null,
        graduated: false,
      })
      for (const tr of p.trainingRecords || []) {
        db.trainingRecords.push({
          id: `tr-${p.id}-${db.trainingRecords.length}`,
          cadetId: p.id,
          instructorId: null,
          date: toISODate(tr.date) || todayISO(),
          category: tr.category || 'General',
          result: tr.result || '',
          notes: tr.notes || '',
        })
      }
    }
  }

  // subdivisions catalog
  for (const name of raw.subdivisions || []) {
    if (!db.subdivisions.find((s) => s.name === name)) {
      db.subdivisions.push({
        id: `sub-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        description: '',
        minRank: '',
        status: 'Active',
        establishedOn: null,
        notes: '',
        members: [],
        leadership: [],
      })
    }
  }

  // vacant positions · kept strictly separate from personnel
  for (const v of raw.vacantPositions || []) {
    db.vacantPositions.push({
      id: `vac-${db.vacantPositions.length}`,
      callsign: v.callsign || '',
      rank: v.rank || '',
      subdivision: v.subdivision || '',
      status: v.status || 'Vacant',
      notes: '',
    })
  }
  for (const v of raw.vacantCadets || []) {
    db.vacantPositions.push({
      id: `vac-c-${db.vacantPositions.length}`,
      callsign: v.callsign || '',
      rank: v.rank || 'Cadet',
      subdivision: 'Cadet Program',
      status: v.status || 'Vacant',
      notes: 'Vacant cadet slot',
    })
  }

  // source documents: one record per imported personnel file
  for (const p of allRaw) {
    db.documents.push({
      id: `doc-${p.id}`,
      personnelId: p.id,
      name: `${p.createdFrom || 'Roster'} · ${p.name}`,
      kind: 'document',
      size: '·',
      notes: 'Imported source record',
      uploadedAt: nowISO(),
    })
  }

  db.seq.par = 0
  db.seq.doc = db.documents.length
  return db
}

// ─── lookups ─────────────────────────────────────────────────────────────────

export function personById(db: Database, id: string | null | undefined): Personnel | undefined {
  return db.personnel.find((p) => p.id === id)
}

const ID_PREFIX = /^(?:off|cad|trn)-/i

/** Strip the internal kind prefix from a personnel id ('off-101' → '101'). */
export function stripPersonnelPrefix(id: string): string {
  return id.replace(ID_PREFIX, '')
}

/**
 * Resolve a dossier reference · accepts the internal id ('off-101'), the bare
 * badge number ('101'), or the callsign. Callsign matches win over stripped
 * ids so friendly URLs keep working.
 */
export function personByRef(db: Database, ref: string | null | undefined): Personnel | undefined {
  if (!ref) return undefined
  const exact = personById(db, ref)
  if (exact) return exact
  const r = ref.trim()
  if (!r) return undefined
  return db.personnel.find((p) => p.callsign === r)
    ?? db.personnel.find((p) => stripPersonnelPrefix(p.id) === r)
}

/** Canonical dossier path · prefers the badge/callsign over internal ids. */
export function personnelPath(p: Personnel): string {
  const ref = (p.callsign || '').trim()
  return `/personnel/${encodeURIComponent(ref || p.id)}`
}

export function subdivisionsOf(db: Database, personnelId: string): Subdivision[] {
  return db.subdivisions.filter((s) => s.members.some((m) => m.personnelId === personnelId && !m.endedOn))
}

export function leadershipOf(db: Database, personnelId: string): Array<{ subdivision: Subdivision; title: string }> {
  const out: Array<{ subdivision: Subdivision; title: string }> = []
  for (const s of db.subdivisions) {
    for (const l of s.leadership) {
      if (l.personnelId === personnelId && !l.endedOn) out.push({ subdivision: s, title: l.title })
    }
  }
  return out
}

export function eventsFor(db: Database, personnelId: string): CareerEvent[] {
  return db.careerEvents
    .filter((e) => e.personnelId === personnelId)
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function disciplineFor(db: Database, personnelId: string): DisciplinaryRecord[] {
  return db.disciplinaryRecords
    .filter((d) => d.personnelId === personnelId)
    .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
}

export function parsFor(db: Database, personnelId: string): PersonnelActionRequest[] {
  return db.pars
    .filter((p) => p.subjectId === personnelId)
    .sort((a, b) => (b.submittedAt || b.createdAt).localeCompare(a.submittedAt || a.createdAt))
}

export function documentsFor(db: Database, personnelId: string): PersonnelDocument[] {
  return db.documents
    .filter((d) => d.personnelId === personnelId)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
}

export function trainingFor(db: Database, cadetId: string): TrainingRecord[] {
  return db.trainingRecords.filter((t) => t.cadetId === cadetId).sort((a, b) => b.date.localeCompare(a.date))
}

export function displayName(db: Database, personnelId: string | null | undefined): string {
  if (!personnelId) return '·'
  const p = personById(db, personnelId)
  return p ? `${p.fullName} (#${p.callsign})` : personnelId
}
