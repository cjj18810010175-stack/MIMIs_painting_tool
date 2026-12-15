import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import type { AppConfig } from '@shared/types'
import { DEFAULT_APP_CONFIG } from '@shared/types'

export interface StudioDirectories {
  root: string
  materials: string
  materialsThumbs: string
  aiIsolated: string
  aiIsolatedThumbs: string
  sai2Backups: string
  orders: string
  exports: string
  dbFile: string
  configFile: string
}

export function getStudioDirectories(dataRoot: string): StudioDirectories {
  const root = path.resolve(dataRoot)
  return {
    root,
    materials: path.join(root, 'materials'),
    materialsThumbs: path.join(root, 'materials', 'thumbs'),
    aiIsolated: path.join(root, 'ai_inspiration_isolated'),
    aiIsolatedThumbs: path.join(root, 'ai_inspiration_isolated', 'thumbs'),
    sai2Backups: path.join(root, 'sai2_backups'),
    orders: path.join(root, 'orders'),
    exports: path.join(root, 'exports'),
    dbFile: path.join(root, 'studio.sqlite'),
    configFile: path.join(root, 'config.json')
  }
}

export function ensureStudioDirectories(dataRoot: string): StudioDirectories {
  const dirs = getStudioDirectories(dataRoot)
  const toCreate = [
    dirs.root,
    dirs.materials,
    dirs.materialsThumbs,
    dirs.aiIsolated,
    dirs.aiIsolatedThumbs,
    dirs.sai2Backups,
    dirs.orders,
    dirs.exports
  ]
  for (const dir of toCreate) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dirs
}

export function recommendDefaultDataRoot(documentsPath: string): string {
  // Prefer non-system drive D:\ on Windows to avoid filling C:\ with .sai2 snapshots
  if (process.platform === 'win32') {
    for (const drive of ['D:\\', 'E:\\', 'F:\\']) {
      try {
        if (fs.existsSync(drive)) {
          return path.join(drive, 'MIMI_Studio_Data')
        }
      } catch {
        // ignore inaccessible drive
      }
    }
  }
  return path.join(documentsPath, 'MIMI_Studio_Data')
}

export function atomicWriteFileSync(filePath: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmpPath, data)
  fs.renameSync(tmpPath, filePath)
}

export async function atomicCopyFile(srcPath: string, destPath: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(destPath), { recursive: true })
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`
  await fs.promises.copyFile(srcPath, tmpPath)
  await fs.promises.rename(tmpPath, destPath)
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

export function loadPointerDataRoot(userDataDir: string): string | null {
  const pointerFile = path.join(userDataDir, 'data-root.json')
  try {
    if (!fs.existsSync(pointerFile)) return null
    const raw = JSON.parse(fs.readFileSync(pointerFile, 'utf8')) as { dataRoot?: string }
    return typeof raw.dataRoot === 'string' && raw.dataRoot.trim() ? raw.dataRoot.trim() : null
  } catch {
    return null
  }
}

export function savePointerDataRoot(userDataDir: string, dataRoot: string): void {
  const pointerFile = path.join(userDataDir, 'data-root.json')
  atomicWriteFileSync(pointerFile, JSON.stringify({ dataRoot: path.resolve(dataRoot) }, null, 2))
}

export function loadAppConfigFile(dataRoot: string): AppConfig {
  const dirs = getStudioDirectories(dataRoot)
  try {
    if (!fs.existsSync(dirs.configFile)) {
      return {
        ...structuredClone(DEFAULT_APP_CONFIG),
        dataRoot: dirs.root
      }
    }
    const parsed = JSON.parse(fs.readFileSync(dirs.configFile, 'utf8')) as Partial<AppConfig>
    return {
      ...structuredClone(DEFAULT_APP_CONFIG),
      ...parsed,
      dataRoot: dirs.root,
      backup: {
        ...DEFAULT_APP_CONFIG.backup,
        ...(parsed.backup ?? {})
      },
      hotkeys: {
        ...DEFAULT_APP_CONFIG.hotkeys,
        ...(parsed.hotkeys ?? {})
      },
      updater: {
        ...DEFAULT_APP_CONFIG.updater,
        ...(parsed.updater ?? {})
      },
      ai: {
        text: { ...DEFAULT_APP_CONFIG.ai.text, ...(parsed.ai?.text ?? {}) },
        vision: { ...DEFAULT_APP_CONFIG.ai.vision, ...(parsed.ai?.vision ?? {}) },
        image: { ...DEFAULT_APP_CONFIG.ai.image, ...(parsed.ai?.image ?? {}) }
      }
    }
  } catch {
    return {
      ...structuredClone(DEFAULT_APP_CONFIG),
      dataRoot: dirs.root
    }
  }
}

export function saveAppConfigFile(config: AppConfig): void {
  const dirs = ensureStudioDirectories(config.dataRoot)
  // Strip any accidental key fields; secrets belong exclusively in SecretService
  const sanitized: AppConfig = {
    ...config,
    dataRoot: dirs.root,
    ai: {
      text: {
        baseUrl: config.ai.text.baseUrl,
        model: config.ai.text.model,
        hasApiKey: false
      },
      vision: {
        baseUrl: config.ai.vision.baseUrl,
        model: config.ai.vision.model,
        hasApiKey: false
      },
      image: {
        baseUrl: config.ai.image.baseUrl,
        model: config.ai.image.model,
        imageMode: config.ai.image.imageMode ?? 'images_api',
        hasApiKey: false
      }
    }
  }
  atomicWriteFileSync(dirs.configFile, JSON.stringify(sanitized, null, 2))
}

export function isPathWithinRoot(targetPath: string, allowedRoots: string[]): boolean {
  const resolvedTarget = path.resolve(targetPath)
  const normalizedTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget

  return allowedRoots.some((root) => {
    if (!root) return false
    const resolvedRoot = path.resolve(root)
    const normalizedRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot
    const withSep = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep
    return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(withSep)
  })
}

export function createSafeSlug(input: string, maxLen = 40): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, maxLen)
  return cleaned || 'untitled'
}
