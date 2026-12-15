import path from 'path'
import { BrowserWindow, screen } from 'electron'
import type { PinboardBgMode, PinboardWindowState } from '@shared/types'
import { createStudioIcon } from './services/image-helper'

export class WindowManager {
  private mainWindow: BrowserWindow | null = null
  private pinboardWindow: BrowserWindow | null = null
  private isQuitting = false
  private pinboardState: PinboardWindowState = {
    isOpen: false,
    alwaysOnTop: true,
    opacity: 0.96,
    bgMode: 'dark-neutral'
  }

  setQuitting(value: boolean): void {
    this.isQuitting = value
  }

  getMainWindow(): BrowserWindow | null {
    return this.mainWindow && !this.mainWindow.isDestroyed() ? this.mainWindow : null
  }

  getPinboardWindow(): BrowserWindow | null {
    return this.pinboardWindow && !this.pinboardWindow.isDestroyed() ? this.pinboardWindow : null
  }

  getPinboardState(): PinboardWindowState {
    return {
      ...this.pinboardState,
      isOpen: this.getPinboardWindow()?.isVisible() ?? false
    }
  }

  private loadRoute(win: BrowserWindow, hashRoute: string): void {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) {
      const normalized = devUrl.endsWith('/') ? devUrl : `${devUrl}/`
      void win.loadURL(`${normalized}#${hashRoute}`)
    } else {
      void win.loadFile(path.join(__dirname, '../renderer/index.html'), {
        hash: hashRoute
      })
    }
  }

  createMainWindow(): BrowserWindow {
    const existing = this.getMainWindow()
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return existing
    }

    const win = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 1024,
      minHeight: 680,
      title: 'MIMI 画室 · MIMI Studio',
      icon: createStudioIcon(32),
      backgroundColor: '#F7F3EC',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    win.once('ready-to-show', () => {
      win.show()
    })

    // Close to tray so .sai2 crash-protection keeps running silently while painting
    win.on('close', (event) => {
      if (!this.isQuitting) {
        event.preventDefault()
        win.hide()
      }
    })

    win.on('closed', () => {
      this.mainWindow = null
    })

    this.mainWindow = win
    this.loadRoute(win, '/')
    return win
  }

  openPinboardWindow(initialBgMode?: PinboardBgMode): BrowserWindow {
    if (initialBgMode) {
      this.pinboardState.bgMode = initialBgMode
    }

    const existing = this.getPinboardWindow()
    if (existing) {
      existing.show()
      existing.focus()
      this.pinboardState.isOpen = true
      return existing
    }

    const primary = screen.getPrimaryDisplay().workArea
    const width = 460
    const height = Math.min(720, Math.round(primary.height * 0.78))
    const x = primary.x + primary.width - width - 24
    const y = primary.y + Math.round((primary.height - height) / 2)

    const win = new BrowserWindow({
      width,
      height,
      minWidth: 300,
      minHeight: 280,
      x,
      y,
      frame: false,
      alwaysOnTop: this.pinboardState.alwaysOnTop,
      skipTaskbar: false,
      resizable: true,
      title: 'MIMI 参考浮窗',
      icon: createStudioIcon(32),
      backgroundColor: '#2E2E2E',
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    win.setOpacity(this.pinboardState.opacity)
    if (this.pinboardState.alwaysOnTop) {
      win.setAlwaysOnTop(true, 'floating')
    }

    win.on('closed', () => {
      this.pinboardWindow = null
      this.pinboardState.isOpen = false
    })

    this.pinboardWindow = win
    this.pinboardState.isOpen = true
    this.loadRoute(win, '/pinboard')
    return win
  }

  closePinboardWindow(): void {
    const win = this.getPinboardWindow()
    if (win) {
      win.close()
    }
    this.pinboardState.isOpen = false
  }

  togglePinboardWindow(): boolean {
    const win = this.getPinboardWindow()
    if (win && win.isVisible()) {
      win.hide()
      this.pinboardState.isOpen = false
      return false
    }
    this.openPinboardWindow()
    return true
  }

  updatePinboardWindowOptions(patch: Partial<Pick<PinboardWindowState, 'alwaysOnTop' | 'opacity' | 'bgMode'>>): PinboardWindowState {
    if (typeof patch.alwaysOnTop === 'boolean') {
      this.pinboardState.alwaysOnTop = patch.alwaysOnTop
      const win = this.getPinboardWindow()
      if (win) win.setAlwaysOnTop(patch.alwaysOnTop, 'floating')
    }
    if (typeof patch.opacity === 'number') {
      const clamped = Math.max(0.3, Math.min(1, patch.opacity))
      this.pinboardState.opacity = clamped
      const win = this.getPinboardWindow()
      if (win) win.setOpacity(clamped)
    }
    if (patch.bgMode) {
      this.pinboardState.bgMode = patch.bgMode
    }
    return this.getPinboardState()
  }

  broadcast(channel: string, payload: unknown): void {
    for (const win of [this.getMainWindow(), this.getPinboardWindow()]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload)
      }
    }
  }
}
