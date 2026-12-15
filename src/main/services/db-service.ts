import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import type {
  AiInspirationItem,
  ArtReviewRecord,
  ArtReviewSummary,
  BackupArtwork,
  BackupSnapshot,
  CharacterCard,
  CommissionOrder,
  InspirationTagSelection,
  MaterialItem,
  OrderStage,
  PinboardItem,
  ReviewArtStyle,
  ReviewStage,
  ReviewTone
} from '@shared/types'
import { EMPTY_CHARACTER_CARD } from '@shared/types'
import { atomicWriteFileSync } from './storage-service'

let sqlJsPromise: Promise<SqlJsStatic> | null = null

function resolveSqlWasmPath(): string {
  const candidates: string[] = []
  try {
    const req = createRequire(import.meta.url)
    candidates.push(req.resolve('sql.js/dist/sql-wasm.wasm'))
  } catch {
    // ignore
  }
  candidates.push(
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.resourcesPath ?? '', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
  )
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate
    }
  }
  return path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
}

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = resolveSqlWasmPath()
    sqlJsPromise = initSqlJs({
      locateFile: () => wasmPath
    })
  }
  return sqlJsPromise
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export class DbService {
  private db!: Database
  private readonly dbFilePath: string

  private constructor(db: Database, dbFilePath: string) {
    this.db = db
    this.dbFilePath = dbFilePath
  }

  static async open(dbFilePath: string): Promise<DbService> {
    const SQL = await getSqlJs()
    let db: Database
    if (fs.existsSync(dbFilePath)) {
      const fileBuffer = fs.readFileSync(dbFilePath)
      db = new SQL.Database(fileBuffer)
    } else {
      db = new SQL.Database()
    }
    const service = new DbService(db, dbFilePath)
    service.migrate()
    service.persist()
    return service
  }

  private migrate(): void {
    this.db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS materials (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        file_path TEXT NOT NULL,
        thumb_path TEXT NOT NULL,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        file_size INTEGER NOT NULL DEFAULT 0,
        tags_json TEXT NOT NULL DEFAULT '[]',
        palette_json TEXT NOT NULL DEFAULT '[]',
        source_type TEXT NOT NULL DEFAULT 'local',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_inspirations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        file_path TEXT NOT NULL,
        thumb_path TEXT NOT NULL,
        zh_description TEXT NOT NULL,
        selected_tags_json TEXT NOT NULL,
        translated_prompt TEXT NOT NULL,
        model_used TEXT NOT NULL,
        palette_json TEXT NOT NULL DEFAULT '[]',
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backup_artworks (
        id TEXT PRIMARY KEY,
        source_path TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        ext TEXT NOT NULL,
        thumb_path TEXT,
        last_backed_up_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backup_snapshots (
        id TEXT PRIMARY KEY,
        artwork_id TEXT NOT NULL,
        snapshot_path TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        content_hash TEXT NOT NULL,
        is_starred INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (artwork_id) REFERENCES backup_artworks(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_snapshots_artwork_created
        ON backup_snapshots(artwork_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS pinboard_items (
        id TEXT PRIMARY KEY,
        source_kind TEXT NOT NULL,
        source_id TEXT,
        file_path TEXT NOT NULL,
        label TEXT NOT NULL,
        is_ai_isolated INTEGER NOT NULL DEFAULT 0,
        x REAL NOT NULL DEFAULT 40,
        y REAL NOT NULL DEFAULT 40,
        width REAL NOT NULL DEFAULT 280,
        height REAL NOT NULL DEFAULT 280,
        flip_x INTEGER NOT NULL DEFAULT 0,
        grayscale INTEGER NOT NULL DEFAULT 0,
        z_index INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        client_name TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT '米画师',
        order_type TEXT NOT NULL DEFAULT '私稿',
        stage TEXT NOT NULL DEFAULT 'queued',
        price REAL NOT NULL DEFAULT 0,
        deposit_paid REAL NOT NULL DEFAULT 0,
        final_paid INTEGER NOT NULL DEFAULT 0,
        deadline TEXT,
        character_card_json TEXT NOT NULL DEFAULT '{}',
        ref_images_json TEXT NOT NULL DEFAULT '[]',
        sai2_folder TEXT,
        raw_chat_text TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS art_reviews (
        id TEXT PRIMARY KEY,
        order_id TEXT,
        order_label TEXT NOT NULL DEFAULT '',
        image_path TEXT NOT NULL,
        art_style TEXT NOT NULL,
        stage TEXT NOT NULL,
        tone TEXT NOT NULL DEFAULT 'gentle',
        summary_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
    `)

    // Forward-compatible column migrations for existing M1 databases
    this.ensureColumn('orders', 'final_paid', 'INTEGER NOT NULL DEFAULT 0')
    this.ensureColumn('orders', 'ref_images_json', "TEXT NOT NULL DEFAULT '[]'")
    this.ensureColumn('orders', 'raw_chat_text', "TEXT NOT NULL DEFAULT ''")
    this.ensureColumn('art_reviews', 'order_label', "TEXT NOT NULL DEFAULT ''")
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.queryAll<{ name: string }>(`PRAGMA table_info(${table})`)
    if (!cols.some((c) => c.name === column)) {
      this.db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }

  persist(): void {
    const data = this.db.export()
    atomicWriteFileSync(this.dbFilePath, Buffer.from(data))
  }

  close(): void {
    this.persist()
    this.db.close()
  }

  private queryAll<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params as (string | number | Uint8Array | null)[])
      const rows: T[] = []
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T)
      }
      return rows
    } finally {
      stmt.free()
    }
  }

  private queryOne<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): T | null {
    const rows = this.queryAll<T>(sql, params)
    return rows[0] ?? null
  }

  private run(sql: string, params: unknown[] = []): void {
    const stmt = this.db.prepare(sql)
    try {
      stmt.run(params as (string | number | Uint8Array | null)[])
    } finally {
      stmt.free()
    }
  }

  // ---------- Materials ----------

  private mapMaterial(row: Record<string, unknown>): MaterialItem {
    return {
      id: String(row.id),
      title: String(row.title),
      filePath: String(row.file_path),
      thumbPath: String(row.thumb_path),
      width: Number(row.width ?? 0),
      height: Number(row.height ?? 0),
      fileSize: Number(row.file_size ?? 0),
      tags: safeJsonParse<string[]>(row.tags_json, []),
      palette: safeJsonParse<string[]>(row.palette_json, []),
      sourceType: (row.source_type as MaterialItem['sourceType']) ?? 'local',
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at)
    }
  }

  listMaterials(search?: string, tag?: string): MaterialItem[] {
    const rows = this.queryAll('SELECT * FROM materials ORDER BY created_at DESC')
    let items = rows.map((r) => this.mapMaterial(r))

    if (tag && tag.trim()) {
      const needle = tag.trim().toLowerCase()
      items = items.filter((item) => item.tags.some((t) => t.toLowerCase() === needle))
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase()
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.notes.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q))
      )
    }

    return items
  }

  getMaterialById(id: string): MaterialItem | null {
    const row = this.queryOne('SELECT * FROM materials WHERE id = ?', [id])
    return row ? this.mapMaterial(row) : null
  }

  insertMaterial(item: MaterialItem): MaterialItem {
    this.run(
      `INSERT INTO materials (id, title, file_path, thumb_path, width, height, file_size, tags_json, palette_json, source_type, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.title,
        item.filePath,
        item.thumbPath,
        item.width,
        item.height,
        item.fileSize,
        JSON.stringify(item.tags),
        JSON.stringify(item.palette),
        item.sourceType,
        item.notes,
        item.createdAt
      ]
    )
    this.persist()
    return item
  }

  updateMaterial(
    id: string,
    patch: Partial<Pick<MaterialItem, 'title' | 'tags' | 'notes' | 'palette'>>
  ): MaterialItem | null {
    const existing = this.getMaterialById(id)
    if (!existing) return null
    const updated: MaterialItem = {
      ...existing,
      ...patch
    }
    this.run(
      `UPDATE materials SET title = ?, tags_json = ?, notes = ?, palette_json = ? WHERE id = ?`,
      [
        updated.title,
        JSON.stringify(updated.tags),
        updated.notes,
        JSON.stringify(updated.palette),
        id
      ]
    )
    this.persist()
    return updated
  }

  deleteMaterial(id: string): MaterialItem | null {
    const existing = this.getMaterialById(id)
    if (!existing) return null
    this.run('DELETE FROM materials WHERE id = ?', [id])
    this.persist()
    return existing
  }

  // ---------- AI Inspirations (Strictly Isolated) ----------

  private mapInspiration(row: Record<string, unknown>): AiInspirationItem {
    return {
      id: String(row.id),
      title: String(row.title),
      filePath: String(row.file_path),
      thumbPath: String(row.thumb_path),
      zhDescription: String(row.zh_description),
      selectedTags: safeJsonParse<InspirationTagSelection>(row.selected_tags_json, {
        style: 'cel-anime',
        composition: 'half-body',
        lighting: 'rim-backlight',
        colorTone: 'morandi',
        aspectRatio: '3:4'
      }),
      translatedPrompt: String(row.translated_prompt),
      modelUsed: String(row.model_used),
      palette: safeJsonParse<string[]>(row.palette_json, []),
      width: Number(row.width ?? 0),
      height: Number(row.height ?? 0),
      createdAt: String(row.created_at),
      isAiIsolated: true
    }
  }

  listInspirations(): AiInspirationItem[] {
    const rows = this.queryAll('SELECT * FROM ai_inspirations ORDER BY created_at DESC')
    return rows.map((r) => this.mapInspiration(r))
  }

  getInspirationById(id: string): AiInspirationItem | null {
    const row = this.queryOne('SELECT * FROM ai_inspirations WHERE id = ?', [id])
    return row ? this.mapInspiration(row) : null
  }

  insertInspiration(item: AiInspirationItem): AiInspirationItem {
    this.run(
      `INSERT INTO ai_inspirations (id, title, file_path, thumb_path, zh_description, selected_tags_json, translated_prompt, model_used, palette_json, width, height, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.title,
        item.filePath,
        item.thumbPath,
        item.zhDescription,
        JSON.stringify(item.selectedTags),
        item.translatedPrompt,
        item.modelUsed,
        JSON.stringify(item.palette),
        item.width,
        item.height,
        item.createdAt
      ]
    )
    this.persist()
    return item
  }

  deleteInspiration(id: string): AiInspirationItem | null {
    const existing = this.getInspirationById(id)
    if (!existing) return null
    this.run('DELETE FROM ai_inspirations WHERE id = ?', [id])
    this.persist()
    return existing
  }

  // ---------- SAI2 Backups ----------

  upsertBackupArtwork(artwork: {
    id: string
    sourcePath: string
    displayName: string
    ext: string
    thumbPath: string | null
    lastBackedUpAt: string | null
  }): void {
    const existing = this.queryOne('SELECT id, thumb_path, last_backed_up_at FROM backup_artworks WHERE source_path = ?', [
      artwork.sourcePath
    ])
    if (existing) {
      this.run(
        `UPDATE backup_artworks
         SET display_name = ?, ext = ?, thumb_path = COALESCE(?, thumb_path), last_backed_up_at = COALESCE(?, last_backed_up_at)
         WHERE id = ?`,
        [artwork.displayName, artwork.ext, artwork.thumbPath, artwork.lastBackedUpAt, String(existing.id)]
      )
    } else {
      this.run(
        `INSERT INTO backup_artworks (id, source_path, display_name, ext, thumb_path, last_backed_up_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          artwork.id,
          artwork.sourcePath,
          artwork.displayName,
          artwork.ext,
          artwork.thumbPath,
          artwork.lastBackedUpAt,
          new Date().toISOString()
        ]
      )
    }
    this.persist()
  }

  getBackupArtworkBySourcePath(sourcePath: string): BackupArtwork | null {
    const row = this.queryOne(
      `SELECT a.*,
              COUNT(s.id) AS snapshot_count,
              COALESCE(SUM(s.file_size), 0) AS total_bytes
       FROM backup_artworks a
       LEFT JOIN backup_snapshots s ON s.artwork_id = a.id
       WHERE a.source_path = ?
       GROUP BY a.id`,
      [sourcePath]
    )
    return row ? this.mapBackupArtwork(row) : null
  }

  getBackupArtworkById(id: string): BackupArtwork | null {
    const row = this.queryOne(
      `SELECT a.*,
              COUNT(s.id) AS snapshot_count,
              COALESCE(SUM(s.file_size), 0) AS total_bytes
       FROM backup_artworks a
       LEFT JOIN backup_snapshots s ON s.artwork_id = a.id
       WHERE a.id = ?
       GROUP BY a.id`,
      [id]
    )
    return row ? this.mapBackupArtwork(row) : null
  }

  listBackupArtworks(): BackupArtwork[] {
    const rows = this.queryAll(
      `SELECT a.*,
              COUNT(s.id) AS snapshot_count,
              COALESCE(SUM(s.file_size), 0) AS total_bytes
       FROM backup_artworks a
       LEFT JOIN backup_snapshots s ON s.artwork_id = a.id
       GROUP BY a.id
       ORDER BY COALESCE(a.last_backed_up_at, a.created_at) DESC`
    )
    return rows.map((r) => this.mapBackupArtwork(r))
  }

  private mapBackupArtwork(row: Record<string, unknown>): BackupArtwork {
    const sourcePath = String(row.source_path)
    return {
      id: String(row.id),
      sourcePath,
      displayName: String(row.display_name),
      ext: String(row.ext),
      thumbPath: row.thumb_path ? String(row.thumb_path) : null,
      lastBackedUpAt: row.last_backed_up_at ? String(row.last_backed_up_at) : null,
      snapshotCount: Number(row.snapshot_count ?? 0),
      totalBytes: Number(row.total_bytes ?? 0),
      existsOnDisk: fs.existsSync(sourcePath)
    }
  }

  private mapSnapshot(row: Record<string, unknown>): BackupSnapshot {
    return {
      id: String(row.id),
      artworkId: String(row.artwork_id),
      snapshotPath: String(row.snapshot_path),
      fileSize: Number(row.file_size ?? 0),
      contentHash: String(row.content_hash),
      isStarred: Boolean(row.is_starred),
      note: String(row.note ?? ''),
      createdAt: String(row.created_at)
    }
  }

  insertBackupSnapshot(snapshot: BackupSnapshot): BackupSnapshot {
    this.run(
      `INSERT INTO backup_snapshots (id, artwork_id, snapshot_path, file_size, content_hash, is_starred, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        snapshot.id,
        snapshot.artworkId,
        snapshot.snapshotPath,
        snapshot.fileSize,
        snapshot.contentHash,
        snapshot.isStarred ? 1 : 0,
        snapshot.note,
        snapshot.createdAt
      ]
    )
    this.run('UPDATE backup_artworks SET last_backed_up_at = ? WHERE id = ?', [
      snapshot.createdAt,
      snapshot.artworkId
    ])
    this.persist()
    return snapshot
  }

  listSnapshotsByArtwork(artworkId: string): BackupSnapshot[] {
    const rows = this.queryAll(
      'SELECT * FROM backup_snapshots WHERE artwork_id = ? ORDER BY created_at DESC',
      [artworkId]
    )
    return rows.map((r) => this.mapSnapshot(r))
  }

  getSnapshotById(id: string): BackupSnapshot | null {
    const row = this.queryOne('SELECT * FROM backup_snapshots WHERE id = ?', [id])
    return row ? this.mapSnapshot(row) : null
  }

  getLatestSnapshotByArtwork(artworkId: string): BackupSnapshot | null {
    const row = this.queryOne(
      'SELECT * FROM backup_snapshots WHERE artwork_id = ? ORDER BY created_at DESC LIMIT 1',
      [artworkId]
    )
    return row ? this.mapSnapshot(row) : null
  }

  toggleSnapshotStar(id: string): BackupSnapshot | null {
    const snap = this.getSnapshotById(id)
    if (!snap) return null
    const next = snap.isStarred ? 0 : 1
    this.run('UPDATE backup_snapshots SET is_starred = ? WHERE id = ?', [next, id])
    this.persist()
    return { ...snap, isStarred: Boolean(next) }
  }

  updateSnapshotNote(id: string, note: string): BackupSnapshot | null {
    const snap = this.getSnapshotById(id)
    if (!snap) return null
    this.run('UPDATE backup_snapshots SET note = ? WHERE id = ?', [note, id])
    this.persist()
    return { ...snap, note }
  }

  deleteSnapshot(id: string): BackupSnapshot | null {
    const snap = this.getSnapshotById(id)
    if (!snap) return null
    this.run('DELETE FROM backup_snapshots WHERE id = ?', [id])
    this.persist()
    return snap
  }

  listUnstarredSnapshotsOldestFirst(artworkId?: string): BackupSnapshot[] {
    const rows = artworkId
      ? this.queryAll(
          'SELECT * FROM backup_snapshots WHERE artwork_id = ? AND is_starred = 0 ORDER BY created_at ASC',
          [artworkId]
        )
      : this.queryAll('SELECT * FROM backup_snapshots WHERE is_starred = 0 ORDER BY created_at ASC')
    return rows.map((r) => this.mapSnapshot(r))
  }

  getBackupTotals(): { totalArtworks: number; totalSnapshots: number; totalBytes: number } {
    const artRow = this.queryOne('SELECT COUNT(*) AS cnt FROM backup_artworks')
    const snapRow = this.queryOne(
      'SELECT COUNT(*) AS cnt, COALESCE(SUM(file_size), 0) AS total_bytes FROM backup_snapshots'
    )
    return {
      totalArtworks: Number(artRow?.cnt ?? 0),
      totalSnapshots: Number(snapRow?.cnt ?? 0),
      totalBytes: Number(snapRow?.total_bytes ?? 0)
    }
  }

  // ---------- Floating Pinboard ----------

  private mapPinboardItem(row: Record<string, unknown>): PinboardItem {
    return {
      id: String(row.id),
      sourceKind: row.source_kind as PinboardItem['sourceKind'],
      sourceId: row.source_id ? String(row.source_id) : null,
      filePath: String(row.file_path),
      label: String(row.label),
      isAiIsolated: Boolean(row.is_ai_isolated),
      x: Number(row.x ?? 40),
      y: Number(row.y ?? 40),
      width: Number(row.width ?? 280),
      height: Number(row.height ?? 280),
      flipX: Boolean(row.flip_x),
      grayscale: Boolean(row.grayscale),
      zIndex: Number(row.z_index ?? 1)
    }
  }

  listPinboardItems(): PinboardItem[] {
    const rows = this.queryAll('SELECT * FROM pinboard_items ORDER BY z_index ASC')
    return rows.map((r) => this.mapPinboardItem(r))
  }

  insertPinboardItem(item: PinboardItem): PinboardItem {
    this.run(
      `INSERT INTO pinboard_items (id, source_kind, source_id, file_path, label, is_ai_isolated, x, y, width, height, flip_x, grayscale, z_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.sourceKind,
        item.sourceId,
        item.filePath,
        item.label,
        item.isAiIsolated ? 1 : 0,
        item.x,
        item.y,
        item.width,
        item.height,
        item.flipX ? 1 : 0,
        item.grayscale ? 1 : 0,
        item.zIndex
      ]
    )
    this.persist()
    return item
  }

  updatePinboardItem(
    id: string,
    patch: Partial<Pick<PinboardItem, 'x' | 'y' | 'width' | 'height' | 'flipX' | 'grayscale' | 'zIndex' | 'label'>>
  ): PinboardItem | null {
    const existingRow = this.queryOne('SELECT * FROM pinboard_items WHERE id = ?', [id])
    if (!existingRow) return null
    const existing = this.mapPinboardItem(existingRow)
    const updated: PinboardItem = { ...existing, ...patch }
    this.run(
      `UPDATE pinboard_items
       SET x = ?, y = ?, width = ?, height = ?, flip_x = ?, grayscale = ?, z_index = ?, label = ?
       WHERE id = ?`,
      [
        updated.x,
        updated.y,
        updated.width,
        updated.height,
        updated.flipX ? 1 : 0,
        updated.grayscale ? 1 : 0,
        updated.zIndex,
        updated.label,
        id
      ]
    )
    this.persist()
    return updated
  }

  deletePinboardItem(id: string): void {
    this.run('DELETE FROM pinboard_items WHERE id = ?', [id])
    this.persist()
  }

  clearPinboard(): void {
    this.run('DELETE FROM pinboard_items')
    this.persist()
  }

  // ---------- M2: Commission Orders ----------

  private mapOrder(row: Record<string, unknown>): CommissionOrder {
    const parsedCard = safeJsonParse<Partial<CharacterCard>>(row.character_card_json, {})
    return {
      id: String(row.id),
      clientName: String(row.client_name),
      platform: String(row.platform ?? '米画师'),
      orderType: String(row.order_type ?? '私稿'),
      stage: (row.stage as OrderStage) ?? 'queued',
      price: Number(row.price ?? 0),
      depositPaid: Number(row.deposit_paid ?? 0),
      finalPaid: Boolean(row.final_paid),
      deadline: row.deadline ? String(row.deadline) : '',
      characterCard: {
        ...structuredClone(EMPTY_CHARACTER_CARD),
        ...parsedCard,
        accessories: Array.isArray(parsedCard.accessories) ? parsedCard.accessories : [],
        mustNotDo: Array.isArray(parsedCard.mustNotDo) ? parsedCard.mustNotDo : []
      },
      refImages: safeJsonParse<string[]>(row.ref_images_json, []),
      sai2Path: row.sai2_folder ? String(row.sai2_folder) : '',
      rawChatText: String(row.raw_chat_text ?? ''),
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }
  }

  listOrders(): CommissionOrder[] {
    const rows = this.queryAll(
      `SELECT * FROM orders ORDER BY
        CASE WHEN stage = 'delivered' THEN 1 ELSE 0 END ASC,
        CASE WHEN deadline IS NULL OR deadline = '' THEN 1 ELSE 0 END ASC,
        deadline ASC,
        updated_at DESC`
    )
    return rows.map((r) => this.mapOrder(r))
  }

  getOrderById(id: string): CommissionOrder | null {
    const row = this.queryOne('SELECT * FROM orders WHERE id = ?', [id])
    return row ? this.mapOrder(row) : null
  }

  insertOrder(order: CommissionOrder): CommissionOrder {
    this.run(
      `INSERT INTO orders (
        id, client_name, platform, order_type, stage, price, deposit_paid, final_paid,
        deadline, character_card_json, ref_images_json, sai2_folder, raw_chat_text, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id,
        order.clientName,
        order.platform,
        order.orderType,
        order.stage,
        order.price,
        order.depositPaid,
        order.finalPaid ? 1 : 0,
        order.deadline,
        JSON.stringify(order.characterCard),
        JSON.stringify(order.refImages),
        order.sai2Path,
        order.rawChatText,
        order.notes,
        order.createdAt,
        order.updatedAt
      ]
    )
    this.persist()
    return order
  }

  updateOrder(
    id: string,
    patch: Partial<Omit<CommissionOrder, 'id' | 'createdAt'>>
  ): CommissionOrder | null {
    const existing = this.getOrderById(id)
    if (!existing) return null
    const updated: CommissionOrder = {
      ...existing,
      ...patch,
      characterCard: patch.characterCard
        ? { ...existing.characterCard, ...patch.characterCard }
        : existing.characterCard,
      updatedAt: new Date().toISOString()
    }
    this.run(
      `UPDATE orders SET
        client_name = ?, platform = ?, order_type = ?, stage = ?,
        price = ?, deposit_paid = ?, final_paid = ?, deadline = ?,
        character_card_json = ?, ref_images_json = ?, sai2_folder = ?,
        raw_chat_text = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        updated.clientName,
        updated.platform,
        updated.orderType,
        updated.stage,
        updated.price,
        updated.depositPaid,
        updated.finalPaid ? 1 : 0,
        updated.deadline,
        JSON.stringify(updated.characterCard),
        JSON.stringify(updated.refImages),
        updated.sai2Path,
        updated.rawChatText,
        updated.notes,
        updated.updatedAt,
        id
      ]
    )
    this.persist()
    return updated
  }

  deleteOrder(id: string): CommissionOrder | null {
    const existing = this.getOrderById(id)
    if (!existing) return null
    this.run('DELETE FROM orders WHERE id = ?', [id])
    this.persist()
    return existing
  }

  // ---------- M2: Art Reviews ----------

  private mapArtReview(row: Record<string, unknown>): ArtReviewRecord {
    const parsedSummary = safeJsonParse<Partial<ArtReviewSummary>>(row.summary_json, {})
    return {
      id: String(row.id),
      orderId: row.order_id ? String(row.order_id) : null,
      orderLabel: String(row.order_label ?? ''),
      imagePath: String(row.image_path),
      artStyle: (row.art_style as ReviewArtStyle) ?? 'anime',
      stage: (row.stage as ReviewStage) ?? 'draft',
      tone: (row.tone as ReviewTone) ?? 'gentle',
      summary: {
        praise: Array.isArray(parsedSummary.praise) ? parsedSummary.praise : [],
        topSuggestions: Array.isArray(parsedSummary.topSuggestions)
          ? parsedSummary.topSuggestions
          : [],
        characterCheck: Array.isArray(parsedSummary.characterCheck)
          ? parsedSummary.characterCheck
          : [],
        overallEncouragement: String(parsedSummary.overallEncouragement ?? '')
      },
      createdAt: String(row.created_at)
    }
  }

  listArtReviews(): ArtReviewRecord[] {
    const rows = this.queryAll('SELECT * FROM art_reviews ORDER BY created_at DESC LIMIT 50')
    return rows.map((r) => this.mapArtReview(r))
  }

  insertArtReview(record: ArtReviewRecord): ArtReviewRecord {
    this.run(
      `INSERT INTO art_reviews (id, order_id, order_label, image_path, art_style, stage, tone, summary_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.orderId,
        record.orderLabel,
        record.imagePath,
        record.artStyle,
        record.stage,
        record.tone,
        JSON.stringify(record.summary),
        record.createdAt
      ]
    )
    this.persist()
    return record
  }

  deleteArtReview(id: string): void {
    this.run('DELETE FROM art_reviews WHERE id = ?', [id])
    this.persist()
  }
}
