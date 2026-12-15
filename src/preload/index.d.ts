import type {
  AiChannelKey,
  AiConnectionTestResult,
  AiInspirationItem,
  AppConfig,
  AppConfigUpdate,
  ArtReviewRecord,
  BackupArtwork,
  BackupSnapshot,
  BackupStatus,
  CommReplyScenario,
  CommissionOrder,
  DeliveryBundleRequest,
  DeliveryBundleResult,
  ExtractedOrderDraft,
  GenerateInspirationRequest,
  MaterialItem,
  PinboardItem,
  PinboardWindowState,
  PromoCopyRequest,
  RunArtReviewRequest,
  ScreenCaptureResult,
  UpdateStatus
} from '@shared/types'

export interface MimiApi {
  getPathForFile: (file: File) => string
  toFileUrl: (filePath: string) => string

  getDefaultDataRoot: () => Promise<string>
  getAppVersion: () => Promise<string>
  getConfig: () => Promise<AppConfig>
  updateConfig: (patch: AppConfigUpdate) => Promise<AppConfig>
  pickFolder: (title?: string) => Promise<string | null>
  pickImageFiles: (title?: string) => Promise<string[]>
  pickArtworkFile: (title?: string) => Promise<string | null>
  openInExplorer: (targetPath: string) => Promise<boolean>
  getStats: () => Promise<{
    materialCount: number
    inspirationCount: number
    pinboardCount: number
    activeOrderCount: number
    reviewCount: number
    backup: BackupStatus
  }>

  listMaterials: (params?: { search?: string; tag?: string }) => Promise<MaterialItem[]>
  importMaterialFiles: (filePaths: string[]) => Promise<MaterialItem[]>
  importMaterialFromClipboard: () => Promise<MaterialItem>
  updateMaterial: (
    id: string,
    patch: Partial<Pick<MaterialItem, 'title' | 'tags' | 'notes'>>
  ) => Promise<MaterialItem | null>
  deleteMaterial: (id: string) => Promise<boolean>
  autoTagMaterial: (id: string) => Promise<MaterialItem>

  listInspirations: () => Promise<AiInspirationItem[]>
  previewInspirationPrompt: (
    req: GenerateInspirationRequest
  ) => Promise<{ prompt: string; usedAiTranslator: boolean }>
  generateInspiration: (req: GenerateInspirationRequest) => Promise<AiInspirationItem>
  deleteInspiration: (id: string) => Promise<boolean>

  testAiConnection: (channel: AiChannelKey) => Promise<AiConnectionTestResult>

  getBackupStatus: () => Promise<BackupStatus>
  listBackupArtworks: () => Promise<BackupArtwork[]>
  listBackupSnapshots: (artworkId: string) => Promise<BackupSnapshot[]>
  triggerManualBackup: (
    sourcePath: string,
    note?: string,
    star?: boolean
  ) => Promise<BackupSnapshot | null>
  scanBackupsNow: () => Promise<{ scanned: number; created: number }>
  toggleSnapshotStar: (snapshotId: string) => Promise<BackupSnapshot | null>
  updateSnapshotNote: (snapshotId: string, note: string) => Promise<BackupSnapshot | null>
  deleteSnapshot: (snapshotId: string) => Promise<boolean>
  restoreSnapshotAsCopy: (snapshotId: string) => Promise<string>

  openPinboard: () => Promise<PinboardWindowState>
  closePinboard: () => Promise<PinboardWindowState>
  togglePinboard: () => Promise<PinboardWindowState>
  getPinboardState: () => Promise<PinboardWindowState>
  setPinboardWindow: (
    patch: Partial<Pick<PinboardWindowState, 'alwaysOnTop' | 'opacity' | 'bgMode'>>
  ) => Promise<PinboardWindowState>
  listPinboardItems: () => Promise<PinboardItem[]>
  addToPinboard: (payload: {
    sourceKind: 'material' | 'ai_inspiration'
    sourceId: string
    openWindow?: boolean
  }) => Promise<PinboardItem>
  addPinboardFromClipboard: () => Promise<PinboardItem>
  addPinboardFromFiles: (filePaths: string[]) => Promise<PinboardItem[]>
  updatePinboardItem: (
    id: string,
    patch: Partial<
      Pick<PinboardItem, 'x' | 'y' | 'width' | 'height' | 'flipX' | 'grayscale' | 'zIndex' | 'label'>
    >
  ) => Promise<PinboardItem | null>
  deletePinboardItem: (id: string) => Promise<boolean>
  clearPinboard: () => Promise<boolean>
  autoArrangePinboard: (viewportWidth?: number) => Promise<PinboardItem[]>
  captureScreenToPinboard: () => Promise<ScreenCaptureResult>

  // M2: Commission Orders
  listOrders: () => Promise<CommissionOrder[]>
  createOrder: (
    draft: Partial<Omit<CommissionOrder, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<CommissionOrder>
  updateOrder: (
    id: string,
    patch: Partial<Omit<CommissionOrder, 'id' | 'createdAt'>>
  ) => Promise<CommissionOrder | null>
  deleteOrder: (id: string) => Promise<boolean>
  importOrderRefImages: (orderId: string, filePaths: string[]) => Promise<string[]>
  pinOrderRefsToPinboard: (orderId: string) => Promise<PinboardItem[]>
  aiParseOrderChat: (rawChatText: string, refImagePaths?: string[]) => Promise<ExtractedOrderDraft>
  aiGenerateOrderReply: (payload: {
    scenario: CommReplyScenario
    orderId?: string | null
    extraContext?: string
  }) => Promise<Array<{ style: string; text: string }>>

  // M2: Art Critique
  listArtReviews: () => Promise<ArtReviewRecord[]>
  captureSai2ForReview: () => Promise<ScreenCaptureResult>
  importClipboardForReview: () => Promise<{ filePath: string; width: number; height: number }>
  importFileForReview: (
    sourcePath: string
  ) => Promise<{ filePath: string; width: number; height: number }>
  runAiArtReview: (req: RunArtReviewRequest) => Promise<ArtReviewRecord>
  deleteArtReview: (id: string) => Promise<boolean>

  // M3: Post-Process & Delivery Bundle
  importImageForExport: (sourcePath: string) => Promise<{ filePath: string; title: string }>
  saveSingleProcessedPng: (payload: { title: string; pngDataUrl: string }) => Promise<string>
  saveDeliveryBundle: (req: DeliveryBundleRequest) => Promise<DeliveryBundleResult>
  aiGeneratePromoCopy: (req: PromoCopyRequest) => Promise<string>

  // M3: Remote Auto-Updater
  getUpdaterStatus: () => Promise<UpdateStatus>
  checkForUpdates: () => Promise<UpdateStatus>
  downloadUpdate: () => Promise<UpdateStatus>
  installDownloadedUpdate: () => Promise<boolean>

  onBackupUpdated: (cb: (status: BackupStatus) => void) => () => void
  onPinboardUpdated: (cb: (items: PinboardItem[]) => void) => () => void
  onConfigUpdated: (cb: (config: AppConfig) => void) => () => void
  onUpdaterUpdated: (cb: (status: UpdateStatus) => void) => () => void
}

declare global {
  interface Window {
    mimiApi: MimiApi
  }
}
