import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ensureStudioDirectories } from '@main/services/storage-service'
import { DbService } from '@main/services/db-service'
import { BackupService } from '@main/services/backup-service'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mimi-backup-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('BackupService (.sai2 crash protection)', () => {
  it('enforces throttle, deduplication, star lock protection, per-artwork limit, and safe restore-as-copy', async () => {
    const dataRoot = makeTempDir()
    const sai2Dir = makeTempDir()
    const dirs = ensureStudioDirectories(dataRoot)
    const db = await DbService.open(dirs.dbFile)

    let currentMs = new Date('2026-12-15T10:00:00.000Z').getTime()
    const backup = new BackupService({
      dataRoot,
      db,
      now: () => new Date(currentMs),
      policy: {
        enabled: true,
        watchedFolders: [sai2Dir],
        extensions: ['.sai2', '.psd'],
        throttleMinutes: 5,
        maxSnapshotsPerArtwork: 2,
        maxTotalStorageGb: 10
      }
    })

    const artFile = path.join(sai2Dir, 'oc_commission.sai2')
    fs.writeFileSync(artFile, 'version-1-draft')

    // 1. Initial capture succeeds
    const snap1 = await backup.captureFile(artFile)
    expect(snap1).not.toBeNull()

    // 2. Modified within 2 minutes -> throttled (skipped)
    currentMs += 2 * 60_000
    fs.writeFileSync(artFile, 'version-2-too-soon')
    const snapThrottled = await backup.captureFile(artFile)
    expect(snapThrottled).toBeNull()

    // 3. After 6 minutes, identical content -> skipped; changed content -> captured
    currentMs += 4 * 60_000
    const snap2 = await backup.captureFile(artFile)
    expect(snap2).not.toBeNull()
    const snapSameHash = await backup.captureFile(artFile)
    expect(snapSameHash).toBeNull()

    // 4. Star snap1 as milestone so retention NEVER deletes it
    db.toggleSnapshotStar(snap1!.id)

    // 5. Create snap3 and snap4 after throttle intervals -> max unstarred = 2, so snap2 should be evicted while starred snap1 survives!
    currentMs += 6 * 60_000
    fs.writeFileSync(artFile, 'version-3-lineart')
    const snap3 = await backup.captureFile(artFile)
    expect(snap3).not.toBeNull()

    currentMs += 6 * 60_000
    fs.writeFileSync(artFile, 'version-4-coloring')
    const snap4 = await backup.captureFile(artFile)
    expect(snap4).not.toBeNull()

    const remaining = db.listSnapshotsByArtwork(snap1!.artworkId)
    const remainingIds = remaining.map((s) => s.id)
    expect(remainingIds).toContain(snap1!.id) // starred survived!
    expect(remainingIds).toContain(snap3!.id)
    expect(remainingIds).toContain(snap4!.id)
    expect(remainingIds).not.toContain(snap2!.id) // oldest unstarred evicted!

    // 6. Restore snap1 as safe copy without overwriting original oc_commission.sai2
    const restoredPath = await backup.restoreSnapshotAsCopy(snap1!.id)
    expect(restoredPath).not.toBe(artFile)
    expect(fs.readFileSync(restoredPath, 'utf8')).toBe('version-1-draft')
    expect(fs.readFileSync(artFile, 'utf8')).toBe('version-4-coloring')

    db.close()
  })
})
