import { Menu, Tray } from 'electron'
import type { BackupStatus } from '@shared/types'
import { createStudioIcon } from './services/image-helper'

export interface TrayCallbacks {
  onShowMain: () => void
  onTogglePinboard: () => void
  onQuickCapture: () => void
  onScanBackupsNow: () => void
  onQuit: () => void
}

export class StudioTray {
  private tray: Tray | null = null
  private callbacks: TrayCallbacks
  private backupStatus: BackupStatus | null = null

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks
  }

  init(): void {
    if (this.tray) return
    this.tray = new Tray(createStudioIcon(24))
    this.tray.setToolTip('MIMI 画室 · SAI2 防崩守护运行中')
    this.tray.on('double-click', () => this.callbacks.onShowMain())
    this.refreshMenu()
  }

  updateBackupStatus(status: BackupStatus): void {
    this.backupStatus = status
    if (this.tray) {
      const stateLabel = status.isWatching
        ? `守护中（${status.totalSnapshots} 份快照）`
        : '未开启目录监控'
      this.tray.setToolTip(`MIMI 画室 · ${stateLabel}`)
    }
    this.refreshMenu()
  }

  private refreshMenu(): void {
    if (!this.tray) return
    const watchingLabel = this.backupStatus?.isWatching
      ? `● SAI2 防崩守护运行中（${this.backupStatus.totalArtworks} 份画稿）`
      : '○ SAI2 防崩守护待配置'

    const menu = Menu.buildFromTemplate([
      { label: 'MIMI 画室 · MIMI Studio', enabled: false },
      { label: watchingLabel, enabled: false },
      { type: 'separator' },
      { label: '打开画室主界面', click: () => this.callbacks.onShowMain() },
      { label: '打开 / 隐藏置顶参考浮窗', click: () => this.callbacks.onTogglePinboard() },
      { label: '一键截取当前屏幕贴入浮窗', click: () => this.callbacks.onQuickCapture() },
      { type: 'separator' },
      { label: '立即扫描并备份画稿目录', click: () => this.callbacks.onScanBackupsNow() },
      { type: 'separator' },
      { label: '完全退出 MIMI 画室', click: () => this.callbacks.onQuit() }
    ])
    this.tray.setContextMenu(menu)
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }
}
