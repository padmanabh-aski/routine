import { describe, expect, it } from 'vitest'
import {
  decryptDoc,
  deriveRoom,
  encryptDoc,
  formatSyncCode,
  isEnvelope,
  newSyncCode,
  normalizeSyncCode,
} from './crypto'
import { emptyDoc, project, putBlock } from './model'

const CODE = normalizeSyncCode('K7QM3RTA9WXD2FHB') as string

describe('sync codes', () => {
  it('generates 16 usable characters', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = newSyncCode()
      expect(code.replace(/-/g, '')).toHaveLength(16)
      expect(normalizeSyncCode(code)).toBe(code.replace(/-/g, ''))
    }
  })

  it('groups the code for humans', () => {
    expect(formatSyncCode('K7QM3RTA9WXD2FHB')).toBe('K7QM-3RTA-9WXD-2FHB')
  })

  it('accepts the ways a person might type it', () => {
    const expected = 'K7QM3RTA9WXD2FHB'
    expect(normalizeSyncCode('k7qm-3rta-9wxd-2fhb')).toBe(expected)
    expect(normalizeSyncCode(' K7QM 3RTA 9WXD 2FHB ')).toBe(expected)
    expect(normalizeSyncCode('K7QM3RTA9WXD2FHB')).toBe(expected)
  })

  it('maps Crockford look-alikes instead of rejecting them', () => {
    // I and L are 1, O is 0.
    expect(normalizeSyncCode('K7QM3RTA9WXD2FHI')).toBe('K7QM3RTA9WXD2FH1')
    expect(normalizeSyncCode('K7QM3RTA9WXD2FHL')).toBe('K7QM3RTA9WXD2FH1')
    expect(normalizeSyncCode('K7QM3RTA9WXD2FH0')).toBe('K7QM3RTA9WXD2FH0')
  })

  it('rejects wrong lengths and excluded letters', () => {
    expect(normalizeSyncCode('K7QM3RTA')).toBeNull()
    expect(normalizeSyncCode('K7QM3RTA9WXD2FHBX')).toBeNull()
    expect(normalizeSyncCode('U7QM3RTA9WXD2FHB')).toBeNull()
  })

  it('derives a room that is stable and not the code itself', async () => {
    const room = await deriveRoom(CODE)
    expect(room).toBe(await deriveRoom(CODE))
    expect(room).toHaveLength(32)
    expect(room).toMatch(/^[0-9a-f]+$/)
    expect(room).not.toContain(CODE.toLowerCase())
    const other = await deriveRoom('K7QM3RTA9WXD2FH1')
    expect(other).not.toBe(room)
  })
})

describe('encryption', () => {
  const doc = putBlock(emptyDoc(), 'weekday', {
    id: 'b1',
    start: 540,
    end: 600,
    title: 'Deep work',
    category: 'focus',
  }, { t: 1, d: 'test' })

  it('round-trips a document', async () => {
    const envelope = await encryptDoc(CODE, doc)
    expect(isEnvelope(envelope)).toBe(true)
    const restored = await decryptDoc(CODE, envelope)
    expect(project(restored).routine.weekday[0].title).toBe('Deep work')
  })

  it('hides the plaintext from the server', async () => {
    const envelope = await encryptDoc(CODE, doc)
    const raw = atob(envelope.c)
    expect(raw).not.toContain('Deep work')
    expect(envelope.c).not.toContain('Deep')
  })

  it('uses a fresh IV every time', async () => {
    const first = await encryptDoc(CODE, doc)
    const second = await encryptDoc(CODE, doc)
    expect(first.i).not.toBe(second.i)
    expect(first.c).not.toBe(second.c)
  })

  it('refuses a different code', async () => {
    const envelope = await encryptDoc(CODE, doc)
    const wrong = normalizeSyncCode('K7QM3RTA9WXD2FH1') as string
    await expect(decryptDoc(wrong, envelope)).rejects.toBeDefined()
  })

  it('refuses a tampered blob', async () => {
    const envelope = await encryptDoc(CODE, doc)
    const bytes = Uint8Array.from(atob(envelope.c), (char) => char.charCodeAt(0))
    bytes[0] ^= 1
    const tampered = { ...envelope, c: btoa(String.fromCharCode(...bytes)) }
    await expect(decryptDoc(CODE, tampered)).rejects.toBeDefined()
  })
})
