/**
 * Pure TypeScript pixel processing utilities for MIMI Studio:
 * - M2 Visual Checkup: luminance grayscale, silhouette, saturation heatmap
 * - M3 Post-Process: chromatic aberration, film grain, bloom glow, vignette, tonal grading
 * - M3 Anti-Theft: blind LSB majority-voted watermark embed/extract + lightweight protection micro-noise
 *
 * All algorithms operate directly on Uint8ClampedArray RGBA buffers so they run at
 * full native resolution on HTML5 Canvas AND are 100% unit-testable in Node/Vitest.
 */

import { clampByte } from './color-utils'

export interface PostProcessParams {
  chromaticAberration: number // 0..10 px shift
  grain: number               // 0..100
  bloom: number               // 0..100
  vignette: number            // 0..100
  warmth: number              // -50..50
  brightness: number          // -50..50
  contrast: number            // -50..50
  saturation: number          // -50..50
}

export const DEFAULT_POST_PROCESS: PostProcessParams = {
  chromaticAberration: 0,
  grain: 0,
  bloom: 0,
  vignette: 0,
  warmth: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0
}

export const POST_PROCESS_PRESETS: Array<{
  id: string
  label: string
  hint: string
  params: PostProcessParams
}> = [
  {
    id: 'reset',
    label: '还原原图',
    hint: '清除全部后期参数',
    params: { ...DEFAULT_POST_PROCESS }
  },
  {
    id: 'airy-anime',
    label: '日系清透氛围',
    hint: '轻微色散 + 柔和辉光 + 清冷微调',
    params: {
      chromaticAberration: 1.5,
      grain: 8,
      bloom: 28,
      vignette: 12,
      warmth: -8,
      brightness: 5,
      contrast: 8,
      saturation: 6
    }
  },
  {
    id: 'retro-film',
    label: '复古暖调胶片',
    hint: '胶片颗粒 + 暖棕暗角 + 柔光',
    params: {
      chromaticAberration: 2,
      grain: 24,
      bloom: 22,
      vignette: 32,
      warmth: 16,
      brightness: 2,
      contrast: 10,
      saturation: -8
    }
  },
  {
    id: 'dreamy-glow',
    label: '梦幻高光柔焦',
    hint: '高光漫射柔焦，适合逆光与仙气立绘',
    params: {
      chromaticAberration: 1,
      grain: 6,
      bloom: 48,
      vignette: 14,
      warmth: 6,
      brightness: 8,
      contrast: 4,
      saturation: 8
    }
  },
  {
    id: 'dramatic-pop',
    label: '张力对比增强',
    hint: '突出黑白节奏与焦距感',
    params: {
      chromaticAberration: 2.5,
      grain: 12,
      bloom: 16,
      vignette: 38,
      warmth: -4,
      brightness: -2,
      contrast: 22,
      saturation: 12
    }
  }
]

// ---------- M2: Local Visual Checkup Filters ----------

export type VisualCheckMode = 'normal' | 'grayscale' | 'silhouette' | 'saturation'

export function applyVisualCheckToRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  mode: VisualCheckMode
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length)
  if (mode === 'normal') {
    out.set(src)
    return out
  }

  // Estimate border background color robustly via median (immune to character limbs touching 1 corner)
  let bgR = 255
  let bgG = 255
  let bgB = 255
  if (mode === 'silhouette' && width > 0 && height > 0) {
    const sampleCoords: Array<[number, number]> = [
      [0, 0],
      [width - 1, 0],
      [0, height - 1],
      [width - 1, height - 1],
      [Math.floor(width / 2), 0],
      [0, Math.floor(height / 2)],
      [width - 1, Math.floor(height / 2)]
    ]
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (const [x, y] of sampleCoords) {
      const idx = (y * width + x) * 4
      rs.push(src[idx])
      gs.push(src[idx + 1])
      bs.push(src[idx + 2])
    }
    const median = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b)
      return sorted[Math.floor(sorted.length / 2)]
    }
    bgR = median(rs)
    bgG = median(gs)
    bgB = median(bs)
  }

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i]
    const g = src[i + 1]
    const b = src[i + 2]
    const a = src[i + 3]

    if (mode === 'grayscale') {
      // Rec. 709 perceptual luminance (accurate value grouping for artists)
      const lum = clampByte(0.2126 * r + 0.7152 * g + 0.0722 * b)
      out[i] = lum
      out[i + 1] = lum
      out[i + 2] = lum
      out[i + 3] = a
    } else if (mode === 'silhouette') {
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB)
      const isForeground = a > 128 && dist > 26
      const val = isForeground ? 26 : 228
      out[i] = val
      out[i + 1] = val
      out[i + 2] = val
      out[i + 3] = 255
    } else if (mode === 'saturation') {
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      const sat = max === 0 ? 0 : (max - min) / max // 0..1
      // Heatmap: deep slate blue (low) -> sage green (mid) -> warm amber -> crimson (over-saturated)
      let hr: number
      let hg: number
      let hb: number
      if (sat < 0.35) {
        const t = sat / 0.35
        hr = 48 + t * 44
        hg = 62 + t * 92
        hb = 88 + t * 34
      } else if (sat < 0.7) {
        const t = (sat - 0.35) / 0.35
        hr = 92 + t * 138
        hg = 154 + t * 28
        hb = 122 - t * 68
      } else {
        const t = (sat - 0.7) / 0.3
        hr = 230 + t * 18
        hg = 182 - t * 124
        hb = 54 - t * 10
      }
      out[i] = clampByte(hr)
      out[i + 1] = clampByte(hg)
      out[i + 2] = clampByte(hb)
      out[i + 3] = a
    }
  }

  return out
}

// ---------- M3: Post-Process Engine ----------

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

export function applyPostProcessToRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  params: PostProcessParams
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length)
  const shiftPx = Math.round(params.chromaticAberration)
  const contrastFactor = (100 + params.contrast * 1.4) / 100
  const satFactor = (100 + params.saturation * 1.4) / 100
  const brightOffset = params.brightness * 1.6
  const warmthShift = params.warmth * 0.7
  const grainAmp = params.grain * 0.48
  const vigStrength = params.vignette / 100

  const cx = width / 2
  const cy = height / 2
  const maxDist = Math.hypot(cx, cy) || 1

  // Pass 1: Chromatic aberration + tonal grading + vignette + grain
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const rx = Math.max(0, Math.min(width - 1, x - shiftPx))
      const bx = Math.max(0, Math.min(width - 1, x + shiftPx))
      const rIdx = (y * width + rx) * 4
      const bIdx = (y * width + bx) * 4

      let r = src[rIdx]
      let g = src[idx + 1]
      let b = src[bIdx + 2]
      const a = src[idx + 3]

      // Warmth & brightness
      r += warmthShift + brightOffset
      g += brightOffset
      b -= warmthShift * 0.85 - brightOffset

      // Contrast around mid-gray 128
      r = (r - 128) * contrastFactor + 128
      g = (g - 128) * contrastFactor + 128
      b = (b - 128) * contrastFactor + 128

      // Saturation
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
      r = lum + (r - lum) * satFactor
      g = lum + (g - lum) * satFactor
      b = lum + (b - lum) * satFactor

      // Vignette
      if (vigStrength > 0) {
        const distNorm = Math.hypot(x - cx, y - cy) / maxDist
        const vig = 1 - Math.pow(distNorm, 2.2) * vigStrength * 0.72
        r *= vig
        g *= vig
        b *= vig
      }

      // Film grain
      if (grainAmp > 0) {
        const n = (seededNoise(x * 13.7 + y * 97.3) - 0.5) * 2 * grainAmp
        r += n
        g += n
        b += n
      }

      out[idx] = clampByte(r)
      out[idx + 1] = clampByte(g)
      out[idx + 2] = clampByte(b)
      out[idx + 3] = a
    }
  }

  // Pass 2: Lightweight Orton highlight bloom (downsampled box blur + screen blend)
  if (params.bloom > 0 && width >= 4 && height >= 4) {
    const scale = Math.max(1, Math.floor(Math.max(width, height) / 240))
    const bw = Math.max(2, Math.floor(width / scale))
    const bh = Math.max(2, Math.floor(height / scale))
    const hi = new Float32Array(bw * bh * 3)

    for (let y = 0; y < bh; y++) {
      const sy = Math.min(height - 1, y * scale)
      for (let x = 0; x < bw; x++) {
        const sx = Math.min(width - 1, x * scale)
        const sIdx = (sy * width + sx) * 4
        const r = out[sIdx]
        const g = out[sIdx + 1]
        const b = out[sIdx + 2]
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        const weight = Math.max(0, (lum - 145) / 110)
        const hIdx = (y * bw + x) * 3
        hi[hIdx] = r * weight
        hi[hIdx + 1] = g * weight
        hi[hIdx + 2] = b * weight
      }
    }

    // Separable blur (horizontal + vertical, radius 3 in downsampled space)
    const tmp = new Float32Array(hi.length)
    const radius = 3
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let sr = 0
        let sg = 0
        let sb = 0
        let cnt = 0
        for (let k = -radius; k <= radius; k++) {
          const nx = Math.max(0, Math.min(bw - 1, x + k))
          const idx = (y * bw + nx) * 3
          sr += hi[idx]
          sg += hi[idx + 1]
          sb += hi[idx + 2]
          cnt++
        }
        const oIdx = (y * bw + x) * 3
        tmp[oIdx] = sr / cnt
        tmp[oIdx + 1] = sg / cnt
        tmp[oIdx + 2] = sb / cnt
      }
    }

    const blurred = new Float32Array(hi.length)
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let sr = 0
        let sg = 0
        let sb = 0
        let cnt = 0
        for (let k = -radius; k <= radius; k++) {
          const ny = Math.max(0, Math.min(bh - 1, y + k))
          const idx = (ny * bw + x) * 3
          sr += tmp[idx]
          sg += tmp[idx + 1]
          sb += tmp[idx + 2]
          cnt++
        }
        const oIdx = (y * bw + x) * 3
        blurred[oIdx] = sr / cnt
        blurred[oIdx + 1] = sg / cnt
        blurred[oIdx + 2] = sb / cnt
      }
    }

    const strength = (params.bloom / 100) * 0.62
    for (let y = 0; y < height; y++) {
      const by = Math.min(bh - 1, Math.floor(y / scale))
      for (let x = 0; x < width; x++) {
        const bx = Math.min(bw - 1, Math.floor(x / scale))
        const hIdx = (by * bw + bx) * 3
        const idx = (y * width + x) * 4
        // Screen-like soft additive glow
        const br = blurred[hIdx] * strength
        const bg = blurred[hIdx + 1] * strength
        const bb = blurred[hIdx + 2] * strength
        out[idx] = clampByte(255 - ((255 - out[idx]) * (255 - br)) / 255)
        out[idx + 1] = clampByte(255 - ((255 - out[idx + 1]) * (255 - bg)) / 255)
        out[idx + 2] = clampByte(255 - ((255 - out[idx + 2]) * (255 - bb)) / 255)
      }
    }
  }

  return out
}

// ---------- M3: Anti-Theft Blind Watermark (LSB Majority-Voted Tiling) ----------

const WM_MAGIC = [0x4d, 0x49, 0x4d, 0x49] // "MIMI"

function computeCrc8(bytes: Uint8Array): number {
  let crc = 0x5a
  for (const b of bytes) {
    crc ^= b
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x80) !== 0 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff
    }
  }
  return crc
}

/**
 * Embeds an invisible text signature across the image's blue-channel LSB with
 * repeating tiles so extraction uses majority-voting across the entire canvas.
 */
export function embedBlindWatermark(rgba: Uint8ClampedArray, signature: string): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba)
  const payloadBytes = new TextEncoder().encode(signature.trim().slice(0, 180))
  if (payloadBytes.length === 0) return out

  const packet = new Uint8Array(WM_MAGIC.length + 2 + payloadBytes.length + 1)
  packet.set(WM_MAGIC, 0)
  packet[4] = (payloadBytes.length >> 8) & 0xff
  packet[5] = payloadBytes.length & 0xff
  packet.set(payloadBytes, 6)
  packet[packet.length - 1] = computeCrc8(payloadBytes)

  const totalBits = packet.length * 8
  const pixelCount = Math.floor(out.length / 4)
  if (pixelCount < totalBits) return out

  for (let p = 0; p < pixelCount; p++) {
    const bitIndex = p % totalBits
    const byteIndex = bitIndex >> 3
    const bitOffset = 7 - (bitIndex & 7)
    const bit = (packet[byteIndex] >> bitOffset) & 1
    const blueIdx = p * 4 + 2
    out[blueIdx] = (out[blueIdx] & 0xfe) | bit
  }

  return out
}

export function extractBlindWatermark(rgba: Uint8ClampedArray): string | null {
  const pixelCount = Math.floor(rgba.length / 4)
  if (pixelCount < 64) return null

  const readPacketWithLength = (packetByteLen: number): Uint8Array | null => {
    const totalBits = packetByteLen * 8
    if (pixelCount < totalBits) return null
    const ones = new Uint32Array(totalBits)
    const counts = new Uint32Array(totalBits)

    for (let p = 0; p < pixelCount; p++) {
      const bitIndex = p % totalBits
      const bit = rgba[p * 4 + 2] & 1
      ones[bitIndex] += bit
      counts[bitIndex] += 1
    }

    const bytes = new Uint8Array(packetByteLen)
    for (let i = 0; i < totalBits; i++) {
      const voted = ones[i] * 2 >= counts[i] ? 1 : 0
      bytes[i >> 3] = (bytes[i >> 3] << 1) | voted
    }
    return bytes
  }

  // First read header directly from pixels 0..47 to know payload length, then majority-vote full packet
  const headerBytes = new Uint8Array(6)
  for (let i = 0; i < 48; i++) {
    const bit = rgba[i * 4 + 2] & 1
    headerBytes[i >> 3] = (headerBytes[i >> 3] << 1) | bit
  }

  for (let i = 0; i < WM_MAGIC.length; i++) {
    if (headerBytes[i] !== WM_MAGIC[i]) return null
  }
  const payloadLen = (headerBytes[4] << 8) | headerBytes[5]
  if (payloadLen <= 0 || payloadLen > 180) return null

  const packetLen = WM_MAGIC.length + 2 + payloadLen + 1
  const packet = readPacketWithLength(packetLen)
  if (!packet) return null

  for (let i = 0; i < WM_MAGIC.length; i++) {
    if (packet[i] !== WM_MAGIC[i]) return null
  }
  const payload = packet.slice(6, 6 + payloadLen)
  const expectedCrc = packet[packet.length - 1]
  if (computeCrc8(payload) !== expectedCrc) return null

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(payload)
  } catch {
    return null
  }
}

/**
 * Applies lightweight local anti-scraping micro-perturbation (high-frequency low-visibility
 * chromatic texture). Honest lightweight protection that runs in milliseconds on any CPU.
 */
export function applyProtectionMicroNoise(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  strength = 35
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba)
  if (strength <= 0) return out
  const amp = (strength / 100) * 14 // subtle ±14 max channel nudge

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      if (out[idx + 3] < 20) continue
      const wave1 = Math.sin(x * 0.9 + y * 0.55)
      const wave2 = Math.cos(x * 0.65 - y * 1.15)
      const checker = ((x + y) & 1) === 0 ? 1 : -1
      const dr = (wave1 * 0.6 + checker * 0.4) * amp
      const dg = (wave2 * 0.5 - checker * 0.3) * amp
      const db = ((-wave1 + wave2) * 0.5 + checker * 0.35) * amp
      out[idx] = clampByte(out[idx] + dr)
      out[idx + 1] = clampByte(out[idx + 1] + dg)
      out[idx + 2] = clampByte(out[idx + 2] + db)
    }
  }
  return out
}
