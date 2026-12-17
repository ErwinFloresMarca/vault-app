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

type PrintFileRow = { id: string; itemId: string; originalName: string; size: number; createdAt: Date }

function toDto(f: PrintFileRow): PrintFileDto {
  return {
    id: f.id,
    itemId: f.itemId,
    name: f.originalName,
    size: f.size,
    createdAt: f.createdAt.toISOString(),
    downloadUrl: `/api/admin/print-files/${f.id}/download`,
  }
}

const select = { id: true, itemId: true, originalName: true, size: true, createdAt: true } as const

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

  /** Datos para descargar: ruta en disco + nombre original. */
  async getForDownload(id: string) {
    const f = await prisma.itemPrintFile.findUnique({ where: { id } })
    if (!f) throw createError({ statusCode: 404, statusMessage: 'Archivo no encontrado' })
    return { path: join(PRINT_FILES_DIR, f.storedName), name: f.originalName, size: f.size }
  },

  async remove(id: string) {
    const f = await prisma.itemPrintFile.findUnique({ where: { id } })
    if (!f) throw createError({ statusCode: 404, statusMessage: 'Archivo no encontrado' })
    await prisma.itemPrintFile.delete({ where: { id } })
    await unlink(join(PRINT_FILES_DIR, f.storedName)).catch(() => {})
    return { id }
  },
}
