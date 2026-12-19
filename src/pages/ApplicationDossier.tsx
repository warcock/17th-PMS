import { useEffect, useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useModuleTable } from '../lib/moduleDb'
import { usePermissions } from '../lib/permissions'
import { useAuth } from '../contexts/AuthContext'
import { useDatabase } from '../lib/store'
import {
  ApplicationRow,
  ApplicantRestrictionRow, APPLICATION_STATUS_LABELS, ApplicationStatus,
  restrictionEligibleOn, restrictionStatus, RESTRICTION_DAYS,
  TraineeQueueRow, applicantDisplayName, orderedApplicationResponses,
  applicationResponseFlag, APPLICATION_QUESTION_NUMBERS,
  ApplicantProfileRow,
} from '../types/recruitment'
import { Modal, Field, EmptyState, StatusChip, DefRow } from '../components/ui'
import { formatDate, personnelPath } from '../lib/seed'
import { useToast } from '../lib/toast'
import FuseButton from '../components/FuseButton'
import SpringCheck from '../components/SpringCheck'
import { addCareerEvent } from '../lib/actions'
import { notifyApplicantDiscord } from '../lib/discord'
import {
  ArrowLeft, UserCheck, GraduationCap, Ban, CheckCircle2, Clock,
} from 'lucide-react'

const OPEN_STATUSES: ApplicationStatus[] = ['pending_review', 'accepted', 'interviewee']

export default function ApplicationDossier() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { db, mutate } = useDatabase()
  const { can } = usePermissions()
  const { userProfile, personnelId } = useAuth()

  const apps = useModuleTable<ApplicationRow>('applications')
  const restrictions = useModuleTable<ApplicantRestrictionRow>('applicant_restrictions')
  const traineeQueue = useModuleTable<TraineeQueueRow>('trainee_queue')
  const applicantProfiles = useModuleTable<ApplicantProfileRow>('applicant_profiles')

  const [decisionModal, setDecisionModal] = useState<'accept_app' | 'deny_app' | 'pass' | 'fail' | null>(null)
  const [decisionBusy, setDecisionBusy] = useState(false)
  const flash = useToast()

  const app = apps.rows.find((a) => a.id === id)
  const appRestriction = restrictions.rows.find((r) => r.application_id === id || (app?.discord_id && r.discord_id === app.discord_id))

  const canReview = can('applications.review')
  const canManage = can('applications.manage')
  const canEdit = canReview || canManage
  const isOpen = app ? OPEN_STATUSES.includes(app.status) : false
  const cadet = app?.cadet_id ? db?.personnel.find((x) => x.id === app.cadet_id) : null

  // signature for applicant-facing messages · reviewing officer's rank, name
  // and callsign (badge) — falls back to display name when unlinked
  const reviewer = personnelId ? db?.personnel.find((p) => p.id === personnelId) : null
  const signature = [reviewer?.rank, userProfile?.display_name || 'Staff', reviewer?.callsign ? `#${reviewer.callsign}` : '']
    .filter(Boolean).join(', ')

  const saveStatus = async (status: ApplicationStatus) => {
    if (!app) return
    await apps.update(app.id, { status, updated_at: new Date().toISOString() })
    flash(`Status updated to ${APPLICATION_STATUS_LABELS[status]}.`)
    notifyApplicant(`Your SASP application status was updated — ${APPLICATION_STATUS_LABELS[status]}. — ${signature}`)
  }

  // fire-and-forget Discord DM to the applicant · failures are silent here,
  // the in-app applicant_message still shows on their dashboard
  const notifyApplicant = (message: string) => {
    if (!app) return
    void notifyApplicantDiscord(app.id, message).catch((e) => {
      console.warn('Applicant Discord DM failed:', e?.message || e)
    })
  }

  const stampDecision = (status: ApplicationStatus, decision: string, name: string, now: string) => ({
    status,
    final_decision: decision,
    decided_by: name,
    decided_at: now,
    updated_at: now,
  })

  // stage 1 · application review — accept keeps them in the pipeline pending
  // interview; deny is final for this application but carries NO blacklist
  const acceptApplication = async (note: string, message: string) => {
    if (!app) return
    const name = userProfile?.display_name || 'Staff'
    const now = new Date().toISOString()
    await apps.update(app.id, {
      ...stampDecision('accepted', note || 'Accepted · pending interview', name, now),
      ...(message ? { applicant_message: message } : {}),
    })
    setDecisionModal(null)
    flash(`${applicantDisplayName(app)} accepted · pending interview.`)
    notifyApplicant(message || `Your application has been accepted — the recruitment team will contact you about your interview. — ${signature}`)
  }

  const denyApplication = async (reason: string, message: string) => {
    if (!app) return
    const name = userProfile?.display_name || 'Staff'
    const now = new Date().toISOString()
    await apps.update(app.id, {
      ...stampDecision('denied', reason, name, now),
      ...(message ? { applicant_message: message } : {}),
    })
    setDecisionModal(null)
    flash('Application denied · applicant may reapply at any time.')
    notifyApplicant(message || `Your application has been reviewed and was not selected at this time. — ${signature}`)
  }

  // stage 3 · interview outcome — pass converts to trainee; fail blacklists
  // the applicant from reapplying for RESTRICTION_DAYS days
  const passInterview = async (notes: string) => {
    if (!app || !db) return
    const name = userProfile?.display_name || 'Staff'
    const today = new Date().toISOString().slice(0, 10)
    const now = new Date().toISOString()
    const traineeId = `trn-${Date.now().toString(36)}`
    // pipeline: passed interviewee becomes a TRAINEE (queue) first ·
    // they convert to cadet once the trainee list marks training completed
    // trainee_queue.personnel_id and applications.cadet_id are FKs into
    // personnel · the mutate() persist must land before those writes.
    await mutate((d) => {
      d.personnel.push({
        id: traineeId, kind: 'trainee', callsign: '', fullName: applicantDisplayName(app),
        rank: 'Trainee', position: 'Trainee', joinDate: today, status: 'Active',
        discord: app.discord_username ? `@${app.discord_username}` : '',
        discordId: app.discord_id || '',
        supervisorId: null,
        notes: `Passed interview for application ${app.id.slice(0, 8)} · awaiting field training.`,
        sourceNotes: 'Recruitment conversion',
        createdAt: now, updatedAt: now,
      })
      addCareerEvent(d, traineeId, 'other', today, 'Passed interview · trainee',
        `Passed interview for application ${app.id.slice(0, 8)} · queued for field training.`,
        name, { authority: name })
    }, { actor: name, action: 'application.pass_interview', entity: 'applications', entityId: app.id, summary: `Passed ${applicantDisplayName(app)} interview → trainee list` })
    const passMsg = `Congratulations — you have passed your SASP interview and are now a Probationary Trainee. Your in-city training details will follow. — ${signature}`
    // queue row and application stamp are independent — write them together
    await Promise.all([
      traineeQueue.insert({
        personnel_id: traineeId, status: 'waiting', added_at: now,
        timezone: app.timezone || '', availability: '',
        notes: `Application ${app.id.slice(0, 8)}`,
        assigned_fto_id: null, started_at: null, completed_at: null,
        created_by: null, created_at: now, updated_at: now,
      } as any),
      apps.update(app.id, {
        ...stampDecision('trainee', notes.trim() || 'Passed interview · moved to trainee list', name, now),
        cadet_id: traineeId,
        applicant_message: passMsg,
      }),
    ])
    setDecisionModal(null)
    flash(`${applicantDisplayName(app)} passed · added to the trainee list.`)
    notifyApplicant(passMsg)
    navigate(`/personnel/${traineeId}`)
  }

  const failInterview = async (reason: string) => {
    if (!app) return
    const name = userProfile?.display_name || 'Staff'
    const now = new Date()
    const deniedOn = now.toISOString().slice(0, 10)
    const iso = now.toISOString()
    const eligibleOn = restrictionEligibleOn(deniedOn)
    const failMsg = `Thank you for interviewing with SASP. Unfortunately you were not selected to move forward at this time. You may submit a new application on or after ${formatDate(eligibleOn)}. — ${signature}`
    // 1. mark application blacklisted + 2. create the 14-day reapplication
    // restriction (the blacklist) — independent writes, run together
    await Promise.all([
      apps.update(app.id, {
        ...stampDecision('blacklisted', reason, name, iso),
        applicant_message: failMsg,
      }),
      restrictions.insert({
        application_id: app.id,
        applicant_name: applicantDisplayName(app),
        discord_id: app.discord_id,
        denied_on: deniedOn,
        reason,
        issued_by: name,
        eligible_on: eligibleOn,
        active: true,
        notes: '',
        created_at: iso,
      }),
    ])
    setDecisionModal(null)
    flash(`Interview failed · ${RESTRICTION_DAYS}-day reapplication blacklist recorded.`)
    notifyApplicant(failMsg)
  }

  if (apps.loading) return <div className="text-[13px] text-muted py-16 text-center">Loading application…</div>
  if (!app) {
    return <EmptyState title="Application not found" sub="This application does not exist." action={<Link to="/applications" className="btn-primary">Back to applications</Link>} />
  }

  const responses = orderedApplicationResponses(app.responses)

  const applicantProfile = applicantProfiles.rows.find((p) =>
    (app.discord_id && p.discord_user_id === app.discord_id) || p.id === app.applicant_profile_id
  )
  const applicantApps = apps.rows
    .filter((a) => (app.discord_id && a.discord_id === app.discord_id) || (applicantProfile && a.applicant_profile_id === applicantProfile.id))
    .sort((a, b) => (b.applied_at || '').localeCompare(a.applied_at || ''))
  const applicantRestrictions = restrictions.rows
    .filter((r) => (app.discord_id && r.discord_id === app.discord_id) || (applicantProfile && r.applicant_profile_id === applicantProfile.id))
    .sort((a, b) => (b.denied_on || '').localeCompare(a.denied_on || ''))
  const today = new Date().toISOString().slice(0, 10)
  const hasOpenApplication = applicantApps.some((a) => !['denied', 'withdrawn', 'blacklisted'].includes(a.status))
  const activeRestriction = applicantRestrictions.find((r) => r.active && (r.permanent || r.eligible_on > today))
  const eligibilityLabel = hasOpenApplication
    ? 'Open application on file'
    : activeRestriction?.permanent
      ? 'Permanent Restriction'
      : activeRestriction
        ? `Restricted until ${formatDate(activeRestriction.eligible_on)}`
        : 'Eligible to reapply'
  const linkedPersonnel = applicantProfile?.personnel_id
    ? db?.personnel.find((p) => p.id === applicantProfile.personnel_id)
    : null

  return (
    <div className="max-w-4xl">
      <Link to="/applications" className="btn-ghost btn-sm mb-5 inline-flex"><ArrowLeft size={14} /> Applications</Link>

      {/* dossier header */}
      <div className="card p-6 mb-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="eyebrow mb-1">Applicant dossier</div>
            <h1 className="font-display text-[28px] font-semibold tracking-tight">{applicantDisplayName(app)}</h1>
            <div className="flex items-center gap-3 mt-2 text-[13px] text-muted flex-wrap">
              {app.discord_username && <span className="font-mono">@{app.discord_username}</span>}
              {app.discord_id && <span className="font-mono text-[11px]">ID {app.discord_id}</span>}
              {app.region && <span>· {app.region}</span>}
              {app.timezone && <span>· {app.timezone}</span>}
              {app.age != null && <span>· Age {app.age}</span>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusChip status={APPLICATION_STATUS_LABELS[app.status]} />
            <span className="text-[11px] text-muted">Applied {formatDate(app.applied_at?.slice(0, 10))}</span>
          </div>
        </div>

        {/* workflow bar */}
        {canEdit && isOpen && (
          <div className="mt-5 pt-4 border-t border-lineSoft flex flex-wrap items-center gap-3">
            <div className="ml-auto flex gap-2 flex-wrap">
              {app.status === 'pending_review' && (
                <>
                  <button className="btn-primary btn-sm" onClick={() => setDecisionModal('accept_app')}><CheckCircle2 size={13} /> Accept application</button>
                  <button className="btn-ghost btn-sm text-brick" onClick={() => setDecisionModal('deny_app')}><Ban size={13} /> Deny application</button>
                </>
              )}
              {app.status === 'accepted' && (
                <button className="btn-primary btn-sm" onClick={() => void saveStatus('interviewee').catch((e) => flash(e?.message || 'Status update failed.'))}><UserCheck size={13} /> Begin interview</button>
              )}
              {app.status === 'interviewee' && (
                <>
                  <button className="btn-primary btn-sm" onClick={() => setDecisionModal('pass')}><GraduationCap size={13} /> Pass → Trainee</button>
                  <button className="btn-ghost btn-sm text-brick" onClick={() => setDecisionModal('fail')}><Ban size={13} /> Fail → Blacklist</button>
                </>
              )}
            </div>
          </div>
        )}
        {app.cadet_id && (
          <div className="mt-4 rounded-lg bg-sageSoft/60 border border-sage/20 px-4 py-3 text-[12.5px] text-sage flex items-center gap-2">
            <GraduationCap size={14} />
            Converted to trainee {cadet ? <Link to={personnelPath(cadet)} className="font-medium underline">{cadet.fullName}</Link> : app.cadet_id}
            {app.decided_by ? ` · decided by ${app.decided_by} ${app.decided_at ? formatDate(app.decided_at.slice(0, 10)) : ''}` : ''}
          </div>
        )}
        {app.status === 'blacklisted' && appRestriction && (
          <div className="mt-4 rounded-lg bg-amberSoft/60 border border-amber/20 px-4 py-3 text-[12.5px] text-amber flex items-center gap-2">
            <Clock size={14} />
            Interview failed {formatDate(appRestriction.denied_on)} · blacklisted from reapplying {restrictionStatus(appRestriction) === 'Active Restriction' ? `until ${formatDate(appRestriction.eligible_on)}` : '· restriction ' + restrictionStatus(appRestriction).toLowerCase()}.
          </div>
        )}
        {app.status === 'denied' && (
          <div className="mt-4 rounded-lg bg-ivory border border-lineSoft px-4 py-3 text-[12.5px] text-inkSoft flex items-center gap-2">
            <Ban size={14} className="text-brick" />
            Denied at application review{app.decided_by ? ` by ${app.decided_by}` : ''}{app.decided_at ? ` ${formatDate(app.decided_at.slice(0, 10))}` : ''} · applicant may reapply at any time.
          </div>
        )}
      </div>

      {/* Discord applicant verification + history */}
      <section className="card p-6 mb-5">
        <div className="flex items-start gap-4 flex-wrap">
          {app.avatar_url ? (
            <img src={app.avatar_url} alt="" className="w-16 h-16 rounded-full border border-lineSoft bg-ivory" />
          ) : (
            <div className="w-16 h-16 rounded-full bg-navyDeep text-cream flex items-center justify-center text-[18px] font-semibold">
              {(applicantProfile?.server_nickname || app.discord_username || app.applicant_name || 'A').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="eyebrow mb-1">Discord applicant</div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-[20px] font-semibold tracking-tight">
                {applicantProfile?.server_nickname || app.discord_nickname || app.discord_global_name || app.discord_username || 'Unlinked legacy applicant'}
              </h2>
              <StatusChip status={applicantProfile?.membership_status === 'member' ? 'Active' : applicantProfile?.membership_status === 'not_member' ? 'Suspended' : 'Pending Review'} />
            </div>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px] text-muted">
              {app.discord_username && <span>Username · <span className="font-mono">@{app.discord_username}</span></span>}
              {app.discord_global_name && <span>Display name · {app.discord_global_name}</span>}
              {(applicantProfile?.server_nickname || app.discord_nickname) && <span>Server nickname · {applicantProfile?.server_nickname || app.discord_nickname}</span>}
              {app.discord_id && <span>Discord ID · <span className="font-mono">{app.discord_id}</span></span>}
              {applicantProfile && <span>Membership · {applicantProfile.membership_status === 'member' ? `Verified ${applicantProfile.membership_verified_at ? formatDate(applicantProfile.membership_verified_at.slice(0, 10)) : '·'}` : applicantProfile.membership_status === 'not_member' ? 'Not a member' : 'Unknown'}</span>}
              {linkedPersonnel && <span>Personnel · <Link to={personnelPath(linkedPersonnel)} className="text-accent hover:underline">{linkedPersonnel.fullName}</Link></span>}
              {!app.discord_id && <span>This application predates Discord verification.</span>}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] uppercase tracking-micro text-muted">Reapplication eligibility</div>
            <div className="text-[13px] font-semibold mt-1">{eligibilityLabel}</div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-2">Application history</div>
            {applicantApps.length === 0 ? (
              <div className="text-[12.5px] text-muted">No linked applications found.</div>
            ) : (
              <div className="space-y-2">
                {applicantApps.map((a) => (
                  <div key={a.id} className="rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-muted">{a.reference || a.id.slice(0, 8)}</div>
                      <div className="text-[12.5px] text-inkSoft truncate">{a.applicant_name} · {formatDate(a.applied_at?.slice(0, 10))}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {a.final_decision && <span className="text-[11px] text-muted max-w-[180px] truncate">{a.final_decision}</span>}
                      <StatusChip status={APPLICATION_STATUS_LABELS[a.status]} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-micro text-muted mb-2">Restrictions</div>
            {applicantRestrictions.length === 0 ? (
              <div className="text-[12.5px] text-muted">No restrictions on file.</div>
            ) : (
              <div className="space-y-2">
                {applicantRestrictions.map((r) => (
                  <div key={r.id} className="rounded-md border border-lineSoft bg-ivory/50 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-[12.5px] font-semibold">{r.permanent ? 'Permanent restriction' : 'Reapplication restriction'}</div>
                      <StatusChip status={restrictionStatus(r)} />
                    </div>
                    <div className="text-[11.5px] text-muted mt-1">
                      Denied {formatDate(r.denied_on)} · {r.permanent ? 'No automatic eligibility date' : `Eligible ${formatDate(r.eligible_on)}`}{r.reason ? ` · ${r.reason}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* tabs */}
      <div className="space-y-5">
        <section className="card p-6">
          <div className="eyebrow mb-4">Application responses</div>
          {responses.length === 0 ? (
            <div className="text-[13px] text-muted">No responses recorded.</div>
          ) : (
            <div className="space-y-4">
              {responses.map(([q, a]) => {
                const flag = applicationResponseFlag(q, a)
                const qnum = APPLICATION_QUESTION_NUMBERS[q]
                return (
                  <div key={q} className={flag ? 'rounded-lg border border-brick/30 bg-brickSoft/50 px-3.5 py-2.5' : ''}>
                    <div className="text-[12px] font-medium text-muted mb-1 flex items-center gap-2 flex-wrap">
                      <span>{qnum ? `${qnum}. ` : ''}{q}</span>
                      {flag && <span className="chip bg-brickSoft text-brick border-brick/30">⚑ {flag}</span>}
                    </div>
                    <div className={`text-[13.5px] whitespace-pre-wrap break-words ${flag ? 'text-brick font-medium' : 'text-inkSoft'}`}>{a}</div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
        <section className="card p-6">
          <div className="eyebrow mb-4">Details</div>
          <DefRow label="Applied" value={formatDate(app.applied_at?.slice(0, 10))} />
          <DefRow label="Decision" value={app.final_decision || '·'} />
          {app.decided_by && <DefRow label="Decided by" value={`${app.decided_by} · ${app.decided_at ? formatDate(app.decided_at.slice(0, 10)) : ''}`} />}
        </section>
      </div>

      <DecisionModal
        kind={decisionModal}
        applicant={applicantDisplayName(app)}
        signature={signature}
        suggested={suggestDenialReasons(app)}
        onClose={() => { if (!decisionBusy) setDecisionModal(null) }}
        busy={decisionBusy}
        onConfirm={(detail, message) => {
          const action =
            decisionModal === 'accept_app' ? () => acceptApplication(detail, message)
            : decisionModal === 'deny_app' ? () => denyApplication(detail, message)
            : decisionModal === 'pass' ? () => passInterview(detail)
            : decisionModal === 'fail' ? () => failInterview(detail)
            : null
          if (!action) return
          setDecisionBusy(true)
          void action()
            .catch((e) => flash(e?.message || 'Action failed — please try again.'))
            .finally(() => setDecisionBusy(false))
        }}
      />


    </div>
  )
}


type DecisionKind = 'accept_app' | 'deny_app' | 'pass' | 'fail'

// Standard approval message sent to applicants who pass application review.
// Signed by the reviewing officer (rank, name, callsign).
const APPROVAL_MESSAGE = (signature: string) => `Your application has been approved to move forward with the interview process.

Upon successfully completing and passing your interview, you will enter the department as a Probationary Trainee, then progress to Cadet pending completion of your in-city training.

A channel named #interview-pending will appear for you. Please do not spam messages, use #role-request, or DM any Command Staff regarding your interview.

Do not go to MRPD or call us in-city asking for an interview. Interview times will be posted when they are available.

If you have a gang-affiliated soul/character, you are required to notify Lead Command before beginning training.

Please change your Discord nickname to match your in-city name before your interview.

— ${signature}`

// Deny checklist · question numbers match the public /apply form.
const DENY_REASONS: { id: string; label: string; short: string }[] = [
  { id: 'q2', label: 'Q2 — Underage (out-of-character age)', short: 'underage' },
  { id: 'q4', label: 'Q4 — Invalid region', short: 'invalid region' },
  { id: 'q5', label: 'Q5 — "Why join SASP" lacks sufficient reasoning', short: 'insufficient reasoning' },
  { id: 'q6', label: 'Q6 — Previous experience answer insufficient', short: 'insufficient experience detail' },
  { id: 'q8', label: 'Q8 — Cannot record gameplay sessions', short: 'unable to record gameplay' },
  { id: 'q9', label: 'Q9 — Cannot attend an in-city interview', short: 'unable to attend an in-city interview' },
  { id: 'q10', label: 'Q10 — Does not accept RP over Ruleplay / Win conditions', short: 'does not accept RP over Ruleplay' },
  { id: 'q11', label: 'Q11 — Does not acknowledge department rules', short: 'does not acknowledge department rules' },
  { id: 'q12', label: 'Q12 — Rules explanation incomplete', short: 'incomplete rules explanation' },
  { id: 'other', label: 'Other — did not meet department standards', short: '' },
]

const YESNO_FAIL_IDS = new Set(['q8', 'q9', 'q10', 'q11'])

// response keys used for auto-suggestions (match the /apply form labels)
const K_AGE = 'What is your (Out of Character) Age?'
const K_REGION = 'What region are you in? (North America / Europe / Asia etc…)'
const K_WHY = 'Why do you want to join SASP?'
const K_LE = 'Do you have any previous police roleplay experience? If so, please elaborate.'
const K_REC = 'Are you capable of recording your gameplay sessions? This is required for all officers.'
const K_INT = 'You might be required to do an in City interview, do you accept that?'
const K_RP = 'Do you accept RP over Ruleplay and Win conditions?'
const K_ACK = 'Do you understand that any Violation of Department rules will end your contract with us/Banned from the server?'
const K_RULES = 'Please explain what OOC, VDM, RDM, Meta-gaming, Power-gaming rules are?'

const no = (v: string | undefined) => (v || '').trim().toLowerCase() === 'no'

/** Pre-tick deny reasons that match problems detected in the responses. */
function suggestDenialReasons(app: ApplicationRow): string[] {
  const r = app.responses || {}
  const out = new Set<string>()
  const age = parseInt(r[K_AGE] || '', 10)
  if (!isNaN(age) && age < 18) out.add('q2')
  if (r[K_REGION] && applicationResponseFlag(K_REGION, r[K_REGION])) out.add('q4')
  const whyWords = (r[K_WHY] || '').trim().split(/\s+/).filter(Boolean).length
  if (whyWords < 60) out.add('q5')
  const le = (r[K_LE] || '').trim().toLowerCase()
  if (!le || le === 'no' || le === 'none' || le === 'n/a') out.add('q6')
  if (no(r[K_REC])) out.add('q8')
  if (no(r[K_INT])) out.add('q9')
  if (no(r[K_RP])) out.add('q10')
  if (no(r[K_ACK])) out.add('q11')
  if (r[K_RULES] && applicationResponseFlag(K_RULES, r[K_RULES])) out.add('q12')
  return [...out]
}

function buildDenialMessage(selected: string[], signature: string): string {
  const reasons = DENY_REASONS.filter((r) => selected.includes(r.id))
  const yesNo = reasons.some((r) => YESNO_FAIL_IDS.has(r.id))
  const q12 = selected.includes('q12')
  const picked = selected.filter((id) => id !== 'other')
  const hasOther = selected.includes('other')
  const reasonText = picked.length
    ? picked.map((id) => DENY_REASONS.find((r) => r.id === id)?.short || id).join('; ') + (hasOther ? '; did not meet department standards' : '')
    : 'it did not meet department standards'
  const guidance: string[] = []
  if (yesNo) {
    guidance.push('All officers must be capable of recording their own gameplay, be able to do an in-city interview, always accept RP over Ruleplay and Win conditions, and understand the department rules (OOC, VDM, RDM, meta-gaming, and power-gaming).')
  }
  if (q12) {
    guidance.push('Please review the server rules and explain VDM, RDM, meta-gaming, and power-gaming in your own words.')
  }
  return `Thank you for your interest in SASP.

Your application has been denied at this time because ${reasonText || 'it did not meet department standards'}.

${guidance.length ? guidance.join('\n\n') + '\n\n' : ''}You’re welcome to revise your application and reapply once these points have been addressed.

— ${signature}`
}

const DECISION_COPY: Record<DecisionKind, {
  title: (name: string) => string
  body: string
  fieldLabel: string
  fieldRequired: boolean
  confirmLabel: string
  fuse: boolean
}> = {
  accept_app: {
    title: (n) => `Accept ${n}?`,
    body: 'The application is accepted and the applicant is marked as pending interview. No trainee record is created yet — that happens only after a passed interview.',
    fieldLabel: 'Note (optional)',
    fieldRequired: false,
    confirmLabel: 'Accept application',
    fuse: false,
  },
  deny_app: {
    title: (n) => `Deny ${n}?`,
    body: 'Denial at the application stage is final for this application, but it does NOT blacklist the applicant — they may reapply at any time.',
    fieldLabel: '',
    fieldRequired: true,
    confirmLabel: 'Deny application',
    fuse: true,
  },
  pass: {
    title: (n) => `Pass ${n}?`,
    body: 'This marks the interview as passed, converts the applicant into a trainee record, and moves them to the trainee queue for field training.',
    fieldLabel: 'Interview notes (optional)',
    fieldRequired: false,
    confirmLabel: 'Pass & convert to trainee',
    fuse: false,
  },
  fail: {
    title: (n) => `Fail ${n}?`,
    body: `Failing the interview blacklists the applicant — they cannot submit a new application for ${RESTRICTION_DAYS} days.`,
    fieldLabel: 'Reason for failure *',
    fieldRequired: true,
    confirmLabel: 'Fail & blacklist',
    fuse: true,
  },
}

function DecisionModal({ kind, applicant, signature, suggested, onClose, onConfirm, busy = false }: {
  kind: DecisionKind | null; applicant: string; signature: string; suggested: string[]
  onClose: () => void; onConfirm: (detail: string, message: string) => void; busy?: boolean
}) {
  const [detail, setDetail] = useState('')
  const [reasons, setReasons] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)

  const approvalMsg = useMemo(() => APPROVAL_MESSAGE(signature || 'Command Staff'), [signature])

  // reset state and seed the Discord message whenever a different decision
  // target is opened · deny pre-ticks reasons auto-detected from the answers
  useEffect(() => {
    setDetail('')
    setReasons(kind === 'deny_app' ? suggested : [])
    setCopied(false)
    setMessage(kind === 'accept_app' ? approvalMsg : '')
  }, [kind, approvalMsg, suggested])

  // auto-compose the denial message from the failed-question checklist
  useEffect(() => {
    if (kind === 'deny_app') setMessage(buildDenialMessage(reasons, signature || 'Command Staff'))
  }, [reasons, kind, signature])

  if (!kind) return null
  const copy = DECISION_COPY[kind]
  const denyReady = kind !== 'deny_app' || reasons.length > 0
  const ready = denyReady && (!copy.fieldRequired || detail.trim().length > 0 || kind === 'deny_app')

  const toggleReason = (id: string) =>
    setReasons((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]))

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard unavailable */ }
  }

  const reasonSummary = reasons
    .map((id) => DENY_REASONS.find((r) => r.id === id)?.label || id)
    .join(' · ')

  return (
    <Modal open={!!kind} onClose={onClose} title={copy.title(applicant)}>
      <div className="space-y-4">
        <p className="text-[13.5px] text-inkSoft leading-relaxed">{copy.body}</p>

        {kind === 'deny_app' && (
          <div>
            <div className="text-[12px] font-medium text-ink mb-2">Failed questions — select all that apply</div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {DENY_REASONS.map((r) => {
                const on = reasons.includes(r.id)
                return (
                  <div
                    key={r.id}
                    className="rounded-lg border border-lineSoft/70 bg-ivory/40 px-3.5 py-1 flex items-start gap-2"
                  >
                    <SpringCheck
                      className="flex-1"
                      label={r.label}
                      checked={on}
                      onChange={() => toggleReason(r.id)}
                      color="rgb(var(--c-inkSoft))"
                      fillColor="rgb(var(--c-brick))"
                      checkColor="rgb(var(--c-surface))"
                      boxSize={20}
                      boxRadius={6}
                      fontSize={13}
                      doneOpacity={0.55}
                    />
                    {suggested.includes(r.id) && (
                      <span className="chip bg-amberSoft text-amber mt-2 shrink-0">suggested</span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {kind !== 'deny_app' && copy.fieldLabel && (
          <Field label={copy.fieldLabel}>
            <textarea className="input min-h-[80px]" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Recorded on the application…" />
          </Field>
        )}

        {(kind === 'accept_app' || kind === 'deny_app') && (
          <Field label={kind === 'accept_app' ? 'Message to applicant — saved to their dashboard (copy to also send via Discord)' : 'Message to applicant — saved to their dashboard (copy to also send via Discord)'}>
            <textarea className="input min-h-[190px] font-mono text-[12px] leading-relaxed" value={message} onChange={(e) => setMessage(e.target.value)} />
            <div className="flex justify-end mt-1.5">
              <button type="button" className="btn-ghost btn-sm" onClick={() => void copyMessage()}>
                {copied ? 'Copied ✓' : 'Copy message'}
              </button>
            </div>
          </Field>
        )}

        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} disabled={busy}>{busy ? 'Working…' : 'Cancel'}</button>
          {copy.fuse ? (
            <FuseButton
              size="sm"
              radius={8}
              label={copy.confirmLabel}
              doneLabel={kind === 'fail' ? 'Blacklisted' : 'Denied'}
              undoLabel="Undo"
              icon={<Ban size={13} />}
              color="rgb(var(--c-brick))"
              background="rgb(var(--c-brickSoft))"
              fuseColor="rgb(var(--c-brick))"
              fuse="bottom"
              fuseThickness={2}
              undoWindow={2500}
              commitOn="fuseEnd"
              disabled={busy || !ready}
              onCommit={() => onConfirm(kind === 'deny_app' ? reasonSummary : detail.trim(), message.trim())}
            />
          ) : (
            <button
              className="btn-primary"
              disabled={busy || !ready}
              onClick={() => onConfirm(kind === 'deny_app' ? reasonSummary : detail.trim(), message.trim())}
            >
              {busy ? 'Working…' : copy.confirmLabel}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
