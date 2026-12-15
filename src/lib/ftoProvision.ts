import { useEffect, useMemo, useRef } from 'react'
import type { ModuleTable } from './moduleDb'
import type {
  FtoChecklistTemplateRow, FtoChecklistTemplateItemRow,
  FtoCadetChecklistRow, FtoChecklistItemRow,
} from '../types/fto'

const DEFAULT_TEMPLATE_ID = 'f1000000-0000-4000-8000-000000000001'

/** Copy a template's items onto a cadet checklist. Returns items inserted. */
export async function insertTemplateItems(
  items: ModuleTable<FtoChecklistItemRow>,
  templateItems: FtoChecklistTemplateItemRow[],
  checklistId: string,
  templateId: string,
): Promise<number> {
  const tplItems = templateItems
    .filter((i) => i.template_id === templateId)
    .sort((a, b) => a.sort - b.sort)
  for (const [i, ti] of tplItems.entries()) {
    await items.insert({
      checklist_id: checklistId, label: ti.label, sort: ti.sort || i,
      completed: false, completed_on: null, completed_by: '', comments: '', eval_notes: '',
    } as any)
  }
  return tplItems.length
}

/**
 * Auto-provision FTO checklists: every cadet gets the default checklist
 * ("FTO Training Tasks" template, else earliest active) without manual setup.
 * Also repairs checklists that exist with 0 items. Call from any page that
 * should trigger provisioning (checklists page, reports page, etc.).
 * Requires `fto.checklists.manage` — the permission the RLS policies enforce.
 */
export function useAutoProvisionChecklists(opts: {
  canManage: boolean
  personnelId: string | null
  cadets: { id: string }[]
  templates: ModuleTable<FtoChecklistTemplateRow>
  templateItems: ModuleTable<FtoChecklistTemplateItemRow>
  checklists: ModuleTable<FtoCadetChecklistRow>
  items: ModuleTable<FtoChecklistItemRow>
}) {
  const { canManage, personnelId, cadets, templates, templateItems, checklists, items } = opts

  const defaultTemplate = useMemo(() => {
    const active = templates.rows.filter((t) => t.active)
    return (
      active.find((t) => t.id === DEFAULT_TEMPLATE_ID) ??
      active.sort((a, b) => a.created_at.localeCompare(b.created_at))[0] ??
      null
    )
  }, [templates.rows])

  const provisioning = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!canManage || templates.loading || templateItems.loading || checklists.loading || items.loading || !defaultTemplate) return
    for (const c of cadets) {
      if (provisioning.current.has(c.id)) continue
      const cl = checklists.rows.find((x) => x.cadet_id === c.id)
      const clItems = cl ? items.rows.filter((i) => i.checklist_id === cl.id) : []
      if (cl && clItems.length > 0) continue
      provisioning.current.add(c.id)
      ;(async () => {
        try {
          if (!cl) {
            const created = await checklists.insert({
              cadet_id: c.id, template_id: defaultTemplate.id,
              assigned_fto_id: personnelId, status: 'in_progress',
              created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            } as any)
            await insertTemplateItems(items, templateItems.rows, created.id, defaultTemplate.id)
          } else {
            const ownHasItems = cl.template_id && templateItems.rows.some((i) => i.template_id === cl.template_id)
            const tplId = ownHasItems ? cl.template_id! : defaultTemplate.id
            const n = await insertTemplateItems(items, templateItems.rows, cl.id, tplId)
            if (n > 0 && cl.template_id !== tplId) {
              await checklists.update(cl.id, { template_id: tplId } as any)
            }
          }
        } catch (e) {
          console.warn('Auto-checklist provisioning failed', e)
        } finally {
          provisioning.current.delete(c.id)
        }
      })()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, personnelId, templates.loading, templateItems.loading, checklists.loading, items.loading,
      checklists.rows, items.rows, cadets, defaultTemplate?.id])
}
