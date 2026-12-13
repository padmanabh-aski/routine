import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const publicDir = join(here, '..', 'public')
const iconDir = join(publicDir, 'icons')
mkdirSync(iconDir, { recursive: true })

const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c >>> 0
}

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (value) => Math.min(1, Math.max(0, value))
const smoothstep = (edge0, edge1, value) => {
  const t = clamp01((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function render(size, { inset = false } = {}) {
  const pixels = new Uint8Array(size * size * 4)
  const cx = size / 2
  const cy = size / 2
  const scale = inset ? 0.78 : 1
  const outer = size * 0.335 * scale
  const thickness = size * 0.082 * scale
  const inner = outer - thickness
  const aa = Math.max(0.8, size / 512)
  const dotRadius = size * 0.045 * scale
  const gapStart = 302
  const gapEnd = 358

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4
      const t = y / (size - 1)
      let r = lerp(11, 30, t)
      let g = lerp(16, 37, t)
      let b = lerp(34, 66, t)

      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const distance = Math.hypot(dx, dy)

      if (distance < outer + 2 && distance > inner - 2) {
        const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
        const annulus =
          smoothstep(inner - aa, inner + aa, distance) * (1 - smoothstep(outer - aa, outer + aa, distance))
        let angular = 1
        if (angle >= gapStart - 2 && angle <= gapEnd + 2) {
          const delta = Math.min(Math.abs(angle - gapStart), Math.abs(gapEnd - angle))
          angular = 1 - smoothstep(0, 1.6, delta)
        }
        const alpha = annulus * angular
        if (alpha > 0) {
          r = lerp(r, 129, alpha)
          g = lerp(g, 140, alpha)
          b = lerp(b, 248, alpha)
        }
      }

      if (distance < dotRadius + 2) {
        const alpha = (1 - smoothstep(dotRadius - aa, dotRadius + aa, distance)) * 0.95
        if (alpha > 0) {
          r = lerp(r, 238, alpha)
          g = lerp(g, 242, alpha)
          b = lerp(b, 255, alpha)
        }
      }

      pixels[index] = Math.round(r)
      pixels[index + 1] = Math.round(g)
      pixels[index + 2] = Math.round(b)
      pixels[index + 3] = 255
    }
  }

  return pixels
}

const targets = [
  { file: join(publicDir, 'apple-touch-icon.png'), size: 180, inset: false },
  { file: join(iconDir, 'icon-192.png'), size: 192, inset: false },
  { file: join(iconDir, 'icon-512.png'), size: 512, inset: false },
  { file: join(iconDir, 'maskable-512.png'), size: 512, inset: true },
]

for (const target of targets) {
  writeFileSync(target.file, encodePng(target.size, render(target.size, { inset: target.inset })))
  console.log(`wrote ${target.file}`)
}
