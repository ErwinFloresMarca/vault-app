import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Lista los archivos de impresión de un item (m22). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Falta el id del item' })
  return { success: true, data: await printFileService.listByItem(id) }
})
