import { describe, expect, it } from 'vitest'
import {
  applyPostProcessToRgba,
  applyProtectionMicroNoise,
  applyVisualCheckToRgba,
  DEFAULT_POST_PROCESS,
  embedBlindWatermark,
  extractBlindWatermark
} from '@shared/image-effects'

function makeSampleImage(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      buf[idx] = Math.round((x / width) * 255)
      buf[idx + 1] = Math.round((y / height) * 255)
      buf[idx + 2] = 140
      buf[idx + 3] = 255
    }
  }
  return buf
}

describe('image-effects (M2 Visual Checkup & M3 Post-Process / Blind Watermark)', () => {
  it('computes accurate Rec.709 grayscale, silhouette, and saturation heatmap', () => {
    const src = new Uint8ClampedArray([
      255, 255, 255, 255, // corner bg
      200, 40, 40, 255,   // saturated red subject
      255, 255, 255, 255,
      255, 255, 255, 255
    ])

    const gray = applyVisualCheckToRgba(src, 2, 2, 'grayscale')
    expect(gray[4]).toBe(gray[5])
    expect(gray[5]).toBe(gray[6])
    expect(gray[4]).toBeGreaterThan(50)
    expect(gray[4]).toBeLessThan(100)

    const sil = applyVisualCheckToRgba(src, 2, 2, 'silhouette')
    expect(sil[4]).toBe(26)  // foreground darkened
    expect(sil[0]).toBe(228) // background lightened

    const sat = applyVisualCheckToRgba(src, 2, 2, 'saturation')
    expect(sat[4]).toBeGreaterThan(200) // high saturation maps warm/red
  })

  it('applies post-process filters and lightweight protection micro-noise cleanly without out-of-range values', () => {
    const src = makeSampleImage(40, 30)
    const processed = applyPostProcessToRgba(src, 40, 30, {
      ...DEFAULT_POST_PROCESS,
      chromaticAberration: 2,
      grain: 20,
      bloom: 40,
      vignette: 25,
      warmth: 12,
      contrast: 15
    })
    expect(processed.length).toBe(src.length)
    expect(Array.from(processed).some((v, i) => v !== src[i])).toBe(true)

    const protectedImg = applyProtectionMicroNoise(src, 40, 30, 35)
    expect(protectedImg.length).toBe(src.length)
    expect(Array.from(protectedImg).some((v, i) => v !== src[i])).toBe(true)
  })

  it('embeds and extracts UTF-8 Chinese invisible blind watermarks with majority-voting integrity', () => {
    const src = makeSampleImage(80, 80)
    const sig = 'MIMI画室|2026-12-15|私稿溯源#001'
    const watermarked = embedBlindWatermark(src, sig)

    // Visual impact is at most 1 LSB in blue channel
    for (let i = 0; i < src.length; i += 4) {
      expect(watermarked[i]).toBe(src[i])
      expect(watermarked[i + 1]).toBe(src[i + 1])
      expect(Math.abs(watermarked[i + 2] - src[i + 2])).toBeLessThanOrEqual(1)
    }

    expect(extractBlindWatermark(watermarked)).toBe(sig)
    expect(extractBlindWatermark(src)).toBeNull()
  })
})
