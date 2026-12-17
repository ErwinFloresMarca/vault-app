import { printFileService } from '~/server/services/printFileService'
import { requireAdmin } from '~/server/utils/auth'

/** Agrega un enlace de origen del modelo (MakerWorld, Printables…) a un item (m22). Body: { url, name? } */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Falta el id del item' })
  const body = await readBody<{ url?: string; name?: string }>(event)
  if (!body?.url) throw createError({ statusCode: 400, statusMessage: 'Falta el enlace' })
  return { success: true, data: await printFileService.addLink(id, { url: body.url, name: body.name }) }
})
