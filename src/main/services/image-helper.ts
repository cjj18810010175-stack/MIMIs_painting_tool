import fs from 'fs'
import path from 'path'
import { nativeImage, type NativeImage } from 'electron'
import { extractDominantColorsFromRgba } from '@shared/color-utils'
import { atomicWriteFileSync } from './storage-service'

function bgraToRgba(bgra: Buffer): Uint8Array {
  const rgba = new Uint8Array(bgra.length)
  for (let i = 0; i < bgra.length; i += 4) {
    rgba[i] = bgra[i + 2]
    rgba[i + 1] = bgra[i + 1]
    rgba[i + 2] = bgra[i]
    rgba[i + 3] = bgra[i + 3]
  }
  return rgba
}

export function extractPaletteFromNativeImage(img: NativeImage, maxColors = 6): string[] {
  if (img.isEmpty()) return []
  const size = img.getSize()
  const scale = Math.min(1, 72 / Math.max(1, size.width, size.height))
  const sampled = img.resize({
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
    quality: 'good'
  })
  const bitmap = sampled.toBitmap()
  if (bitmap.length === 0) return []
  const rgba = bgraToRgba(bitmap)
  return extractDominantColorsFromRgba(rgba, maxColors)
}

export function processImageForLibrary(
  sourceBufferOrPath: string | Buffer,
  thumbDestPath: string,
  maxThumbEdge = 480
): { width: number; height: number; palette: string[]; thumbPath: string } {
  const img =
    typeof sourceBufferOrPath === 'string'
      ? nativeImage.createFromPath(sourceBufferOrPath)
      : nativeImage.createFromBuffer(sourceBufferOrPath)

  if (img.isEmpty()) {
    return {
      width: 0,
      height: 0,
      palette: [],
      thumbPath: typeof sourceBufferOrPath === 'string' ? sourceBufferOrPath : ''
    }
  }

  const { width, height } = img.getSize()
  const palette = extractPaletteFromNativeImage(img, 6)

  const longest = Math.max(width, height, 1)
  const thumbImg =
    longest > maxThumbEdge
      ? img.resize(
          width >= height
            ? { width: maxThumbEdge, quality: 'good' }
            : { height: maxThumbEdge, quality: 'good' }
        )
      : img

  const jpgBuf = thumbImg.toJPEG(85)
  atomicWriteFileSync(thumbDestPath, jpgBuf)

  return {
    width,
    height,
    palette,
    thumbPath: thumbDestPath
  }
}

export function resizeImageToVisionDataUrl(filePath: string, maxEdgePx = 1536): string {
  const img = nativeImage.createFromPath(filePath)
  if (img.isEmpty()) {
    throw new Error('无法读取该图片文件，请确认格式为 PNG / JPG / WEBP')
  }
  const { width, height } = img.getSize()
  const longest = Math.max(width, height, 1)
  const cap = Math.max(512, Math.min(2048, maxEdgePx))

  const scaled =
    longest > cap
      ? img.resize(
          width >= height
            ? { width: cap, quality: 'best' }
            : { height: cap, quality: 'best' }
        )
      : img

  const jpeg = scaled.toJPEG(86)
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

export async function extractArtworkThumbnail(
  sourcePath: string,
  targetThumbPath: string
): Promise<string | null> {
  // 1. Prefer sibling exported PNG/JPG preview (very common for SAI2 artists)
  const parsed = path.parse(sourcePath)
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const sibling = path.join(parsed.dir, `${parsed.name}${ext}`)
    if (fs.existsSync(sibling)) {
      const img = nativeImage.createFromPath(sibling)
      if (!img.isEmpty()) {
        const { width, height } = img.getSize()
        const resized =
          Math.max(width, height) > 360
            ? img.resize(width >= height ? { width: 360 } : { height: 360 })
            : img
        atomicWriteFileSync(targetThumbPath, resized.toPNG())
        return targetThumbPath
      }
    }
  }

  // 2. Ask Windows Shell Thumbnail provider natively (works if SAI2 shell preview is installed)
  try {
    const shellThumb = await nativeImage.createThumbnailFromPath(sourcePath, {
      width: 320,
      height: 320
    })
    if (!shellThumb.isEmpty()) {
      atomicWriteFileSync(targetThumbPath, shellThumb.toPNG())
      return targetThumbPath
    }
  } catch {
    // Expected when Windows has no registered thumbnail handler for .sai2
  }

  return null
}

/**
 * Creates a crisp warm terracotta studio icon programmatically (32x32 BGRA)
 * so tray & window icons always render cleanly without external asset paths breaking.
 */
export function createStudioIcon(size = 32): NativeImage {
  const buf = Buffer.alloc(size * size * 4)
  const cx = size / 2
  const cy = size / 2
  const rOuter = size * 0.44
  const rHole = size * 0.12
  const hx = cx + size * 0.16
  const hy = cy + size * 0.14

  const setPx = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    const idx = (y * size + x) * 4
    buf[idx] = b
    buf[idx + 1] = g
    buf[idx + 2] = r
    buf[idx + 3] = a
  }

  const paintDots = [
    { x: cx - size * 0.18, y: cy - size * 0.12, r: 247, g: 243, b: 236 }, // cream
    { x: cx + size * 0.02, y: cy - size * 0.2, r: 200, g: 146, b: 72 },   // ochre
    { x: cx + size * 0.2, y: cy - size * 0.06, r: 111, g: 134, b: 118 },  // sage
    { x: cx - size * 0.14, y: cy + size * 0.14, r: 91, g: 110, b: 130 }   // indigo
  ]

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const dist = Math.hypot(dx, dy)
      const hDist = Math.hypot(x + 0.5 - hx, y + 0.5 - hy)

      if (dist <= rOuter && hDist >= rHole) {
        const edgeAlpha = Math.max(0, Math.min(1, (rOuter - dist) * 1.4))
        const holeAlpha = Math.max(0, Math.min(1, (hDist - rHole) * 1.4))
        const alpha = Math.round(Math.min(edgeAlpha, holeAlpha) * 255)

        // Base warm terracotta clay (#B86B52)
        let pr = 184
        let pg = 107
        let pb = 82

        for (const dot of paintDots) {
          if (Math.hypot(x + 0.5 - dot.x, y + 0.5 - dot.y) <= size * 0.085) {
            pr = dot.r
            pg = dot.g
            pb = dot.b
          }
        }
        setPx(x, y, pr, pg, pb, alpha)
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}
