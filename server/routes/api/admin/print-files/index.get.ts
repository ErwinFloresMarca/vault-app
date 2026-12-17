import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Archivos de impresión de varios items: ?itemIds=a,b,c → { [itemId]: PrintFileDto[] } (m22). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const raw = getQuery(event).itemIds
  const ids = (Array.isArray(raw) ? raw.join(',') : String(raw ?? '')).split(',').map((s) => s.trim()).filter(Boolean)
  return { success: true, data: await printFileService.listByItems(ids) }
})
