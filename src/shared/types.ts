export type ThemeMode = 'light' | 'dark'
export type PinboardBgMode = 'dark-neutral' | 'mid-neutral' | 'light-neutral'
export type AiChannelKey = 'text' | 'vision' | 'image'
export type ImageApiMode = 'images_api' | 'chat_completions'

export interface AiEndpointConfig {
  baseUrl: string
  model: string
  hasApiKey: boolean
  apiKeyHint?: string
  imageMode?: ImageApiMode
}

export interface BackupPolicyConfig {
  enabled: boolean
  watchedFolders: string[]
  extensions: string[]
  throttleMinutes: number
  maxSnapshotsPerArtwork: number
  maxTotalStorageGb: number
}

export interface HotkeyConfig {
  enabled: boolean
  togglePinboard: string
  quickCapture: string
}

export interface UpdaterConfig {
  repoOwner: string
  repoName: string
  autoCheckOnLaunch: boolean
  mirrorPrefix: string
}

export interface AppConfig {
  dataRoot: string
  setupCompleted: boolean
  theme: ThemeMode
  pinboardBg: PinboardBgMode
  backup: BackupPolicyConfig
  hotkeys: HotkeyConfig
  updater: UpdaterConfig
  ai: Record<AiChannelKey, AiEndpointConfig>
  visionMaxEdgePx: number
}

export interface AiEndpointUpdate {
  baseUrl: string
  model: string
  apiKey?: string
  clearApiKey?: boolean
  imageMode?: ImageApiMode
}

export interface AppConfigUpdate {
  dataRoot?: string
  setupCompleted?: boolean
  theme?: ThemeMode
  pinboardBg?: PinboardBgMode
  backup?: Partial<BackupPolicyConfig>
  hotkeys?: Partial<HotkeyConfig>
  updater?: Partial<UpdaterConfig>
  ai?: Partial<Record<AiChannelKey, AiEndpointUpdate>>
  visionMaxEdgePx?: number
}

export interface MaterialItem {
  id: string
  title: string
  filePath: string
  thumbPath: string
  width: number
  height: number
  fileSize: number
  tags: string[]
  palette: string[]
  sourceType: 'local' | 'clipboard' | 'capture'
  notes: string
  createdAt: string
}

export interface InspirationTagSelection {
  style: string
  composition: string
  lighting: string
  colorTone: string
  aspectRatio: '1:1' | '3:4' | '9:16' | '16:9'
}

export interface AiInspirationItem {
  id: string
  title: string
  filePath: string
  thumbPath: string
  zhDescription: string
  selectedTags: InspirationTagSelection
  translatedPrompt: string
  modelUsed: string
  palette: string[]
  width: number
  height: number
  createdAt: string
  isAiIsolated: true
}

export interface GenerateInspirationRequest {
  title?: string
  zhDescription: string
  selectedTags: InspirationTagSelection
  customPromptOverride?: string
}

export interface BackupArtwork {
  id: string
  sourcePath: string
  displayName: string
  ext: string
  thumbPath: string | null
  lastBackedUpAt: string | null
  snapshotCount: number
  totalBytes: number
  existsOnDisk: boolean
}

export interface BackupSnapshot {
  id: string
  artworkId: string
  snapshotPath: string
  fileSize: number
  contentHash: string
  isStarred: boolean
  note: string
  createdAt: string
}

export interface BackupStatus {
  isWatching: boolean
  watchedFolders: string[]
  totalArtworks: number
  totalSnapshots: number
  totalBytes: number
  quotaBytes: number
  lastEventAt: string | null
  lastEventMessage: string | null
}

export interface PinboardItem {
  id: string
  sourceKind: 'material' | 'ai_inspiration' | 'clipboard'
  sourceId: string | null
  filePath: string
  label: string
  isAiIsolated: boolean
  x: number
  y: number
  width: number
  height: number
  flipX: boolean
  grayscale: boolean
  zIndex: number
}

export interface PinboardWindowState {
  isOpen: boolean
  alwaysOnTop: boolean
  opacity: number
  bgMode: PinboardBgMode
}

export interface AiConnectionTestResult {
  ok: boolean
  channel: AiChannelKey
  latencyMs: number
  message: string
}

export interface ScreenCaptureResult {
  ok: boolean
  filePath?: string
  width?: number
  height?: number
  message?: string
}

// ---------- M2: Commission Orders & Character Cards ----------

export type OrderStage =
  | 'queued'
  | 'draft'
  | 'lineart'
  | 'coloring'
  | 'polishing'
  | 'delivered'

export interface CharacterCard {
  characterName: string
  hair: string
  eyes: string
  outfit: string
  accessories: string[]
  poseAndMood: string
  canvasSpec: string
  mustNotDo: string[]
}

export interface CommissionOrder {
  id: string
  clientName: string
  platform: string
  orderType: string
  stage: OrderStage
  price: number
  depositPaid: number
  finalPaid: boolean
  deadline: string
  characterCard: CharacterCard
  refImages: string[]
  sai2Path: string
  rawChatText: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type CommReplyScenario =
  | 'polite_refuse_extra_revision'
  | 'confirm_draft'
  | 'request_final_payment'
  | 'schedule_delay'
  | 'quote_and_rules'

export interface ExtractedOrderDraft {
  clientName?: string
  platform?: string
  orderType?: string
  price?: number
  deadline?: string
  characterCard: CharacterCard
  notes?: string
}

// ---------- M2: AI Art Critique & OC Checklist ----------

export type ReviewArtStyle =
  | 'anime'
  | 'semi-impasto'
  | 'cel'
  | 'chibi'
  | 'watercolor-guofeng'
  | 'realistic'

export type ReviewStage = 'draft' | 'lineart' | 'coloring' | 'polishing'
export type ReviewTone = 'gentle' | 'strict'

export interface CritiqueSuggestion {
  dimension: string
  issue: string
  actionableFix: string
}

export interface CharacterCheckItem {
  feature: string
  status: 'matched' | 'missing_or_wrong' | 'unclear'
  detail: string
}

export interface ArtReviewSummary {
  praise: string[]
  topSuggestions: CritiqueSuggestion[]
  characterCheck: CharacterCheckItem[]
  overallEncouragement: string
}

export interface ArtReviewRecord {
  id: string
  orderId: string | null
  orderLabel: string
  imagePath: string
  artStyle: ReviewArtStyle
  stage: ReviewStage
  tone: ReviewTone
  summary: ArtReviewSummary
  createdAt: string
}

export interface RunArtReviewRequest {
  imagePath: string
  artStyle: ReviewArtStyle
  stage: ReviewStage
  tone: ReviewTone
  orderId?: string | null
}

// ---------- M3: Post-Process & Anti-Theft Delivery Bundle ----------

export interface DeliveryBundleRequest {
  title: string
  cleanPngDataUrl: string
  watermarkedJpgDataUrl: string
  xhsCoverJpgDataUrl?: string
  processGridJpgDataUrl?: string
  promoCopyText?: string
}

export interface DeliveryBundleResult {
  outputDir: string
  files: string[]
}

export interface PromoCopyRequest {
  title: string
  platform: 'xiaohongshu' | 'weibo' | 'mihuashi'
  styleNotes: string
  isCommission: boolean
}

// ---------- M3: Remote Auto-Updater ----------

export interface UpdateManifest {
  version: string
  tagName: string
  releaseDate: string
  notes: string
  installerName: string
  sha256: string
  sizeBytes?: number
  downloadUrl?: string
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'up-to-date' | 'downloading' | 'ready' | 'error'
  currentVersion: string
  latestVersion?: string
  releaseDate?: string
  notes?: string
  installerName?: string
  progressPct?: number
  downloadedBytes?: number
  totalBytes?: number
  downloadedFilePath?: string
  message?: string
}

export const EMPTY_CHARACTER_CARD: CharacterCard = {
  characterName: '',
  hair: '',
  eyes: '',
  outfit: '',
  accessories: [],
  poseAndMood: '',
  canvasSpec: '',
  mustNotDo: []
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  dataRoot: '',
  setupCompleted: false,
  theme: 'light',
  pinboardBg: 'dark-neutral',
  backup: {
    enabled: true,
    watchedFolders: [],
    extensions: ['.sai2', '.psd'],
    throttleMinutes: 5,
    maxSnapshotsPerArtwork: 20,
    maxTotalStorageGb: 10
  },
  hotkeys: {
    enabled: true,
    togglePinboard: 'Alt+R',
    quickCapture: 'Alt+Shift+S'
  },
  updater: {
    repoOwner: 'cjj18810010175-stack',
    repoName: 'MIMIs_painting_tool',
    autoCheckOnLaunch: true,
    mirrorPrefix: ''
  },
  ai: {
    text: {
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-72B-Instruct',
      hasApiKey: false
    },
    vision: {
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-VL-72B-Instruct',
      hasApiKey: false
    },
    image: {
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'black-forest-labs/FLUX.1-schnell',
      hasApiKey: false,
      imageMode: 'images_api'
    }
  },
  visionMaxEdgePx: 1536
}
