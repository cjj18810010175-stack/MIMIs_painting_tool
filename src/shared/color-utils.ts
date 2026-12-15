export interface RgbColor {
  r: number
  g: number
  b: number
}

export interface HslColor {
  h: number
  s: number
  l: number
}

export function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function hexToRgb(hex: string): RgbColor | null {
  const cleaned = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null
  return {
    r: parseInt(cleaned.slice(0, 2), 16),
    g: parseInt(cleaned.slice(2, 4), 16),
    b: parseInt(cleaned.slice(4, 6), 16)
  }
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = clampByte(r) / 255
  const gn = clampByte(g) / 255
  const bn = clampByte(b) / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
        break
      case gn:
        h = ((bn - rn) / d + 2) / 6
        break
      case bn:
        h = ((rn - gn) / d + 4) / 6
        break
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  }
}

export function isLightColor(hex: string): boolean {
  const rgb = hexToRgb(hex)
  if (!rgb) return true
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255
  return luminance > 0.62
}

/**
 * Extracts up to `maxColors` well-separated dominant colors from RGBA pixel buffer.
 * Uses coarse RGB bucketing + perceptual distance deduplication so artists get
 * genuinely distinct palette swatches (not 6 nearly-identical shades of background).
 */
export function extractDominantColorsFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  maxColors = 6
): string[] {
  const bucketMap = new Map<string, { r: number; g: number; b: number; count: number }>()
  const pixelCount = Math.floor(rgba.length / 4)
  if (pixelCount === 0) return []

  const step = Math.max(1, Math.floor(pixelCount / 4000))

  for (let i = 0; i < pixelCount; i += step) {
    const offset = i * 4
    const a = rgba[offset + 3]
    if (a < 160) continue

    const r = rgba[offset]
    const g = rgba[offset + 1]
    const b = rgba[offset + 2]

    // 5-bit per channel quantization (32 levels)
    const key = `${r >> 4}-${g >> 4}-${b >> 4}`
    const existing = bucketMap.get(key)
    if (existing) {
      existing.r += r
      existing.g += g
      existing.b += b
      existing.count += 1
    } else {
      bucketMap.set(key, { r, g, b, count: 1 })
    }
  }

  const candidates = Array.from(bucketMap.values())
    .map((entry) => {
      const avg = {
        r: Math.round(entry.r / entry.count),
        g: Math.round(entry.g / entry.count),
        b: Math.round(entry.b / entry.count)
      }
      const hsl = rgbToHsl(avg)
      // Give a gentle boost to mid-saturated accent colors so palette isn't purely white/black background
      const accentWeight = 1 + (hsl.s / 100) * 0.45
      return {
        ...avg,
        score: entry.count * accentWeight
      }
    })
    .sort((a, b) => b.score - a.score)

  const selected: RgbColor[] = []
  const minDistanceSq = 42 * 42

  for (const c of candidates) {
    if (selected.length >= maxColors) break
    const tooClose = selected.some((s) => {
      const dr = s.r - c.r
      const dg = s.g - c.g
      const db = s.b - c.b
      return dr * dr + dg * dg + db * db < minDistanceSq
    })
    if (!tooClose) {
      selected.push({ r: c.r, g: c.g, b: c.b })
    }
  }

  // If image is nearly monochromatic, backfill remaining distinct buckets with smaller threshold
  if (selected.length < Math.min(maxColors, candidates.length)) {
    for (const c of candidates) {
      if (selected.length >= maxColors) break
      const hex = rgbToHex(c)
      if (!selected.some((s) => rgbToHex(s) === hex)) {
        selected.push({ r: c.r, g: c.g, b: c.b })
      }
    }
  }

  return selected.map(rgbToHex)
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, exp)
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`
}
