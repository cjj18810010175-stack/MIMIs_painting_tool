import React, { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  PictureInPicture2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react'
import type { AiInspirationItem, InspirationTagSelection } from '@shared/types'
import {
  ASPECT_RATIO_SIZES,
  COLOR_TONE_TAGS,
  COMPOSITION_TAGS,
  LIGHTING_TAGS,
  STYLE_TAGS
} from '@shared/ai-presets'
import { ColorPaletteBar } from '../components/ColorPaletteBar'

interface InspirationPageProps {
  onToast: (msg: string) => void
  onOpenSettings: () => void
}

const DEFAULT_SELECTION: InspirationTagSelection = {
  style: 'cel-anime',
  composition: 'half-body',
  lighting: 'rim-backlight',
  colorTone: 'morandi',
  aspectRatio: '3:4'
}

export const InspirationPage: React.FC<InspirationPageProps> = ({ onToast, onOpenSettings }) => {
  const [items, setItems] = useState<AiInspirationItem[]>([])
  const [zhDescription, setZhDescription] = useState('')
  const [title, setTitle] = useState('')
  const [tags, setTags] = useState<InspirationTagSelection>(DEFAULT_SELECTION)
  const [showPromptBox, setShowPromptBox] = useState(false)
  const [promptPreview, setPromptPreview] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [generating, setGenerating] = useState(false)

  const load = async () => {
    const list = await window.mimiApi.listInspirations()
    setItems(list)
  }

  useEffect(() => {
    void load()
  }, [])

  const handlePreviewPrompt = async () => {
    setPreviewLoading(true)
    try {
      const res = await window.mimiApi.previewInspirationPrompt({
        title,
        zhDescription: zhDescription || '窗边手捧花束的少女',
        selectedTags: tags
      })
      setPromptPreview(res.prompt)
      setShowPromptBox(true)
      onToast(
        res.usedAiTranslator
          ? '已通过文本 AI 优化为英文美术提示词'
          : '已按中文美术标签组合基础提示词（配置文本 AI 后会自动润色）'
      )
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleGenerate = async () => {
    if (!zhDescription.trim()) {
      onToast('先用大白话写一句想找的画面灵感吧，比如“逆光站在花窗前的白发少女”')
      return
    }
    setGenerating(true)
    try {
      const created = await window.mimiApi.generateInspiration({
        title: title.trim() || undefined,
        zhDescription: zhDescription.trim(),
        selectedTags: tags,
        customPromptOverride: showPromptBox && promptPreview.trim() ? promptPreview.trim() : undefined
      })
      onToast(`已生成隔离区灵感参考《${created.title}》`)
      setTitle('')
      setPromptPreview('')
      await load()
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生图失败，请先在设置中配置灵感生图 API')
    } finally {
      setGenerating(false)
    }
  }

  const handlePin = async (item: AiInspirationItem) => {
    await window.mimiApi.addToPinboard({
      sourceKind: 'ai_inspiration',
      sourceId: item.id,
      openWindow: true
    })
    onToast('已贴入置顶参考浮窗（已保留“AI 灵感参考”角标）')
  }

  const handleDelete = async (item: AiInspirationItem) => {
    await window.mimiApi.deleteInspiration(item.id)
    onToast(`已删除灵感参考《${item.title}》`)
    await load()
  }

  const renderTagGroup = (
    label: string,
    options: typeof STYLE_TAGS,
    activeId: string,
    onPick: (id: string) => void
  ) => (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 7 }}>
        {label}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`tag-chip ${activeId === opt.id ? 'selected-indigo' : ''}`}
            onClick={() => onPick(opt.id)}
            title={opt.hint}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">AI 灵感参考实验室</h2>
          <p className="page-subtitle">
            不用背英文咒语——点选画风、构图、打光和色调，用大白话写想法，帮你找画前构图与打光参考。
          </p>
        </div>
        <button className="btn btn-sm" onClick={onOpenSettings}>
          配置生图模型
        </button>
      </div>

      {/* Strict Isolation Compliance Banner */}
      <div className="isolation-banner">
        <ShieldAlert size={18} color="var(--accent-indigo)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>严格隔离区 · 仅作构图/打光/配色参考，严禁垫图或混入交稿：</strong>
          本页生成的所有图片均独立存放在 <span className="mono">ai_inspiration_isolated/</span> 目录，
          在画廊和置顶参考浮窗中永久带有 <strong>「AI 灵感参考」</strong> 醒目标签，不会出现在你的本地素材库与交付打包中。
        </div>
      </div>

      {/* Chinese Art Tag Picker Card */}
      <div className="paper-card" style={{ marginBottom: 22 }}>
        <div className="grid-2" style={{ gap: 22 }}>
          <div>
            {renderTagGroup('① 画风氛围', STYLE_TAGS, tags.style, (style) =>
              setTags((t) => ({ ...t, style }))
            )}
            {renderTagGroup('② 构图视角', COMPOSITION_TAGS, tags.composition, (composition) =>
              setTags((t) => ({ ...t, composition }))
            )}
            {renderTagGroup('③ 打光与光影', LIGHTING_TAGS, tags.lighting, (lighting) =>
              setTags((t) => ({ ...t, lighting }))
            )}
            {renderTagGroup('④ 色彩倾向', COLOR_TONE_TAGS, tags.colorTone, (colorTone) =>
              setTags((t) => ({ ...t, colorTone }))
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 7 }}>
                ⑤ 画幅比例
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(Object.keys(ASPECT_RATIO_SIZES) as Array<InspirationTagSelection['aspectRatio']>).map(
                  (ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      className={`tag-chip ${tags.aspectRatio === ratio ? 'selected-indigo' : ''}`}
                      onClick={() => setTags((t) => ({ ...t, aspectRatio: ratio }))}
                    >
                      {ASPECT_RATIO_SIZES[ratio].label}
                    </button>
                  )
                )}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                灵感标题（选填）
              </label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：花窗逆光人像打光参考"
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                用大白话描述想找的画面感觉
              </label>
              <textarea
                className="textarea"
                style={{ minHeight: 112 }}
                value={zhDescription}
                onChange={(e) => setZhDescription(e.target.value)}
                placeholder="例如：一个穿米白色针织开衫的长发女孩靠在老式木窗边看书，午后阳光斜打在发丝和肩膀上，背景虚化有绿植和茶杯，想要看清楚头发的逆光透亮感和暖冷阴影过渡。"
              />
            </div>

            <div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ paddingLeft: 2 }}
                onClick={() => {
                  if (!showPromptBox && !promptPreview) {
                    void handlePreviewPrompt()
                  } else {
                    setShowPromptBox((s) => !s)
                  }
                }}
              >
                {showPromptBox ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {previewLoading ? '正在自动翻译优化提示词…' : '预览 / 微调后台自动生成的英文提示词'}
              </button>

              {showPromptBox && (
                <div style={{ marginTop: 8 }}>
                  <textarea
                    className="textarea mono"
                    style={{ fontSize: 12, minHeight: 74 }}
                    value={promptPreview}
                    onChange={(e) => setPromptPreview(e.target.value)}
                    placeholder="点击上方按钮可自动生成英文提示词，也可以留空让生图时自动翻译"
                  />
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 'auto' }}>
              <button
                className="btn"
                disabled={previewLoading}
                onClick={() => void handlePreviewPrompt()}
              >
                <Wand2 size={15} />
                先看翻译词
              </button>
              <button
                className="btn btn-indigo"
                style={{ flex: 1 }}
                disabled={generating}
                onClick={() => void handleGenerate()}
              >
                <Sparkles size={15} />
                {generating ? '正在生成灵感参考图…' : '生成隔离区灵感参考图'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Gallery */}
      <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-serif)', fontSize: 18 }}>
        历史灵感参考（独立隔离区 · {items.length} 张）
      </h3>

      {items.length === 0 ? (
        <div className="paper-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <Sparkles size={32} color="var(--accent-indigo)" style={{ marginBottom: 8 }} />
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            还没有生成过灵感参考图。填好生图 API Key 后，点选上面标签就能一键出图找光影配色灵感。
          </p>
        </div>
      ) : (
        <div className="grid-cards">
          {items.map((item) => (
            <div key={item.id} className="paper-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="neutral-frame" style={{ aspectRatio: '3 / 4' }}>
                <span
                  className="pill-ai-isolated"
                  style={{ position: 'absolute', top: 8, left: 8, zIndex: 2 }}
                >
                  AI 灵感参考 · 勿垫图
                </span>
                <img
                  src={window.mimiApi.toFileUrl(item.thumbPath || item.filePath)}
                  alt={item.title}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  loading="lazy"
                />
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--ink-secondary)',
                    marginTop: 4,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}
                >
                  {item.zhDescription}
                </div>
              </div>

              <ColorPaletteBar
                colors={item.palette}
                compact
                onCopied={(hex) => onToast(`已复制色值 ${hex}`)}
              />

              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, borderTop: '1px dashed var(--border-subtle)' }}>
                <button
                  className="btn btn-indigo btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handlePin(item)}
                >
                  <PictureInPicture2 size={13} />
                  贴到参考浮窗
                </button>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => void handleDelete(item)}
                  title="删除"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
