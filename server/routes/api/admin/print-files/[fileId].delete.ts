import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Borra un archivo de impresión (registro + archivo en disco, m22). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'fileId')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Falta el id del archivo' })
  return { success: true, data: await printFileService.remove(id) }
})
