import fs from 'fs'
import path from 'path'
import type { AiChannelKey } from '@shared/types'
import { atomicWriteFileSync } from './storage-service'

export interface SecretCipher {
  isEncryptionAvailable(): boolean
  encryptString(plainText: string): Buffer
  decryptString(encrypted: Buffer): string
}

interface StoredSecretRecord {
  encrypted: boolean
  payload: string
}

type SecretMap = Partial<Record<AiChannelKey, StoredSecretRecord>>

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (trimmed.length <= 8) return '****'
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`
}

export class SecretService {
  private readonly filePath: string
  private readonly cipher: SecretCipher

  constructor(userDataDir: string, cipher: SecretCipher) {
    this.filePath = path.join(userDataDir, 'secrets.enc.json')
    this.cipher = cipher
  }

  private readAll(): SecretMap {
    try {
      if (!fs.existsSync(this.filePath)) return {}
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as SecretMap
    } catch {
      return {}
    }
  }

  private writeAll(records: SecretMap): void {
    atomicWriteFileSync(this.filePath, JSON.stringify(records, null, 2))
  }

  setApiKey(channel: AiChannelKey, plainKey: string): void {
    const trimmed = plainKey.trim()
    const records = this.readAll()
    if (!trimmed) {
      delete records[channel]
      this.writeAll(records)
      return
    }

    if (this.cipher.isEncryptionAvailable()) {
      const encryptedBuf = this.cipher.encryptString(trimmed)
      records[channel] = {
        encrypted: true,
        payload: encryptedBuf.toString('base64')
      }
    } else {
      // Only used in environments where OS keystore is unavailable
      records[channel] = {
        encrypted: false,
        payload: Buffer.from(trimmed, 'utf8').toString('base64')
      }
    }
    this.writeAll(records)
  }

  clearApiKey(channel: AiChannelKey): void {
    const records = this.readAll()
    delete records[channel]
    this.writeAll(records)
  }

  getApiKey(channel: AiChannelKey): string | null {
    const records = this.readAll()
    const entry = records[channel]
    if (!entry || !entry.payload) return null
    try {
      const buf = Buffer.from(entry.payload, 'base64')
      if (entry.encrypted) {
        if (!this.cipher.isEncryptionAvailable()) return null
        return this.cipher.decryptString(buf)
      }
      return buf.toString('utf8')
    } catch {
      return null
    }
  }

  getStatus(channel: AiChannelKey): { hasApiKey: boolean; apiKeyHint?: string } {
    const key = this.getApiKey(channel)
    if (!key) return { hasApiKey: false }
    return {
      hasApiKey: true,
      apiKeyHint: maskApiKey(key)
    }
  }
}
