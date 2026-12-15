export const IPC = {
  // App & Setup
  APP_GET_CONFIG: 'app:get-config',
  APP_UPDATE_CONFIG: 'app:update-config',
  APP_PICK_FOLDER: 'app:pick-folder',
  APP_PICK_IMAGE_FILES: 'app:pick-image-files',
  APP_PICK_ARTWORK_FILE: 'app:pick-artwork-file',
  APP_GET_DEFAULT_DATA_ROOT: 'app:get-default-data-root',
  APP_OPEN_IN_EXPLORER: 'app:open-in-explorer',
  APP_GET_STATS: 'app:get-stats',
  APP_GET_VERSION: 'app:get-version',

  // Materials
  MATERIALS_LIST: 'materials:list',
  MATERIALS_IMPORT_FILES: 'materials:import-files',
  MATERIALS_IMPORT_CLIPBOARD: 'materials:import-clipboard',
  MATERIALS_UPDATE: 'materials:update',
  MATERIALS_DELETE: 'materials:delete',
  MATERIALS_AUTO_TAG: 'materials:auto-tag',

  // AI Inspiration (Strictly Isolated)
  INSPIRATION_LIST: 'inspiration:list',
  INSPIRATION_PREVIEW_PROMPT: 'inspiration:preview-prompt',
  INSPIRATION_GENERATE: 'inspiration:generate',
  INSPIRATION_DELETE: 'inspiration:delete',

  // AI Utilities
  AI_TEST_CONNECTION: 'ai:test-connection',

  // SAI2 Crash-Protection Backups
  BACKUPS_GET_STATUS: 'backups:get-status',
  BACKUPS_LIST_ARTWORKS: 'backups:list-artworks',
  BACKUPS_LIST_SNAPSHOTS: 'backups:list-snapshots',
  BACKUPS_TRIGGER_MANUAL: 'backups:trigger-manual',
  BACKUPS_SCAN_NOW: 'backups:scan-now',
  BACKUPS_TOGGLE_STAR: 'backups:toggle-star',
  BACKUPS_UPDATE_NOTE: 'backups:update-note',
  BACKUPS_DELETE_SNAPSHOT: 'backups:delete-snapshot',
  BACKUPS_RESTORE_COPY: 'backups:restore-copy',

  // Floating Reference Pinboard
  PINBOARD_OPEN: 'pinboard:open',
  PINBOARD_CLOSE: 'pinboard:close',
  PINBOARD_TOGGLE: 'pinboard:toggle',
  PINBOARD_GET_STATE: 'pinboard:get-state',
  PINBOARD_SET_WINDOW: 'pinboard:set-window',
  PINBOARD_LIST_ITEMS: 'pinboard:list-items',
  PINBOARD_ADD_ITEM: 'pinboard:add-item',
  PINBOARD_ADD_FROM_CLIPBOARD: 'pinboard:add-from-clipboard',
  PINBOARD_ADD_FROM_FILES: 'pinboard:add-from-files',
  PINBOARD_UPDATE_ITEM: 'pinboard:update-item',
  PINBOARD_DELETE_ITEM: 'pinboard:delete-item',
  PINBOARD_CLEAR: 'pinboard:clear',
  PINBOARD_AUTO_ARRANGE: 'pinboard:auto-arrange',
  PINBOARD_CAPTURE_SCREEN: 'pinboard:capture-screen',

  // M2: Commission Orders & Client Manager
  ORDERS_LIST: 'orders:list',
  ORDERS_CREATE: 'orders:create',
  ORDERS_UPDATE: 'orders:update',
  ORDERS_DELETE: 'orders:delete',
  ORDERS_IMPORT_REF_IMAGES: 'orders:import-ref-images',
  ORDERS_PIN_REFS: 'orders:pin-refs',
  ORDERS_AI_PARSE_CHAT: 'orders:ai-parse-chat',
  ORDERS_AI_GENERATE_REPLY: 'orders:ai-generate-reply',

  // M2: Art Critique & Visual Checkup
  REVIEWS_LIST: 'reviews:list',
  REVIEWS_CAPTURE_SAI2: 'reviews:capture-sai2',
  REVIEWS_IMPORT_CLIPBOARD: 'reviews:import-clipboard',
  REVIEWS_IMPORT_FILE: 'reviews:import-file',
  REVIEWS_RUN_AI: 'reviews:run-ai',
  REVIEWS_DELETE: 'reviews:delete',

  // M3: Post-Process, Watermark & Delivery Bundle
  EXPORT_SAVE_SINGLE_PNG: 'export:save-single-png',
  EXPORT_SAVE_DELIVERY_BUNDLE: 'export:save-delivery-bundle',
  EXPORT_AI_PROMO_COPY: 'export:ai-promo-copy',
  EXPORT_IMPORT_IMAGE: 'export:import-image',

  // M3: Remote Auto-Updater (GitHub Releases + Mirror)
  UPDATER_GET_STATUS: 'updater:get-status',
  UPDATER_CHECK: 'updater:check',
  UPDATER_DOWNLOAD: 'updater:download',
  UPDATER_INSTALL_NOW: 'updater:install-now',

  // Events (Main -> Renderer)
  EVENT_BACKUP_UPDATED: 'events:backup-updated',
  EVENT_PINBOARD_UPDATED: 'events:pinboard-updated',
  EVENT_CONFIG_UPDATED: 'events:config-updated',
  EVENT_UPDATER_UPDATED: 'events:updater-updated'
} as const
