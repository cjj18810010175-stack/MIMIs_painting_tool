import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { spawn } from 'child_process'
import type { UpdateManifest, UpdaterConfig, UpdateStatus } from '@shared/types'
import { computeFileSha256 } from './storage-service'

export type FetchLike = typeof fetch

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0)

  const pa = parse(a)
  const pb = parse(b)
  const len = Math.max(pa.length, pb.length, 3)
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0
    const nb = pb[i] ?? 0
    if (na > nb) return 1
    if (na < nb) return -1
  }
  return 0
}

export function applyMirrorPrefix(rawUrl: string, mirrorPrefix: string): string {
  const prefix = mirrorPrefix.trim()
  if (!prefix) return rawUrl
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`
  return `${normalized}${rawUrl}`
}

export function buildManifestCandidateUrls(config: UpdaterConfig): string[] {
  const owner = config.repoOwner.trim()
  const repo = config.repoName.trim()
  const directManifest = `https://github.com/${owner}/${repo}/releases/latest/download/update-manifest.json`
  const apiLatest = `https://api.github.com/repos/${owner}/${repo}/releases/latest`

  const urls: string[] = []
  if (config.mirrorPrefix.trim()) {
    urls.push(applyMirrorPrefix(directManifest, config.mirrorPrefix))
  }
  urls.push(directManifest)
  urls.push(apiLatest)
  return urls
}

export interface UpdaterServiceOptions {
  currentVersion: string
  downloadDir: string
  getConfig: () => UpdaterConfig
  fetchImpl?: FetchLike
  onStatusChange?: (status: UpdateStatus) => void
  onRequestAppQuit?: () => void
}

export class UpdaterService {
  private readonly currentVersion: string
  private readonly downloadDir: string
  private readonly getConfig: () => UpdaterConfig
  private readonly fetchImpl: FetchLike
  private readonly onStatusChange?: (status: UpdateStatus) => void
  private readonly onRequestAppQuit?: () => void

  private status: UpdateStatus
  private latestManifest: UpdateManifest | null = null

  constructor(options: UpdaterServiceOptions) {
    this.currentVersion = options.currentVersion
    this.downloadDir = options.downloadDir
    this.getConfig = options.getConfig
    this.fetchImpl = options.fetchImpl ?? fetch
    this.onStatusChange = options.onStatusChange
    this.onRequestAppQuit = options.onRequestAppQuit
    this.status = {
      state: 'idle',
      currentVersion: this.currentVersion
    }
  }

  getStatus(): UpdateStatus {
    return { ...this.status }
  }

  private setStatus(next: UpdateStatus): UpdateStatus {
    this.status = next
    this.onStatusChange?.(this.getStatus())
    return this.getStatus()
  }

  async checkForUpdates(): Promise<UpdateStatus> {
    const cfg = this.getConfig()
    if (!cfg.repoOwner.trim() || !cfg.repoName.trim()) {
      return this.setStatus({
        state: 'error',
        currentVersion: this.currentVersion,
        message: '尚未配置 GitHub 仓库地址，无法检查更新'
      })
    }

    this.setStatus({
      state: 'checking',
      currentVersion: this.currentVersion,
      message: '正在连接 GitHub Releases 检查新版本…'
    })

    const urls = buildManifestCandidateUrls(cfg)
    let lastError = ''

    for (const url of urls) {
      try {
        const res = await this.fetchImpl(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': `MIMI-Studio/${this.currentVersion}`
          },
          signal: AbortSignal.timeout(15000)
        })

        if (!res.ok) {
          if (res.status === 404) {
            lastError = '仓库暂未发布任何 Release 版本'
            continue
          }
          lastError = `HTTP ${res.status}`
          continue
        }

        const data = (await res.json()) as Record<string, unknown>
        const manifest = this.parseManifestOrReleaseApi(data, cfg)
        if (!manifest) {
          lastError = '未在发布信息中找到 Windows 安装包'
          continue
        }

        this.latestManifest = manifest
        if (compareSemver(manifest.version, this.currentVersion) > 0) {
          return this.setStatus({
            state: 'available',
            currentVersion: this.currentVersion,
            latestVersion: manifest.version,
            releaseDate: manifest.releaseDate,
            notes: manifest.notes,
            installerName: manifest.installerName,
            totalBytes: manifest.sizeBytes,
            message: `发现新版本 v${manifest.version}`
          })
        }

        return this.setStatus({
          state: 'up-to-date',
          currentVersion: this.currentVersion,
          latestVersion: manifest.version,
          message: `当前已是最新版本（v${this.currentVersion}）`
        })
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
      }
    }

    return this.setStatus({
      state: 'error',
      currentVersion: this.currentVersion,
      message: `检查更新失败（${lastError || '网络超时'}）。如在国内直连较慢，可在下方填写加速镜像前缀。`
    })
  }

  private parseManifestOrReleaseApi(
    data: Record<string, unknown>,
    cfg: UpdaterConfig
  ): UpdateManifest | null {
    // Format 1: Our generated update-manifest.json
    if (typeof data.version === 'string' && typeof data.installerName === 'string') {
      const tag = typeof data.tagName === 'string' ? data.tagName : `v${data.version}`
      const rawUrl =
        typeof data.downloadUrl === 'string' && data.downloadUrl
          ? data.downloadUrl
          : `https://github.com/${cfg.repoOwner}/${cfg.repoName}/releases/download/${tag}/${encodeURIComponent(data.installerName)}`
      return {
        version: data.version,
        tagName: tag,
        releaseDate: String(data.releaseDate ?? ''),
        notes: String(data.notes ?? '包含功能更新与体验优化'),
        installerName: data.installerName,
        sha256: String(data.sha256 ?? ''),
        sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
        downloadUrl: rawUrl
      }
    }

    // Format 2: GitHub Releases REST API fallback
    if (typeof data.tag_name === 'string' && Array.isArray(data.assets)) {
      const assets = data.assets as Array<{
        name?: string
        browser_download_url?: string
        size?: number
      }>
      const setupAsset =
        assets.find((a) => typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name)) ??
        assets.find((a) => typeof a.name === 'string' && /\.exe$/i.test(a.name))
      if (!setupAsset?.name || !setupAsset.browser_download_url) return null
      return {
        version: data.tag_name.replace(/^v/i, ''),
        tagName: data.tag_name,
        releaseDate: String(data.published_at ?? ''),
        notes: String(data.body ?? '包含功能更新与体验优化'),
        installerName: setupAsset.name,
        sha256: '',
        sizeBytes: setupAsset.size,
        downloadUrl: setupAsset.browser_download_url
      }
    }

    return null
  }

  async downloadUpdate(): Promise<UpdateStatus> {
    if (!this.latestManifest || !this.latestManifest.downloadUrl) {
      await this.checkForUpdates()
      if (!this.latestManifest || !this.latestManifest.downloadUrl) {
        return this.getStatus()
      }
    }

    const cfg = this.getConfig()
    const manifest = this.latestManifest
    const downloadUrl = applyMirrorPrefix(manifest.downloadUrl!, cfg.mirrorPrefix)

    fs.mkdirSync(this.downloadDir, { recursive: true })
    const destPath = path.join(this.downloadDir, manifest.installerName)
    const tmpPath = `${destPath}.${crypto.randomBytes(4).toString('hex')}.part`

    this.setStatus({
      state: 'downloading',
      currentVersion: this.currentVersion,
      latestVersion: manifest.version,
      releaseDate: manifest.releaseDate,
      notes: manifest.notes,
      installerName: manifest.installerName,
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: manifest.sizeBytes,
      message: `正在下载 v${manifest.version} 安装包…`
    })

    try {
      const res = await this.fetchImpl(downloadUrl, {
        headers: { 'User-Agent': `MIMI-Studio/${this.currentVersion}` },
        signal: AbortSignal.timeout(300000)
      })
      if (!res.ok || !res.body) {
        throw new Error(`下载失败（HTTP ${res.status}）`)
      }

      const contentLength = Number(res.headers.get('content-length') ?? manifest.sizeBytes ?? 0)
      const reader = res.body.getReader()
      const ws = fs.createWriteStream(tmpPath)
      let downloaded = 0
      let lastReportAt = 0

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            ws.write(Buffer.from(value))
            downloaded += value.byteLength
            const now = Date.now()
            if (now - lastReportAt >= 200) {
              lastReportAt = now
              const pct =
                contentLength > 0 ? Math.min(99, Math.round((downloaded / contentLength) * 100)) : 0
              this.setStatus({
                state: 'downloading',
                currentVersion: this.currentVersion,
                latestVersion: manifest.version,
                releaseDate: manifest.releaseDate,
                notes: manifest.notes,
                installerName: manifest.installerName,
                progressPct: pct,
                downloadedBytes: downloaded,
                totalBytes: contentLength || undefined,
                message: `正在下载 v${manifest.version}（${pct}%）…`
              })
            }
          }
        }
      } finally {
        await new Promise<void>((resolve, reject) => {
          ws.on('finish', resolve)
          ws.on('error', reject)
          ws.end()
        })
      }

      // Verify SHA-256 integrity if manifest specifies it
      if (manifest.sha256 && manifest.sha256.trim()) {
        const actualHash = await computeFileSha256(tmpPath)
        if (actualHash.toLowerCase() !== manifest.sha256.trim().toLowerCase()) {
          fs.unlinkSync(tmpPath)
          throw new Error('安装包 SHA-256 校验未通过，文件可能下载不完整，请重试')
        }
      }

      if (fs.existsSync(destPath)) fs.unlinkSync(destPath)
      fs.renameSync(tmpPath, destPath)

      return this.setStatus({
        state: 'ready',
        currentVersion: this.currentVersion,
        latestVersion: manifest.version,
        releaseDate: manifest.releaseDate,
        notes: manifest.notes,
        installerName: manifest.installerName,
        progressPct: 100,
        downloadedBytes: downloaded,
        totalBytes: contentLength || downloaded,
        downloadedFilePath: destPath,
        message: `v${manifest.version} 已下载并校验完成，点击立即重启安装（画室数据目录不会受影响）`
      })
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath)
      } catch {
        // ignore
      }
      return this.setStatus({
        state: 'error',
        currentVersion: this.currentVersion,
        latestVersion: manifest.version,
        message: err instanceof Error ? err.message : '下载更新失败'
      })
    }
  }

  installDownloadedUpdate(): boolean {
    const filePath = this.status.downloadedFilePath
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error('未找到已下载的安装包，请重新下载更新')
    }
    const child = spawn(filePath, [], {
      detached: true,
      stdio: 'ignore'
    })
    child.unref()
    this.onRequestAppQuit?.()
    return true
  }
}
