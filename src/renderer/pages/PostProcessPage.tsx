import React, { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  Eye,
  FileSearch,
  ImagePlus,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Type,
  Wand2
} from 'lucide-react'
import {
  applyPostProcessToRgba,
  applyProtectionMicroNoise,
  DEFAULT_POST_PROCESS,
  embedBlindWatermark,
  extractBlindWatermark,
  POST_PROCESS_PRESETS,
  type PostProcessParams
} from '@shared/image-effects'

interface PostProcessPageProps {
  onToast: (msg: string) => void
}

type CornerPos = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'

export const PostProcessPage: React.FC<PostProcessPageProps> = ({ onToast }) => {
  const [subTab, setSubTab] = useState<'filters' | 'delivery' | 'verify'>('filters')

  // Source image
  const [sourcePath, setSourcePath] = useState<string>('')
  const [artworkTitle, setArtworkTitle] = useState<string>('MIMI作品')
  const imgRef = useRef<HTMLImageElement | null>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const wmPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // Post-process parameters
  const [params, setParams] = useState<PostProcessParams>({ ...DEFAULT_POST_PROCESS })
  const [comparingOriginal, setComparingOriginal] = useState(false)
  const [sigText, setSigText] = useState('')
  const [sigCorner, setSigCorner] = useState<CornerPos>('bottom-right')
  const [sigSize, setSigSize] = useState(26)
  const [sigOpacity, setSigOpacity] = useState(0.8)
  const [sigColor, setSigColor] = useState('#FFFFFF')
  const [exporting, setExporting] = useState(false)

  // Delivery & Anti-Theft settings
  const [wmText, setWmText] = useState('@MIMI画室 · 禁二改 / 禁AI喂图 / 禁搬运')
  const [wmOpacity, setWmOpacity] = useState(0.24)
  const [wmAngle, setWmAngle] = useState(-28)
  const [wmFontSize, setWmFontSize] = useState(28)
  const [wmDensity, setWmDensity] = useState(240)
  const [enableBlindWm, setEnableBlindWm] = useState(true)
  const [blindSignature, setBlindSignature] = useState(() => `MIMI|${new Date().toISOString().slice(0, 10)}`)
  const [protectionNoise, setProtectionNoise] = useState(22)
  const [processImages, setProcessImages] = useState<string[]>([])

  // AI Promo Copy
  const [promoPlatform, setPromoPlatform] = useState<'xiaohongshu' | 'weibo' | 'mihuashi'>('xiaohongshu')
  const [promoIsCommission, setPromoIsCommission] = useState(true)
  const [promoNotes, setPromoNotes] = useState('SAI2 纯手绘完成')
  const [promoCopy, setPromoCopy] = useState('')
  const [generatingCopy, setGeneratingCopy] = useState(false)

  // Blind Watermark Verifier
  const [verifyResult, setVerifyResult] = useState<{ checked: boolean; found: string | null; fileName: string } | null>(null)

  // Load image into memory whenever sourcePath changes
  const [imgVersion, setImgVersion] = useState(0)
  useEffect(() => {
    if (!sourcePath) {
      imgRef.current = null
      return
    }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      imgRef.current = img
      setImgVersion((v) => v + 1)
    }
    img.src = window.mimiApi.toFileUrl(sourcePath)
  }, [sourcePath])

  const drawSignatureOverlay = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!sigText.trim()) return
    const scaleFactor = Math.max(0.5, Math.min(w, h) / 900)
    const fontPx = Math.round(sigSize * scaleFactor)
    const pad = Math.round(28 * scaleFactor)
    ctx.save()
    ctx.globalAlpha = sigOpacity
    ctx.font = `600 ${fontPx}px "Noto Serif SC", "Microsoft YaHei UI", serif`
    ctx.fillStyle = sigColor
    ctx.shadowColor = sigColor === '#FFFFFF' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.45)'
    ctx.shadowBlur = Math.max(2, fontPx * 0.16)

    const isRight = sigCorner.endsWith('right')
    const isBottom = sigCorner.startsWith('bottom')
    ctx.textAlign = isRight ? 'right' : 'left'
    ctx.textBaseline = isBottom ? 'bottom' : 'top'
    ctx.fillText(sigText.trim(), isRight ? w - pad : pad, isBottom ? h - pad : pad)
    ctx.restore()
  }

  const drawTiledWatermark = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!wmText.trim()) return
    const scaleFactor = Math.max(0.55, Math.min(w, h) / 1000)
    const fontPx = Math.round(wmFontSize * scaleFactor)
    const step = Math.max(120, Math.round(wmDensity * scaleFactor))

    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate((wmAngle * Math.PI) / 180)
    ctx.font = `600 ${fontPx}px "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const diag = Math.hypot(w, h)
    for (let y = -diag; y <= diag; y += step * 0.72) {
      for (let x = -diag; x <= diag; x += step * 1.45) {
        const offsetX = Math.round(y / (step * 0.72)) % 2 === 0 ? 0 : step * 0.72
        ctx.fillStyle = `rgba(255, 255, 255, ${wmOpacity})`
        ctx.fillText(wmText.trim(), x + offsetX, y)
        ctx.fillStyle = `rgba(0, 0, 0, ${wmOpacity * 0.52})`
        ctx.fillText(wmText.trim(), x + offsetX + 1.2, y + 1.2)
      }
    }
    ctx.restore()
  }

  // Render preview canvas for Sub-tab 1 (Filters)
  useEffect(() => {
    if (subTab !== 'filters') return
    const canvas = previewCanvasRef.current
    const img = imgRef.current
    if (!canvas || !img) return

    const maxPreview = 840
    const scale = Math.min(1, maxPreview / Math.max(img.naturalWidth, img.naturalHeight, 1))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    ctx.drawImage(img, 0, 0, w, h)
    if (!comparingOriginal) {
      const imgData = ctx.getImageData(0, 0, w, h)
      const next = applyPostProcessToRgba(imgData.data, w, h, params)
      ctx.putImageData(new ImageData(new Uint8ClampedArray(next), w, h), 0, 0)
      drawSignatureOverlay(ctx, w, h)
    }
  }, [subTab, imgVersion, params, comparingOriginal, sigText, sigCorner, sigSize, sigOpacity, sigColor])

  // Render watermark preview canvas for Sub-tab 2 (Delivery)
  useEffect(() => {
    if (subTab !== 'delivery') return
    const canvas = wmPreviewCanvasRef.current
    const img = imgRef.current
    if (!canvas || !img) return

    const maxPreview = 780
    const scale = Math.min(1, maxPreview / Math.max(img.naturalWidth, img.naturalHeight, 1))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    ctx.drawImage(img, 0, 0, w, h)
    const imgData = ctx.getImageData(0, 0, w, h)
    let rgba = applyPostProcessToRgba(imgData.data, w, h, params)
    if (protectionNoise > 0) {
      rgba = applyProtectionMicroNoise(rgba, w, h, protectionNoise)
    }
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0)
    drawSignatureOverlay(ctx, w, h)
    drawTiledWatermark(ctx, w, h)
  }, [subTab, imgVersion, params, sigText, sigCorner, sigSize, sigOpacity, sigColor, wmText, wmOpacity, wmAngle, wmFontSize, wmDensity, protectionNoise])

  const handleImportSource = async () => {
    const picked = await window.mimiApi.pickImageFiles('选择 SAI2 导出的成图 PNG / JPG')
    if (picked.length === 0) return
    const imported = await window.mimiApi.importImageForExport(picked[0])
    setSourcePath(imported.filePath)
    setArtworkTitle(imported.title)
    onToast(`已载入《${imported.title}》（无损预览，绝不覆盖原稿）`)
  }

  const renderFullResolutionProcessedCanvas = (): HTMLCanvasElement => {
    const img = imgRef.current
    if (!img) throw new Error('请先载入一张成图')
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0)
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const processed = applyPostProcessToRgba(imgData.data, canvas.width, canvas.height, params)
    ctx.putImageData(new ImageData(new Uint8ClampedArray(processed), canvas.width, canvas.height), 0, 0)
    drawSignatureOverlay(ctx, canvas.width, canvas.height)
    return canvas
  }

  const handleExportSinglePng = async () => {
    setExporting(true)
    try {
      const fullCanvas = renderFullResolutionProcessedCanvas()
      const dataUrl = fullCanvas.toDataURL('image/png')
      const savedPath = await window.mimiApi.saveSingleProcessedPng({
        title: artworkTitle,
        pngDataUrl: dataUrl
      })
      onToast(`已导出原分辨率无损后期 PNG：${savedPath}`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出失败')
    } finally {
      setExporting(false)
    }
  }

  const buildProcessGridDataUrl = async (): Promise<string | undefined> => {
    if (processImages.length < 2) return undefined
    const loaded: HTMLImageElement[] = []
    for (const p of processImages.slice(0, 4)) {
      const im = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image()
        el.crossOrigin = 'anonymous'
        el.onload = () => resolve(el)
        el.onerror = () => resolve(null)
        el.src = window.mimiApi.toFileUrl(p)
      })
      if (im) loaded.push(im)
    }
    if (loaded.length < 2) return undefined

    const cell = 640
    const pad = 24
    const cols = loaded.length <= 2 ? loaded.length : 2
    const rows = Math.ceil(loaded.length / cols)
    const canvas = document.createElement('canvas')
    canvas.width = cols * cell + (cols + 1) * pad
    canvas.height = rows * cell + (rows + 1) * pad + 54
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#F6F1E7'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    ctx.fillStyle = '#2D2824'
    ctx.font = '600 24px "Noto Serif SC", "Microsoft YaHei UI", serif'
    ctx.fillText(`${artworkTitle} · 绘画过程记录`, pad, 38)

    loaded.forEach((im, idx) => {
      const r = Math.floor(idx / cols)
      const c = idx % cols
      const x = pad + c * (cell + pad)
      const y = 54 + pad + r * (cell + pad)
      ctx.fillStyle = '#2E2E2E'
      ctx.fillRect(x, y, cell, cell)
      const scale = Math.min(cell / im.naturalWidth, cell / im.naturalHeight)
      const dw = im.naturalWidth * scale
      const dh = im.naturalHeight * scale
      ctx.drawImage(im, x + (cell - dw) / 2, y + (cell - dh) / 2, dw, dh)
    })

    drawTiledWatermark(ctx, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.92)
  }

  const handleExportFullDeliveryBundle = async () => {
    setExporting(true)
    try {
      // 1. Clean full-resolution PNG (with optional invisible blind watermark for traceability)
      const cleanCanvas = renderFullResolutionProcessedCanvas()
      if (enableBlindWm && blindSignature.trim()) {
        const ctx = cleanCanvas.getContext('2d', { willReadFrequently: true })!
        const d = ctx.getImageData(0, 0, cleanCanvas.width, cleanCanvas.height)
        const embedded = embedBlindWatermark(d.data, blindSignature.trim())
        ctx.putImageData(new ImageData(new Uint8ClampedArray(embedded), cleanCanvas.width, cleanCanvas.height), 0, 0)
      }
      const cleanPngDataUrl = cleanCanvas.toDataURL('image/png')

      // 2. Watermarked showcase JPG (capped at 1800px long edge for fast web display + optional protection micro-noise)
      const wmCanvas = document.createElement('canvas')
      const showcaseScale = Math.min(1, 1800 / Math.max(cleanCanvas.width, cleanCanvas.height, 1))
      wmCanvas.width = Math.max(1, Math.round(cleanCanvas.width * showcaseScale))
      wmCanvas.height = Math.max(1, Math.round(cleanCanvas.height * showcaseScale))
      const wmCtx = wmCanvas.getContext('2d', { willReadFrequently: true })!
      wmCtx.drawImage(cleanCanvas, 0, 0, wmCanvas.width, wmCanvas.height)
      if (protectionNoise > 0) {
        const wd = wmCtx.getImageData(0, 0, wmCanvas.width, wmCanvas.height)
        const noisy = applyProtectionMicroNoise(wd.data, wmCanvas.width, wmCanvas.height, protectionNoise)
        wmCtx.putImageData(new ImageData(new Uint8ClampedArray(noisy), wmCanvas.width, wmCanvas.height), 0, 0)
      }
      drawTiledWatermark(wmCtx, wmCanvas.width, wmCanvas.height)
      const watermarkedJpgDataUrl = wmCanvas.toDataURL('image/jpeg', 0.91)

      // 3. Xiaohongshu 3:4 Cover (1200x1600 with soft warm gallery mat so art is never awkwardly cropped)
      const xhsCanvas = document.createElement('canvas')
      xhsCanvas.width = 1200
      xhsCanvas.height = 1600
      const xhsCtx = xhsCanvas.getContext('2d')!
      xhsCtx.fillStyle = '#F6F1E7'
      xhsCtx.fillRect(0, 0, 1200, 1600)
      const margin = 56
      const availW = 1200 - margin * 2
      const availH = 1600 - margin * 2 - 40
      const xScale = Math.min(availW / wmCanvas.width, availH / wmCanvas.height)
      const dw = wmCanvas.width * xScale
      const dh = wmCanvas.height * xScale
      xhsCtx.shadowColor = 'rgba(45, 40, 36, 0.14)'
      xhsCtx.shadowBlur = 24
      xhsCtx.drawImage(wmCanvas, (1200 - dw) / 2, margin + (availH - dh) / 2, dw, dh)
      xhsCtx.shadowBlur = 0
      xhsCtx.fillStyle = '#685F56'
      xhsCtx.font = '500 22px "Noto Serif SC", "Microsoft YaHei UI", serif'
      xhsCtx.textAlign = 'center'
      xhsCtx.fillText(`${artworkTitle}  ·  SAI2 手绘`, 600, 1562)
      const xhsCoverJpgDataUrl = xhsCanvas.toDataURL('image/jpeg', 0.92)

      // 4. Optional process comparison grid
      const processGridJpgDataUrl = await buildProcessGridDataUrl()

      const res = await window.mimiApi.saveDeliveryBundle({
        title: artworkTitle,
        cleanPngDataUrl,
        watermarkedJpgDataUrl,
        xhsCoverJpgDataUrl,
        processGridJpgDataUrl,
        promoCopyText: promoCopy
      })
      onToast(`交稿与宣发大礼包已生成（共 ${res.files.length} 个文件），已打开文件夹`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '一键打包失败')
    } finally {
      setExporting(false)
    }
  }

  const handleGeneratePromoCopy = async () => {
    setGeneratingCopy(true)
    try {
      const text = await window.mimiApi.aiGeneratePromoCopy({
        title: artworkTitle,
        platform: promoPlatform,
        styleNotes: promoNotes,
        isCommission: promoIsCommission
      })
      setPromoCopy(text)
      onToast('宣发文案已生成，可编辑并随交付包一并保存')
    } catch (err) {
      onToast(err instanceof Error ? err.message : '文案生成失败，请检查设置中的文本 API')
    } finally {
      setGeneratingCopy(false)
    }
  }

  const handleVerifyBlindWatermark = async () => {
    const picked = await window.mimiApi.pickImageFiles('选择待检测的 PNG 图片（检测隐形盲水印）')
    if (picked.length === 0) return
    const imported = await window.mimiApi.importImageForExport(picked[0])
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const found = extractBlindWatermark(data)
      setVerifyResult({
        checked: true,
        found,
        fileName: imported.title
      })
    }
    img.src = window.mimiApi.toFileUrl(imported.filePath)
  }

  const renderSlider = (
    label: string,
    key: keyof PostProcessParams,
    min: number,
    max: number,
    step = 1
  ) => (
    <div style={{ marginBottom: 9 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
        <span style={{ color: 'var(--ink-secondary)' }}>{label}</span>
        <span className="mono" style={{ color: 'var(--ink-primary)' }}>{params[key]}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={params[key]}
        onChange={(e) => setParams((p) => ({ ...p, [key]: Number(e.target.value) }))}
        style={{ width: '100%', accentColor: 'var(--accent-terracotta)' }}
      />
    </div>
  )

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">SAI2 后期补短板与防盗交稿</h2>
          <p className="page-subtitle">
            全本地秒出无损氛围滤镜与签名角标，一键同时打包高清无水印交付图、平铺/盲水印展示图、小红书封面与宣发文案。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" onClick={() => void handleImportSource()}>
            <ImagePlus size={15} />
            {sourcePath ? '更换成图' : '载入 SAI2 导出成图'}
          </button>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="paper-card" style={{ padding: '10px 14px', marginBottom: 18, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={`btn btn-sm ${subTab === 'filters' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSubTab('filters')}
          >
            <Wand2 size={14} />
            ① 后期氛围滤镜与签名
          </button>
          <button
            className={`btn btn-sm ${subTab === 'delivery' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSubTab('delivery')}
          >
            <PackageCheck size={14} />
            ② 防盗水印与交稿宣发打包
          </button>
          <button
            className={`btn btn-sm ${subTab === 'verify' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSubTab('verify')}
          >
            <FileSearch size={14} />
            ③ 盲水印离线验真器
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>作品名：</span>
          <input
            className="input"
            style={{ width: 180, padding: '5px 9px', fontSize: 12.5 }}
            value={artworkTitle}
            onChange={(e) => setArtworkTitle(e.target.value)}
            placeholder="作品或约稿名称"
          />
        </div>
      </div>

      {/* SUB-TAB 1: POST-PROCESS FILTERS & SIGNATURE */}
      {subTab === 'filters' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) 340px', gap: 18 }}>
          <div className="paper-card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {POST_PROCESS_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className="tag-chip"
                    onClick={() => setParams({ ...p.params })}
                    title={p.hint}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {sourcePath && (
                <button
                  className={`btn btn-sm ${comparingOriginal ? 'btn-primary' : ''}`}
                  onPointerDown={() => setComparingOriginal(true)}
                  onPointerUp={() => setComparingOriginal(false)}
                  onPointerLeave={() => setComparingOriginal(false)}
                >
                  <Eye size={13} />
                  按住看原图
                </button>
              )}
            </div>

            <div
              className="neutral-frame"
              style={{
                minHeight: 480,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 12,
                background: '#2E2E2E'
              }}
            >
              {sourcePath ? (
                <canvas
                  ref={previewCanvasRef}
                  style={{ maxWidth: '100%', maxHeight: 540, objectFit: 'contain', borderRadius: 4 }}
                />
              ) : (
                <div style={{ textAlign: 'center', color: '#bfbfbf' }}>
                  <Wand2 size={32} style={{ opacity: 0.6, marginBottom: 8 }} />
                  <div>点击右上角「载入 SAI2 导出成图」开始实时无损调色与后期</div>
                </div>
              )}
            </div>
          </div>

          <div className="paper-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontWeight: 700, fontFamily: 'var(--font-serif)', fontSize: 16 }}>
              氛围滤镜滑块
            </div>
            <div>
              {renderSlider('RGB 色差 / 色散 (px)', 'chromaticAberration', 0, 8, 0.5)}
              {renderSlider('胶片细颗粒噪点', 'grain', 0, 100)}
              {renderSlider('高光柔焦辉光 (Bloom)', 'bloom', 0, 100)}
              {renderSlider('柔和暗角', 'vignette', 0, 100)}
              {renderSlider('色温冷暖', 'warmth', -50, 50)}
              {renderSlider('曝光亮度', 'brightness', -50, 50)}
              {renderSlider('明暗对比', 'contrast', -50, 50)}
              {renderSlider('整体饱和度', 'saturation', -50, 50)}
            </div>

            <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Type size={14} color="var(--accent-terracotta)" />
                角标署名 / 日期文字（补齐 SAI2 文字短板）
              </div>
              <input
                className="input"
                style={{ marginBottom: 8, fontSize: 12.5 }}
                value={sigText}
                onChange={(e) => setSigText(e.target.value)}
                placeholder="例如：@MIMI · 2026（留空不显示）"
              />
              <div className="grid-2" style={{ gap: 8 }}>
                <select
                  className="select"
                  style={{ fontSize: 12, padding: '6px 8px' }}
                  value={sigCorner}
                  onChange={(e) => setSigCorner(e.target.value as CornerPos)}
                >
                  <option value="bottom-right">右下角</option>
                  <option value="bottom-left">左下角</option>
                  <option value="top-right">右上角</option>
                  <option value="top-left">左上角</option>
                </select>
                <select
                  className="select"
                  style={{ fontSize: 12, padding: '6px 8px' }}
                  value={sigColor}
                  onChange={(e) => setSigColor(e.target.value)}
                >
                  <option value="#FFFFFF">纯白字</option>
                  <option value="#24201C">炭黑字</option>
                  <option value="#F2D7A4">暖金字</option>
                </select>
              </div>
              <div className="grid-2" style={{ gap: 8, marginTop: 8 }}>
                <input
                  type="range"
                  min={14}
                  max={64}
                  value={sigSize}
                  onChange={(e) => setSigSize(Number(e.target.value))}
                  title={`字号 ${sigSize}`}
                />
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={sigOpacity}
                  onChange={(e) => setSigOpacity(Number(e.target.value))}
                  title={`不透明度 ${Math.round(sigOpacity * 100)}%`}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
              <button
                className="btn"
                disabled={!sourcePath || exporting}
                onClick={() => void handleExportSinglePng()}
              >
                <Download size={14} />
                {exporting ? '正在原分辨率渲染…' : '仅导出无损后期 PNG'}
              </button>
              <button
                className="btn btn-primary"
                disabled={!sourcePath}
                onClick={() => setSubTab('delivery')}
              >
                <PackageCheck size={14} />
                下一步：防盗水印与交稿打包 →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ANTI-THEFT WATERMARK & DELIVERY BUNDLE */}
      {subTab === 'delivery' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) 410px', gap: 18 }}>
          <div className="paper-card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, fontFamily: 'var(--font-serif)', fontSize: 16, marginBottom: 10 }}>
              带防盗水印展示图预览（同步继承刚才的后期调色）
            </div>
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
              {sourcePath ? (
                <canvas
                  ref={wmPreviewCanvasRef}
                  style={{ maxWidth: '100%', maxHeight: 540, objectFit: 'contain', borderRadius: 4 }}
                />
              ) : (
                <div style={{ color: '#bfbfbf', textAlign: 'center' }}>
                  请先点击右上角「载入 SAI2 导出成图」
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="paper-card" style={{ padding: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                <ShieldCheck size={16} color="var(--accent-sage)" />
                防盗保护设置
              </div>

              <div style={{ marginBottom: 8 }}>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>平铺显性水印文字</label>
                <input
                  className="input"
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                />
              </div>

              <div className="grid-2" style={{ gap: 8, marginBottom: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    水印透明度 {Math.round(wmOpacity * 100)}%
                  </label>
                  <input
                    type="range"
                    min={0.08}
                    max={0.6}
                    step={0.02}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    倾斜角度 {wmAngle}°
                  </label>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={wmAngle}
                    onChange={(e) => setWmAngle(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>字号 {wmFontSize}px</label>
                  <input
                    type="range"
                    min={16}
                    max={52}
                    value={wmFontSize}
                    onChange={(e) => setWmFontSize(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>间距密度 {wmDensity}</label>
                  <input
                    type="range"
                    min={140}
                    max={380}
                    value={wmDensity}
                    onChange={(e) => setWmDensity(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div className="paper-card-soft" style={{ marginBottom: 10, fontSize: 12.5 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={enableBlindWm}
                    onChange={(e) => setEnableBlindWm(e.target.checked)}
                  />
                  在高清原图中嵌入隐形盲水印（肉眼无感，可离线验真溯源）
                </label>
                {enableBlindWm && (
                  <input
                    className="input mono"
                    style={{ fontSize: 12, padding: '6px 8px' }}
                    value={blindSignature}
                    onChange={(e) => setBlindSignature(e.target.value)}
                    placeholder="隐藏溯源签名，例如 MIMI|2026-12-15|客户名"
                  />
                )}
              </div>

              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span>展示图轻量防采集微噪点（纯本地轻量干扰层）</span>
                  <span className="mono">{protectionNoise}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={protectionNoise}
                  onChange={(e) => setProtectionNoise(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px dashed var(--border-subtle)' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  过程对比拼图（已选 {processImages.length} 张，选 ≥2 张自动拼图）
                </span>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.mimiApi.pickImageFiles('按顺序选择 2~4 张草稿/线稿/成图')
                    if (picked.length === 0) return
                    const importedPaths: string[] = []
                    for (const p of picked.slice(0, 4)) {
                      const res = await window.mimiApi.importImageForExport(p)
                      importedPaths.push(res.filePath)
                    }
                    setProcessImages(importedPaths)
                    onToast(`已加入 ${importedPaths.length} 张过程图，打包时将自动拼成进度对比图`)
                  }}
                >
                  选择过程图
                </button>
              </div>
            </div>

            {/* AI Promo Copy Box */}
            <div className="paper-card" style={{ padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 13.5 }}>AI 宣发文案（随包生成 txt）</strong>
                <select
                  className="select"
                  style={{ width: 130, padding: '4px 8px', fontSize: 12 }}
                  value={promoPlatform}
                  onChange={(e) => setPromoPlatform(e.target.value as 'xiaohongshu' | 'weibo' | 'mihuashi')}
                >
                  <option value="xiaohongshu">小红书</option>
                  <option value="weibo">微博</option>
                  <option value="mihuashi">米画师例图</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, fontSize: 12 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                  <input
                    type="checkbox"
                    checked={promoIsCommission}
                    onChange={(e) => setPromoIsCommission(e.target.checked)}
                  />
                  私稿带禁拿声明
                </label>
                <input
                  className="input"
                  style={{ padding: '5px 8px', fontSize: 12 }}
                  value={promoNotes}
                  onChange={(e) => setPromoNotes(e.target.value)}
                  placeholder="补充说明（例如：画了 8 小时的 OC 半身）"
                />
              </div>
              <button
                className="btn btn-indigo btn-sm"
                style={{ width: '100%', marginBottom: 8 }}
                disabled={generatingCopy}
                onClick={() => void handleGeneratePromoCopy()}
              >
                <Sparkles size={13} />
                {generatingCopy ? '生成文案中…' : 'AI 生成 2 版宣发文案与 Tag'}
              </button>
              <textarea
                className="textarea"
                style={{ minHeight: 84, fontSize: 12 }}
                value={promoCopy}
                onChange={(e) => setPromoCopy(e.target.value)}
                placeholder="生成的宣发文案会显示在这里，也可以手改后一起打包保存"
              />
            </div>

            <button
              className="btn btn-sage"
              style={{ width: '100%', padding: '12px 18px', fontSize: 14 }}
              disabled={!sourcePath || exporting}
              onClick={() => void handleExportFullDeliveryBundle()}
            >
              <PackageCheck size={16} />
              {exporting
                ? '正在打包原图 + 水印展示图 + 小红书 3:4 封面…'
                : '一键生成完整交稿与宣发大礼包'}
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: OFFLINE BLIND WATERMARK VERIFIER */}
      {subTab === 'verify' && (
        <div className="paper-card" style={{ maxWidth: 680 }}>
          <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-serif)', fontSize: 18 }}>
            隐形盲水印离线验真器
          </h3>
          <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
            如果发现疑似盗图或未授权搬运，只需选入原图 PNG，即可完全离线解码提取你嵌入的隐藏画师署名与时间戳。
          </p>
          <button className="btn btn-primary" onClick={() => void handleVerifyBlindWatermark()}>
            <FileSearch size={15} />
            选择 PNG 图片检测隐形盲水印
          </button>

          {verifyResult && (
            <div
              className="paper-card-soft"
              style={{
                marginTop: 16,
                borderColor: verifyResult.found ? 'var(--accent-sage)' : 'var(--border-strong)'
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={16} color={verifyResult.found ? 'var(--accent-sage)' : 'var(--ink-muted)'} />
                检测文件：{verifyResult.fileName}
              </div>
              {verifyResult.found ? (
                <div style={{ marginTop: 8 }}>
                  <span className="pill pill-sage">成功提取隐藏盲水印</span>
                  <div className="mono" style={{ marginTop: 8, fontSize: 15, fontWeight: 700, color: 'var(--accent-sage)' }}>
                    {verifyResult.found}
                  </div>
                </div>
              ) : (
                <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
                  未在该图片中检测到 MIMI 画室盲水印（提示：经过微信/微博重度有损压缩转存为 JPG 的图片可能会破坏 LSB 像素位，建议用原图或未二次压缩文件校验）。
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
