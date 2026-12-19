import { useMemo, useState } from 'react'
import { Scale, BookOpen, Radio, ShieldAlert, Gavel, Search, Car } from 'lucide-react'
import {
  CASE_LAW, SUSPICION_CODES, SPEED_LIMITS, TEN_CODES, MIRANDA_RIGHTS,
  USE_OF_FORCE_LEVELS, FIELD_ACRONYMS, CODE_ZERO,
} from '../lib/fieldReference'

// ─── Field resource guide · case law, codes & use-of-force reference ─────────

function Section({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sage">{icon}</span>
        <h2 className="font-display text-[16px] font-semibold text-ink">{title}</h2>
      </div>
      {sub && <p className="text-[12px] text-muted mb-3 ml-6">{sub}</p>}
      <div className="ml-6">{children}</div>
    </section>
  )
}

function CodeTable({ rows }: { rows: { code: string; term: string; meaning: string }[] }) {
  return (
    <div className="card overflow-hidden">
      <table className="w-full">
        <tbody className="divide-y divide-lineSoft/60">
          {rows.map((r) => (
            <tr key={r.code} className="hover:bg-ivory/40 transition-colors">
              <td className="px-4 py-2.5 w-24 font-mono text-[12px] font-semibold text-accent whitespace-nowrap">{r.code}</td>
              <td className="px-3 py-2.5 w-44 text-[13px] font-medium text-ink">{r.term}</td>
              <td className="px-4 py-2.5 text-[12.5px] text-inkSoft">{r.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function ResourceGuide() {
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const match = (...parts: string[]) => !query || parts.join(' ').toLowerCase().includes(query)

  const caseLaw = useMemo(() => CASE_LAW.filter((c) => match(c.name, c.year, c.topic, c.holding)), [query])
  const codes = useMemo(() => SUSPICION_CODES.filter((c) => match(c.code, c.term, c.meaning)), [query])
  const speeds = useMemo(() => SPEED_LIMITS.filter((c) => match(c.term, c.meaning)), [query])
  const ten = useMemo(() => TEN_CODES.filter((c) => match(c.code, c.term, c.meaning)), [query])
  const miranda = useMemo(() => MIRANDA_RIGHTS.filter((m) => match(m)), [query])
  const uof = useMemo(() => USE_OF_FORCE_LEVELS.filter((u) => match(String(u.level), u.name, u.meaning)), [query])
  const acronyms = useMemo(() => FIELD_ACRONYMS.filter((c) => match(c.code, c.term, c.meaning)), [query])
  const codeZero = useMemo(() => CODE_ZERO.filter((c) => match(c.code, c.term, c.meaning)), [query])

  const empty = !caseLaw.length && !codes.length && !speeds.length && !ten.length && !miranda.length && !uof.length && !acronyms.length && !codeZero.length

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search the guide…"
            className="w-full rounded-lg border border-lineSoft bg-surface pl-9 pr-3 py-2 text-[13px] text-ink placeholder:text-muted focus:outline-none focus:border-sage/60"
          />
        </div>
        {query && <button className="btn-ghost btn-sm" onClick={() => setQ('')}>Clear</button>}
      </div>

      {empty ? (
        <div className="card p-8 text-center text-[13px] text-muted">No guide entries match “{q}”.</div>
      ) : (
        <>
          <Section icon={<Scale size={15} />} title="Case Law" sub="Landmark decisions every officer should know — name, year, and holding.">
            <div className="card divide-y divide-lineSoft/60">
              {caseLaw.map((c) => (
                <div key={c.name} className="px-4 py-3">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-[13.5px] font-semibold text-ink">{c.name}</span>
                    <span className="text-[11px] font-mono text-muted">{c.year}</span>
                    <span className="chip bg-sand text-muted">{c.topic}</span>
                  </div>
                  <p className="text-[12.5px] text-inkSoft mt-1 leading-relaxed">{c.holding}</p>
                </div>
              ))}
            </div>
          </Section>

          <Section icon={<Gavel size={15} />} title="Penal Codes & Reasonable Suspicion" sub="The suspicion continuum — lowest to highest legal standard.">
            <CodeTable rows={[...codes, ...speeds]} />
          </Section>

          <Section icon={<Radio size={15} />} title="10-Codes" sub="Common radio signals.">
            <CodeTable rows={ten} />
          </Section>

          <Section icon={<ShieldAlert size={15} />} title="Miranda Rights" sub="Required warnings before custodial interrogation.">
            <div className="card px-4 py-3">
              <ol className="list-decimal pl-5 space-y-1.5 text-[13px] text-inkSoft">
                {miranda.map((m, i) => <li key={i}>{m}</li>)}
              </ol>
            </div>
          </Section>

          <Section icon={<BookOpen size={15} />} title="Levels of Use of Force" sub="The five-level continuum — escalate only as needed, de-escalate in reverse.">
            <div className="space-y-2">
              {uof.map((u) => (
                <div key={u.level} className="card px-4 py-3 flex items-start gap-4">
                  <div className="w-9 h-9 rounded-md bg-navyDeep text-white flex items-center justify-center font-display text-[15px] font-semibold shrink-0">{u.level}</div>
                  <div>
                    <div className="text-[13.5px] font-semibold text-ink">{u.name}</div>
                    <p className="text-[12.5px] text-inkSoft mt-0.5 leading-relaxed">{u.meaning}</p>
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section icon={<Car size={15} />} title="Field Acronyms & Signals" sub="VCB, UTL, TVI, PIT and the Code 0 response statuses.">
            <CodeTable rows={[...acronyms, ...codeZero]} />
          </Section>
        </>
      )}
    </div>
  )
}
