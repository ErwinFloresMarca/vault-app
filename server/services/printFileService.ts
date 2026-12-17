import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prisma } from '~/server/utils/db'
import {
  ALLOWED_PRINT_EXTENSIONS,
  MAX_PRINT_FILE_SIZE,
  PRINT_FILES_DIR,
  cleanOriginalName,
  printFileExtension,
} from '~/server/utils/printFiles'
import type { PrintFileDto } from '~/types'

type PrintFileRow = {
  id: string
  itemId: string
  originalName: string
  size: number | null
  url: string | null
  createdAt: Date
}

function toDto(f: PrintFileRow): PrintFileDto {
  const isLink = !!f.url
  return {
    id: f.id,
    itemId: f.itemId,
    kind: isLink ? 'link' : 'file',
    name: f.originalName,
    size: isLink ? null : f.size,
    createdAt: f.createdAt.toISOString(),
    href: isLink ? f.url! : `/api/admin/print-files/${f.id}/download`,
  }
}

const select = { id: true, itemId: true, originalName: true, size: true, url: true, createdAt: true } as const

/** Valida un enlace de origen: solo http(s), máx. 2000 caracteres. Devuelve la URL normalizada. */
function normalizeLink(raw: string): URL {
  const text = String(raw ?? '').trim()
  let url: URL | null = null
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
  } catch {
    url = null
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.href.length > 2000) {
    throw createError({ statusCode: 422, statusMessage: 'Enlace no válido (debe empezar con http:// o https://)' })
  }
  return url
}

/** Nombre visible de un enlace: sin caracteres de control, máx. 200 (las "/" se conservan). */
function cleanLinkName(name: string): string {
  const cleaned = [...name].filter((ch) => ch.charCodeAt(0) >= 32).join('').trim()
  return (cleaned || 'Enlace').slice(0, 200)
}

/** Nombre por defecto de un enlace: dominio + ruta, recortado. */
function defaultLinkName(url: URL): string {
  const path = url.pathname.replace(/\/+$/, '')
  return `${url.hostname.replace(/^www\./, '')}${path}`.slice(0, 200)
}

/** Archivos de impresión de un item (m22). Solo para rutas de admin. */
export const printFileService = {
  async listByItem(itemId: string): Promise<PrintFileDto[]> {
    const files = await prisma.itemPrintFile.findMany({ where: { itemId }, orderBy: { createdAt: 'asc' }, select })
    return files.map(toDto)
  },

  /** Archivos de varios items, agrupados por itemId (detalle de un pedido). */
  async listByItems(itemIds: string[]): Promise<Record<string, PrintFileDto[]>> {
    const ids = [...new Set(itemIds.filter(Boolean))].slice(0, 200)
    const out: Record<string, PrintFileDto[]> = {}
    if (!ids.length) return out
    const files = await prisma.itemPrintFile.findMany({
      where: { itemId: { in: ids } },
      orderBy: { createdAt: 'asc' },
      select,
    })
    for (const f of files) (out[f.itemId] ??= []).push(toDto(f))
    return out
  },

  async add(itemId: string, file: { filename: string; data: Buffer }): Promise<PrintFileDto> {
    const item = await prisma.collectionItem.findUnique({ where: { id: itemId }, select: { id: true } })
    if (!item) throw createError({ statusCode: 404, statusMessage: 'Item no encontrado' })

    const ext = printFileExtension(file.filename)
    if (!ext) {
      throw createError({
        statusCode: 422,
        statusMessage: `Formato no permitido. Usa: ${ALLOWED_PRINT_EXTENSIONS.join(', ')}`,
      })
    }
    if (!file.data.byteLength) throw createError({ statusCode: 422, statusMessage: 'El archivo está vacío' })
    if (file.data.byteLength > MAX_PRINT_FILE_SIZE) {
      throw createError({ statusCode: 422, statusMessage: 'El archivo supera el máximo de 50 MB (comprímelo en .zip)' })
    }

    // Nombre en disco aleatorio; el original solo se guarda en la base.
    const storedName = `${crypto.randomUUID()}${ext}`
    await mkdir(PRINT_FILES_DIR, { recursive: true })
    await writeFile(join(PRINT_FILES_DIR, storedName), file.data)

    try {
      const created = await prisma.itemPrintFile.create({
        data: { itemId, originalName: cleanOriginalName(file.filename), storedName, size: file.data.byteLength },
        select,
      })
      return toDto(created)
    } catch (err) {
      await unlink(join(PRINT_FILES_DIR, storedName)).catch(() => {})
      throw err
    }
  },

  /** Agrega un enlace de origen (MakerWorld, Printables, Drive…) a un item. */
  async addLink(itemId: string, input: { url: string; name?: string | null }): Promise<PrintFileDto> {
    const item = await prisma.collectionItem.findUnique({ where: { id: itemId }, select: { id: true } })
    if (!item) throw createError({ statusCode: 404, statusMessage: 'Item no encontrado' })
    const url = normalizeLink(input.url)
    const exists = await prisma.itemPrintFile.findFirst({ where: { itemId, url: url.href }, select: { id: true } })
    if (exists) throw createError({ statusCode: 409, statusMessage: 'Ese enlace ya está agregado a este item' })
    const name = cleanLinkName(String(input.name ?? '').trim() || defaultLinkName(url))
    const created = await prisma.itemPrintFile.create({
      data: { itemId, originalName: name, url: url.href },
      select,
    })
    return toDto(created)
  },

  /** Datos para descargar un archivo: ruta en disco + nombre original. */
  async getForDownload(id: string) {
    const f = await prisma.itemPrintFile.findUnique({ where: { id } })
    if (!f || !f.storedName) throw createError({ statusCode: 404, statusMessage: 'Archivo no encontrado' })
    return { path: join(PRINT_FILES_DIR, f.storedName), name: f.originalName, size: f.size ?? 0 }
  },

  /** Borra un archivo (registro + disco) o un enlace (solo registro). */
  async remove(id: string) {
    const f = await prisma.itemPrintFile.findUnique({ where: { id } })
    if (!f) throw createError({ statusCode: 404, statusMessage: 'Archivo no encontrado' })
    await prisma.itemPrintFile.delete({ where: { id } })
    if (f.storedName) await unlink(join(PRINT_FILES_DIR, f.storedName)).catch(() => {})
    return { id }
  },
}
