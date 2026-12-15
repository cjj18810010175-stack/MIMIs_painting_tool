import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import chokidar, { type FSWatcher } from 'chokidar'
import type { BackupPolicyConfig, BackupSnapshot, BackupStatus } from '@shared/types'
import { DbService } from './db-service'
import {
  atomicCopyFile,
  computeFileSha256,
  createSafeSlug,
  getStudioDirectories
} from './storage-service'

export type ThumbnailExtractor = (sourcePath: string, targetThumbPath: string) => Promise<string | null>

export interface BackupServiceOptions {
  dataRoot: string
  db: DbService
  policy: BackupPolicyConfig
  extractThumbnail?: ThumbnailExtractor
  now?: () => Date
  onUpdate?: (status: BackupStatus) => void
}

function formatTimestampForFilename(date: Date): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '_',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
    '_',
    pad(date.getMilliseconds(), 3)
  ].join('')
}

function makeArtworkId(sourcePath: string): string {
  const normalized = process.platform === 'win32' ? path.resolve(sourcePath).toLowerCase() : path.resolve(sourcePath)
  return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16)
}

export class BackupService {
  private readonly dataRoot: string
  private readonly db: DbService
  private policy: BackupPolicyConfig
  private readonly extractThumbnail?: ThumbnailExtractor
  private readonly now: () => Date
  private readonly onUpdate?: (status: BackupStatus) => void
  private watcher: FSWatcher | null = null
  private inFlight = new Set<string>()
  private lastEventAt: string | null = null
  private lastEventMessage: string | null = null

  constructor(options: BackupServiceOptions) {
    this.dataRoot = path.resolve(options.dataRoot)
    this.db = options.db
    this.policy = structuredClone(options.policy)
    this.extractThumbnail = options.extractThumbnail
    this.now = options.now ?? (() => new Date())
    this.onUpdate = options.onUpdate
  }

  getStatus(): BackupStatus {
    const totals = this.db.getBackupTotals()
    return {
      isWatching: this.watcher !== null && this.policy.enabled,
      watchedFolders: [...this.policy.watchedFolders],
      totalArtworks: totals.totalArtworks,
      totalSnapshots: totals.totalSnapshots,
      totalBytes: totals.totalBytes,
      quotaBytes: Math.max(1, this.policy.maxTotalStorageGb) * 1024 * 1024 * 1024,
      lastEventAt: this.lastEventAt,
      lastEventMessage: this.lastEventMessage
    }
  }

  async updatePolicy(policy: BackupPolicyConfig): Promise<void> {
    this.policy = structuredClone(policy)
    await this.restart()
  }

  async start(): Promise<void> {
    await this.stop()
    if (!this.policy.enabled) {
      this.emitUpdate()
      return
    }

    const validFolders = this.policy.watchedFolders.filter((folder) => {
      try {
        return folder && fs.existsSync(folder) && fs.statSync(folder).isDirectory()
      } catch {
        return false
      }
    })

    if (validFolders.length === 0) {
      this.emitUpdate()
      return
    }

    this.watcher = chokidar.watch(validFolders, {
      persistent: true,
      ignoreInitial: true,
      depth: 5,
      awaitWriteFinish: {
        stabilityThreshold: 1200,
        pollInterval: 200
      }
    })

    const handleFileEvent = (filePath: string) => {
      if (!this.isMatchingArtworkFile(filePath)) return
      void this.captureFile(filePath, { force: false })
    }

    this.watcher.on('add', handleFileEvent)
    this.watcher.on('change', handleFileEvent)

    this.lastEventAt = this.now().toISOString()
    this.lastEventMessage = `已开始守护 ${validFolders.length} 个画稿目录`
    this.emitUpdate()
  }

  async restart(): Promise<void> {
    await this.start()
  }

  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close()
      this.watcher = null
    }
  }

  isMatchingArtworkFile(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase()
    const allowed = this.policy.extensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`))
    if (!allowed.includes(ext)) return false

    // Never watch files inside our own sai2_backups folder to avoid recursion
    const dirs = getStudioDirectories(this.dataRoot)
    const resolvedFile = path.resolve(filePath).toLowerCase()
    const resolvedBackups = path.resolve(dirs.sai2Backups).toLowerCase()
    if (resolvedFile.startsWith(resolvedBackups)) return false

    return true
  }

  async scanWatchedFolders(): Promise<{ scanned: number; created: number }> {
    let scanned = 0
    let created = 0

    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 5) return
      let entries: fs.Dirent[]
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          await walk(full, depth + 1)
        } else if (entry.isFile() && this.isMatchingArtworkFile(full)) {
          scanned += 1
          const snap = await this.captureFile(full, { force: false })
          if (snap) created += 1
        }
      }
    }

    for (const folder of this.policy.watchedFolders) {
      if (folder && fs.existsSync(folder)) {
        await walk(folder, 0)
      }
    }

    this.lastEventAt = this.now().toISOString()
    this.lastEventMessage = `扫描完成：发现 ${scanned} 份画稿，新增 ${created} 份快照`
    this.emitUpdate()
    return { scanned, created }
  }

  async captureFile(
    sourcePath: string,
    options: { force?: boolean; note?: string; star?: boolean } = {}
  ): Promise<BackupSnapshot | null> {
    const resolved = path.resolve(sourcePath)
    if (!fs.existsSync(resolved)) return null
    if (this.inFlight.has(resolved)) return null

    this.inFlight.add(resolved)
    try {
      const stat = await fs.promises.stat(resolved)
      if (!stat.isFile()) return null

      const artworkId = makeArtworkId(resolved)
      const ext = path.extname(resolved).toLowerCase()
      const displayName = path.basename(resolved)
      const dirs = getStudioDirectories(this.dataRoot)
      const artworkBackupDir = path.join(dirs.sai2Backups, `${createSafeSlug(path.parse(displayName).name, 28)}_${artworkId}`)

      // Ensure artwork record exists even if throttled
      let thumbPath: string | null = null
      if (this.extractThumbnail) {
        const candidateThumb = path.join(artworkBackupDir, 'cover.png')
        try {
          thumbPath = await this.extractThumbnail(resolved, candidateThumb)
        } catch {
          thumbPath = null
        }
      }

      this.db.upsertBackupArtwork({
        id: artworkId,
        sourcePath: resolved,
        displayName,
        ext,
        thumbPath,
        lastBackedUpAt: null
      })

      const latest = this.db.getLatestSnapshotByArtwork(artworkId)
      const nowDate = this.now()

      if (!options.force && latest) {
        const elapsedMs = nowDate.getTime() - new Date(latest.createdAt).getTime()
        const throttleMs = Math.max(0, this.policy.throttleMinutes) * 60_000
        if (elapsedMs < throttleMs) {
          return null
        }
      }

      const contentHash = await computeFileSha256(resolved)
      if (!options.force && latest && latest.contentHash === contentHash) {
        return null
      }

      const stamp = formatTimestampForFilename(nowDate)
      const snapshotFileName = `${stamp}${ext}`
      const snapshotPath = path.join(artworkBackupDir, snapshotFileName)

      await atomicCopyFile(resolved, snapshotPath)

      const snapshot: BackupSnapshot = {
        id: crypto.randomUUID(),
        artworkId,
        snapshotPath,
        fileSize: stat.size,
        contentHash,
        isStarred: Boolean(options.star),
        note: options.note ?? (options.force ? '手动里程碑快照' : '自动保存快照'),
        createdAt: nowDate.toISOString()
      }

      this.db.insertBackupSnapshot(snapshot)
      this.enforceRetention(artworkId)

      this.lastEventAt = nowDate.toISOString()
      this.lastEventMessage = `已为《${displayName}》保存防崩快照`
      this.emitUpdate()
      return snapshot
    } finally {
      this.inFlight.delete(resolved)
    }
  }

  enforceRetention(artworkId?: string): { deletedCount: number; freedBytes: number } {
    let deletedCount = 0
    let freedBytes = 0

    const removeSnapshot = (snap: BackupSnapshot): void => {
      try {
        if (fs.existsSync(snap.snapshotPath)) {
          fs.unlinkSync(snap.snapshotPath)
        }
      } catch {
        // ignore missing file
      }
      this.db.deleteSnapshot(snap.id)
      deletedCount += 1
      freedBytes += snap.fileSize
    }

    // 1. Per-artwork retention limit (never auto-deletes starred snapshots)
    const maxPerArtwork = Math.max(1, this.policy.maxSnapshotsPerArtwork)
    const artworkIds = artworkId
      ? [artworkId]
      : this.db.listBackupArtworks().map((a) => a.id)

    for (const id of artworkIds) {
      const unstarred = this.db.listUnstarredSnapshotsOldestFirst(id)
      if (unstarred.length > maxPerArtwork) {
        const overflow = unstarred.length - maxPerArtwork
        for (let i = 0; i < overflow; i++) {
          removeSnapshot(unstarred[i])
        }
      }
    }

    // 2. Global storage quota (default 10GB), rolling eviction of oldest unstarred snapshots
    //    Never delete starred snapshots or the sole remaining snapshot of an artwork
    const quotaBytes = Math.max(1, this.policy.maxTotalStorageGb) * 1024 * 1024 * 1024
    let totals = this.db.getBackupTotals()
    if (totals.totalBytes > quotaBytes) {
      const allUnstarred = this.db.listUnstarredSnapshotsOldestFirst()
      const artworkCounts = new Map<string, number>()
      for (const art of this.db.listBackupArtworks()) {
        artworkCounts.set(art.id, art.snapshotCount)
      }

      for (const snap of allUnstarred) {
        if (totals.totalBytes <= quotaBytes) break
        const count = artworkCounts.get(snap.artworkId) ?? 0
        if (count <= 1) continue // keep at least 1 snapshot per artwork
        removeSnapshot(snap)
        artworkCounts.set(snap.artworkId, count - 1)
        totals.totalBytes -= snap.fileSize
      }
    }

    return { deletedCount, freedBytes }
  }

  deleteSnapshot(snapshotId: string): boolean {
    const snap = this.db.deleteSnapshot(snapshotId)
    if (!snap) return false
    try {
      if (fs.existsSync(snap.snapshotPath)) {
        fs.unlinkSync(snap.snapshotPath)
      }
    } catch {
      // ignore missing file
    }
    this.emitUpdate()
    return true
  }

  async restoreSnapshotAsCopy(snapshotId: string, targetDir?: string): Promise<string> {
    const snap = this.db.getSnapshotById(snapshotId)
    if (!snap) throw new Error('未找到该历史快照')
    if (!fs.existsSync(snap.snapshotPath)) throw new Error('快照文件已不在磁盘上')

    const artwork = this.db.getBackupArtworkById(snap.artworkId)
    const parsed = path.parse(artwork?.sourcePath ?? snap.snapshotPath)
    const destDir = targetDir ?? (fs.existsSync(parsed.dir) ? parsed.dir : getStudioDirectories(this.dataRoot).exports)
    const stamp = formatTimestampForFilename(new Date(snap.createdAt)).slice(0, 15)
    const restoreName = `${parsed.name}_恢复_${stamp}${parsed.ext}`
    const destPath = path.join(destDir, restoreName)

    await atomicCopyFile(snap.snapshotPath, destPath)
    return destPath
  }

  private emitUpdate(): void {
    if (this.onUpdate) {
      this.onUpdate(this.getStatus())
    }
  }
}
