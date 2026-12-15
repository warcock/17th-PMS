import React from 'react'

/** Renders SOP content: blank-line paragraphs, '- ' runs become bullet lists. */
export default function SopBody({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/)
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => {
        const lines = block.split('\n').filter((l) => l.trim().length > 0)
        const allBullets = lines.length > 0 && lines.every((l) => l.trimStart().startsWith('- '))
        if (allBullets) {
          return (
            <ul key={i} className="list-disc pl-5 space-y-1">
              {lines.map((l, j) => <li key={j}>{l.trim().slice(2)}</li>)}
            </ul>
          )
        }
        // mixed block: bullet runs become lists, other lines stay paragraphs
        const out: React.ReactNode[] = []
        let bullets: string[] = []
        const flush = (key: string) => {
          if (bullets.length === 0) return
          out.push(
            <ul key={key} className="list-disc pl-5 space-y-1 my-1">
              {bullets.map((l, j) => <li key={j}>{l.trim().slice(2)}</li>)}
            </ul>
          )
          bullets = []
        }
        lines.forEach((l, j) => {
          if (l.trimStart().startsWith('- ')) bullets.push(l)
          else { flush(`b${j}`); out.push(<p key={`p${j}`} className="whitespace-pre-wrap">{l}</p>) }
        })
        flush('end')
        return <div key={i} className="space-y-1">{out}</div>
      })}
    </div>
  )
}
