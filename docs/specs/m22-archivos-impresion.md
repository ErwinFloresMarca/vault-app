# m22 — Archivos de impresión (STL) por item

Estado: **implementado** · Depende de: m06 (items), m21 (pedidos).

## Objetivo

Guardar junto a cada item su archivo para imprimir (STL, 3MF…) y tenerlo a un
clic desde el admin, sin buscarlo en carpetas. Son **privados**: solo los ven y
descargan los administradores; la tienda pública nunca los expone.

## Modelo

- `ItemPrintFile` (`itemId` → `CollectionItem`, `onDelete: Cascade`):
  `originalName`, `storedName` (único, `uuid.ext`), `size` (bytes), `createdAt`.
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

## API (todas con `requireAdmin`)

- `GET  /api/admin/items/:id/print-files` → `PrintFileDto[]`
- `POST /api/admin/items/:id/print-files` → multipart, campo `file` (repetible)
- `GET  /api/admin/print-files?itemIds=a,b` → `{ [itemId]: PrintFileDto[] }`
- `GET  /api/admin/print-files/:fileId/download` → descarga con el nombre original
- `DELETE /api/admin/print-files/:fileId` → borra registro y archivo en disco
- `GET /api/admin/items` incluye `_count.printFiles`.

## Interfaz

- **Admin → Items**: botón con ícono de archivo en cada fila; muestra la
  cantidad cuando tiene archivos. Abre `PrintFilesModal`: arrastrar o elegir
  archivos (varios), barra de progreso, lista con **Descargar** y **Borrar**
  (con confirmación).
- **Admin → Pedidos → detalle**: debajo de cada producto, enlaces de descarga
  de sus archivos; si no tiene, «Sin archivo STL (súbelo en Items)».

## Respaldo

`storage/print-files/` no está en la base de datos ni en git: incluirla en los
respaldos de la VPS junto con `public/uploads/`.
