import { useEffect, useMemo, useState } from 'react'
import { useModuleTable } from '../lib/moduleDb'
import { useAuth } from '../contexts/AuthContext'
import { useDatabase } from '../lib/store'
import { isDevelopmentMode } from '../lib/supabase'
import { FIELD_TEST, FIELD_QUESTIONS } from '../lib/practiceSeed'
import ResourceGuide from '../components/ResourceGuide'
import { PageHeader, EmptyState, StatusChip } from '../components/ui'
import { ClipboardList, ArrowLeft, ArrowRight, CheckCircle2, XCircle, BookOpen } from 'lucide-react'

interface PracticeTest {
  id: string
  title: string
  category: string
  description: string
  created_at: string
}

interface PracticeQuestion {
  id: string
  test_id: string
  position: number
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

interface PracticeAttempt {
  id: string
  test_id: string
  personnel_id: string | null
  user_id: string | null
  score: number
  total: number
  answers: Record<string, number>
  taken_at: string
}

type View = 'list' | 'quiz' | 'result'

export default function PracticeTests() {
  const tests = useModuleTable<PracticeTest>('practice_tests')
  const questions = useModuleTable<PracticeQuestion>('practice_questions')
  const attempts = useModuleTable<PracticeAttempt>('practice_attempts')
  const { user, personnelId } = useAuth()
  const { db } = useDatabase()

  const [view, setView] = useState<View>('list')
  const [tab, setTab] = useState<'tests' | 'guide'>('tests')
  const [activeTest, setActiveTest] = useState<PracticeTest | null>(null)
  const [idx, setIdx] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [result, setResult] = useState<{ score: number; total: number } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Demo mode: seed the field-operations test once so the module isn't empty.
  // Production rows come from supabase_v6_field_reference_test.sql.
  useEffect(() => {
    if (!isDevelopmentMode || tests.loading || questions.loading) return
    if (tests.rows.some((t) => t.id === FIELD_TEST.id)) return
    void (async () => {
      try {
        await tests.insert({ ...FIELD_TEST, created_at: new Date().toISOString() })
        for (const q of FIELD_QUESTIONS) {
          await questions.insert({
            id: crypto.randomUUID(),
            test_id: FIELD_TEST.id,
            position: q.position,
            question: q.question,
            options: q.options,
            correct_index: q.correct_index,
            explanation: q.explanation,
          })
        }
      } catch (e) {
        console.error('practice test seed failed', e)
      }
    })()
  }, [tests.loading, questions.loading]) // eslint-disable-line react-hooks/exhaustive-deps

  const testQuestions = useMemo(
    () => activeTest ? questions.rows.filter((q) => q.test_id === activeTest.id).sort((a, b) => a.position - b.position) : [],
    [questions.rows, activeTest]
  )

  const myAttempts = useMemo(
    () => attempts.rows.filter((a) => a.user_id === user?.id || (personnelId && a.personnel_id === personnelId)),
    [attempts.rows, user?.id, personnelId]
  )

  const statsFor = (testId: string) => {
    const mine = myAttempts.filter((a) => a.test_id === testId)
    const best = mine.length ? Math.max(...mine.map((a) => a.score)) : null
    const total = questions.rows.find((q) => q.test_id === testId)
      ? questions.rows.filter((q) => q.test_id === testId).length : null
    return { attempts: mine.length, best, total }
  }

  const personName = (pid: string | null) =>
    pid ? db?.personnel.find((x) => x.id === pid)?.fullName || pid : '—'

  const startTest = (t: PracticeTest) => {
    setActiveTest(t)
    setAnswers({})
    setIdx(0)
    setResult(null)
    setView('quiz')
  }

  const submit = async () => {
    if (!activeTest || submitting) return
    setSubmitting(true)
    const total = testQuestions.length
    const score = testQuestions.reduce((n, q) => n + (answers[q.id] === q.correct_index ? 1 : 0), 0)
    const row: Omit<PracticeAttempt, 'id'> = {
      test_id: activeTest.id,
      personnel_id: personnelId,
      user_id: user?.id ?? null,
      score, total,
      answers,
      taken_at: new Date().toISOString(),
    }
    try {
      await attempts.insert(row)
    } catch (e) {
      console.error('Failed to record attempt', e)
    }
    setResult({ score, total })
    setView('result')
    setSubmitting(false)
  }

  const backToList = () => { setView('list'); setActiveTest(null); setResult(null) }

  // ── Quiz view ──────────────────────────────────────────────────────────
  if (view === 'quiz' && activeTest) {
    const q = testQuestions[idx]
    const answered = answers[q?.id] !== undefined
    return (
      <div className="max-w-2xl mx-auto">
        <button className="btn-ghost btn-sm mb-4" onClick={backToList}><ArrowLeft size={13} /> All tests</button>
        <PageHeader eyebrow={activeTest.category} title={activeTest.title} sub={activeTest.description} />
        <div className="mb-5">
          <div className="flex justify-between text-[11px] text-muted mb-1.5">
            <span>Question {idx + 1} of {testQuestions.length}</span>
            <span>{Object.keys(answers).length} answered</span>
          </div>
          <div className="h-1.5 rounded-full bg-lineSoft overflow-hidden">
            <div className="h-full bg-sage transition-all" style={{ width: `${((idx + 1) / testQuestions.length) * 100}%` }} />
          </div>
        </div>
        {q && (
          <div className="card p-6">
            <div className="text-[11px] font-semibold uppercase tracking-micro text-sage mb-2">Question {idx + 1}</div>
            <h3 className="font-display text-[17px] font-semibold text-ink mb-5">{q.question}</h3>
            <div className="space-y-2">
              {q.options.map((opt, i) => {
                const selected = answers[q.id] === i
                return (
                  <button
                    key={i}
                    onClick={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                    className={`w-full text-left rounded-lg border px-4 py-3 text-[13.5px] transition-colors ${
                      selected ? 'border-sage bg-sage/10 text-ink font-medium' : 'border-lineSoft text-inkSoft hover:border-sage/50 hover:bg-ivory/50'
                    }`}
                  >
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full border border-current text-[10px] mr-2.5 align-middle">{String.fromCharCode(65 + i)}</span>
                    {opt}
                  </button>
                )
              })}
            </div>
            <div className="flex justify-between mt-6">
              <button className="btn-ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ArrowLeft size={13} /> Back</button>
              {idx < testQuestions.length - 1 ? (
                <button className="btn-primary" disabled={!answered} onClick={() => setIdx(idx + 1)}>Next <ArrowRight size={13} /></button>
              ) : (
                <button className="btn-primary" disabled={!answered || submitting} onClick={() => void submit()}>
                  {submitting ? 'Submitting…' : 'Submit test'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  // ── Result view ────────────────────────────────────────────────────────
  if (view === 'result' && activeTest && result) {
    const pct = Math.round((result.score / result.total) * 100)
    return (
      <div className="max-w-2xl mx-auto">
        <PageHeader eyebrow={activeTest.category} title={activeTest.title} sub="Attempt review" />
        <div className="card p-6 mb-6 text-center">
          <div className="font-display text-[40px] font-semibold text-ink">{result.score}<span className="text-muted text-[22px]">/{result.total}</span></div>
          <div className="text-[13px] text-muted mt-1">{pct}% — {pct >= 80 ? 'Passing' : pct >= 60 ? 'Needs review' : 'Review the SOP and retry'}</div>
          <div className="flex justify-center gap-2 mt-5">
            <button className="btn-primary" onClick={() => startTest(activeTest)}>Retake</button>
            <button className="btn-ghost" onClick={backToList}>Back to tests</button>
          </div>
        </div>
        <div className="space-y-3">
          {testQuestions.map((q, i) => {
            const chosen = answers[q.id]
            const correct = chosen === q.correct_index
            return (
              <div key={q.id} className={`card p-5 border-l-4 ${correct ? 'border-l-sage' : 'border-l-brick'}`}>
                <div className="flex items-start gap-3">
                  {correct ? <CheckCircle2 size={17} className="text-sage mt-0.5 shrink-0" /> : <XCircle size={17} className="text-brick mt-0.5 shrink-0" />}
                  <div className="flex-1">
                    <div className="text-[13.5px] font-semibold text-ink">{i + 1}. {q.question}</div>
                    <div className="mt-2 space-y-1">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className={`text-[12.5px] px-2.5 py-1 rounded ${oi === q.correct_index ? 'bg-sage/10 text-sage font-medium' : oi === chosen ? 'bg-brick/10 text-brick' : 'text-muted'}`}>
                          {String.fromCharCode(65 + oi)}. {opt}{oi === q.correct_index ? ' ✓' : oi === chosen ? ' ✗' : ''}
                        </div>
                      ))}
                    </div>
                    {q.explanation && <div className="text-[12px] text-muted mt-2">{q.explanation}</div>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // ── List view ──────────────────────────────────────────────────────────
  return (
    <div>
      <PageHeader
        eyebrow="Training"
        title="Cadet Practice Tests"
        sub="SOP examinations · multiple choice with instant scoring and answer review."
      />

      {/* tests / resource guide tabs */}
      <div className="flex gap-1 mb-6 border-b border-lineSoft">
        {([
          { key: 'tests', label: 'Tests', icon: ClipboardList },
          { key: 'guide', label: 'Resource Guide', icon: BookOpen },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
              tab === t.key ? 'border-sage text-ink' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'guide' ? (
        <ResourceGuide />
      ) : tests.loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="card h-24 animate-pulse" />)}</div>
      ) : tests.rows.length === 0 ? (
        <EmptyState title="No practice tests" sub="Tests will appear here once they have been published." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tests.rows.map((t) => {
            const qs = questions.rows.filter((q) => q.test_id === t.id)
            const st = statsFor(t.id)
            return (
              <div key={t.id} className="card p-5 flex flex-col">
                <div className="flex items-center gap-2 mb-2">
                  <ClipboardList size={15} className="text-sage" />
                  <span className="text-[10.5px] font-semibold uppercase tracking-micro text-muted">{t.category}</span>
                </div>
                <h3 className="font-display text-[16px] font-semibold text-ink">{t.title}</h3>
                <p className="text-[12.5px] text-muted mt-1 flex-1">{t.description}</p>
                <div className="flex items-center gap-3 mt-4 text-[11.5px] text-muted">
                  <span>{qs.length || st.total || 0} questions</span>
                  <span>·</span>
                  <span>{st.attempts} attempt{st.attempts === 1 ? '' : 's'}</span>
                  {st.best !== null && <StatusChip status={`Best ${st.best}/${st.total ?? '?'}`} />}
                </div>
                <button className="btn-primary btn-sm mt-4 self-start" onClick={() => startTest(t)}>Start test</button>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'tests' && myAttempts.length > 0 && (
        <div className="mt-10">
          <h2 className="font-display text-[17px] font-semibold text-ink mb-3">Your attempt history</h2>
          <div className="card overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-lineSoft text-left">
                  <th className="eyebrow font-normal px-5 py-3">Test</th>
                  <th className="eyebrow font-normal px-4 py-3">Cadet</th>
                  <th className="eyebrow font-normal px-4 py-3">Score</th>
                  <th className="eyebrow font-normal px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lineSoft/60">
                {[...myAttempts].sort((a, b) => b.taken_at.localeCompare(a.taken_at)).map((a) => (
                  <tr key={a.id} className="hover:bg-ivory/30">
                    <td className="px-5 py-3 text-[13px] font-medium text-ink">{tests.rows.find((t) => t.id === a.test_id)?.title || 'Test'}</td>
                    <td className="px-4 py-3 text-[12.5px] text-inkSoft">{personName(a.personnel_id)}</td>
                    <td className="px-4 py-3"><StatusChip status={`${a.score}/${a.total}`} /></td>
                    <td className="px-4 py-3 text-[12px] text-muted">{new Date(a.taken_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
