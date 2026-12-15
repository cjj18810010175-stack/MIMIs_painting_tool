import fs from 'fs'
import path from 'path'
import { app, globalShortcut, net, protocol, safeStorage } from 'electron'
import { pathToFileURL } from 'url'
import { IPC } from '@shared/ipc-channels'
import type { AiChannelKey, AppConfig, AppConfigUpdate } from '@shared/types'
import { WindowManager } from './windows'
import { StudioTray } from './tray'
import { registerIpcHandlers } from './ipc-handlers'
import {
  ensureStudioDirectories,
  getStudioDirectories,
  isPathWithinRoot,
  loadAppConfigFile,
  loadPointerDataRoot,
  recommendDefaultDataRoot,
  saveAppConfigFile,
  savePointerDataRoot
} from './services/storage-service'
import { SecretService } from './services/secret-service'
import { DbService } from './services/db-service'
import { BackupService } from './services/backup-service'
import { AiService } from './services/ai-service'
import { UpdaterService } from './services/updater-service'
import { extractArtworkThumbnail } from './services/image-helper'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mimi-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

const windows = new WindowManager()
let tray: StudioTray | null = null
let secrets!: SecretService
let db!: DbService
let backupService!: BackupService
let aiService!: AiService
let updaterService!: UpdaterService
let currentConfig!: AppConfig

function hydrateConfigWithSecretStatus(config: AppConfig): AppConfig {
  const channels: AiChannelKey[] = ['text', 'vision', 'image']
  const next = structuredClone(config)
  for (const ch of channels) {
    const status = secrets.getStatus(ch)
    next.ai[ch].hasApiKey = status.hasApiKey
    next.ai[ch].apiKeyHint = status.apiKeyHint
  }
  return next
}

async function openDataRoot(dataRoot: string): Promise<void> {
  if (backupService) {
    await backupService.stop()
  }
  if (db) {
    db.close()
  }

  const dirs = ensureStudioDirectories(dataRoot)
  savePointerDataRoot(app.getPath('userData'), dirs.root)

  const loaded = loadAppConfigFile(dirs.root)
  currentConfig = hydrateConfigWithSecretStatus(loaded)
  saveAppConfigFile(currentConfig)

  db = await DbService.open(dirs.dbFile)
  backupService = new BackupService({
    dataRoot: dirs.root,
    db,
    policy: currentConfig.backup,
    extractThumbnail: extractArtworkThumbnail,
    onUpdate: (status) => {
      tray?.updateBackupStatus(status)
      windows.broadcast(IPC.EVENT_BACKUP_UPDATED, status)
    }
  })

  aiService = new AiService({
    getConfig: () => currentConfig,
    secrets
  })

  await backupService.start()
  tray?.updateBackupStatus(backupService.getStatus())
}

function registerGlobalHotkeys(): void {
  globalShortcut.unregisterAll()
  if (!currentConfig?.hotkeys.enabled) return

  const tryRegister = (accelerator: string, handler: () => void) => {
    if (!accelerator?.trim()) return
    try {
      globalShortcut.register(accelerator.trim(), handler)
    } catch {
      // Ignore hotkey registration conflicts so app never crashes
    }
  }

  tryRegister(currentConfig.hotkeys.togglePinboard, () => {
    windows.togglePinboardWindow()
  })
}

async function applyConfigUpdate(patch: AppConfigUpdate): Promise<AppConfig> {
  const dataRootChanged =
    patch.dataRoot &&
    path.resolve(patch.dataRoot) !== path.resolve(currentConfig.dataRoot)

  if (dataRootChanged && patch.dataRoot) {
    const newDirs = ensureStudioDirectories(patch.dataRoot)
    const oldDirs = getStudioDirectories(currentConfig.dataRoot)
    // Copy existing config to new root if target doesn't have one yet
    if (!fs.existsSync(newDirs.configFile) && fs.existsSync(oldDirs.configFile)) {
      fs.copyFileSync(oldDirs.configFile, newDirs.configFile)
    }
    await openDataRoot(newDirs.root)
  }

  // Handle API key updates securely through SecretService
  if (patch.ai) {
    const channels: AiChannelKey[] = ['text', 'vision', 'image']
    for (const ch of channels) {
      const update = patch.ai[ch]
      if (!update) continue
      currentConfig.ai[ch].baseUrl = update.baseUrl
      currentConfig.ai[ch].model = update.model
      if (ch === 'image' && update.imageMode) {
        currentConfig.ai[ch].imageMode = update.imageMode
      }
      if (update.clearApiKey) {
        secrets.clearApiKey(ch)
      } else if (typeof update.apiKey === 'string' && update.apiKey.trim()) {
        secrets.setApiKey(ch, update.apiKey.trim())
      }
    }
  }

  if (typeof patch.setupCompleted === 'boolean') {
    currentConfig.setupCompleted = patch.setupCompleted
  }
  if (patch.theme) {
    currentConfig.theme = patch.theme
  }
  if (patch.pinboardBg) {
    currentConfig.pinboardBg = patch.pinboardBg
  }
  if (typeof patch.visionMaxEdgePx === 'number') {
    currentConfig.visionMaxEdgePx = Math.max(512, Math.min(2048, patch.visionMaxEdgePx))
  }
  if (patch.backup) {
    currentConfig.backup = {
      ...currentConfig.backup,
      ...patch.backup
    }
  }
  if (patch.hotkeys) {
    currentConfig.hotkeys = {
      ...currentConfig.hotkeys,
      ...patch.hotkeys
    }
  }
  if (patch.updater) {
    currentConfig.updater = {
      ...currentConfig.updater,
      ...patch.updater
    }
  }

  currentConfig = hydrateConfigWithSecretStatus(currentConfig)
  saveAppConfigFile(currentConfig)

  if (patch.backup) {
    await backupService.updatePolicy(currentConfig.backup)
  }
  if (patch.hotkeys) {
    registerGlobalHotkeys()
  }

  return currentConfig
}

function registerSafeLocalFileProtocol(): void {
  protocol.handle('mimi-file', async (request) => {
    try {
      const parsed = new URL(request.url)
      const targetPath = parsed.searchParams.get('path')
      if (!targetPath) {
        return new Response('Missing path parameter', { status: 400 })
      }
      const allowedRoots = [
        currentConfig?.dataRoot ?? '',
        ...(currentConfig?.backup.watchedFolders ?? [])
      ]
      if (!isPathWithinRoot(targetPath, allowedRoots)) {
        return new Response('Access denied outside studio directory', { status: 403 })
      }
      if (!fs.existsSync(targetPath)) {
        return new Response('File not found', { status: 404 })
      }
      return net.fetch(pathToFileURL(path.resolve(targetPath)).toString())
    } catch {
      return new Response('Invalid file request', { status: 400 })
    }
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    windows.createMainWindow()
  })

  app.whenReady().then(async () => {
    secrets = new SecretService(app.getPath('userData'), safeStorage)

    const initialRoot =
      loadPointerDataRoot(app.getPath('userData')) ??
      recommendDefaultDataRoot(app.getPath('documents'))

    registerSafeLocalFileProtocol()
    await openDataRoot(initialRoot)

    updaterService = new UpdaterService({
      currentVersion: app.getVersion(),
      downloadDir: path.join(app.getPath('userData'), 'updates'),
      getConfig: () => currentConfig.updater,
      onStatusChange: (status) => {
        windows.broadcast(IPC.EVENT_UPDATER_UPDATED, status)
      },
      onRequestAppQuit: () => {
        windows.setQuitting(true)
        app.quit()
      }
    })

    registerIpcHandlers({
      getConfig: () => currentConfig,
      updateConfig: applyConfigUpdate,
      getDb: () => db,
      getBackup: () => backupService,
      getAi: () => aiService,
      getSecrets: () => secrets,
      getUpdater: () => updaterService,
      windows
    })

    tray = new StudioTray({
      onShowMain: () => windows.createMainWindow(),
      onTogglePinboard: () => {
        windows.togglePinboardWindow()
      },
      onQuickCapture: () => {
        const win = windows.openPinboardWindow(currentConfig.pinboardBg)
        win.webContents.once('did-finish-load', () => {
          windows.broadcast(IPC.EVENT_PINBOARD_UPDATED, db.listPinboardItems())
        })
      },
      onScanBackupsNow: () => {
        void backupService.scanWatchedFolders()
      },
      onQuit: () => {
        windows.setQuitting(true)
        app.quit()
      }
    })
    tray.init()
    tray.updateBackupStatus(backupService.getStatus())

    registerGlobalHotkeys()
    const mainWin = windows.createMainWindow()

    const smokeArg = process.argv.find((a) => a.startsWith('--smoke-check='))
    if (!smokeArg && currentConfig.updater.autoCheckOnLaunch) {
      setTimeout(() => {
        void updaterService.checkForUpdates()
      }, 5000)
    }
    if (smokeArg) {
      const reportFile = smokeArg.slice('--smoke-check='.length)
      mainWin.webContents.once('did-finish-load', async () => {
        try {
          await new Promise((r) => setTimeout(r, 500))
          const bodyText = (await mainWin.webContents.executeJavaScript(
            'document.body.innerText'
          )) as string
          const result = {
            ok: true,
            electronVersion: process.versions.electron,
            safeStorageAvailable: safeStorage.isEncryptionAvailable(),
            dataRoot: currentConfig.dataRoot,
            dbExists: fs.existsSync(getStudioDirectories(currentConfig.dataRoot).dbFile),
            trayReady: tray !== null,
            uiRendered:
              bodyText.includes('MIMI 画室') || bodyText.includes('欢迎来到 MIMI 画室')
          }
          fs.writeFileSync(reportFile, JSON.stringify(result, null, 2))
          windows.setQuitting(true)
          app.exit(result.dbExists && result.uiRendered ? 0 : 1)
        } catch (err) {
          fs.writeFileSync(reportFile, JSON.stringify({ ok: false, error: String(err) }, null, 2))
          windows.setQuitting(true)
          app.exit(1)
        }
      })
    }
  })

  app.on('before-quit', async () => {
    windows.setQuitting(true)
    globalShortcut.unregisterAll()
    tray?.destroy()
    if (backupService) {
      await backupService.stop()
    }
    if (db) {
      db.close()
    }
  })

  app.on('window-all-closed', () => {
    // Keep app running in tray on Windows unless explicitly quit
  })
}
