import { FtoChecklistItemRow } from '../types/fto'

// Final ride-along evaluation entries are scored separately, not checked off.
export const isFtoEvalItem = (i: FtoChecklistItemRow) => /^final ride/i.test(i.label.trim())

// Group task items into labeled sections, preserving template order.
// Shared by the checklist page and the report modal so both render identically.
export function groupFtoTasks(items: FtoChecklistItemRow[]) {
  const defs: [RegExp, string][] = [
    [/^mdt/i, 'MDT Usage'],
    [/shadow ride/i, 'Shadow Ride Alongs'],
    [/incident report/i, 'Incident Reports'],
    [/^use of force/i, 'Use of Force'],
    [/^10-80|^pit/i, '10-80 & PIT'],
    [/^10-70/i, '10-70 Foot Pursuits'],
    [/^10-11/i, '10-11 Traffic Stops'],
    [/robbery|heist|hostage/i, 'Robbery / Heist / Hostage'],
    [/lawyer|bail|warrant/i, 'Legal Procedures'],
    [/8 hours|4 days/i, 'Duty Requirements'],
    [/radio/i, 'Radio Discipline'],
    [/miranda/i, 'Miranda Rights'],
    [/personality|professionalism/i, 'Professionalism'],
  ]
  const map = new Map<string, { label: string; items: FtoChecklistItemRow[] }>()
  for (const item of items) {
    const def = defs.find(([re]) => re.test(item.label))
    const key = def ? def[1] : 'Other'
    const g = map.get(key) || { label: key, items: [] as FtoChecklistItemRow[] }
    g.items.push(item)
    map.set(key, g)
  }
  return [...map.values()]
}
