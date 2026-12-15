import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ensureStudioDirectories,
  isPathWithinRoot,
  loadAppConfigFile,
  saveAppConfigFile
} from '@main/services/storage-service'
import { SecretService, type SecretCipher } from '@main/services/secret-service'
import { DEFAULT_APP_CONFIG } from '@shared/types'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mimi-studio-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('storage-service & secret-service', () => {
  it('creates isolated directories and blocks path traversal outside root', () => {
    const root = makeTempDir()
    const dirs = ensureStudioDirectories(root)

    expect(fs.existsSync(dirs.materials)).toBe(true)
    expect(fs.existsSync(dirs.aiIsolated)).toBe(true)
    expect(fs.existsSync(dirs.sai2Backups)).toBe(true)
    expect(dirs.aiIsolated).not.toBe(dirs.materials)

    expect(isPathWithinRoot(path.join(dirs.materials, 'a.png'), [dirs.root])).toBe(true)
    expect(isPathWithinRoot(path.join(dirs.root, '..', 'secret.txt'), [dirs.root])).toBe(false)
  })

  it('encrypts API keys via SecretCipher and never persists plaintext keys in config.json', () => {
    const userData = makeTempDir()
    const dataRoot = makeTempDir()

    const mockCipher: SecretCipher = {
      isEncryptionAvailable: () => true,
      encryptString: (text) => Buffer.from(`ENC:${text.split('').reverse().join('')}`, 'utf8'),
      decryptString: (buf) => buf.toString('utf8').replace(/^ENC:/, '').split('').reverse().join('')
    }

    const secrets = new SecretService(userData, mockCipher)
    secrets.setApiKey('vision', 'sk-live-9876543210abcd')

    const rawSecretFile = fs.readFileSync(path.join(userData, 'secrets.enc.json'), 'utf8')
    expect(rawSecretFile).not.toContain('sk-live-9876543210abcd')
    expect(secrets.getApiKey('vision')).toBe('sk-live-9876543210abcd')
    expect(secrets.getStatus('vision')).toEqual({
      hasApiKey: true,
      apiKeyHint: 'sk-l••••abcd'
    })

    const cfg = {
      ...structuredClone(DEFAULT_APP_CONFIG),
      dataRoot
    }
    saveAppConfigFile(cfg)
    const loaded = loadAppConfigFile(dataRoot)
    expect(loaded.ai.vision.hasApiKey).toBe(false)
  })
})
