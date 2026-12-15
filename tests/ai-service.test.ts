import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { AiService } from '@main/services/ai-service'
import { SecretService, type SecretCipher } from '@main/services/secret-service'
import { DEFAULT_APP_CONFIG } from '@shared/types'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mimi-ai-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const noopCipher: SecretCipher = {
  isEncryptionAvailable: () => false,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString('utf8')
}

describe('AiService (OpenAI-compatible 3-channel client)', () => {
  it('falls back gracefully to Chinese art-tag prompt when text API key is absent', async () => {
    const secrets = new SecretService(makeTempDir(), noopCipher)
    const ai = new AiService({
      getConfig: () => structuredClone(DEFAULT_APP_CONFIG),
      secrets
    })

    const res = await ai.buildInspirationPrompt('窗边喝茶的少女', {
      style: 'watercolor',
      composition: 'half-body',
      lighting: 'window-tyndall',
      colorTone: 'morandi',
      aspectRatio: '3:4'
    })
    expect(res.usedAiTranslator).toBe(false)
    expect(res.prompt).toContain('窗边喝茶的少女')
    expect(res.prompt).toContain('watercolor')
  })

  it('parses Chinese JSON tags from vision auto-tagging endpoint', async () => {
    const secrets = new SecretService(makeTempDir(), noopCipher)
    secrets.setApiKey('vision', 'sk-test-vision')

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '["逆光", "半身构图", "低饱和", "水彩感"]' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )

    const ai = new AiService({
      getConfig: () => structuredClone(DEFAULT_APP_CONFIG),
      secrets,
      fetchImpl: mockFetch
    })

    const tags = await ai.autoTagMaterial('data:image/jpeg;base64,AAAA')
    expect(tags).toEqual(['逆光', '半身构图', '低饱和', '水彩感'])
  })

  it('supports both /images/generations (b64_json) and chat_completions image outputs', async () => {
    const secrets = new SecretService(makeTempDir(), noopCipher)
    secrets.setApiKey('image', 'sk-test-image')

    const sampleBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    const b64 = sampleBytes.toString('base64')

    const mockImagesApiFetch: typeof fetch = async (url) => {
      expect(String(url)).toContain('/images/generations')
      return new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), { status: 200 })
    }

    const aiStandard = new AiService({
      getConfig: () => structuredClone(DEFAULT_APP_CONFIG),
      secrets,
      fetchImpl: mockImagesApiFetch
    })
    const stdOut = await aiStandard.generateInspirationImage('test prompt', '3:4')
    expect(stdOut.buffer.equals(sampleBytes)).toBe(true)

    const chatConfig = structuredClone(DEFAULT_APP_CONFIG)
    chatConfig.ai.image.imageMode = 'chat_completions'
    const mockChatImageFetch: typeof fetch = async (url) => {
      expect(String(url)).toContain('/chat/completions')
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                images: [{ image_url: { url: `data:image/png;base64,${b64}` } }]
              }
            }
          ]
        }),
        { status: 200 }
      )
    }

    const aiChat = new AiService({
      getConfig: () => chatConfig,
      secrets,
      fetchImpl: mockChatImageFetch
    })
    const chatOut = await aiChat.generateInspirationImage('test prompt', '1:1')
    expect(chatOut.buffer.equals(sampleBytes)).toBe(true)
  })
})
