import React, { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Contrast,
  FlipHorizontal2,
  Grid3X3,
  HelpCircle,
  History,
  ImagePlus,
  ScanEye,
  Sparkles,
  Trash2
} from 'lucide-react'
import type {
  ArtReviewRecord,
  CommissionOrder,
  ReviewArtStyle,
  ReviewStage,
  ReviewTone
} from '@shared/types'
import { applyVisualCheckToRgba, type VisualCheckMode } from '@shared/image-effects'

interface CritiquePageProps {
  initialOrderId?: string | null
  onToast: (msg: string) => void
}

const ART_STYLES: Array<{ id: ReviewArtStyle; label: string }> = [
  { id: 'anime', label: '日系二次元' },
  { id: 'semi-impasto', label: '韩系半厚涂' },
  { id: 'cel', label: '平涂赛璐璐' },
  { id: 'chibi', label: '软萌 Q 版' },
  { id: 'watercolor-guofeng', label: '水彩 / 国风' },
  { id: 'realistic', label: '写实学院' }
]

const REVIEW_STAGES: Array<{ id: ReviewStage; label: string }> = [
  { id: 'draft', label: '草稿构图' },
  { id: 'lineart', label: '线稿结构' },
  { id: 'coloring', label: '铺色明暗' },
  { id: 'polishing', label: '细化成图' }
]

type GuideOverlay = 'none' | 'thirds' | 'golden' | 'diagonals' | 'center'

export const CritiquePage: React.FC<CritiquePageProps> = ({ initialOrderId, onToast }) => {
  const [imagePath, setImagePath] = useState<string>('')
  const [checkMode, setCheckMode] = useState<VisualCheckMode>('normal')
  const [flipX, setFlipX] = useState(false)
  const [guide, setGuide] = useState<GuideOverlay>('none')

  const [artStyle, setArtStyle] = useState<ReviewArtStyle>('anime')
  const [stage, setStage] = useState<ReviewStage>('draft')
  const [tone, setTone] = useState<ReviewTone>('gentle')
  const [orders, setOrders] = useState<CommissionOrder[]>([])
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrderId ?? '')

  const [reviewing, setReviewing] = useState(false)
  const [activeReview, setActiveReview] = useState<ArtReviewRecord | null>(null)
  const [history, setHistory] = useState<ArtReviewRecord[]>([])

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const loadedImageRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    if (initialOrderId) setSelectedOrderId(initialOrderId)
  }, [initialOrderId])

  const loadData = async () => {
    const [orderList, reviewList] = await Promise.all([
      window.mimiApi.listOrders(),
      window.mimiApi.listArtReviews()
    ])
    setOrders(orderList)
    setHistory(reviewList)
  }

  useEffect(() => {
    void loadData()
  }, [])

  // Keyboard Ctrl+V paste shortcut right inside Critique page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        const tag = (e.target as HTMLElement)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        e.preventDefault()
        void handlePasteClipboard()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const renderCheckupCanvas = () => {
    const canvas = canvasRef.current
    const img = loadedImageRef.current
    if (!canvas || !img) return

    // Cap preview canvas size for instant 60fps local filter recalculation
    const maxDim = 920
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))

    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    ctx.save()
    if (flipX) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(img, 0, 0, w, h)
    ctx.restore()

    if (checkMode !== 'normal') {
      const imgData = ctx.getImageData(0, 0, w, h)
      const processed = applyVisualCheckToRgba(imgData.data, w, h, checkMode)
      ctx.putImageData(new ImageData(new Uint8ClampedArray(processed), w, h), 0, 0)
    }

    // Composition Guide Overlay
    if (guide !== 'none') {
      ctx.save()
      ctx.strokeStyle = 'rgba(255, 224, 150, 0.78)'
      ctx.lineWidth = Math.max(1, w / 480)
      ctx.setLineDash([6, 4])
      ctx.beginPath()

      if (guide === 'thirds') {
        ctx.moveTo(w / 3, 0)
        ctx.lineTo(w / 3, h)
        ctx.moveTo((2 * w) / 3, 0)
        ctx.lineTo((2 * w) / 3, h)
        ctx.moveTo(0, h / 3)
        ctx.lineTo(w, h / 3)
        ctx.moveTo(0, (2 * h) / 3)
        ctx.lineTo(w, (2 * h) / 3)
      } else if (guide === 'golden') {
        const g1 = 0.382
        const g2 = 0.618
        ctx.moveTo(w * g1, 0)
        ctx.lineTo(w * g1, h)
        ctx.moveTo(w * g2, 0)
        ctx.lineTo(w * g2, h)
        ctx.moveTo(0, h * g1)
        ctx.lineTo(w, h * g1)
        ctx.moveTo(0, h * g2)
        ctx.lineTo(w, h * g2)
      } else if (guide === 'diagonals') {
        ctx.moveTo(0, 0)
        ctx.lineTo(w, h)
        ctx.moveTo(w, 0)
        ctx.lineTo(0, h)
      } else if (guide === 'center') {
        ctx.moveTo(w / 2, 0)
        ctx.lineTo(w / 2, h)
        ctx.moveTo(0, h / 2)
        ctx.lineTo(w, h / 2)
      }
      ctx.stroke()
      ctx.restore()
    }
  }

  useEffect(() => {
    if (!imagePath) {
      loadedImageRef.current = null
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      loadedImageRef.current = img
      renderCheckupCanvas()
    }
    img.src = window.mimiApi.toFileUrl(imagePath)
  }, [imagePath])

  useEffect(() => {
    renderCheckupCanvas()
  }, [checkMode, flipX, guide])

  const handleCaptureSai2 = async () => {
    const res = await window.mimiApi.captureSai2ForReview()
    if (res.ok && res.filePath) {
      setImagePath(res.filePath)
      setActiveReview(null)
      onToast(res.message || '已抓取当前画布进体检台')
    } else {
      onToast(res.message || '抓屏失败')
    }
  }

  const handlePasteClipboard = async () => {
    try {
      const res = await window.mimiApi.importClipboardForReview()
      setImagePath(res.filePath)
      setActiveReview(null)
      onToast('已从剪贴板贴入画布，可以秒看黑白明度或点 AI 审图')
    } catch (err) {
      onToast(err instanceof Error ? err.message : '剪贴板里没有图片')
    }
  }

  const handlePickFile = async () => {
    const picked = await window.mimiApi.pickImageFiles('选择要体检/审图的草稿或进度图')
    if (picked.length === 0) return
    const res = await window.mimiApi.importFileForReview(picked[0])
    setImagePath(res.filePath)
    setActiveReview(null)
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    const firstPath = files
      .map((f) => window.mimiApi.getPathForFile(f))
      .find((p) => /\.(png|jpe?g|webp|bmp)$/i.test(p))
    if (!firstPath) return
    const res = await window.mimiApi.importFileForReview(firstPath)
    setImagePath(res.filePath)
    setActiveReview(null)
  }

  const handleRunAiReview = async () => {
    if (!imagePath) {
      onToast('先抓一张 SAI2 画面或贴入进度图再让助教看哦')
      return
    }
    setReviewing(true)
    try {
      const record = await window.mimiApi.runAiArtReview({
        imagePath,
        artStyle,
        stage,
        tone,
        orderId: selectedOrderId || null
      })
      setActiveReview(record)
      await loadData()
      onToast('AI 体检报告已生成！')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI 审图失败，请先在设置中配置视觉通道 API')
    } finally {
      setReviewing(false)
    }
  }

  const linkedOrder = orders.find((o) => o.id === selectedOrderId) ?? null

  return (
    <div
      className="page-container"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => void handleDrop(e)}
    >
      <div className="page-header">
        <div>
          <h2 className="page-title">AI 审图与画面体检台</h2>
          <p className="page-subtitle">
            左侧纯本地 0 延迟查镜像、黑白明度、剪影与饱和度；右侧按画风和阶段给 Top 3 具体改法，并自动对照甲方人设卡查漏。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => void handlePasteClipboard()}>
            <ClipboardPaste size={15} />
            剪贴板贴图 (Ctrl+V)
          </button>
          <button className="btn" onClick={() => void handlePickFile()}>
            <ImagePlus size={15} />
            选本地进度图
          </button>
          <button className="btn btn-primary" onClick={() => void handleCaptureSai2()}>
            <Camera size={15} />
            一键抓 SAI2 画面
          </button>
        </div>
      </div>

      {/* Main Split: Left Neutral-Gray Checkup Canvas + Right AI Coach */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(350px, 0.95fr)', gap: 18 }}>
        {/* Left: Local Instant Visual Checkup */}
        <div className="paper-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {(
                [
                  { id: 'normal', label: '原图' },
                  { id: 'grayscale', label: '黑白明度' },
                  { id: 'silhouette', label: '剪影检查' },
                  { id: 'saturation', label: '饱和度热力图' }
                ] as Array<{ id: VisualCheckMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  className={`btn btn-sm ${checkMode === m.id ? 'btn-primary' : ''}`}
                  onClick={() => setCheckMode(m.id)}
                >
                  {m.id === 'grayscale' && <Contrast size={13} />}
                  {m.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                className={`btn btn-sm ${flipX ? 'btn-primary' : ''}`}
                onClick={() => setFlipX((f) => !f)}
                title="水平镜像翻转（抓脸歪神器）"
              >
                <FlipHorizontal2 size={13} />
                镜像翻转
              </button>
              <select
                className="select"
                style={{ width: 126, padding: '5px 8px', fontSize: 12 }}
                value={guide}
                onChange={(e) => setGuide(e.target.value as GuideOverlay)}
              >
                <option value="none">无辅助线</option>
                <option value="thirds">九宫格三等分</option>
                <option value="golden">黄金分割线</option>
                <option value="diagonals">对角动势线</option>
                <option value="center">中轴对称线</option>
              </select>
            </div>
          </div>

          {/* Strictly Neutral-Gray Canvas Frame */}
          <div
            className="neutral-frame"
            style={{
              minHeight: 460,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 12,
              background: '#2E2E2E'
            }}
          >
            {imagePath ? (
              <canvas
                ref={canvasRef}
                style={{
                  maxWidth: '100%',
                  maxHeight: 540,
                  objectFit: 'contain',
                  borderRadius: 4,
                  boxShadow: '0 6px 24px rgba(0,0,0,0.35)'
                }}
              />
            ) : (
              <div style={{ textAlign: 'center', color: '#bfbfbf', padding: 28 }}>
                <Grid3X3 size={34} style={{ opacity: 0.6, marginBottom: 10 }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: '#e6e6e6' }}>
                  中性灰画面体检区
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 12.5, lineHeight: 1.6 }}>
                  直接把草稿拖到这里、按 <span className="mono">Ctrl+V</span> 粘贴截图，
                  <br />
                  或点击右上角「一键抓 SAI2 画面」立即体验 0 延迟画面自查。
                </p>
              </div>
            )}
          </div>

          {checkMode === 'saturation' && imagePath && (
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>饱和度热力图图例：</span>
              <span className="pill" style={{ background: '#3c526e', color: '#fff' }}>低饱和灰调</span>
              <span className="pill" style={{ background: '#5c9a7a', color: '#fff' }}>适中耐看</span>
              <span className="pill" style={{ background: '#e6b636', color: '#222' }}>偏高聚焦</span>
              <span className="pill" style={{ background: '#f03a2e', color: '#fff' }}>极高/警惕过炸</span>
            </div>
          )}
        </div>

        {/* Right: AI Art Coach & OC Checklist */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="paper-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 700, fontSize: 15, fontFamily: 'var(--font-serif)', marginBottom: 12 }}>
              AI 美院助教设置（保护原稿：自动缩放至 ≤1536px 上传）
            </div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 5 }}>① 当前画风（防止用写实标准错批二次元/Q版）</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {ART_STYLES.map((s) => (
                  <button
                    key={s.id}
                    className={`tag-chip ${artStyle === s.id ? 'selected' : ''}`}
                    onClick={() => setArtStyle(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 5 }}>② 当前绘画阶段</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {REVIEW_STAGES.map((st) => (
                  <button
                    key={st.id}
                    className={`tag-chip ${stage === st.id ? 'selected' : ''}`}
                    onClick={() => setStage(st.id)}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 5 }}>③ 反馈语气</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`btn btn-sm ${tone === 'gentle' ? 'btn-sage' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setTone('gentle')}
                  >
                    温柔美院助教
                  </button>
                  <button
                    className={`btn btn-sm ${tone === 'strict' ? 'btn-primary' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setTone('strict')}
                  >
                    主美严师
                  </button>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 5 }}>
                  ④ 关联约稿单查漏（防漏画 OC 细节）
                </div>
                <select
                  className="select"
                  style={{ padding: '6px 8px', fontSize: 12.5 }}
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                >
                  <option value="">不关联（仅做纯画技体检）</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.clientName} · {o.characterCard.characterName || o.orderType}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {linkedOrder && (
              <div className="paper-card-soft" style={{ marginBottom: 12, fontSize: 12, lineHeight: 1.55 }}>
                <strong style={{ color: 'var(--accent-indigo)' }}>
                  已装载人设查漏清单（{linkedOrder.clientName} · 附 {linkedOrder.refImages.length} 张参考图）：
                </strong>
                <div style={{ color: 'var(--ink-secondary)', marginTop: 3 }}>
                  {[
                    linkedOrder.characterCard.hair && `发型:${linkedOrder.characterCard.hair}`,
                    linkedOrder.characterCard.eyes && `瞳色:${linkedOrder.characterCard.eyes}`,
                    linkedOrder.characterCard.accessories.length > 0 &&
                      `必画饰品:${linkedOrder.characterCard.accessories.join('、')}`
                  ]
                    .filter(Boolean)
                    .join(' ｜ ') || '将结合该单附带的人设参考图自动比对'}
                </div>
              </div>
            )}

            <button
              className="btn btn-indigo"
              style={{ width: '100%' }}
              disabled={reviewing || !imagePath}
              onClick={() => void handleRunAiReview()}
            >
              <Sparkles size={15} />
              {reviewing
                ? '助教正在细看画面与人设细节…'
                : linkedOrder
                  ? '开始 AI 审图 + 甲方人设查漏'
                  : '开始 AI 审图（输出 Top 3 改法）'}
            </button>
          </div>

          {/* Critique Result Card */}
          {activeReview && (
            <div className="paper-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 17 }}>
                  体检反馈报告
                </h3>
                <span className="pill">
                  {ART_STYLES.find((s) => s.id === activeReview.artStyle)?.label} ·{' '}
                  {REVIEW_STAGES.find((s) => s.id === activeReview.stage)?.label}
                </span>
              </div>

              {/* Praise */}
              {activeReview.summary.praise.length > 0 && (
                <div className="paper-card-soft" style={{ background: 'var(--accent-sage-soft)', borderColor: 'transparent' }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--accent-sage)', marginBottom: 6 }}>
                    ✨ 已经画得很棒的亮点
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.65 }}>
                    {activeReview.summary.praise.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Top 3 Actionable Suggestions */}
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                  🎯 Top {activeReview.summary.topSuggestions.length} 优先修改建议
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activeReview.summary.topSuggestions.map((sug, i) => (
                    <div key={i} className="paper-card-soft" style={{ fontSize: 13, lineHeight: 1.6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span className="pill pill-terracotta">#{i + 1} {sug.dimension}</span>
                        <strong>{sug.issue}</strong>
                      </div>
                      <div style={{ color: 'var(--ink-secondary)' }}>
                        <strong>SAI2 修改建议：</strong>{sug.actionableFix}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* OC Character Checklist */}
              {activeReview.summary.characterCheck.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                    🔍 甲方人设细节查漏清单
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeReview.summary.characterCheck.map((item, i) => (
                      <div
                        key={i}
                        className="paper-card-soft"
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          fontSize: 12.5,
                          borderColor:
                            item.status === 'missing_or_wrong' ? 'var(--accent-rose)' : undefined
                        }}
                      >
                        {item.status === 'matched' ? (
                          <CheckCircle2 size={15} color="var(--accent-sage)" style={{ flexShrink: 0, marginTop: 2 }} />
                        ) : item.status === 'missing_or_wrong' ? (
                          <AlertTriangle size={15} color="var(--accent-rose)" style={{ flexShrink: 0, marginTop: 2 }} />
                        ) : (
                          <HelpCircle size={15} color="var(--accent-ochre)" style={{ flexShrink: 0, marginTop: 2 }} />
                        )}
                        <div>
                          <strong>{item.feature}</strong>
                          <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>{item.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeReview.summary.overallEncouragement && (
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', fontStyle: 'italic', borderTop: '1px dashed var(--border-subtle)', paddingTop: 10 }}>
                  💌 {activeReview.summary.overallEncouragement}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Review History Strip */}
      {history.length > 0 && (
        <div className="paper-card" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <History size={16} color="var(--ink-secondary)" />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 16 }}>
              历史体检记录（点击回看对比）
            </h3>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {history.slice(0, 8).map((rec) => (
              <div
                key={rec.id}
                className="paper-card-soft"
                style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}
                onClick={() => {
                  setImagePath(rec.imagePath)
                  setActiveReview(rec)
                }}
              >
                <div className="neutral-frame" style={{ width: 46, height: 46, flexShrink: 0 }}>
                  <img
                    src={window.mimiApi.toFileUrl(rec.imagePath)}
                    alt="review"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {rec.orderLabel || ART_STYLES.find((s) => s.id === rec.artStyle)?.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {new Date(rec.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={async (e) => {
                    e.stopPropagation()
                    await window.mimiApi.deleteArtReview(rec.id)
                    if (activeReview?.id === rec.id) setActiveReview(null)
                    await loadData()
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
