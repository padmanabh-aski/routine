import { describe, expect, it } from 'vitest'
import { handle, type Env } from './index'

/**
 * A tiny in-memory stand-in for D1 that understands the three statements the worker issues.
 * Enough to prove the version guard works without needing a Cloudflare account in CI.
 */
function fakeD1() {
  const rows = new Map<string, { version: number; payload: string; updated_at: number }>()

  const statement = (sql: string) => {
    let args: unknown[] = []
    const run = async () => {
      if (sql.startsWith('INSERT')) {
        const [room, payload, updated_at] = args as [string, string, number]
        if (rows.has(room)) return { meta: { changes: 0 } }
        rows.set(room, { version: 1, payload, updated_at })
        return { meta: { changes: 1 } }
      }
      if (sql.startsWith('UPDATE')) {
        const [payload, updated_at, room, version] = args as [string, number, string, number]
        const row = rows.get(room)
        if (!row || row.version !== version) return { meta: { changes: 0 } }
        row.version += 1
        row.payload = payload
        row.updated_at = updated_at
        return { meta: { changes: 1 } }
      }
      throw new Error(`unexpected statement: ${sql}`)
    }
    const first = async () => {
      const [room] = args as [string]
      const row = rows.get(room)
      return row ? { version: row.version, payload: row.payload } : null
    }
    return {
      bind(...values: unknown[]) {
        args = values
        return { run, first }
      },
      run,
      first,
    }
  }

  return { prepare: statement } as unknown as Env['DB']
}

const ORIGIN = 'https://example.github.io'

function request(method: string, path: string, body?: unknown): Request {
  return new Request(`https://sync.example.dev${path}`, {
    method,
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const ROOM = 'a'.repeat(32)

describe('sync worker', () => {
  const env: Env = { DB: fakeD1(), ALLOWED_ORIGINS: ORIGIN }

  it('reports health', async () => {
    const response = await handle(request('GET', '/v1/health'), env)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
  })

  it('answers CORS preflight for the app origin', async () => {
    const response = await handle(request('OPTIONS', `/v1/doc/${ROOM}`), env)
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(response.headers.get('access-control-allow-methods')).toContain('PUT')
  })

  it('does not advertise CORS for other origins', async () => {
    const other = new Request(`https://sync.example.dev/v1/doc/${ROOM}`, {
      headers: { origin: 'https://evil.example' },
    })
    expect((await handle(other, env)).headers.get('access-control-allow-origin')).toBeNull()
  })

  it('starts empty', async () => {
    const response = await handle(request('GET', `/v1/doc/${ROOM}`), env)
    expect(response.status).toBe(404)
  })

  it('creates, reads and versions a document', async () => {
    const payload = { v: 1, i: 'aa', c: 'bb' }
    const created = await handle(request('PUT', `/v1/doc/${ROOM}`, { ifVersion: 0, payload }), env)
    expect(created.status).toBe(200)
    expect(await created.json()).toEqual({ version: 1 })

    const read = await handle(request('GET', `/v1/doc/${ROOM}`), env)
    expect(await read.json()).toEqual({ version: 1, payload })

    const updated = await handle(
      request('PUT', `/v1/doc/${ROOM}`, { ifVersion: 1, payload: { ...payload, c: 'cc' } }),
      env,
    )
    expect(await updated.json()).toEqual({ version: 2 })
  })

  it('rejects a write built on a stale version and returns the current document', async () => {
    const payload = { v: 1, i: 'aa', c: 'stale' }
    const conflict = await handle(request('PUT', `/v1/doc/${ROOM}`, { ifVersion: 1, payload }), env)
    expect(conflict.status).toBe(409)
    const body = (await conflict.json()) as { version: number; payload: { c: string } }
    expect(body.version).toBe(2)
    expect(body.payload.c).toBe('cc')
  })

  it('refuses to create a room that already exists', async () => {
    const conflict = await handle(
      request('PUT', `/v1/doc/${ROOM}`, { ifVersion: 0, payload: { v: 1 } }),
      env,
    )
    expect(conflict.status).toBe(409)
    expect(((await conflict.json()) as { version: number }).version).toBe(2)
  })

  it('validates rooms, versions and payloads', async () => {
    for (const room of ['short', 'ZZZ', 'not-hex-at-all-really']) {
      expect((await handle(request('GET', `/v1/doc/${room}`), env)).status).toBe(400)
    }
    expect((await handle(request('PUT', `/v1/doc/${ROOM}`, { payload: {} }), env)).status).toBe(400)
    expect((await handle(request('PUT', `/v1/doc/${ROOM}`, { ifVersion: -1, payload: {} }), env)).status).toBe(400)
    expect((await handle(request('PUT', `/v1/doc/${ROOM}`, { ifVersion: 1 }), env)).status).toBe(400)
    const tooBig = { ifVersion: 2, payload: { blob: 'x'.repeat(300 * 1024) } }
    expect((await handle(request('PUT', `/v1/doc/${ROOM}`, tooBig), env)).status).toBe(413)
  })

  it('rejects unsupported methods and paths', async () => {
    expect((await handle(request('DELETE', `/v1/doc/${ROOM}`), env)).status).toBe(405)
    expect((await handle(request('GET', '/nope'), env)).status).toBe(404)
  })
})
