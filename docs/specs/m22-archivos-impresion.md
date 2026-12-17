# m22 — Archivos de impresión (STL) y enlaces de origen por item

Estado: **implementado** · Depende de: m06 (items), m21 (pedidos).

## Objetivo

Guardar junto a cada item su archivo para imprimir (STL, 3MF…) **o el enlace
del modelo** (MakerWorld, Printables, Thingiverse, Drive…) y tenerlo a un clic
desde el admin, sin buscarlo en carpetas. Son **privados**: solo los ven y
descargan los administradores; la tienda pública nunca los expone.

## Modelo

- `ItemPrintFile` (`itemId` → `CollectionItem`, `onDelete: Cascade`):
  `originalName` (nombre visible), `createdAt` y, según el tipo:
  - **archivo**: `storedName` (único, `uuid.ext`) y `size` (bytes);
  - **enlace**: `url` (sin archivo en disco).
- `PrintFileDto.kind` = `file` | `link`; `href` = descarga (archivo) o la URL (enlace).
- Migración `20261217120000_add_item_print_files`.
- El archivo vive en `storage/print-files/<storedName>` (fuera de `public/`,
  ignorado por git). El deploy reemplaza `.output` y conserva esta carpeta.

## Reglas

- Formatos: `.stl`, `.3mf`, `.obj`, `.step`, `.stp`, `.zip` (por extensión).
- Máximo **50 MB** por archivo (`MAX_PRINT_FILE_SIZE`), igual al
  `client_max_body_size 50m` de nginx. Si se sube el límite de nginx, subir
  también la constante en `server/utils/printFiles.ts` y en `PrintFilesModal`.
- Varios archivos por item (piezas en partes, versiones).
- Nombre en disco aleatorio; el original se usa solo para mostrar y descargar.
- Enlaces: solo `http(s)` (si falta el esquema se asume `https://`), máx. 2000
  caracteres, sin repetir la misma URL en un item. Nombre opcional; por defecto
  dominio + ruta. Se abren en otra pestaña (`noopener`).

## API (todas con `requireAdmin`)

- `GET  /api/admin/items/:id/print-files` → `PrintFileDto[]`
- `POST /api/admin/items/:id/print-files` → multipart, campo `file` (repetible)
- `POST /api/admin/items/:id/print-links` → `{ url, name? }`
- `GET  /api/admin/print-files?itemIds=a,b` → `{ [itemId]: PrintFileDto[] }`
- `GET  /api/admin/print-files/:fileId/download` → descarga con el nombre original
- `DELETE /api/admin/print-files/:fileId` → borra el registro (y el archivo en disco si lo hay)
- `GET /api/admin/items` incluye `_count.printFiles`.

## Interfaz

- **Admin → Items**: botón con ícono de archivo en cada fila; muestra la
  cantidad cuando tiene archivos. Abre `PrintFilesModal`: arrastrar o elegir
  archivos (varios) o pegar el enlace del modelo; barra de progreso; lista con
  **Descargar** (archivo) o **Abrir** (enlace, en otra pestaña) y **Borrar**
  (con confirmación).
- **Admin → Pedidos → detalle**: debajo de cada producto, descargas de sus
  archivos (verde) y enlaces de origen (azul, abren en otra pestaña); si no
  tiene nada, «Sin STL ni enlace (agrégalo en Items)».

## Respaldo

`storage/print-files/` no está en la base de datos ni en git: incluirla en los
respaldos de la VPS junto con `public/uploads/`.
