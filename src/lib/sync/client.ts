import type { Envelope } from './crypto'

/**
 * The wire protocol is deliberately tiny: one encrypted blob per room, guarded by an integer
 * version so two devices can't silently overwrite each other.
 *
 *   GET  {base}/v1/doc/{room}          -> 200 { version, payload } | 404
 *   PUT  {base}/v1/doc/{room}          -> 200 { version } | 409 { version, payload }
 */

export interface RemoteDoc {
  version: number
  payload: Envelope
}

export type PushResult = { ok: true; version: number } | { ok: false; remote: RemoteDoc }

export class SyncError extends Error {
  status: number | undefined

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'SyncError'
    this.status = status
  }
}

function url(base: string, room: string): string {
  return `${base.replace(/\/+$/, '')}/v1/doc/${encodeURIComponent(room)}`
}

async function describe(response: Response): Promise<string> {
  if (response.status === 404) return 'No saved routine on the server yet.'
  if (response.status === 413) return 'That routine is too large to sync.'
  if (response.status === 429) return 'Too many sync requests — try again shortly.'
  if (response.status >= 500) return 'The sync server is having trouble.'
  const text = await response.text().catch(() => '')
  return text.trim() || `Sync server returned ${response.status}.`
}

export async function pullDoc(base: string, room: string): Promise<RemoteDoc | null> {
  let response: Response
  try {
    response = await fetch(url(base, room), {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
    })
  } catch {
    throw new SyncError('Could not reach the sync server.')
  }
  if (response.status === 404) return null
  if (!response.ok) throw new SyncError(await describe(response), response.status)
  const body = (await response.json()) as Partial<RemoteDoc>
  if (typeof body.version !== 'number' || !body.payload) {
    throw new SyncError('The sync server sent an unexpected response.')
  }
  return { version: body.version, payload: body.payload }
}

export async function pushDoc(
  base: string,
  room: string,
  ifVersion: number,
  payload: Envelope,
): Promise<PushResult> {
  let response: Response
  try {
    response = await fetch(url(base, room), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ifVersion, payload }),
    })
  } catch {
    throw new SyncError('Could not reach the sync server.')
  }
  if (response.ok) {
    const body = (await response.json().catch(() => ({}))) as { version?: number }
    return { ok: true, version: typeof body.version === 'number' ? body.version : ifVersion + 1 }
  }
  if (response.status === 409) {
    const body = (await response.json().catch(() => null)) as RemoteDoc | null
    if (body && typeof body.version === 'number' && body.payload) {
      return { ok: false, remote: body }
    }
  }
  throw new SyncError(await describe(response), response.status)
}
