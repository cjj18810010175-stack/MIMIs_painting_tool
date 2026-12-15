import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type {
  AiChannelKey,
  AppConfig,
  AppConfigUpdate,
  BackupStatus,
  CommReplyScenario,
  CommissionOrder,
  DeliveryBundleRequest,
  GenerateInspirationRequest,
  MaterialItem,
  PinboardItem,
  PinboardWindowState,
  PromoCopyRequest,
  RunArtReviewRequest,
  UpdateStatus
} from '@shared/types'

export const mimiApi = {
  // Utility for reading dropped local File paths safely in Electron 32+
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  toFileUrl: (filePath: string): string => {
    return `mimi-file://local?path=${encodeURIComponent(filePath)}`
  },

  // App & Setup
  getDefaultDataRoot: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_DEFAULT_DATA_ROOT),
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IPC.APP_GET_CONFIG),
  updateConfig: (patch: AppConfigUpdate): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC.APP_UPDATE_CONFIG, patch),
  pickFolder: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC.APP_PICK_FOLDER, title),
  pickImageFiles: (title?: string): Promise<string[]> =>
    ipcRenderer.invoke(IPC.APP_PICK_IMAGE_FILES, title),
  pickArtworkFile: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC.APP_PICK_ARTWORK_FILE, title),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke(IPC.APP_GET_VERSION),
  openInExplorer: (targetPath: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC.APP_OPEN_IN_EXPLORER, targetPath),
  getStats: (): Promise<{
    materialCount: number
    inspirationCount: number
    pinboardCount: number
    activeOrderCount: number
    reviewCount: number
    backup: BackupStatus
  }> => ipcRenderer.invoke(IPC.APP_GET_STATS),

  // Materials
  listMaterials: (params?: { search?: string; tag?: string }): Promise<MaterialItem[]> =>
    ipcRenderer.invoke(IPC.MATERIALS_LIST, params),
  importMaterialFiles: (filePaths: string[]): Promise<MaterialItem[]> =>
    ipcRenderer.invoke(IPC.MATERIALS_IMPORT_FILES, filePaths),
  importMaterialFromClipboard: (): Promise<MaterialItem> =>
    ipcRenderer.invoke(IPC.MATERIALS_IMPORT_CLIPBOARD),
  updateMaterial: (
    id: string,
    patch: Partial<Pick<MaterialItem, 'title' | 'tags' | 'notes'>>
  ): Promise<MaterialItem | null> => ipcRenderer.invoke(IPC.MATERIALS_UPDATE, id, patch),
  deleteMaterial: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.MATERIALS_DELETE, id),
  autoTagMaterial: (id: string): Promise<MaterialItem> =>
    ipcRenderer.invoke(IPC.MATERIALS_AUTO_TAG, id),

  // AI Inspiration (Strictly Isolated)
  listInspirations: () => ipcRenderer.invoke(IPC.INSPIRATION_LIST),
  previewInspirationPrompt: (req: GenerateInspirationRequest) =>
    ipcRenderer.invoke(IPC.INSPIRATION_PREVIEW_PROMPT, req),
  generateInspiration: (req: GenerateInspirationRequest) =>
    ipcRenderer.invoke(IPC.INSPIRATION_GENERATE, req),
  deleteInspiration: (id: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC.INSPIRATION_DELETE, id),

  // AI Connection Test
  testAiConnection: (channel: AiChannelKey) => ipcRenderer.invoke(IPC.AI_TEST_CONNECTION, channel),

  // SAI2 Backups
  getBackupStatus: (): Promise<BackupStatus> => ipcRenderer.invoke(IPC.BACKUPS_GET_STATUS),
  listBackupArtworks: () => ipcRenderer.invoke(IPC.BACKUPS_LIST_ARTWORKS),
  listBackupSnapshots: (artworkId: string) =>
    ipcRenderer.invoke(IPC.BACKUPS_LIST_SNAPSHOTS, artworkId),
  triggerManualBackup: (sourcePath: string, note?: string, star?: boolean) =>
    ipcRenderer.invoke(IPC.BACKUPS_TRIGGER_MANUAL, sourcePath, note, star),
  scanBackupsNow: () => ipcRenderer.invoke(IPC.BACKUPS_SCAN_NOW),
  toggleSnapshotStar: (snapshotId: string) =>
    ipcRenderer.invoke(IPC.BACKUPS_TOGGLE_STAR, snapshotId),
  updateSnapshotNote: (snapshotId: string, note: string) =>
    ipcRenderer.invoke(IPC.BACKUPS_UPDATE_NOTE, snapshotId, note),
  deleteSnapshot: (snapshotId: string) =>
    ipcRenderer.invoke(IPC.BACKUPS_DELETE_SNAPSHOT, snapshotId),
  restoreSnapshotAsCopy: (snapshotId: string): Promise<string> =>
    ipcRenderer.invoke(IPC.BACKUPS_RESTORE_COPY, snapshotId),

  // Floating Reference Pinboard
  openPinboard: (): Promise<PinboardWindowState> => ipcRenderer.invoke(IPC.PINBOARD_OPEN),
  closePinboard: (): Promise<PinboardWindowState> => ipcRenderer.invoke(IPC.PINBOARD_CLOSE),
  togglePinboard: (): Promise<PinboardWindowState> => ipcRenderer.invoke(IPC.PINBOARD_TOGGLE),
  getPinboardState: (): Promise<PinboardWindowState> => ipcRenderer.invoke(IPC.PINBOARD_GET_STATE),
  setPinboardWindow: (
    patch: Partial<Pick<PinboardWindowState, 'alwaysOnTop' | 'opacity' | 'bgMode'>>
  ): Promise<PinboardWindowState> => ipcRenderer.invoke(IPC.PINBOARD_SET_WINDOW, patch),
  listPinboardItems: (): Promise<PinboardItem[]> => ipcRenderer.invoke(IPC.PINBOARD_LIST_ITEMS),
  addToPinboard: (payload: {
    sourceKind: 'material' | 'ai_inspiration'
    sourceId: string
    openWindow?: boolean
  }): Promise<PinboardItem> => ipcRenderer.invoke(IPC.PINBOARD_ADD_ITEM, payload),
  addPinboardFromClipboard: (): Promise<PinboardItem> =>
    ipcRenderer.invoke(IPC.PINBOARD_ADD_FROM_CLIPBOARD),
  addPinboardFromFiles: (filePaths: string[]): Promise<PinboardItem[]> =>
    ipcRenderer.invoke(IPC.PINBOARD_ADD_FROM_FILES, filePaths),
  updatePinboardItem: (
    id: string,
    patch: Partial<Pick<PinboardItem, 'x' | 'y' | 'width' | 'height' | 'flipX' | 'grayscale' | 'zIndex' | 'label'>>
  ): Promise<PinboardItem | null> => ipcRenderer.invoke(IPC.PINBOARD_UPDATE_ITEM, id, patch),
  deletePinboardItem: (id: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC.PINBOARD_DELETE_ITEM, id),
  clearPinboard: (): Promise<boolean> => ipcRenderer.invoke(IPC.PINBOARD_CLEAR),
  autoArrangePinboard: (viewportWidth?: number): Promise<PinboardItem[]> =>
    ipcRenderer.invoke(IPC.PINBOARD_AUTO_ARRANGE, viewportWidth),
  captureScreenToPinboard: () => ipcRenderer.invoke(IPC.PINBOARD_CAPTURE_SCREEN),

  // M2: Commission Orders
  listOrders: (): Promise<CommissionOrder[]> => ipcRenderer.invoke(IPC.ORDERS_LIST),
  createOrder: (
    draft: Partial<Omit<CommissionOrder, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<CommissionOrder> => ipcRenderer.invoke(IPC.ORDERS_CREATE, draft),
  updateOrder: (
    id: string,
    patch: Partial<Omit<CommissionOrder, 'id' | 'createdAt'>>
  ): Promise<CommissionOrder | null> => ipcRenderer.invoke(IPC.ORDERS_UPDATE, id, patch),
  deleteOrder: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.ORDERS_DELETE, id),
  importOrderRefImages: (orderId: string, filePaths: string[]): Promise<string[]> =>
    ipcRenderer.invoke(IPC.ORDERS_IMPORT_REF_IMAGES, orderId, filePaths),
  pinOrderRefsToPinboard: (orderId: string): Promise<PinboardItem[]> =>
    ipcRenderer.invoke(IPC.ORDERS_PIN_REFS, orderId),
  aiParseOrderChat: (rawChatText: string, refImagePaths?: string[]) =>
    ipcRenderer.invoke(IPC.ORDERS_AI_PARSE_CHAT, rawChatText, refImagePaths),
  aiGenerateOrderReply: (payload: {
    scenario: CommReplyScenario
    orderId?: string | null
    extraContext?: string
  }): Promise<Array<{ style: string; text: string }>> =>
    ipcRenderer.invoke(IPC.ORDERS_AI_GENERATE_REPLY, payload),

  // M2: Art Critique
  listArtReviews: () => ipcRenderer.invoke(IPC.REVIEWS_LIST),
  captureSai2ForReview: () => ipcRenderer.invoke(IPC.REVIEWS_CAPTURE_SAI2),
  importClipboardForReview: () => ipcRenderer.invoke(IPC.REVIEWS_IMPORT_CLIPBOARD),
  importFileForReview: (sourcePath: string) =>
    ipcRenderer.invoke(IPC.REVIEWS_IMPORT_FILE, sourcePath),
  runAiArtReview: (req: RunArtReviewRequest) => ipcRenderer.invoke(IPC.REVIEWS_RUN_AI, req),
  deleteArtReview: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.REVIEWS_DELETE, id),

  // M3: Post-Process & Delivery Bundle
  importImageForExport: (sourcePath: string): Promise<{ filePath: string; title: string }> =>
    ipcRenderer.invoke(IPC.EXPORT_IMPORT_IMAGE, sourcePath),
  saveSingleProcessedPng: (payload: { title: string; pngDataUrl: string }): Promise<string> =>
    ipcRenderer.invoke(IPC.EXPORT_SAVE_SINGLE_PNG, payload),
  saveDeliveryBundle: (req: DeliveryBundleRequest) =>
    ipcRenderer.invoke(IPC.EXPORT_SAVE_DELIVERY_BUNDLE, req),
  aiGeneratePromoCopy: (req: PromoCopyRequest): Promise<string> =>
    ipcRenderer.invoke(IPC.EXPORT_AI_PROMO_COPY, req),

  // M3: Remote Auto-Updater
  getUpdaterStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC.UPDATER_GET_STATUS),
  checkForUpdates: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC.UPDATER_CHECK),
  downloadUpdate: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC.UPDATER_DOWNLOAD),
  installDownloadedUpdate: (): Promise<boolean> => ipcRenderer.invoke(IPC.UPDATER_INSTALL_NOW),

  // Subscriptions
  onBackupUpdated: (cb: (status: BackupStatus) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: BackupStatus) => cb(status)
    ipcRenderer.on(IPC.EVENT_BACKUP_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.EVENT_BACKUP_UPDATED, listener)
  },
  onPinboardUpdated: (cb: (items: PinboardItem[]) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, items: PinboardItem[]) => cb(items)
    ipcRenderer.on(IPC.EVENT_PINBOARD_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.EVENT_PINBOARD_UPDATED, listener)
  },
  onConfigUpdated: (cb: (config: AppConfig) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, config: AppConfig) => cb(config)
    ipcRenderer.on(IPC.EVENT_CONFIG_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.EVENT_CONFIG_UPDATED, listener)
  },
  onUpdaterUpdated: (cb: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus) => cb(status)
    ipcRenderer.on(IPC.EVENT_UPDATER_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.EVENT_UPDATER_UPDATED, listener)
  }
}

export type MimiApi = typeof mimiApi

contextBridge.exposeInMainWorld('mimiApi', mimiApi)
