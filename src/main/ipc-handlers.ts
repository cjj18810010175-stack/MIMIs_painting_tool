import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import {
  app,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeImage,
  screen,
  shell
} from 'electron'
import { IPC } from '@shared/ipc-channels'
import type {
  AiChannelKey,
  AiInspirationItem,
  AppConfig,
  AppConfigUpdate,
  ArtReviewRecord,
  CommReplyScenario,
  CommissionOrder,
  DeliveryBundleRequest,
  DeliveryBundleResult,
  GenerateInspirationRequest,
  MaterialItem,
  PinboardItem,
  PinboardWindowState,
  PromoCopyRequest,
  RunArtReviewRequest,
  ScreenCaptureResult
} from '@shared/types'
import { EMPTY_CHARACTER_CARD } from '@shared/types'
import { UpdaterService } from './services/updater-service'
import { ASPECT_RATIO_SIZES } from '@shared/ai-presets'
import { WindowManager } from './windows'
import {
  atomicCopyFile,
  atomicWriteFileSync,
  createSafeSlug,
  ensureStudioDirectories,
  getStudioDirectories,
  recommendDefaultDataRoot
} from './services/storage-service'
import { SecretService } from './services/secret-service'
import { DbService } from './services/db-service'
import { BackupService } from './services/backup-service'
import { AiService } from './services/ai-service'
import { processImageForLibrary, resizeImageToVisionDataUrl } from './services/image-helper'

export interface StudioRuntimeContext {
  getConfig: () => AppConfig
  updateConfig: (patch: AppConfigUpdate) => Promise<AppConfig>
  getDb: () => DbService
  getBackup: () => BackupService
  getAi: () => AiService
  getSecrets: () => SecretService
  getUpdater: () => UpdaterService
  windows: WindowManager
}

export function registerIpcHandlers(ctx: StudioRuntimeContext): void {
  // ---------- App & Configuration ----------

  ipcMain.handle(IPC.APP_GET_DEFAULT_DATA_ROOT, () => {
    return recommendDefaultDataRoot(app.getPath('documents'))
  })

  ipcMain.handle(IPC.APP_GET_VERSION, () => {
    return app.getVersion()
  })

  ipcMain.handle(IPC.APP_PICK_ARTWORK_FILE, async (_event, title?: string) => {
    const parent = ctx.windows.getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: title ?? '选择关联的 SAI2 / PSD 画稿文件',
      properties: ['openFile'],
      filters: [{ name: '画稿工程文件', extensions: ['sai2', 'psd', 'sai', 'clip'] }]
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle(IPC.APP_GET_CONFIG, () => {
    return ctx.getConfig()
  })

  ipcMain.handle(IPC.APP_UPDATE_CONFIG, async (_event, patch: AppConfigUpdate) => {
    const next = await ctx.updateConfig(patch)
    ctx.windows.broadcast(IPC.EVENT_CONFIG_UPDATED, next)
    return next
  })

  ipcMain.handle(IPC.APP_PICK_FOLDER, async (_event, title?: string) => {
    const parent = ctx.windows.getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: title ?? '选择文件夹',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle(IPC.APP_PICK_IMAGE_FILES, async (_event, title?: string) => {
    const parent = ctx.windows.getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: title ?? '选择参考图片',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }]
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled) return []
    return result.filePaths
  })

  ipcMain.handle(IPC.APP_OPEN_IN_EXPLORER, async (_event, targetPath: string) => {
    if (!targetPath || !fs.existsSync(targetPath)) return false
    const stat = fs.statSync(targetPath)
    if (stat.isDirectory()) {
      await shell.openPath(targetPath)
    } else {
      shell.showItemInFolder(targetPath)
    }
    return true
  })

  ipcMain.handle(IPC.APP_GET_STATS, () => {
    const db = ctx.getDb()
    const backup = ctx.getBackup().getStatus()
    const orders = db.listOrders()
    const activeOrders = orders.filter((o) => o.stage !== 'delivered')
    return {
      materialCount: db.listMaterials().length,
      inspirationCount: db.listInspirations().length,
      pinboardCount: db.listPinboardItems().length,
      activeOrderCount: activeOrders.length,
      reviewCount: db.listArtReviews().length,
      backup
    }
  })

  // ---------- Materials ----------

  ipcMain.handle(IPC.MATERIALS_LIST, (_event, params?: { search?: string; tag?: string }) => {
    return ctx.getDb().listMaterials(params?.search, params?.tag)
  })

  ipcMain.handle(IPC.MATERIALS_IMPORT_FILES, async (_event, filePaths: string[]) => {
    const config = ctx.getConfig()
    const dirs = ensureStudioDirectories(config.dataRoot)
    const db = ctx.getDb()
    const imported: MaterialItem[] = []

    for (const srcPath of filePaths) {
      if (!srcPath || !fs.existsSync(srcPath)) continue
      const stat = fs.statSync(srcPath)
      if (!stat.isFile()) continue
      const parsed = path.parse(srcPath)
      const ext = parsed.ext.toLowerCase() || '.png'
      const id = crypto.randomUUID()
      const destName = `${Date.now()}_${createSafeSlug(parsed.name, 28)}_${id.slice(0, 6)}${ext}`
      const destPath = path.join(dirs.materials, destName)
      const thumbPath = path.join(dirs.materialsThumbs, `${id}.jpg`)

      await atomicCopyFile(srcPath, destPath)
      const info = processImageForLibrary(destPath, thumbPath)

      const item: MaterialItem = {
        id,
        title: parsed.name,
        filePath: destPath,
        thumbPath: info.thumbPath,
        width: info.width,
        height: info.height,
        fileSize: stat.size,
        tags: [],
        palette: info.palette,
        sourceType: 'local',
        notes: '',
        createdAt: new Date().toISOString()
      }
      db.insertMaterial(item)
      imported.push(item)
    }

    return imported
  })

  ipcMain.handle(IPC.MATERIALS_IMPORT_CLIPBOARD, async () => {
    const img = clipboard.readImage()
    if (img.isEmpty()) {
      throw new Error('剪贴板里当前没有图片，请先截图或复制图片再试')
    }
    const config = ctx.getConfig()
    const dirs = ensureStudioDirectories(config.dataRoot)
    const id = crypto.randomUUID()
    const pngBuf = img.toPNG()
    const destPath = path.join(dirs.materials, `clip_${Date.now()}_${id.slice(0, 6)}.png`)
    const thumbPath = path.join(dirs.materialsThumbs, `${id}.jpg`)

    atomicWriteFileSync(destPath, pngBuf)
    const info = processImageForLibrary(pngBuf, thumbPath)

    const item: MaterialItem = {
      id,
      title: `剪贴板素材 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`,
      filePath: destPath,
      thumbPath: info.thumbPath,
      width: info.width,
      height: info.height,
      fileSize: pngBuf.length,
      tags: ['剪贴板'],
      palette: info.palette,
      sourceType: 'clipboard',
      notes: '',
      createdAt: new Date().toISOString()
    }
    return ctx.getDb().insertMaterial(item)
  })

  ipcMain.handle(
    IPC.MATERIALS_UPDATE,
    (_event, id: string, patch: Partial<Pick<MaterialItem, 'title' | 'tags' | 'notes'>>) => {
      return ctx.getDb().updateMaterial(id, patch)
    }
  )

  ipcMain.handle(IPC.MATERIALS_DELETE, (_event, id: string) => {
    const deleted = ctx.getDb().deleteMaterial(id)
    if (deleted) {
      for (const p of [deleted.filePath, deleted.thumbPath]) {
        try {
          if (p && fs.existsSync(p)) fs.unlinkSync(p)
        } catch {
          // ignore
        }
      }
    }
    return Boolean(deleted)
  })

  ipcMain.handle(IPC.MATERIALS_AUTO_TAG, async (_event, id: string) => {
    const db = ctx.getDb()
    const item = db.getMaterialById(id)
    if (!item) throw new Error('未找到该素材')
    const config = ctx.getConfig()
    const dataUrl = resizeImageToVisionDataUrl(item.filePath, config.visionMaxEdgePx)
    const aiTags = await ctx.getAi().autoTagMaterial(dataUrl)
    const merged = Array.from(new Set([...item.tags, ...aiTags]))
    const updated = db.updateMaterial(id, { tags: merged })
    return updated ?? item
  })

  // ---------- AI Inspiration (STRICTLY ISOLATED) ----------

  ipcMain.handle(IPC.INSPIRATION_LIST, () => {
    return ctx.getDb().listInspirations()
  })

  ipcMain.handle(
    IPC.INSPIRATION_PREVIEW_PROMPT,
    async (_event, req: GenerateInspirationRequest) => {
      return ctx.getAi().buildInspirationPrompt(req.zhDescription, req.selectedTags)
    }
  )

  ipcMain.handle(IPC.INSPIRATION_GENERATE, async (_event, req: GenerateInspirationRequest) => {
    const config = ctx.getConfig()
    const dirs = ensureStudioDirectories(config.dataRoot)

    const promptResult = req.customPromptOverride?.trim()
      ? { prompt: req.customPromptOverride.trim(), usedAiTranslator: false }
      : await ctx.getAi().buildInspirationPrompt(req.zhDescription, req.selectedTags)

    const generated = await ctx
      .getAi()
      .generateInspirationImage(promptResult.prompt, req.selectedTags.aspectRatio)

    const id = crypto.randomUUID()
    const safeName = createSafeSlug(req.title?.trim() || req.zhDescription.trim() || 'ai_inspiration', 24)
    // Strictly saved in ai_inspiration_isolated/ — NEVER in materials/ or artworks/
    const destPath = path.join(
      dirs.aiIsolated,
      `AI_REF_${Date.now()}_${safeName}_${id.slice(0, 6)}${generated.ext}`
    )
    const thumbPath = path.join(dirs.aiIsolatedThumbs, `${id}.jpg`)

    atomicWriteFileSync(destPath, generated.buffer)
    const info = processImageForLibrary(generated.buffer, thumbPath)
    const fallbackSize = ASPECT_RATIO_SIZES[req.selectedTags.aspectRatio]

    const item: AiInspirationItem = {
      id,
      title: req.title?.trim() || req.zhDescription.trim().slice(0, 24) || 'AI 灵感参考',
      filePath: destPath,
      thumbPath: info.thumbPath,
      zhDescription: req.zhDescription.trim(),
      selectedTags: req.selectedTags,
      translatedPrompt: promptResult.prompt,
      modelUsed: generated.modelUsed,
      palette: info.palette,
      width: info.width || fallbackSize.width,
      height: info.height || fallbackSize.height,
      createdAt: new Date().toISOString(),
      isAiIsolated: true
    }

    return ctx.getDb().insertInspiration(item)
  })

  ipcMain.handle(IPC.INSPIRATION_DELETE, (_event, id: string) => {
    const deleted = ctx.getDb().deleteInspiration(id)
    if (deleted) {
      for (const p of [deleted.filePath, deleted.thumbPath]) {
        try {
          if (p && fs.existsSync(p)) fs.unlinkSync(p)
        } catch {
          // ignore
        }
      }
    }
    return Boolean(deleted)
  })

  // ---------- AI Utilities ----------

  ipcMain.handle(IPC.AI_TEST_CONNECTION, async (_event, channel: AiChannelKey) => {
    return ctx.getAi().testConnection(channel)
  })

  // ---------- SAI2 Crash-Protection Backups ----------

  ipcMain.handle(IPC.BACKUPS_GET_STATUS, () => {
    return ctx.getBackup().getStatus()
  })

  ipcMain.handle(IPC.BACKUPS_LIST_ARTWORKS, () => {
    return ctx.getDb().listBackupArtworks()
  })

  ipcMain.handle(IPC.BACKUPS_LIST_SNAPSHOTS, (_event, artworkId: string) => {
    return ctx.getDb().listSnapshotsByArtwork(artworkId)
  })

  ipcMain.handle(
    IPC.BACKUPS_TRIGGER_MANUAL,
    async (_event, sourcePath: string, note?: string, star?: boolean) => {
      return ctx.getBackup().captureFile(sourcePath, { force: true, note, star })
    }
  )

  ipcMain.handle(IPC.BACKUPS_SCAN_NOW, async () => {
    return ctx.getBackup().scanWatchedFolders()
  })

  ipcMain.handle(IPC.BACKUPS_TOGGLE_STAR, (_event, snapshotId: string) => {
    const updated = ctx.getDb().toggleSnapshotStar(snapshotId)
    ctx.windows.broadcast(IPC.EVENT_BACKUP_UPDATED, ctx.getBackup().getStatus())
    return updated
  })

  ipcMain.handle(IPC.BACKUPS_UPDATE_NOTE, (_event, snapshotId: string, note: string) => {
    return ctx.getDb().updateSnapshotNote(snapshotId, note)
  })

  ipcMain.handle(IPC.BACKUPS_DELETE_SNAPSHOT, (_event, snapshotId: string) => {
    return ctx.getBackup().deleteSnapshot(snapshotId)
  })

  ipcMain.handle(IPC.BACKUPS_RESTORE_COPY, async (_event, snapshotId: string) => {
    const restoredPath = await ctx.getBackup().restoreSnapshotAsCopy(snapshotId)
    shell.showItemInFolder(restoredPath)
    return restoredPath
  })

  // ---------- Floating Reference Pinboard ----------

  ipcMain.handle(IPC.PINBOARD_OPEN, () => {
    ctx.windows.openPinboardWindow(ctx.getConfig().pinboardBg)
    return ctx.windows.getPinboardState()
  })

  ipcMain.handle(IPC.PINBOARD_CLOSE, () => {
    ctx.windows.closePinboardWindow()
    return ctx.windows.getPinboardState()
  })

  ipcMain.handle(IPC.PINBOARD_TOGGLE, () => {
    ctx.windows.togglePinboardWindow()
    return ctx.windows.getPinboardState()
  })

  ipcMain.handle(IPC.PINBOARD_GET_STATE, () => {
    return ctx.windows.getPinboardState()
  })

  ipcMain.handle(
    IPC.PINBOARD_SET_WINDOW,
    async (_event, patch: Partial<Pick<PinboardWindowState, 'alwaysOnTop' | 'opacity' | 'bgMode'>>) => {
      const next = ctx.windows.updatePinboardWindowOptions(patch)
      if (patch.bgMode) {
        await ctx.updateConfig({ pinboardBg: patch.bgMode })
      }
      return next
    }
  )

  ipcMain.handle(IPC.PINBOARD_LIST_ITEMS, () => {
    return ctx.getDb().listPinboardItems()
  })

  const insertPinItem = (params: {
    sourceKind: PinboardItem['sourceKind']
    sourceId: string | null
    filePath: string
    label: string
    isAiIsolated: boolean
    width?: number
    height?: number
  }): PinboardItem => {
    const db = ctx.getDb()
    const existing = db.listPinboardItems()
    const maxZ = existing.reduce((m, i) => Math.max(m, i.zIndex), 0)
    const offset = (existing.length % 6) * 26

    let w = params.width ?? 280
    let h = params.height ?? 280
    if (w > 0 && h > 0) {
      const ratio = w / h
      const targetMax = 300
      if (ratio >= 1) {
        w = targetMax
        h = Math.max(120, Math.round(targetMax / ratio))
      } else {
        h = targetMax
        w = Math.max(120, Math.round(targetMax * ratio))
      }
    } else {
      w = 260
      h = 260
    }

    const item: PinboardItem = {
      id: crypto.randomUUID(),
      sourceKind: params.sourceKind,
      sourceId: params.sourceId,
      filePath: params.filePath,
      label: params.label,
      isAiIsolated: params.isAiIsolated,
      x: 24 + offset,
      y: 24 + offset,
      width: w,
      height: h,
      flipX: false,
      grayscale: false,
      zIndex: maxZ + 1
    }

    db.insertPinboardItem(item)
    ctx.windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, db.listPinboardItems())
    return item
  }

  ipcMain.handle(
    IPC.PINBOARD_ADD_ITEM,
    (_event, payload: { sourceKind: 'material' | 'ai_inspiration'; sourceId: string; openWindow?: boolean }) => {
      const db = ctx.getDb()
      let created: PinboardItem
      if (payload.sourceKind === 'ai_inspiration') {
        const insp = db.getInspirationById(payload.sourceId)
        if (!insp) throw new Error('未找到该 AI 灵感参考图')
        created = insertPinItem({
          sourceKind: 'ai_inspiration',
          sourceId: insp.id,
          filePath: insp.filePath,
          label: insp.title,
          isAiIsolated: true,
          width: insp.width,
          height: insp.height
        })
      } else {
        const mat = db.getMaterialById(payload.sourceId)
        if (!mat) throw new Error('未找到该本地素材')
        created = insertPinItem({
          sourceKind: 'material',
          sourceId: mat.id,
          filePath: mat.filePath,
          label: mat.title,
          isAiIsolated: false,
          width: mat.width,
          height: mat.height
        })
      }

      if (payload.openWindow !== false) {
        ctx.windows.openPinboardWindow(ctx.getConfig().pinboardBg)
      }
      return created
    }
  )

  ipcMain.handle(IPC.PINBOARD_ADD_FROM_CLIPBOARD, () => {
    const img = clipboard.readImage()
    if (img.isEmpty()) {
      throw new Error('剪贴板里没有图片（可在 SAI2 或浏览器中先截图/复制图片）')
    }
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const id = crypto.randomUUID()
    const pngBuf = img.toPNG()
    const destPath = path.join(dirs.materials, `pin_clip_${Date.now()}_${id.slice(0, 6)}.png`)
    atomicWriteFileSync(destPath, pngBuf)
    const { width, height } = img.getSize()

    return insertPinItem({
      sourceKind: 'clipboard',
      sourceId: null,
      filePath: destPath,
      label: `剪贴板贴图 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`,
      isAiIsolated: false,
      width,
      height
    })
  })

  ipcMain.handle(IPC.PINBOARD_ADD_FROM_FILES, async (_event, filePaths: string[]) => {
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const added: PinboardItem[] = []

    for (const src of filePaths) {
      if (!src || !fs.existsSync(src)) continue
      const parsed = path.parse(src)
      const id = crypto.randomUUID()
      const destPath = path.join(
        dirs.materials,
        `pin_${Date.now()}_${createSafeSlug(parsed.name, 20)}_${id.slice(0, 6)}${parsed.ext || '.png'}`
      )
      await atomicCopyFile(src, destPath)
      const img = nativeImage.createFromPath(destPath)
      const size = img.isEmpty() ? { width: 280, height: 280 } : img.getSize()
      added.push(
        insertPinItem({
          sourceKind: 'clipboard',
          sourceId: null,
          filePath: destPath,
          label: parsed.name,
          isAiIsolated: false,
          width: size.width,
          height: size.height
        })
      )
    }

    return added
  })

  ipcMain.handle(
    IPC.PINBOARD_UPDATE_ITEM,
    (
      _event,
      id: string,
      patch: Partial<Pick<PinboardItem, 'x' | 'y' | 'width' | 'height' | 'flipX' | 'grayscale' | 'zIndex' | 'label'>>
    ) => {
      const updated = ctx.getDb().updatePinboardItem(id, patch)
      ctx.windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, ctx.getDb().listPinboardItems())
      return updated
    }
  )

  ipcMain.handle(IPC.PINBOARD_DELETE_ITEM, (_event, id: string) => {
    ctx.getDb().deletePinboardItem(id)
    ctx.windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, ctx.getDb().listPinboardItems())
    return true
  })

  ipcMain.handle(IPC.PINBOARD_CLEAR, () => {
    ctx.getDb().clearPinboard()
    ctx.windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, [])
    return true
  })

  ipcMain.handle(IPC.PINBOARD_AUTO_ARRANGE, (_event, viewportWidth = 440) => {
    const db = ctx.getDb()
    const items = db.listPinboardItems()
    const cols = viewportWidth >= 700 ? 3 : viewportWidth >= 420 ? 2 : 1
    const gap = 14
    const cardWidth = Math.max(140, Math.floor((viewportWidth - gap * (cols + 1)) / cols))
    const colHeights = new Array<number>(cols).fill(gap)

    items.forEach((item, index) => {
      const col = colHeights.indexOf(Math.min(...colHeights))
      const ratio = item.width > 0 && item.height > 0 ? item.height / item.width : 1
      const newH = Math.max(110, Math.min(360, Math.round(cardWidth * ratio)))
      const newX = gap + col * (cardWidth + gap)
      const newY = colHeights[col]
      colHeights[col] += newH + gap
      db.updatePinboardItem(item.id, {
        x: newX,
        y: newY,
        width: cardWidth,
        height: newH,
        zIndex: index + 1
      })
    })

    const arranged = db.listPinboardItems()
    ctx.windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, arranged)
    return arranged
  })

  ipcMain.handle(IPC.PINBOARD_CAPTURE_SCREEN, async (): Promise<ScreenCaptureResult> => {
    try {
      const primary = screen.getPrimaryDisplay()
      const targetSize = {
        width: Math.min(1920, Math.round(primary.size.width * primary.scaleFactor)),
        height: Math.min(1080, Math.round(primary.size.height * primary.scaleFactor))
      }

      // Prefer a SAI2 window if open, otherwise fall back to primary screen
      const sources = await desktopCapturer.getSources({
        types: ['window', 'screen'],
        thumbnailSize: targetSize
      })

      const saiWindow = sources.find((s) => /sai2|painttool sai/i.test(s.name))
      const picked = saiWindow ?? sources.find((s) => s.id.startsWith('screen:')) ?? sources[0]
      if (!picked || picked.thumbnail.isEmpty()) {
        return { ok: false, message: '未能捕获到画面，请尝试先截屏到剪贴板后粘贴' }
      }

      const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
      const id = crypto.randomUUID()
      const pngBuf = picked.thumbnail.toPNG()
      const destPath = path.join(dirs.materials, `capture_${Date.now()}_${id.slice(0, 6)}.png`)
      atomicWriteFileSync(destPath, pngBuf)
      const size = picked.thumbnail.getSize()

      insertPinItem({
        sourceKind: 'clipboard',
        sourceId: null,
        filePath: destPath,
        label: saiWindow ? `SAI2 画布快照` : `屏幕快照`,
        isAiIsolated: false,
        width: size.width,
        height: size.height
      })

      ctx.windows.openPinboardWindow(ctx.getConfig().pinboardBg)
      return {
        ok: true,
        filePath: destPath,
        width: size.width,
        height: size.height,
        message: saiWindow ? '已自动抓取 SAI2 窗口画面到浮窗' : '已抓取主屏幕画面到浮窗'
      }
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      }
    }
  })

  // ---------- M2: Commission Orders & Client Manager ----------

  ipcMain.handle(IPC.ORDERS_LIST, () => {
    return ctx.getDb().listOrders()
  })

  ipcMain.handle(
    IPC.ORDERS_CREATE,
    (_event, draft: Partial<Omit<CommissionOrder, 'id' | 'createdAt' | 'updatedAt'>>) => {
      const now = new Date().toISOString()
      const order: CommissionOrder = {
        id: crypto.randomUUID(),
        clientName: draft.clientName?.trim() || '新甲方',
        platform: draft.platform?.trim() || '米画师',
        orderType: draft.orderType?.trim() || '头像',
        stage: draft.stage ?? 'queued',
        price: Number(draft.price ?? 0) || 0,
        depositPaid: Number(draft.depositPaid ?? 0) || 0,
        finalPaid: Boolean(draft.finalPaid),
        deadline: draft.deadline?.trim() || '',
        characterCard: {
          ...structuredClone(EMPTY_CHARACTER_CARD),
          ...(draft.characterCard ?? {}),
          accessories: Array.isArray(draft.characterCard?.accessories)
            ? draft.characterCard.accessories
            : [],
          mustNotDo: Array.isArray(draft.characterCard?.mustNotDo)
            ? draft.characterCard.mustNotDo
            : []
        },
        refImages: Array.isArray(draft.refImages) ? draft.refImages : [],
        sai2Path: draft.sai2Path?.trim() || '',
        rawChatText: draft.rawChatText ?? '',
        notes: draft.notes ?? '',
        createdAt: now,
        updatedAt: now
      }
      return ctx.getDb().insertOrder(order)
    }
  )

  ipcMain.handle(
    IPC.ORDERS_UPDATE,
    (_event, id: string, patch: Partial<Omit<CommissionOrder, 'id' | 'createdAt'>>) => {
      return ctx.getDb().updateOrder(id, patch)
    }
  )

  ipcMain.handle(IPC.ORDERS_DELETE, (_event, id: string) => {
    const deleted = ctx.getDb().deleteOrder(id)
    return Boolean(deleted)
  })

  ipcMain.handle(IPC.ORDERS_IMPORT_REF_IMAGES, async (_event, orderId: string, filePaths: string[]) => {
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const orderDir = path.join(dirs.orders, createSafeSlug(orderId, 36))
    fs.mkdirSync(orderDir, { recursive: true })
    const savedPaths: string[] = []

    for (const src of filePaths) {
      if (!src || !fs.existsSync(src)) continue
      const parsed = path.parse(src)
      const destPath = path.join(
        orderDir,
        `ref_${Date.now()}_${createSafeSlug(parsed.name, 20)}_${crypto.randomBytes(3).toString('hex')}${parsed.ext || '.png'}`
      )
      await atomicCopyFile(src, destPath)
      savedPaths.push(destPath)
    }

    const existing = ctx.getDb().getOrderById(orderId)
    if (existing) {
      const merged = Array.from(new Set([...existing.refImages, ...savedPaths]))
      ctx.getDb().updateOrder(orderId, { refImages: merged })
    }
    return savedPaths
  })

  ipcMain.handle(IPC.ORDERS_PIN_REFS, (_event, orderId: string) => {
    const order = ctx.getDb().getOrderById(orderId)
    if (!order) throw new Error('未找到该约稿单')
    if (order.refImages.length === 0) {
      throw new Error('这个约稿单还没有上传甲方人设参考图哦')
    }
    const added: PinboardItem[] = []
    for (const refPath of order.refImages) {
      if (!fs.existsSync(refPath)) continue
      const img = nativeImage.createFromPath(refPath)
      const size = img.isEmpty() ? { width: 280, height: 280 } : img.getSize()
      added.push(
        insertPinItem({
          sourceKind: 'clipboard',
          sourceId: order.id,
          filePath: refPath,
          label: `${order.clientName} · 人设图`,
          isAiIsolated: false,
          width: size.width,
          height: size.height
        })
      )
    }
    ctx.windows.openPinboardWindow(ctx.getConfig().pinboardBg)
    return added
  })

  ipcMain.handle(
    IPC.ORDERS_AI_PARSE_CHAT,
    async (_event, rawChatText: string, refImagePaths: string[] = []) => {
      const config = ctx.getConfig()
      const refDataUrls: string[] = []
      for (const p of refImagePaths.slice(0, 3)) {
        if (p && fs.existsSync(p)) {
          try {
            refDataUrls.push(resizeImageToVisionDataUrl(p, config.visionMaxEdgePx))
          } catch {
            // skip unreadable ref
          }
        }
      }
      return ctx.getAi().extractOrderFromChat(rawChatText, refDataUrls)
    }
  )

  ipcMain.handle(
    IPC.ORDERS_AI_GENERATE_REPLY,
    async (
      _event,
      payload: { scenario: CommReplyScenario; orderId?: string | null; extraContext?: string }
    ) => {
      const order = payload.orderId ? ctx.getDb().getOrderById(payload.orderId) : null
      return ctx.getAi().generateClientReply(payload.scenario, order, payload.extraContext ?? '')
    }
  )

  // ---------- M2: Art Critique & Visual Checkup ----------

  const saveReviewImageBuffer = (buf: Buffer, prefix: string): string => {
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const dir = path.join(dirs.orders, '_review_captures')
    fs.mkdirSync(dir, { recursive: true })
    const dest = path.join(dir, `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.png`)
    atomicWriteFileSync(dest, buf)
    return dest
  }

  ipcMain.handle(IPC.REVIEWS_LIST, () => {
    return ctx.getDb().listArtReviews()
  })

  ipcMain.handle(IPC.REVIEWS_CAPTURE_SAI2, async (): Promise<ScreenCaptureResult> => {
    try {
      const primary = screen.getPrimaryDisplay()
      const targetSize = {
        width: Math.min(1920, Math.round(primary.size.width * primary.scaleFactor)),
        height: Math.min(1080, Math.round(primary.size.height * primary.scaleFactor))
      }
      const sources = await desktopCapturer.getSources({
        types: ['window', 'screen'],
        thumbnailSize: targetSize
      })
      const saiWindow = sources.find((s) => /sai2|painttool sai/i.test(s.name))
      const picked = saiWindow ?? sources.find((s) => s.id.startsWith('screen:')) ?? sources[0]
      if (!picked || picked.thumbnail.isEmpty()) {
        return { ok: false, message: '未捕获到画面，可先截图到剪贴板再一键贴入' }
      }
      const filePath = saveReviewImageBuffer(picked.thumbnail.toPNG(), 'sai2_review')
      const size = picked.thumbnail.getSize()
      return {
        ok: true,
        filePath,
        width: size.width,
        height: size.height,
        message: saiWindow ? '已抓取 SAI2 画布进入体检台' : '已抓取主屏幕进入体检台'
      }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle(IPC.REVIEWS_IMPORT_CLIPBOARD, () => {
    const img = clipboard.readImage()
    if (img.isEmpty()) {
      throw new Error('剪贴板里当前没有图片，请先在 SAI2 或截屏工具中复制画面')
    }
    const filePath = saveReviewImageBuffer(img.toPNG(), 'clip_review')
    const size = img.getSize()
    return { filePath, width: size.width, height: size.height }
  })

  ipcMain.handle(IPC.REVIEWS_IMPORT_FILE, async (_event, sourcePath: string) => {
    if (!sourcePath || !fs.existsSync(sourcePath)) {
      throw new Error('所选图片文件不存在')
    }
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const dir = path.join(dirs.orders, '_review_captures')
    fs.mkdirSync(dir, { recursive: true })
    const parsed = path.parse(sourcePath)
    const dest = path.join(
      dir,
      `draft_${Date.now()}_${createSafeSlug(parsed.name, 20)}${parsed.ext || '.png'}`
    )
    await atomicCopyFile(sourcePath, dest)
    const img = nativeImage.createFromPath(dest)
    const size = img.isEmpty() ? { width: 0, height: 0 } : img.getSize()
    return { filePath: dest, width: size.width, height: size.height }
  })

  ipcMain.handle(IPC.REVIEWS_RUN_AI, async (_event, req: RunArtReviewRequest) => {
    if (!req.imagePath || !fs.existsSync(req.imagePath)) {
      throw new Error('请先导入或抓取一张待审草稿图')
    }
    const config = ctx.getConfig()
    const draftDataUrl = resizeImageToVisionDataUrl(req.imagePath, config.visionMaxEdgePx)
    const order = req.orderId ? ctx.getDb().getOrderById(req.orderId) : null

    const refDataUrls: string[] = []
    if (order) {
      for (const refPath of order.refImages.slice(0, 2)) {
        if (fs.existsSync(refPath)) {
          try {
            refDataUrls.push(resizeImageToVisionDataUrl(refPath, Math.min(1024, config.visionMaxEdgePx)))
          } catch {
            // ignore bad ref
          }
        }
      }
    }

    const summary = await ctx.getAi().runArtReview({
      draftDataUrl,
      artStyle: req.artStyle,
      stage: req.stage,
      tone: req.tone,
      characterCard: order?.characterCard ?? null,
      refImageDataUrls: refDataUrls
    })

    const record: ArtReviewRecord = {
      id: crypto.randomUUID(),
      orderId: order?.id ?? null,
      orderLabel: order ? `${order.clientName} · ${order.characterCard.characterName || order.orderType}` : '',
      imagePath: req.imagePath,
      artStyle: req.artStyle,
      stage: req.stage,
      tone: req.tone,
      summary,
      createdAt: new Date().toISOString()
    }
    return ctx.getDb().insertArtReview(record)
  })

  ipcMain.handle(IPC.REVIEWS_DELETE, (_event, id: string) => {
    ctx.getDb().deleteArtReview(id)
    return true
  })

  // ---------- M3: Post-Process, Watermark & Delivery Bundle ----------

  const decodeDataUrlBuffer = (dataUrl: string): Buffer => {
    const idx = dataUrl.indexOf(',')
    const base64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl
    return Buffer.from(base64, 'base64')
  }

  ipcMain.handle(IPC.EXPORT_IMPORT_IMAGE, async (_event, sourcePath: string) => {
    if (!sourcePath || !fs.existsSync(sourcePath)) {
      throw new Error('图片文件不存在')
    }
    const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
    const stagingDir = path.join(dirs.exports, '_staging')
    fs.mkdirSync(stagingDir, { recursive: true })
    const parsed = path.parse(sourcePath)
    const dest = path.join(
      stagingDir,
      `src_${Date.now()}_${createSafeSlug(parsed.name, 24)}${parsed.ext || '.png'}`
    )
    await atomicCopyFile(sourcePath, dest)
    return { filePath: dest, title: parsed.name }
  })

  ipcMain.handle(
    IPC.EXPORT_SAVE_SINGLE_PNG,
    async (_event, payload: { title: string; pngDataUrl: string }) => {
      const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      const fileName = `${createSafeSlug(payload.title || 'artwork', 28)}_后期_${stamp}.png`
      const destPath = path.join(dirs.exports, fileName)
      atomicWriteFileSync(destPath, decodeDataUrlBuffer(payload.pngDataUrl))
      shell.showItemInFolder(destPath)
      return destPath
    }
  )

  ipcMain.handle(
    IPC.EXPORT_SAVE_DELIVERY_BUNDLE,
    async (_event, req: DeliveryBundleRequest): Promise<DeliveryBundleResult> => {
      const dirs = ensureStudioDirectories(ctx.getConfig().dataRoot)
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      const folderName = `${createSafeSlug(req.title || 'MIMI交稿', 24)}_${stamp}`
      const outDir = path.join(dirs.exports, folderName)
      fs.mkdirSync(outDir, { recursive: true })

      const files: string[] = []
      const writeAsset = (name: string, data: Buffer | string) => {
        const dest = path.join(outDir, name)
        atomicWriteFileSync(dest, data)
        files.push(dest)
      }

      if (req.cleanPngDataUrl) {
        writeAsset('01_高清无水印交付原图.png', decodeDataUrlBuffer(req.cleanPngDataUrl))
      }
      if (req.watermarkedJpgDataUrl) {
        writeAsset('02_带防盗水印展示图.jpg', decodeDataUrlBuffer(req.watermarkedJpgDataUrl))
      }
      if (req.xhsCoverJpgDataUrl) {
        writeAsset('03_小红书_3比4封面图.jpg', decodeDataUrlBuffer(req.xhsCoverJpgDataUrl))
      }
      if (req.processGridJpgDataUrl) {
        writeAsset('04_过程对比拼图.jpg', decodeDataUrlBuffer(req.processGridJpgDataUrl))
      }
      if (req.promoCopyText?.trim()) {
        writeAsset('05_宣发文案.txt', req.promoCopyText.trim())
      }

      await shell.openPath(outDir)
      return { outputDir: outDir, files }
    }
  )

  ipcMain.handle(IPC.EXPORT_AI_PROMO_COPY, async (_event, req: PromoCopyRequest) => {
    return ctx.getAi().generatePromoCopy(req)
  })

  // ---------- M3: Remote Auto-Updater ----------

  ipcMain.handle(IPC.UPDATER_GET_STATUS, () => {
    return ctx.getUpdater().getStatus()
  })

  ipcMain.handle(IPC.UPDATER_CHECK, async () => {
    return ctx.getUpdater().checkForUpdates()
  })

  ipcMain.handle(IPC.UPDATER_DOWNLOAD, async () => {
    return ctx.getUpdater().downloadUpdate()
  })

  ipcMain.handle(IPC.UPDATER_INSTALL_NOW, () => {
    return ctx.getUpdater().installDownloadedUpdate()
  })

  // Ensure getStudioDirectories is referenced cleanly
  void getStudioDirectories
}
