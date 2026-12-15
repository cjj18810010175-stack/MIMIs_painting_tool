import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ensureStudioDirectories } from '@main/services/storage-service'
import { DbService } from '@main/services/db-service'
import { AiService } from '@main/services/ai-service'
import { SecretService, type SecretCipher } from '@main/services/secret-service'
import { DEFAULT_APP_CONFIG, EMPTY_CHARACTER_CARD } from '@shared/types'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mimi-m2-test-'))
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

describe('M2 Orders & Art Reviews persistence + AI helpers', () => {
  it('persists commission orders and art reviews cleanly in SQLite', async () => {
    const root = makeTempDir()
    const dirs = ensureStudioDirectories(root)
    const db = await DbService.open(dirs.dbFile)

    const order = db.insertOrder({
      id: 'ord-1',
      clientName: '阿茶老板',
      platform: '米画师',
      orderType: '半身',
      stage: 'draft',
      price: 380,
      depositPaid: 150,
      finalPaid: false,
      deadline: '2026-12-25',
      characterCard: {
        ...structuredClone(EMPTY_CHARACTER_CARD),
        characterName: '白露',
        eyes: '异瞳左金右蓝+左眼泪痣',
        accessories: ['银色十字耳钉', '珍珠发卡']
      },
      refImages: [],
      sai2Path: '',
      rawChatText: '想要白露半身，记得左眼泪痣和银耳钉',
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })

    expect(db.listOrders()).toHaveLength(1)
    const updated = db.updateOrder(order.id, { stage: 'coloring', finalPaid: true })
    expect(updated?.stage).toBe('coloring')
    expect(updated?.finalPaid).toBe(true)

    const review = db.insertArtReview({
      id: 'rev-1',
      orderId: order.id,
      orderLabel: '阿茶老板 · 白露',
      imagePath: path.join(root, 'draft.png'),
      artStyle: 'anime',
      stage: 'draft',
      tone: 'gentle',
      summary: {
        praise: ['构图灵动，眼神很有故事感'],
        topSuggestions: [
          {
            dimension: '人体比例',
            issue: '右肩略高',
            actionableFix: '在 SAI2 用自由变换把右肩微微下移 2%'
          }
        ],
        characterCheck: [
          { feature: '左眼泪痣', status: 'missing_or_wrong', detail: '草稿中暂未看到左眼下方的泪痣' }
        ],
        overallEncouragement: '整体氛围超美，补上泪痣就完美啦！'
      },
      createdAt: new Date().toISOString()
    })

    expect(db.listArtReviews()).toHaveLength(1)
    expect(db.listArtReviews()[0].summary.characterCheck[0].status).toBe('missing_or_wrong')

    db.deleteArtReview(review.id)
    db.deleteOrder(order.id)
    expect(db.listOrders()).toHaveLength(0)
    expect(db.listArtReviews()).toHaveLength(0)
    db.close()
  })

  it('extracts structured OC order card, replies, art review, and promo copy via OpenAI-compatible AI', async () => {
    const secrets = new SecretService(makeTempDir(), noopCipher)
    secrets.setApiKey('text', 'sk-text')
    secrets.setApiKey('vision', 'sk-vision')

    let callIndex = 0
    const mockFetch: typeof fetch = async () => {
      callIndex += 1
      if (callIndex === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    clientName: '星野',
                    platform: '小红书',
                    orderType: '头像',
                    price: 260,
                    deadline: '2026-12-30',
                    characterCard: {
                      characterName: '小雾',
                      hair: '蓝黑短发',
                      eyes: '浅灰瞳',
                      outfit: '水手服',
                      accessories: ['星星发卡'],
                      poseAndMood: '托腮微笑',
                      canvasSpec: '1:1 头像',
                      mustNotDo: ['不要画成纯黑头发']
                    }
                  })
                }
              }
            ]
          }),
          { status: 200 }
        )
      }
      if (callIndex === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify([
                    { style: '温柔软萌版', text: '老板好呀，草稿已经画好啦，方便的时候看看哦～' },
                    { style: '清晰专业版', text: '您好，草稿节点已上传，请确认构图与设定细节。' }
                  ])
                }
              }
            ]
          }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  praise: ['发丝线条很轻盈'],
                  topSuggestions: [
                    { dimension: '光影', issue: '暗部略平', actionableFix: '加深脖颈投影' }
                  ],
                  characterCheck: [
                    { feature: '星星发卡', status: 'matched', detail: '右侧刘海处已清晰画出' }
                  ],
                  overallEncouragement: '已经很出彩啦！'
                })
              }
            }
          ]
        }),
        { status: 200 }
      )
    }

    const ai = new AiService({
      getConfig: () => structuredClone(DEFAULT_APP_CONFIG),
      secrets,
      fetchImpl: mockFetch
    })

    const extracted = await ai.extractOrderFromChat('约个小雾蓝黑短发头像，260元，12月30号截稿')
    expect(extracted.clientName).toBe('星野')
    expect(extracted.characterCard.accessories).toContain('星星发卡')

    const replies = await ai.generateClientReply('confirm_draft', null, '')
    expect(replies).toHaveLength(2)

    const review = await ai.runArtReview({
      draftDataUrl: 'data:image/jpeg;base64,AAAA',
      artStyle: 'anime',
      stage: 'draft',
      tone: 'gentle',
      characterCard: extracted.characterCard
    })
    expect(review.topSuggestions).toHaveLength(1)
    expect(review.characterCheck[0].status).toBe('matched')
  })
})
