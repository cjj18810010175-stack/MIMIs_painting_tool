import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyMirrorPrefix,
  buildManifestCandidateUrls,
  compareSemver,
  UpdaterService
} from '@main/services/updater-service'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mimi-updater-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('UpdaterService (GitHub Releases + Mirror + SHA-256)', () => {
  it('compares semantic versions and formats mirror URLs accurately', () => {
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1)
    expect(compareSemver('v1.2.0', '1.1.9')).toBe(1)
    expect(compareSemver('1.0.0', 'v1.0.0')).toBe(0)
    expect(compareSemver('0.9.9', '1.0.0')).toBe(-1)

    expect(
      applyMirrorPrefix('https://github.com/a/b/releases/latest', 'https://gh-proxy.com')
    ).toBe('https://gh-proxy.com/https://github.com/a/b/releases/latest')

    const urls = buildManifestCandidateUrls({
      repoOwner: 'cjj18810010175-stack',
      repoName: 'MIMIs_painting_tool',
      autoCheckOnLaunch: true,
      mirrorPrefix: 'https://gh-proxy.com/'
    })
    expect(urls[0]).toContain('https://gh-proxy.com/https://github.com/')
    expect(urls[1]).toContain('update-manifest.json')
    expect(urls[2]).toContain('api.github.com')
  })

  it('detects newer version, downloads installer, and validates SHA-256 integrity', async () => {
    const downloadDir = makeTempDir()
    const fakeExeBytes = Buffer.from('MZ-FAKE-WINDOWS-INSTALLER-CONTENT-V1.1.0')
    const validSha = crypto.createHash('sha256').update(fakeExeBytes).digest('hex')

    const mockFetch: typeof fetch = async (url) => {
      const s = String(url)
      if (s.includes('update-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '1.1.0',
            tagName: 'v1.1.0',
            releaseDate: '2026-12-20T00:00:00Z',
            notes: '新增画笔色卡优化',
            installerName: 'MIMI-Studio-Setup-1.1.0.exe',
            sha256: validSha,
            sizeBytes: fakeExeBytes.length,
            downloadUrl: 'https://github.com/u/r/releases/download/v1.1.0/MIMI-Studio-Setup-1.1.0.exe'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(fakeExeBytes, {
        status: 200,
        headers: { 'Content-Length': String(fakeExeBytes.length) }
      })
    }

    const updater = new UpdaterService({
      currentVersion: '1.0.0',
      downloadDir,
      getConfig: () => ({
        repoOwner: 'u',
        repoName: 'r',
        autoCheckOnLaunch: true,
        mirrorPrefix: ''
      }),
      fetchImpl: mockFetch
    })

    const checked = await updater.checkForUpdates()
    expect(checked.state).toBe('available')
    expect(checked.latestVersion).toBe('1.1.0')

    const downloaded = await updater.downloadUpdate()
    expect(downloaded.state).toBe('ready')
    expect(downloaded.downloadedFilePath).toBeTruthy()
    expect(fs.existsSync(downloaded.downloadedFilePath!)).toBe(true)
  })

  it('rejects tampered installer when SHA-256 does not match', async () => {
    const downloadDir = makeTempDir()
    const fakeExeBytes = Buffer.from('CORRUPTED-DATA')

    const mockFetch: typeof fetch = async (url) => {
      if (String(url).includes('update-manifest.json')) {
        return new Response(
          JSON.stringify({
            version: '1.2.0',
            tagName: 'v1.2.0',
            releaseDate: '2026-12-21T00:00:00Z',
            notes: 'test',
            installerName: 'MIMI-Studio-Setup-1.2.0.exe',
            sha256: '0000000000000000000000000000000000000000000000000000000000000000',
            downloadUrl: 'https://github.com/u/r/releases/download/v1.2.0/MIMI-Studio-Setup-1.2.0.exe'
          }),
          { status: 200 }
        )
      }
      return new Response(fakeExeBytes, { status: 200 })
    }

    const updater = new UpdaterService({
      currentVersion: '1.0.0',
      downloadDir,
      getConfig: () => ({
        repoOwner: 'u',
        repoName: 'r',
        autoCheckOnLaunch: true,
        mirrorPrefix: ''
      }),
      fetchImpl: mockFetch
    })

    await updater.checkForUpdates()
    const res = await updater.downloadUpdate()
    expect(res.state).toBe('error')
    expect(res.message).toContain('SHA-256')
  })
})
