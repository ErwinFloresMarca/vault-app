import { readMultipartFormData } from 'h3'
import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Sube uno o más archivos de impresión (campo "file", repetible) a un item (m22). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Falta el id del item' })

  const form = await readMultipartFormData(event)
  const parts = (form ?? []).filter((p) => p.name === 'file' && p.filename && p.data)
  if (!parts.length) throw createError({ statusCode: 400, statusMessage: 'No se recibió ningún archivo' })

  const data = []
  for (const part of parts) {
    data.push(await printFileService.add(id, { filename: part.filename!, data: part.data }))
  }
  return { success: true, data }
})
