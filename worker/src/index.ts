/**
 * Routine sync server.
 *
 * Stores one opaque, client-encrypted blob per room and nothing else. It cannot read routines, and
 * rooms are keyed by a hash of the pairing code, so it cannot enumerate them either.
 *
 *   GET  /v1/doc/:room   -> { version, payload } | 404
 *   PUT  /v1/doc/:room   { ifVersion, payload } -> { version } | 409 { version, payload }
 *
 * Deploy with `npx wrangler deploy` from this folder (see README.md).
 */

interface D1Result<T> {
  results?: T[]
  meta: { changes?: number }
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T>(): Promise<T | null>
  run<T>(): Promise<D1Result<T>>
}

interface D1Database {
  prepare(query: string): D1PreparedStatement
}

export interface Env {
  DB: D1Database
  /** Comma-separated origins allowed to call this worker. "*" for any. */
  ALLOWED_ORIGINS?: string
}

const MAX_PAYLOAD_BYTES = 256 * 1024
const ROOM_PATTERN = /^[a-f0-9]{16,64}$/

interface StoredDoc {
  version: number
  payload: string
}

function json(body: unknown, status: number, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  })
}

function corsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('origin')
  const allowed = (env.ALLOWED_ORIGINS ?? '*')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (!origin) return { 'access-control-allow-origin': '*' }
  if (allowed.includes('*')) return { 'access-control-allow-origin': origin, vary: 'origin' }
  if (allowed.includes(origin)) return { 'access-control-allow-origin': origin, vary: 'origin' }
  return {}
}

function corsPreflight(request: Request, env: Env): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders(request, env),
      'access-control-allow-methods': 'GET, PUT, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400',
    },
  })
}

async function readDoc(env: Env, room: string): Promise<StoredDoc | null> {
  const row = await env.DB.prepare('SELECT version, payload FROM docs WHERE room = ?')
    .bind(room)
    .first<StoredDoc>()
  return row ?? null
}

type PutOutcome =
  | { ok: true; version: number }
  | { ok: false; doc: StoredDoc | null }

/**
 * Writes only if the caller's expectation still holds, so a slow device cannot clobber a newer
 * document. `ifVersion === 0` means "the room should not exist yet".
 */
async function putDoc(env: Env, room: string, ifVersion: number, payload: string): Promise<PutOutcome> {
  const now = Date.now()
  if (ifVersion === 0) {
    const result = await env.DB.prepare(
      'INSERT INTO docs (room, version, payload, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT(room) DO NOTHING',
    )
      .bind(room, payload, now)
      .run()
    if ((result.meta.changes ?? 0) === 0) return { ok: false, doc: await readDoc(env, room) }
    return { ok: true, version: 1 }
  }

  const result = await env.DB.prepare(
    'UPDATE docs SET version = version + 1, payload = ?, updated_at = ? WHERE room = ? AND version = ?',
  )
    .bind(payload, now, room, ifVersion)
    .run()
  if ((result.meta.changes ?? 0) === 0) return { ok: false, doc: await readDoc(env, room) }
  return { ok: true, version: ifVersion + 1 }
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const cors = corsHeaders(request, env)

  if (request.method === 'OPTIONS') return corsPreflight(request, env)

  if (url.pathname === '/v1/health') {
    return json({ ok: true }, 200, cors)
  }

  const match = /^\/v1\/doc\/([^/]+)$/.exec(url.pathname)
  if (!match) return json({ error: 'not found' }, 404, cors)

  const room = decodeURIComponent(match[1]).toLowerCase()
  if (!ROOM_PATTERN.test(room)) return json({ error: 'bad room' }, 400, cors)

  if (request.method === 'GET') {
    const doc = await readDoc(env, room)
    if (!doc) return json({ error: 'not found' }, 404, cors)
    return json(
      { version: doc.version, payload: JSON.parse(doc.payload) },
      200,
      { ...cors, 'cache-control': 'no-store' },
    )
  }

  if (request.method === 'PUT') {
    const text = await request.text()
    if (text.length > MAX_PAYLOAD_BYTES) return json({ error: 'payload too large' }, 413, cors)

    let body: { ifVersion?: unknown; payload?: unknown }
    try {
      body = JSON.parse(text) as typeof body
    } catch {
      return json({ error: 'bad json' }, 400, cors)
    }

    const ifVersion = body.ifVersion
    const payload = body.payload
    if (typeof ifVersion !== 'number' || !Number.isInteger(ifVersion) || ifVersion < 0) {
      return json({ error: 'ifVersion must be a non-negative integer' }, 400, cors)
    }
    if (!payload || typeof payload !== 'object') {
      return json({ error: 'payload required' }, 400, cors)
    }

    const serialized = JSON.stringify(payload)
    if (serialized.length > MAX_PAYLOAD_BYTES) return json({ error: 'payload too large' }, 413, cors)

    const outcome = await putDoc(env, room, ifVersion, serialized)
    if (outcome.ok) return json({ version: outcome.version }, 200, cors)
    if (!outcome.doc) return json({ error: 'not found' }, 404, cors)
    return json({ version: outcome.doc.version, payload: JSON.parse(outcome.doc.payload) }, 409, cors)
  }

  return json({ error: 'method not allowed' }, 405, cors)
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env)
  },
}
