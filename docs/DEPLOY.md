# Deploy — Volt Vault (`vault-app`)

Desplegado en la **VPS Hostinger** (`<vps-host>`, alias SSH `hostinger`) con el
mismo patrón que coin-holder: build en GitHub Actions → release `.output` en
tar.gz → PM2. Convive con coin-holder (3000), sindicato-api (3001), etc., usando
el **puerto 3010** y la **misma Postgres** (contenedor `coin-holder-db`, BD
`vault-volt3d`).

## Estado actual

- **PM2**: app `vault-app` (`.output/server/index.mjs`, `--env-file=.env`, `PORT=3010`).
- **Nginx**: `/etc/nginx/sites-available/vault.volt-3d.store` → `127.0.0.1:3010`
  (HTTP :80; TLS lo termina **Cloudflare**, como en holder).
- **BD**: `vault-volt3d` creada y migrada/sembrada en `coin-holder-db`.
- **Pipeline**: `.github/workflows/build-release.yml` en verde (deploy + health check).

## Layout en la VPS

```
/var/www/vault-app/current/
├── .output/               # artefacto desplegado (rm + tar del release)
├── .env                   # secretos de producción (chmod 600, NO en git)
└── ecosystem.config.cjs
```

## Secrets de GitHub (`ErwinFloresMarca/vault-app`)

| Secret | Valor |
|---|---|
| `DATABASE_URL` | `postgresql://<db-user>:<pass>@<vps-host>:5432/vault-volt3d` (la Postgres solo escucha en `127.0.0.1` de la VPS: CI migra con un túnel SSH) |
| `VPS_HOST` | `<vps-host>` |
| `VPS_USER` | `root` |
| `VPS_PORT` | `22` |
| `VPS_SSH_KEY` | clave **CI dedicada** `~/.ssh/ci-cd-vault` (sin passphrase) |

> La clave `~/.ssh/ci-cd-hostinger` está protegida con passphrase y no sirve para
> CI. Se generó `~/.ssh/ci-cd-vault` (ed25519, sin passphrase) y su pública se
> añadió a `/root/.ssh/authorized_keys` de la VPS.

## `.env` de producción (en `/var/www/vault-app/current/.env`)

`DATABASE_URL` (127.0.0.1), `NUXT_SESSION_PASSWORD`, OAuth Google/Facebook
(reutilizados de coin-holder), `PORT=3010`, `NUXT_PUBLIC_SITE_URL`/`NUXT_API_BASE_URL`
= `https://vault.volt-3d.store`, SMTP y exchange rate. Desde m21 (pedidos):
`NUXT_ORDER_NOTIFY_EMAIL` (correo(s) que reciben el aviso de cada pedido, separados por
comas) y SMTP real (`NUXT_SMTP_HOST/PORT/USER/PASS/FROM`); sin SMTP el pedido se crea
igual pero no llega el aviso. Administradores: `NUXT_ADMIN_EMAILS` (correos separados por
comas) reciben el rol ADMIN automáticamente al iniciar sesión (solo asciende, no quita roles).

## Flujo de release

```bash
pnpm release patch   # gates (main limpio/al día + lint/typecheck/build) → bump+tag+push
```

CI (on tag `v*` o `workflow_dispatch`): `prisma migrate deploy` (vía túnel SSH a la Postgres local de la VPS) → generate →
lint → typecheck → build (`NITRO_PRESET=node-server`) → release
`vault-app-v<version>.tar.gz` → SCP + SSH → `pm2 restart vault-app` → health
check `127.0.0.1:3010`.

Deploy manual en la VPS: `pnpm deploy` (descarga el último release con `gh`).

## DNS y OAuth — completados

Ambos pasos manuales están **hechos y verificados** (2026-10-03, contra v0.4.0). El
procedimiento, los valores exactos y los comandos de verificación están en
[`docs/specs/m18-deploy-dns-oauth.md`](specs/m18-deploy-dns-oauth.md) — ese es el
documento a consultar, no esta sección.

Resumen:

- **DNS**: registro `A` `vault` → `<vps-host>`, **proxied** (naranja). TLS lo
  emite Cloudflare.
- **OAuth**: redirect URIs `https://vault.volt-3d.store/auth/google` y
  `.../auth/facebook` registrados en Google y Meta. Ambos devuelven `302` al
  proveedor correcto.

> **Verificado (2026-10-05)**: el round-trip completo del login con **Google** funciona
> (consentimiento → callback → sesión) en `https://vault.volt-3d.store/login`.
> **Facebook**: redirects verificados; el round-trip completo queda pendiente de confirmar
> con una cuenta real de Meta.

> El origin sirve HTTP plano en `:80` y `3010` queda alcanzable por IP, saltándose
> Cloudflare. Registrado como decisión consciente en el spec m18, no corregido.

## Nginx (referencia)

```nginx
server {
    listen 80;
    server_name vault.volt-3d.store;
    location / {
        proxy_pass http://127.0.0.1:3010;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
    }
    client_max_body_size 50m;
}
```

## Archivos de impresión (m22)

Los STL/3MF que se suben desde Admin → Items se guardan en
`storage/print-files/` dentro de la carpeta de la app (no en git ni en la base
de datos). El deploy no la toca, pero **inclúyela en los respaldos** junto con
`public/uploads/`. El tamaño máximo por archivo (50 MB) depende de
`client_max_body_size 50m` en nginx.
