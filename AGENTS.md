# AGENTS.md

Volt Vault — catálogo de coleccionables impresos en 3D para Volt-3D. Nuxt 4
full-stack SSR (front + API + SEO en un solo proyecto, sin monorepo). pnpm.

Stack: Nuxt 4.4, Vue 3.5, TypeScript 5.9, Prisma 7 (PostgreSQL + driver adapter
`@prisma/adapter-pg`), `nuxt-auth-utils`, Tailwind v4, `@nuxt/ui` 4, `@nuxt/content`.

## Comandos (pnpm)

- `pnpm install`
- `pnpm dev` — servidor en :3000
- `pnpm build` / `pnpm generate` / `pnpm preview`
- `pnpm db:generate` — regenera el cliente en `generated/prisma` (OBLIGATORIO tras clonar o editar el schema)
- `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:reset`
- `pnpm exec eslint .` — lint (NO existe script `lint` en package.json)
- `pnpm typecheck` — vue-tsc (script `typecheck`)
- `pnpm mcp:key` — API keys del servidor MCP (`/mcp`; spec `docs/specs/m12-mcp-server.md`)
- `pnpm release` / `pnpm deploy` — release + deploy a la VPS (`docs/DEPLOY.md`)
- CI en `.github/workflows/ci.yml` (lint + typecheck + build). Sin tests unitarios.

Arranque en frío: `pnpm install` → `cp .env.example .env` (rellenar `DATABASE_URL`,
OAuth, `NUXT_SESSION_PASSWORD`) → `pnpm db:generate` → `pnpm db:migrate` (o
`db:reset` + `db:seed`) → `pnpm dev`.

## Dominio (el schema real MANDA)

Modelos en `prisma/schema.prisma`: `User`, `OAuthAccount`, `File`, `Collection`,
`CollectionItem`, `ItemSpec`, `Tag`, `CollectionTag`, `CollectionFile`, `ItemFile`,
`UserCollectedItem`, `UserWishlistItem`, `InventoryBatch`, `InventoryMovement`,
`Achievement`, `UserAchievement`, `Order`, `OrderItem`.

- Enum `UserRole`: `USER | ADMIN` (uppercase, default `USER`). NO existen `CLIENT`/`client`/`admin`.
- `CollectionStatus`: `DRAFT | PUBLISHED | ARCHIVED`. `ItemStatus`: `DRAFT | AVAILABLE | ON_DEMAND | SOLD_OUT | ARCHIVED` (`ON_DEMAND` = «A pedido»: se vende sin stock, se crea al confirmar el pago).
- `InventoryMovementType`: `IN | OUT | ADJUSTMENT | SALE`.
- `CollectionItem.stock` y `soldQuantity` son DENORMALIZADOS: se actualizan
  atómicamente en la misma transacción que crea el/los `InventoryMovement`
  (`server/services/inventoryService.ts`). Nunca los modifiques por fuera de ahí.
- `CollectionItem.sourceUrl` es único y nullable: identifica la URL canónica de
  un modelo importado desde MakerWorld (m19). No lo uses para items manuales.
- `CollectionItem.price` (Decimal Bs, nullable): sin precio no se vende por carrito.
- **Pedidos** (m21, `server/services/orderService.ts`): carrito en el navegador
  (`composables/useCart.ts`) → `POST /api/orders` (público, precios recalculados en
  servidor, rate limit por IP, código único `VV-XXXX-XXXX` para el cliente) → correos
  "Pedido realizado" (cliente) + aviso interno (`NUXT_ORDER_NOTIFY_EMAIL`); al pasar a
  pagado se envía "Pedido confirmado" una vez (`confirmedAt`). `server/utils/mailer.ts`,
  `NUXT_SMTP_*`, QR opcional `NUXT_PAYMENT_QR_URL`. Panel `/admin/orders` con reparto 50/50
  (`computeSplit`) y exportación `.xlsx` (`/api/admin/orders/export`). Los pedidos NO
  descuentan stock automáticamente.
- **Archivos de impresión** (m22, `server/services/printFileService.ts`): STL/3MF/… o
  enlace de origen (MakerWorld…) por item, privados (solo admin), en `storage/print-files/` (fuera de `public/`, no va a git).
  Botón en cada fila de Admin → Items y descargas en el detalle de cada pedido.
- Tipos de dominio compartidos en `types/index.ts`.
- **Gamificación** (`utils/gamification.ts` + `server/services/gamificationService.ts`):
  XP por rareza (50/150/350/1000) y +500 por colección completada; nivel = `floor(xp/500)+1`.
  `User.xp` y las insignias se recalculan de forma idempotente tras conseguir/des-conseguir
  una pieza. No edites `User.xp` por fuera de `gamificationService.recompute`.

## Estructura

- `pages/` — `/` (catálogo), `/collections`, `/collections/[slug]`,
  `/collections/[collectionSlug]/[itemSlug]`, `/cart`, `/me`, `/settings` (API keys de MCP), `/login`, `/auth/error`,
  `/privacy`, `/terms`, `/admin/{dashboard,orders,collections,items,import,inventory}`.
- `components/{atoms,molecules,organisms}/` — Atomic Design; registrados sin prefijo
  de carpeta en `nuxt.config.ts` (usa `<CollectionCard>`, no `<MoleculesCollectionCard>`).
- `layouts/{default,admin,minimal}.vue`.
- `composables/` — `useAuth.ts`, `useCollectItem.ts`, `useWishlistItem.ts`, `useCart.ts`.
- `middleware/` — `auth.global.ts` (global; allowlist de rutas públicas),
  `admin.ts` (rol ADMIN en páginas `/admin/*`).
- `server/routes/api/` — HTTP. `server/services/` — lógica de negocio.
  `server/utils/{db,auth}.ts`. `server/routes/auth/` — callbacks OAuth.
- `docs/specs/` — specs por módulo (`m01-…` a `m19-…`) + `PLAN.md`. `docs/AUTH_SETUP.md`.
- `server/mcp/` — servidor MCP (`/mcp`); tools, resources y prompts por dominio.
- `DESIGN.md` — design system (tokens, componentes, layout). Fuente de verdad visual.

## Arquitectura / flujo de datos

`server/routes/api` (HTTP) → validar sesión/rol → `server/services/*` (lógica) →
Prisma (`server/utils/db.ts`) → DB. Mantén esta dirección.

- NO hay capa `repositories/`: los servicios importan `prisma` directo. Si añades
  una, respeta route → service → repository → db.
- NUNCA pongas lógica de negocio en `pages/` ni en handlers de `server/routes`.
- Importa Prisma por el alias `@gen-prisma/client`; NUNCA desde `@prisma/client`.

## Prisma 7 (gotchas)

- Cliente generado en `generated/prisma` (gitignored). Tras clonar o editar
  `schema.prisma`: `pnpm db:generate` (y `db:migrate` si cambió el schema).
- El datasource PostgreSQL usa `DATABASE_URL` del `.env` (el schema no lleva `url`).
  El adapter `PrismaPg` de `server/utils/db.ts` es obligatorio.
- `generated/prisma` es generado: NO lo edites a mano.

## Auth

- Solo OAuth Google + Facebook (`server/routes/auth/{google,facebook}.ts`). NUNCA
  implementes login con contraseña.
- Sesión con `setUserSession`/`getUserSession`/`clearUserSession`; `/api/auth/me`
  devuelve el usuario de BD.
- `NUXT_ADMIN_EMAILS` (lista de correos): `promoteConfiguredAdmin()` en los callbacks
  OAuth asigna ADMIN al iniciar sesión (solo asciende).
- Guardas server-side: `requireUser(event)` / `requireAdmin(event)`
  (`server/utils/auth.ts`). Lanzan 401/403.
- Cliente: `useAuthUser()`, `useRequireAuth()`, `useRequireAdmin()`
  (`composables/useAuth.ts`). El rol se compara como `role === 'ADMIN'`.
- `NUXT_SESSION_PASSWORD` es obligatorio en producción (hay fallback inseguro en
  `nuxt.config.ts`; no confíes en él).

## UI / Design (Maker Dark — rediseño estilo MakerWorld)

- Sigue `DESIGN.md`. **Modo oscuro por defecto** (`colorMode.preference: 'dark'`).
- Grises grafito neutros + primario **verde lima** `#B0EF1F` (texto oscuro encima);
  en claro pasa a `#4D7C0F` por contraste AA. Dorado solo para legendario/completado.
- Tipografía: **Figtree** (display y body). `label-caps` sin mayúsculas forzadas.
- Layout público: sidebar fija plegable (cookie `vv-sidebar-collapsed`) + header
  con buscador que navega a `/collections?q=`.
- Pills `9999px` en CTAs, badges, chips, filtros y buscador. Tarjetas `rounded-xl`,
  inputs `rounded-lg`, banners `rounded-2xl`.
- Iconos: colección `lucide` vía `@nuxt/icon` (p.ej. `i-lucide-library`).
- Imágenes remotas permitidas: `images.unsplash.com` (`@nuxt/image`).
- Tokens cableados: `@theme static` + clases en `assets/css/main.css`,
  `app.config.ts` (`ui.colors`: `primary: 'brand'`, `secondary: 'volt'`,
  `neutral: 'neutral'`). Fuentes vía `@nuxt/fonts` (`--font-display`, `--font-sans`).
- OG: `og:image` **generadas** con `nuxt-og-image` (satori) 1200×630 en
  `components/OgImage/*.satori.vue`, usando `defineOgImage` (nunca ambas con
  `useSeoMeta({ ogImage })`). Se sirven en `/_og/**`; nunca una URL de tercero.

## Preview en navegador (Playwright) — solo en la PC del usuario final

- No hay Chrome en el VPS: E2E y capturas los ejecuta el usuario final desde su
  PC con Chrome. No se piden a los agentes.
- `pnpm dev` en `:3000` (usa la BD y OAuth del `.env`). Rutas públicas de smoke:
  `/`, `/collections`, `/collections/[slug]`, `/login`, `/privacy`, `/terms`.
  `/me` y `/admin/*` requieren sesión.
- En su PC: MCP `playwright` o `pnpm exec playwright` para navegar, capturar
  screenshot y leer consola. E2E autenticado: `pnpm e2e`
  (`scripts/e2e-auth.mjs`; login `/api/test/login` dev-only).
- Error de consola conocido e inofensivo: 404 de `/1x` (@nuxt/image con remotas).

## Boundarys

- `generated/prisma` — generado, nunca a mano.
- `public/uploads` — binarios de runtime (gitignored); se sirven por
  `server/routes/uploads/[...path].get.ts`. No commitearlos.
- `.env` — nunca commitear (solo `.env.example`). Nunca secretos en código,
  AGENTS.md ni DESIGN.md.
- La autorización real de datos vive en las APIs (`requireAdmin`); el middleware
  de página es solo redirección de UX. Nueva ruta pública → añadir a la allowlist
  de `middleware/auth.global.ts`.
- No cambies el alias `@gen-prisma` de `nuxt.config.ts` ni el adapter `PrismaPg`
  de `server/utils/db.ts`.

## Linear

Proyecto **Volt Vault** (equipo `SEL`): https://linear.app/self-proyects/project/volt-vault-65fb0f09e1fb
Specs as-built en `docs/specs/`. Deploy en `docs/DEPLOY.md` (runbook en `docs/specs/m18-deploy-dns-oauth.md`).

## Skills globales de uso obligatorio

Están en `~/.config/opencode/skills/` y DEBEN usarse para sus propósitos:

- **spec-driven-development**: toda feature nueva empieza por el spec (`docs/specs/`).
- **agents-md**: para crear/editar este AGENTS.md.
- **design-md**: para crear/editar `DESIGN.md` o la guía de design system.
- **nuxt-project**, **nuxt-ui**, **nuxt-architecture**, **nuxt-reference**: cualquier
  código Nuxt; el MCP `nuxt-ui` para detalles de componentes.

## Verificación y cierre de tarea (OBLIGATORIO)

Al terminar **cada** tarea, sin pedir permiso:
1. `pnpm exec eslint .` y `pnpm typecheck`.
2. `pnpm db:generate` si tocaste `schema.prisma`.
3. `pnpm dev` para humo manual. El E2E de navegador y las capturas los corre el
   usuario final desde su PC con Chrome (no hay tests unitarios).
4. Commit de lo tocado (Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`).
5. Issue de Linear → `Done`, y `git push origin main`.

- Branch: `type/descripcion-corta`. Nunca commitear `.env` ni secretos.
