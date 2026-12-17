import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Descarga un archivo de impresión con su nombre original (solo admin, m22). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'fileId')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Falta el id del archivo' })

  const file = await printFileService.getForDownload(id)
  const info = await stat(file.path).catch(() => null)
  if (!info) throw createError({ statusCode: 404, statusMessage: 'El archivo ya no está en el servidor' })

  const ascii = file.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  setHeader(event, 'content-type', 'application/octet-stream')
  setHeader(event, 'content-length', info.size)
  setHeader(event, 'content-disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`)
  setHeader(event, 'cache-control', 'private, no-store')
  return sendStream(event, createReadStream(file.path))
})
