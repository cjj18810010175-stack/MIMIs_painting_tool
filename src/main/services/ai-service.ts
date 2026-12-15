import type {
  AiChannelKey,
  AiConnectionTestResult,
  AppConfig,
  ArtReviewSummary,
  CharacterCard,
  CommReplyScenario,
  CommissionOrder,
  ExtractedOrderDraft,
  InspirationTagSelection,
  PromoCopyRequest,
  ReviewArtStyle,
  ReviewStage,
  ReviewTone
} from '@shared/types'
import { EMPTY_CHARACTER_CARD } from '@shared/types'
import { ASPECT_RATIO_SIZES, buildFallbackEnglishPrompt } from '@shared/ai-presets'
import { SecretService } from './secret-service'

export type FetchLike = typeof fetch

export interface AiServiceOptions {
  getConfig: () => AppConfig
  secrets: SecretService
  fetchImpl?: FetchLike
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function extractTagsFromText(raw: string): string[] {
  const trimmed = raw.trim()
  // Try JSON array extraction first
  const jsonMatch = trimmed.match(/\[[\s\S]*\]/)
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as unknown
      if (Array.isArray(parsed)) {
        return parsed
          .map((t) => String(t).trim().replace(/^#/, ''))
          .filter((t) => t.length > 0 && t.length <= 16)
          .slice(0, 10)
      }
    } catch {
      // fall through
    }
  }

  return trimmed
    .split(/[\n,，、;；|]+/)
    .map((s) => s.replace(/^[-*\d.)\s#]+/, '').trim())
    .filter((s) => s.length > 0 && s.length <= 16)
    .slice(0, 8)
}

export class AiService {
  private readonly getConfig: () => AppConfig
  private readonly secrets: SecretService
  private readonly fetchImpl: FetchLike

  constructor(options: AiServiceOptions) {
    this.getConfig = options.getConfig
    this.secrets = options.secrets
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private requireChannel(channel: AiChannelKey): {
    baseUrl: string
    model: string
    apiKey: string
    imageMode: 'images_api' | 'chat_completions'
  } {
    const config = this.getConfig()
    const endpoint = config.ai[channel]
    const apiKey = this.secrets.getApiKey(channel)
    if (!endpoint.baseUrl.trim()) {
      throw new Error(`请先在设置中填写【${this.channelLabel(channel)}】的 API Base URL`)
    }
    if (!endpoint.model.trim()) {
      throw new Error(`请先在设置中填写【${this.channelLabel(channel)}】的模型名称`)
    }
    if (!apiKey) {
      throw new Error(`请先在设置中配置【${this.channelLabel(channel)}】的 API Key`)
    }
    return {
      baseUrl: normalizeBaseUrl(endpoint.baseUrl),
      model: endpoint.model.trim(),
      apiKey,
      imageMode: endpoint.imageMode ?? 'images_api'
    }
  }

  private channelLabel(channel: AiChannelKey): string {
    return channel === 'text' ? '文本辅助通道' : channel === 'vision' ? '视觉审图/打标通道' : '灵感生图通道'
  }

  async testConnection(channel: AiChannelKey): Promise<AiConnectionTestResult> {
    const started = Date.now()
    try {
      const { baseUrl, model, apiKey } = this.requireChannel(channel)
      const headers = {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }

      if (channel === 'image') {
        // Lightweight verification via /models so we don't burn an image generation credit
        const res = await this.fetchImpl(`${baseUrl}/models`, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(15000)
        })
        const latencyMs = Date.now() - started
        if (res.ok) {
          return {
            ok: true,
            channel,
            latencyMs,
            message: `连接成功（${latencyMs}ms），模型 ${model} 已就绪（测试不消耗生图额度）`
          }
        }
        // Some image-only proxies don't implement /models (404/405); treat auth failure distinctly
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            channel,
            latencyMs,
            message: `鉴权失败（HTTP ${res.status}），请检查 API Key 是否有效或有余额`
          }
        }
        return {
          ok: true,
          channel,
          latencyMs,
          message: `网关已响应（HTTP ${res.status}，部分中转站不开放 /models 列表），可直接生成一张图验证`
        }
      }

      const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          model,
          max_tokens: 16,
          temperature: 0,
          messages: [{ role: 'user', content: '回复OK' }]
        })
      })
      const latencyMs = Date.now() - started
      if (!res.ok) {
        const errText = (await res.text().catch(() => '')).slice(0, 200)
        return {
          ok: false,
          channel,
          latencyMs,
          message: `请求失败（HTTP ${res.status}）：${errText || res.statusText}`
        }
      }
      return {
        ok: true,
        channel,
        latencyMs,
        message: `连接成功（${latencyMs}ms），模型 ${model} 响应正常`
      }
    } catch (error) {
      return {
        ok: false,
        channel,
        latencyMs: Date.now() - started,
        message: error instanceof Error ? error.message : String(error)
      }
    }
  }

  async buildInspirationPrompt(
    zhDescription: string,
    selectedTags: InspirationTagSelection
  ): Promise<{ prompt: string; usedAiTranslator: boolean }> {
    const fallback = buildFallbackEnglishPrompt(zhDescription, selectedTags)
    const apiKey = this.secrets.getApiKey('text')
    const config = this.getConfig()
    if (!apiKey || !config.ai.text.baseUrl.trim() || !config.ai.text.model.trim()) {
      return { prompt: fallback, usedAiTranslator: false }
    }

    try {
      const baseUrl = normalizeBaseUrl(config.ai.text.baseUrl)
      const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model: config.ai.text.model.trim(),
          temperature: 0.6,
          max_tokens: 280,
          messages: [
            {
              role: 'system',
              content:
                'You are an art director helping a hand-drawn illustrator craft a clean English image-generation prompt purely for moodboard/lighting/composition/color inspiration. Return ONLY the concise English prompt (1 paragraph, no markdown, no quotes, no commentary). Emphasize clear silhouette, light direction, value hierarchy, and cohesive palette. Never include text or watermarks in the scene.'
            },
            {
              role: 'user',
              content: `画师中文灵感描述：${zhDescription.trim() || '人物氛围插画'}\n预设美术参考线索：${fallback}`
            }
          ]
        })
      })

      if (!res.ok) return { prompt: fallback, usedAiTranslator: false }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const text = json.choices?.[0]?.message?.content?.trim()
      if (!text) return { prompt: fallback, usedAiTranslator: false }
      return { prompt: text.replace(/^["']|["']$/g, ''), usedAiTranslator: true }
    } catch {
      return { prompt: fallback, usedAiTranslator: false }
    }
  }

  async autoTagMaterial(imageDataUrl: string): Promise<string[]> {
    const { baseUrl, model, apiKey } = this.requireChannel('vision')
    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(35000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 180,
        messages: [
          {
            role: 'system',
            content:
              '你是插画师的素材整理助手。请根据图片内容提取 5 到 8 个简洁的中文绘画参考标签（涵盖构图/视角、打光/氛围、色调、主体/服饰元素、画风等），严格只输出 JSON 字符串数组，例如 ["半身构图","逆光","暖色调","长发","古风","水彩"]，不要输出任何额外解释。'
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请为这张绘画参考素材打上中文检索标签：' },
              { type: 'image_url', image_url: { url: imageDataUrl } }
            ]
          }
        ]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 220)
      throw new Error(`视觉打标失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content ?? ''
    const tags = extractTagsFromText(content)
    if (tags.length === 0) {
      throw new Error('模型未返回有效标签，请检查视觉模型配置')
    }
    return tags
  }

  async generateInspirationImage(
    prompt: string,
    aspectRatio: InspirationTagSelection['aspectRatio']
  ): Promise<{ buffer: Buffer; ext: string; modelUsed: string }> {
    const { baseUrl, model, apiKey, imageMode } = this.requireChannel('image')
    const spec = ASPECT_RATIO_SIZES[aspectRatio] ?? ASPECT_RATIO_SIZES['3:4']

    if (imageMode === 'chat_completions') {
      return this.generateViaChatCompletions(baseUrl, model, apiKey, prompt)
    }

    const res = await this.fetchImpl(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model,
        prompt,
        size: spec.size,
        n: 1
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 260)
      throw new Error(`灵感图生成失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>
      images?: Array<{ url?: string; b64_json?: string }>
    }
    const item = json.data?.[0] ?? json.images?.[0]
    if (!item) {
      throw new Error('接口未返回图片数据，请检查生图模型是否兼容 /images/generations')
    }

    if (item.b64_json) {
      return {
        buffer: Buffer.from(item.b64_json, 'base64'),
        ext: '.png',
        modelUsed: model
      }
    }

    if (item.url) {
      const imgRes = await this.fetchImpl(item.url, { signal: AbortSignal.timeout(45000) })
      if (!imgRes.ok) {
        throw new Error(`下载生成的参考图失败（HTTP ${imgRes.status}）`)
      }
      const contentType = imgRes.headers.get('content-type') ?? ''
      const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? '.jpg' : contentType.includes('webp') ? '.webp' : '.png'
      const arr = await imgRes.arrayBuffer()
      return {
        buffer: Buffer.from(arr),
        ext,
        modelUsed: model
      }
    }

    throw new Error('接口返回格式不包含图片 URL 或 Base64 数据')
  }

  private async generateViaChatCompletions(
    baseUrl: string,
    model: string,
    apiKey: string,
    prompt: string
  ): Promise<{ buffer: Buffer; ext: string; modelUsed: string }> {
    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model,
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content: prompt }]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 260)
      throw new Error(`对话生图失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; image_url?: { url?: string }; text?: string }>
          images?: Array<{ image_url?: { url?: string }; url?: string }>
        }
      }>
    }
    const message = json.choices?.[0]?.message

    // 1. OpenRouter / Gemini style message.images array
    const directUrl = message?.images?.[0]?.image_url?.url ?? message?.images?.[0]?.url
    if (directUrl) {
      return this.decodeImageDataOrUrl(directUrl, model)
    }

    // 2. Multimodal content array
    if (Array.isArray(message?.content)) {
      for (const part of message.content) {
        if (part.image_url?.url) {
          return this.decodeImageDataOrUrl(part.image_url.url, model)
        }
      }
    }

    // 3. Markdown data URL or image link inside string content
    if (typeof message?.content === 'string') {
      const dataUrlMatch = message.content.match(/data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+/)
      if (dataUrlMatch) {
        return this.decodeImageDataOrUrl(dataUrlMatch[0], model)
      }
      const mdUrlMatch = message.content.match(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/)
      if (mdUrlMatch) {
        return this.decodeImageDataOrUrl(mdUrlMatch[1], model)
      }
    }

    throw new Error('对话生图模型未返回可识别的图片内容，请确认模型支持出图或切回 /images/generations 模式')
  }

  private async decodeImageDataOrUrl(
    uri: string,
    model: string
  ): Promise<{ buffer: Buffer; ext: string; modelUsed: string }> {
    const dataMatch = uri.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/)
    if (dataMatch) {
      const ext = dataMatch[1] === 'jpeg' || dataMatch[1] === 'jpg' ? '.jpg' : dataMatch[1] === 'webp' ? '.webp' : '.png'
      return {
        buffer: Buffer.from(dataMatch[2], 'base64'),
        ext,
        modelUsed: model
      }
    }

    const imgRes = await this.fetchImpl(uri, { signal: AbortSignal.timeout(45000) })
    if (!imgRes.ok) {
      throw new Error(`下载生成的参考图失败（HTTP ${imgRes.status}）`)
    }
    const contentType = imgRes.headers.get('content-type') ?? ''
    const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? '.jpg' : contentType.includes('webp') ? '.webp' : '.png'
    return {
      buffer: Buffer.from(await imgRes.arrayBuffer()),
      ext,
      modelUsed: model
    }
  }

  // ---------- M2: AI Commission Order Extraction ----------

  async extractOrderFromChat(
    rawChatText: string,
    refImageDataUrls: string[] = []
  ): Promise<ExtractedOrderDraft> {
    const useVision = refImageDataUrls.length > 0 && Boolean(this.secrets.getApiKey('vision'))
    const channel: AiChannelKey = useVision ? 'vision' : 'text'
    const { baseUrl, model, apiKey } = this.requireChannel(channel)

    const systemPrompt = [
      '你是专门服务国内约稿画师（米画师/画加/小红书私稿）的接单助理。',
      '请根据甲方发来的散乱聊天文字（以及附带的人设参考图，如有），提取出一张结构化约稿需求卡。',
      '严格只输出纯 JSON 对象（不要用 markdown 代码块包裹，不要额外解释），格式如下：',
      '{',
      '  "clientName": "甲方昵称（未提及填空字符串）",',
      '  "platform": "米画师|画加|小红书|微博|闲鱼|其他",',
      '  "orderType": "头像|半身|立绘|插画|Q版|OC模板",',
      '  "price": 0,',
      '  "deadline": "YYYY-MM-DD（未提及填空字符串）",',
      '  "characterCard": {',
      '    "characterName": "角色名/OC名",',
      '    "hair": "发色、发型、挑染、刘海等",',
      '    "eyes": "瞳色、异瞳、高光、泪痣/眼妆等",',
      '    "outfit": "服装款式、配色、关键花纹",',
      '    "accessories": ["必须不能漏画的小饰品/痣/耳钉/发饰等特征数组"],',
      '    "poseAndMood": "动作、构图要求与神态氛围",',
      '    "canvasSpec": "尺寸比例/背景要求/用途说明",',
      '    "mustNotDo": ["甲方特别叮嘱的雷点或不可改动项数组"]',
      '  },',
      '  "notes": "其他补充备忘"',
      '}'
    ].join('\n')

    const userContent: unknown =
      useVision && refImageDataUrls.length > 0
        ? [
            { type: 'text', text: `以下是甲方的聊天/需求原文：\n${rawChatText.trim() || '（仅提供了人设参考图，请结合图片提取角色外观特征）'}` },
            ...refImageDataUrls.slice(0, 3).map((url) => ({
              type: 'image_url',
              image_url: { url }
            }))
          ]
        : `以下是甲方的聊天/需求原文：\n${rawChatText.trim()}`

    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 900,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent }
        ]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 220)
      throw new Error(`需求提取失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content ?? ''
    const parsed = parseLooseJsonObject<Partial<ExtractedOrderDraft>>(content)

    const card: CharacterCard = {
      ...structuredClone(EMPTY_CHARACTER_CARD),
      ...(parsed?.characterCard ?? {}),
      accessories: Array.isArray(parsed?.characterCard?.accessories)
        ? parsed!.characterCard!.accessories.map((x) => String(x).trim()).filter(Boolean)
        : [],
      mustNotDo: Array.isArray(parsed?.characterCard?.mustNotDo)
        ? parsed!.characterCard!.mustNotDo.map((x) => String(x).trim()).filter(Boolean)
        : []
    }

    return {
      clientName: parsed?.clientName ? String(parsed.clientName) : '',
      platform: parsed?.platform ? String(parsed.platform) : '米画师',
      orderType: parsed?.orderType ? String(parsed.orderType) : '头像',
      price: typeof parsed?.price === 'number' && !Number.isNaN(parsed.price) ? parsed.price : 0,
      deadline: parsed?.deadline ? String(parsed.deadline) : '',
      characterCard: card,
      notes: parsed?.notes ? String(parsed.notes) : ''
    }
  }

  // ---------- M2: High-EQ Commission Communication Reply ----------

  async generateClientReply(
    scenario: CommReplyScenario,
    order: Partial<CommissionOrder> | null,
    extraContext: string
  ): Promise<Array<{ style: string; text: string }>> {
    const { baseUrl, model, apiKey } = this.requireChannel('text')

    const scenarioLabels: Record<CommReplyScenario, string> = {
      polite_refuse_extra_revision: '礼貌且坚定地婉拒超范围免费大改，或温和告知需要按约稿须知补加修改费',
      confirm_draft: '发完草稿/节点图后，礼貌温和地提醒甲方抽空确认以便推进下一阶段',
      request_final_payment: '成图已准备好，高情商、自然得体地提醒甲方付尾款/确认收货',
      schedule_delay: '因身体/前单微调等原因需要温和沟通排期顺延几天，诚恳不卑微',
      quote_and_rules: '专业清晰地回复新客询价、排期档期与约稿须知（含修改次数/定金规则）'
    }

    const orderBrief = order
      ? `当前约稿参考：甲方「${order.clientName || '老板'}」，平台「${order.platform || '米画师'}」，类型「${order.orderType || '私稿'}」，报价 ¥${order.price ?? 0}，截稿日「${order.deadline || '待定'}」，当前阶段「${order.stage || '进行中'}」。`
      : '未关联特定约稿单。'

    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model,
        temperature: 0.65,
        max_tokens: 700,
        messages: [
          {
            role: 'system',
            content:
              '你是资深国内约稿画师（米画师/小红书私稿圈）的沟通顾问。语言自然真诚、不卑不亢、带适度可爱/礼貌画师圈氛围但不油腻。请严格输出纯 JSON 数组，包含 2 个不同风格版本：[{"style":"温柔软萌版","text":"..."},{"style":"清晰利落专业版","text":"..."}]，不要任何 markdown 代码块或额外说明。'
          },
          {
            role: 'user',
            content: `沟通场景：${scenarioLabels[scenario]}\n${orderBrief}\n画师补充情况：${extraContext.trim() || '无额外补充'}`
          }
        ]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 220)
      throw new Error(`话术生成失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content ?? ''
    const arrMatch = content.match(/\[[\s\S]*\]/)
    if (arrMatch) {
      try {
        const parsed = JSON.parse(arrMatch[0]) as Array<{ style?: string; text?: string }>
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((p, i) => ({
            style: String(p.style || (i === 0 ? '温柔软萌版' : '清晰专业版')),
            text: String(p.text || '').trim()
          }))
        }
      } catch {
        // fall through
      }
    }
    return [{ style: '推荐话术', text: content.trim() }]
  }

  // ---------- M2: AI Art Critique & OC Character Checklist ----------

  async runArtReview(params: {
    draftDataUrl: string
    artStyle: ReviewArtStyle
    stage: ReviewStage
    tone: ReviewTone
    characterCard?: CharacterCard | null
    refImageDataUrls?: string[]
  }): Promise<ArtReviewSummary> {
    const { baseUrl, model, apiKey } = this.requireChannel('vision')

    const styleMap: Record<ReviewArtStyle, string> = {
      anime: '日系二次元插画（尊重二次元五官夸张比例与装饰性线条，切忌用写实素描标准乱批）',
      'semi-impasto': '韩系半厚涂（关注体块软硬边、皮肤通透感与五官光影过渡）',
      cel: '平涂赛璐璐（关注剪影清晰度、二分阴影形状与配色干净度）',
      chibi: '软萌 Q 版（尊重二头身/三头身可爱比例，关注圆润剪影与神态辨识度）',
      'watercolor-guofeng': '水彩/新中式国风（关注留白透气感、线条韵律与色调雅致度）',
      realistic: '偏写实厚涂/学院派（严格关注解剖结构、透视与空间光影）'
    }

    const stageMap: Record<ReviewStage, string> = {
      draft: '草稿阶段（只聚焦大构图、动态重心、头身比、透视大关系，不要挑细化或线稿干净度）',
      lineart: '线稿阶段（聚焦结构转折、衣褶逻辑、线条疏密节奏、五官对称与手部结构）',
      coloring: '铺色/二分阶段（聚焦黑白明度层次、色相冷暖搭配、视觉重心与整体和谐度）',
      polishing: '细化成图阶段（聚焦光影氛围、材质区分、主次虚实与最终完整度）'
    }

    const toneGuide =
      params.tone === 'strict'
        ? '口吻像经验丰富的项目主美/艺考严师：一针见血指出最影响画面档次的硬伤，措辞专业直接但不人身攻击。'
        : '口吻像温柔细心的美院助教姐姐：先真诚肯定画面已经画得很好的亮点，再用鼓励、具体、一看就能照着动笔改的语言给出 Top 3 最优先修改建议。'

    const hasCharacterCard = Boolean(
      params.characterCard &&
        (params.characterCard.characterName ||
          params.characterCard.hair ||
          params.characterCard.eyes ||
          params.characterCard.outfit ||
          params.characterCard.accessories.length > 0)
    )

    const cardBlock = hasCharacterCard
      ? `\n\n【需要顺便核对的甲方 OC 人设卡】（请逐项核对第 1 张画师当前草稿中是否漏画或画反）：\n${JSON.stringify(params.characterCard, null, 2)}`
      : ''

    const systemPrompt = [
      '你是深谙 SAI2 手绘插画技法的资深美术指导。',
      `当前作品画风：${styleMap[params.artStyle]}`,
      `当前绘画阶段：${stageMap[params.stage]}`,
      `反馈风格：${toneGuide}`,
      '严格只输出纯 JSON 对象（不要 markdown 代码块，不要多余解释），格式如下：',
      '{',
      '  "praise": ["先肯定 2~3 条具体画面亮点"],',
      '  "topSuggestions": [',
      '    {"dimension": "人体/透视/构图/光影/配色之一", "issue": "指出具体位置的问题", "actionableFix": "给出在 SAI2 里马上可以照着改的具体操作步骤"}',
      '  ],',
      '  "characterCheck": [',
      '    {"feature": "设定特征名（仅当提供了甲方人设卡时填写，否则返回空数组）", "status": "matched|missing_or_wrong|unclear", "detail": "在当前画稿里的核对情况"}',
      '  ],',
      '  "overallEncouragement": "一句简短有力的总结或鼓励"',
      '}',
      '注意：topSuggestions 严格限制为最重要的 1~3 条，不要罗列十几条让人焦虑！'
    ].join('\n')

    const userParts: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: `第 1 张图片是画师正在画的当前进度图，请按上述画风与阶段给出体检建议。${cardBlock}${
          params.refImageDataUrls && params.refImageDataUrls.length > 0
            ? '\n后续图片为甲方提供的 OC 人设参考图，请对照第 1 张进度图核对是否有遗漏或画反的细节。'
            : ''
        }`
      },
      { type: 'image_url', image_url: { url: params.draftDataUrl } }
    ]

    if (params.refImageDataUrls && params.refImageDataUrls.length > 0) {
      for (const refUrl of params.refImageDataUrls.slice(0, 2)) {
        userParts.push({ type: 'image_url', image_url: { url: refUrl } })
      }
    }

    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model,
        temperature: 0.35,
        max_tokens: 1300,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userParts }
        ]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 240)
      throw new Error(`AI 审图失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content ?? ''
    const parsed = parseLooseJsonObject<Partial<ArtReviewSummary>>(content)

    if (!parsed) {
      return {
        praise: ['画面整体氛围很用心，继续保持手绘节奏！'],
        topSuggestions: [
          {
            dimension: '综合建议',
            issue: '模型返回了非结构化点评',
            actionableFix: content.trim().slice(0, 400) || '请稍后重试或切换视觉模型'
          }
        ],
        characterCheck: [],
        overallEncouragement: '已经很棒啦，改完这几处会更亮眼！'
      }
    }

    return {
      praise: Array.isArray(parsed.praise) ? parsed.praise.map(String) : [],
      topSuggestions: Array.isArray(parsed.topSuggestions)
        ? parsed.topSuggestions.slice(0, 3).map((s) => ({
            dimension: String(s.dimension || '画面结构'),
            issue: String(s.issue || ''),
            actionableFix: String(s.actionableFix || '')
          }))
        : [],
      characterCheck: Array.isArray(parsed.characterCheck)
        ? parsed.characterCheck.map((c) => ({
            feature: String(c.feature || ''),
            status:
              c.status === 'matched' || c.status === 'missing_or_wrong' || c.status === 'unclear'
                ? c.status
                : 'unclear',
            detail: String(c.detail || '')
          }))
        : [],
      overallEncouragement: String(parsed.overallEncouragement || '画得很用心，一点点微调就会特别出彩！')
    }
  }

  // ---------- M3: AI Promotion Copywriting ----------

  async generatePromoCopy(req: PromoCopyRequest): Promise<string> {
    const { baseUrl, model, apiKey } = this.requireChannel('text')
    const platformName =
      req.platform === 'xiaohongshu'
        ? '小红书（重吸引点击的温暖短标题 + 轻松真诚正文 + 6~10个精准画师流量 Tag）'
        : req.platform === 'weibo'
          ? '微博（带画稿展示话术、约稿状态与互动提问 + 超话/标签）'
          : '米画师例图展示（突出画风特色、工期与可接范围，克制专业）'

    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model,
        temperature: 0.75,
        max_tokens: 750,
        messages: [
          {
            role: 'system',
            content:
              '你是熟悉国内原创插画/约稿圈宣发节奏的文案助手。请为手绘 SAI2 画师生成 2 个风格自然、不做作、无 AI 味儿的发图宣发版本（含标题、正文、精选标签），直接输出清晰易复制的纯文本。'
          },
          {
            role: 'user',
            content: `目标平台：${platformName}\n作品名称/主题：${req.title || '新画好的手绘插画'}\n是否私稿展示：${req.isCommission ? '是（需在文末带一句礼貌的“私稿禁拿/禁二改/禁AI喂图”提示）' : '个人原创/摸鱼练习'}\n画师补充说明：${req.styleNotes || 'SAI2 纯手绘完成'}`
          }
        ]
      })
    })

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 220)
      throw new Error(`宣发文案生成失败（HTTP ${res.status}）：${errText || res.statusText}`)
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    return json.choices?.[0]?.message?.content?.trim() || ''
  }
}

function parseLooseJsonObject<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T
  } catch {
    return null
  }
}
