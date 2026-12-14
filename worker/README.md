# Routine sync server

A single-purpose Cloudflare Worker: it stores **one opaque encrypted blob per room** and nothing
else. It has no idea what a routine is.

- `GET  /v1/doc/:room` → `{ version, payload }` or `404`
- `PUT  /v1/doc/:room` with `{ ifVersion, payload }` → `{ version }`, or `409` with the current
  document when another device wrote first
- `GET  /v1/health` → `{ ok: true }`

Rooms are `sha256("routine-sync-v1|room|" + code)`, so the server cannot enumerate them, and the
payload is AES-GCM encrypted with a key derived from the same code. Losing the code loses the data
there is no recovery path, by design.

## This deployment

The Worker is live at `https://routine-sync.padmanabh-aski.workers.dev`, backed by the D1 database
`routine-sync` (APAC) in the `padmanabh.aski@gmail.com` account. The Pages build reads its address
from the repository variable `SYNC_URL`. `ALLOWED_ORIGINS` only accepts the Pages origin and
localhost, so another site cannot use this server even if it learns the URL.

## Deploy it (one time, about 3 minutes)

On a fresh account, register a `workers.dev` subdomain first (the dashboard does this on first
deploy, or `PUT /accounts/:id/workers/subdomain`).

```sh
cd worker
npx wrangler login                       # opens the browser once
npx wrangler d1 create routine-sync      # prints a database_id
```

Paste that id into `wrangler.toml`, then:

```sh
npx wrangler d1 execute routine-sync --remote --file=schema.sql
npx wrangler deploy
```

It prints a URL like `https://routine-sync.<your-subdomain>.workers.dev`. That is your sync server.

Set `ALLOWED_ORIGINS` in `wrangler.toml` to the origins that may call it — the default is
`https://padmanabh-aski.github.io` plus localhost. Add a custom domain if you add one.

## Wire the app to it

Either paste the URL in **Settings → Devices → Sync server**, or bake it into the build so no device
has to be told:

```sh
VITE_SYNC_URL=https://routine-sync.you.workers.dev npm run build
```

For GitHub Pages, add a repository variable `SYNC_URL` (Settings → Secrets and variables → Actions →
Variables); `.github/workflows/deploy.yml` passes it through as `VITE_SYNC_URL`.

## Local development

```sh
cd worker
npx wrangler d1 execute routine-sync --local --file=schema.sql
npx wrangler dev --port 8799
```

Then point the app at `http://127.0.0.1:8799` in Settings. `wrangler dev` uses a local SQLite file in
`.wrangler/` and never touches your production database.

Two browser origins (`http://127.0.0.1:5173` and `http://localhost:5173`) have separate storage, which
makes them a handy stand-in for two devices when testing sync.

## Limits

Free tier: 100,000 requests/day, 5 GB stored. A routine is a few kilobytes and syncs a handful of
times an hour, so this is far below any limit. Writes are capped at 256 KB per room.

## Tests

`npx vitest run worker` exercises the handler against an in-memory stand-in for D1, including the
version-conflict path. No Cloudflare account needed.
