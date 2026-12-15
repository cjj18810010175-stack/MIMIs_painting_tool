import { describe, expect, it } from 'vitest'
import {
  extractDominantColorsFromRgba,
  formatBytes,
  hexToRgb,
  isLightColor,
  rgbToHex,
  rgbToHsl
} from '@shared/color-utils'

describe('color-utils', () => {
  it('converts RGB, HEX, and HSL accurately', () => {
    expect(rgbToHex({ r: 184, g: 107, b: 82 })).toBe('#B86B52')
    expect(hexToRgb('#B86B52')).toEqual({ r: 184, g: 107, b: 82 })
    expect(rgbToHsl({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, l: 50 })
    expect(isLightColor('#F6F1E7')).toBe(true)
    expect(isLightColor('#2B2B2B')).toBe(false)
  })

  it('extracts well-separated dominant colors from RGBA buffer', () => {
    // 3 distinct color blocks: terracotta, sage, cream
    const pixels = new Uint8ClampedArray(300 * 4)
    for (let i = 0; i < 100; i++) {
      pixels.set([184, 107, 82, 255], i * 4)
    }
    for (let i = 100; i < 200; i++) {
      pixels.set([100, 125, 108, 255], i * 4)
    }
    for (let i = 200; i < 300; i++) {
      pixels.set([246, 241, 231, 255], i * 4)
    }
    const palette = extractDominantColorsFromRgba(pixels, 6)
    expect(palette).toContain('#B86B52')
    expect(palette).toContain('#647D6C')
    expect(palette).toContain('#F6F1E7')
    expect(palette.length).toBe(3)
  })

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 * 1024 * 15)).toBe('15.0 MB')
  })
})
