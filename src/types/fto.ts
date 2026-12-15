// ─── Schema v2 FTO row types (snake_case = table shape) ──────────────────────

export interface FtoReportRow {
  id: string
  cadet_id: string
  fto_id: string | null
  report_date: string
  session_label: string
  areas_evaluated: string[]
  observations: string
  strengths: string
  improvements: string
  recommendations: string
  notes: string
  document_name: string
  created_by: string | null
  created_at: string
  updated_at: string
}

export const FTO_AREAS = [
  'Firearms', 'Driving', 'Communication', 'Report writing', 'Use of force',
  'First aid', 'Radio procedures', 'Self-defense', 'Legal knowledge',
  'Community interaction', 'Fitness', 'Other',
] as const

export interface FtoChecklistTemplateRow {
  id: string
  name: string
  description: string
  active: boolean
  created_at: string
}

export interface FtoChecklistTemplateItemRow {
  id: string
  template_id: string
  label: string
  sort: number
}

export interface FtoCadetChecklistRow {
  id: string
  cadet_id: string
  template_id: string | null
  assigned_fto_id: string | null
  status: 'in_progress' | 'completed' | 'failed'
  created_at: string
  updated_at: string
}

export interface FtoChecklistItemRow {
  id: string
  checklist_id: string
  label: string
  sort: number
  completed: boolean
  completed_on: string | null
  completed_by: string
  comments: string
  eval_notes: string
  score?: number | null
  report_id?: string | null
  covered?: boolean
}
