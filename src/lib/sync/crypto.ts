import type { SyncDoc } from './model'

/**
 * Pairing codes and end-to-end encryption.
 *
 * The 16-character code is the only secret. From it we derive, by hash, both the room name the
 * server stores the blob under and the AES-GCM key used to encrypt it. The server therefore holds
 * ciphertext it cannot read, and cannot even enumerate rooms without the codes.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // Crockford base32: no I, L, O, U
const CODE_LENGTH = 16 // 80 bits of entropy
const IV_BYTES = 12
const SALT = 'routine-sync-v1'

export interface Envelope {
  v: 1
  /** base64 IV */
  i: string
  /** base64 ciphertext */
  c: string
}

function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

function base32Decode(text: string): Uint8Array | null {
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of text) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) return null
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** A fresh code, grouped for reading aloud and typing: ABCD-EFGH-JKMN-PQRS */
export function newSyncCode(): string {
  const bytes = new Uint8Array(new ArrayBuffer(10))
  crypto.getRandomValues(bytes)
  return formatSyncCode(base32Encode(bytes))
}

export function formatSyncCode(raw: string): string {
  return raw
    .replace(/[^0-9a-z]/gi, '')
    .toUpperCase()
    .match(/.{1,4}/g)
    ?.join('-') ?? raw
}

/**
 * Accepts what a person would type: lowercase, spaces, missing or extra dashes, and the classic
 * Crockford confusions (I/L -> 1, O -> 0).
 */
export function normalizeSyncCode(input: string): string | null {
  const cleaned = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
  if (cleaned.length !== CODE_LENGTH) return null
  if (base32Decode(cleaned) === null) return null
  return cleaned
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Server-side identifier. Not derived reversibly: the server never learns the code. */
export async function deriveRoom(code: string): Promise<string> {
  return (await sha256Hex(`${SALT}|room|${code}`)).slice(0, 32)
}

async function deriveKey(code: string, room: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`${SALT}|key|${code}`),
    'HKDF',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(room),
      info: new TextEncoder().encode('aes-gcm'),
    },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptDoc(code: string, doc: SyncDoc): Promise<Envelope> {
  const room = await deriveRoom(code)
  const key = await deriveKey(code, room)
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES))
  crypto.getRandomValues(iv)
  const plaintext = new TextEncoder().encode(JSON.stringify(doc))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return { v: 1, i: toBase64(iv), c: toBase64(new Uint8Array(ciphertext)) }
}

/** Throws when the code is wrong or the blob was tampered with. */
export async function decryptDoc(code: string, envelope: Envelope): Promise<SyncDoc> {
  const room = await deriveRoom(code)
  const key = await deriveKey(code, room)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(envelope.i) },
    key,
    fromBase64(envelope.c),
  )
  return JSON.parse(new TextDecoder().decode(plaintext)) as SyncDoc
}

export function isEnvelope(value: unknown): value is Envelope {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<Envelope>
  return candidate.v === 1 && typeof candidate.i === 'string' && typeof candidate.c === 'string'
}
