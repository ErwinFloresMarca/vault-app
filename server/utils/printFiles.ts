import { join } from 'node:path'

/**
 * Archivos de impresión (m22). Se guardan FUERA de `public/` para que nunca se
 * sirvan públicamente: solo se descargan por /api/admin/print-files/:id/download.
 * El deploy reemplaza `.output` pero conserva esta carpeta (igual que public/uploads).
 */
export const PRINT_FILES_DIR = join(process.cwd(), 'storage', 'print-files')

/** Debe ser ≤ `client_max_body_size` de nginx (50m en producción). */
export const MAX_PRINT_FILE_SIZE = 50 * 1024 * 1024 // 50 MB

export const ALLOWED_PRINT_EXTENSIONS = ['.stl', '.3mf', '.obj', '.step', '.stp', '.zip'] as const

/** Extensión permitida (en minúsculas) o null. */
export function printFileExtension(filename: string): string | null {
  const match = /\.[a-z0-9]+$/i.exec(filename.trim())
  const ext = match?.[0].toLowerCase() ?? ''
  return (ALLOWED_PRINT_EXTENSIONS as readonly string[]).includes(ext) ? ext : null
}

/** Nombre original limpio para mostrar y para la descarga (sin rutas ni caracteres raros). */
export function cleanOriginalName(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? 'archivo'
  const cleaned = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 32 && !'"<>|:*?'.includes(ch))
    .join('')
    .trim()
  return (cleaned || 'archivo').slice(0, 200)
}
