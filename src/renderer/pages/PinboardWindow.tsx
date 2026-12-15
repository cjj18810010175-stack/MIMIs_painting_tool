import React, { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Check,
  ClipboardPaste,
  Contrast,
  FlipHorizontal2,
  LayoutGrid,
  Pin,
  PinOff,
  Pipette,
  Trash2,
  X
} from 'lucide-react'
import type { PinboardBgMode, PinboardItem, PinboardWindowState } from '@shared/types'
import { isLightColor, rgbToHex, rgbToHsl } from '@shared/color-utils'

interface PickedColorInfo {
  hex: string
  rgb: string
  hsl: string
}

export const PinboardWindow: React.FC = () => {
  const [items, setItems] = useState<PinboardItem[]>([])
  const [winState, setWinState] = useState<PinboardWindowState>({
    isOpen: true,
    alwaysOnTop: true,
    opacity: 0.96,
    bgMode: 'dark-neutral'
  })
  const [globalFlip, setGlobalFlip] = useState(false)
  const [globalGray, setGlobalGray] = useState(false)
  const [eyedropperOn, setEyedropperOn] = useState(false)
  const [pickedColor, setPickedColor] = useState<PickedColorInfo | null>(null)
  const [recentSwatches, setRecentSwatches] = useState<string[]>([])
  const [statusHint, setStatusHint] = useState<string>('拖入图片或按 Ctrl+V 贴图 · 滚轮缩放')

  const stageRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{
    mode: 'move' | 'resize'
    itemId: string
    startX: number
    startY: number
    origX: number
    origY: number
    origW: number
    origH: number
  } | null>(null)

  useEffect(() => {
    void Promise.all([
      window.mimiApi.listPinboardItems(),
      window.mimiApi.getPinboardState()
    ]).then(([list, state]) => {
      setItems(list)
      setWinState(state)
    })

    const unsub = window.mimiApi.onPinboardUpdated((nextItems) => {
      setItems(nextItems)
    })

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        void handlePasteClipboard()
      } else if (e.key === 'Escape' && eyedropperOn) {
        setEyedropperOn(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      unsub()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [eyedropperOn])

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current
      if (!ds) return
      const dx = e.clientX - ds.startX
      const dy = e.clientY - ds.startY

      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== ds.itemId) return item
          if (ds.mode === 'move') {
            return {
              ...item,
              x: Math.max(0, Math.round(ds.origX + dx)),
              y: Math.max(0, Math.round(ds.origY + dy))
            }
          }
          // Preserve aspect ratio during corner resize
          const ratio = ds.origW > 0 && ds.origH > 0 ? ds.origH / ds.origW : 1
          const nextW = Math.max(96, Math.round(ds.origW + dx))
          const nextH = Math.max(72, Math.round(nextW * ratio))
          return {
            ...item,
            width: nextW,
            height: nextH
          }
        })
      )
    }

    const onPointerUp = () => {
      const ds = dragStateRef.current
      if (!ds) return
      dragStateRef.current = null
      setItems((curr) => {
        const target = curr.find((i) => i.id === ds.itemId)
        if (target) {
          void window.mimiApi.updatePinboardItem(target.id, {
            x: target.x,
            y: target.y,
            width: target.width,
            height: target.height,
            zIndex: target.zIndex
          })
        }
        return curr
      })
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [])

  const flashHint = (msg: string) => {
    setStatusHint(msg)
  }

  const handleTogglePin = async () => {
    const next = await window.mimiApi.setPinboardWindow({ alwaysOnTop: !winState.alwaysOnTop })
    setWinState(next)
    flashHint(next.alwaysOnTop ? '已开启窗口置顶（可压在 SAI2 上方）' : '已取消窗口置顶')
  }

  const handleOpacityChange = async (opacity: number) => {
    setWinState((prev) => ({ ...prev, opacity }))
    await window.mimiApi.setPinboardWindow({ opacity })
  }

  const handleCycleBg = async () => {
    const order: PinboardBgMode[] = ['dark-neutral', 'mid-neutral', 'light-neutral']
    const nextBg = order[(order.indexOf(winState.bgMode) + 1) % order.length]
    const next = await window.mimiApi.setPinboardWindow({ bgMode: nextBg })
    setWinState(next)
    flashHint(
      nextBg === 'dark-neutral'
        ? '中性深灰底 (#2B2B2B)'
        : nextBg === 'mid-neutral'
          ? '中性中灰底 (#555555)'
          : '中性浅灰底 (#D8D8D8)'
    )
  }

  const handlePasteClipboard = async () => {
    try {
      await window.mimiApi.addPinboardFromClipboard()
      flashHint('已粘贴剪贴板图片到参考浮窗')
    } catch (err) {
      flashHint(err instanceof Error ? err.message : '剪贴板里没有图片')
    }
  }

  const handleCaptureScreen = async () => {
    const res = await window.mimiApi.captureScreenToPinboard()
    flashHint(res.message || (res.ok ? '已抓取画布快照' : '抓屏失败'))
  }

  const handleAutoArrange = async () => {
    const width = stageRef.current?.clientWidth ?? 440
    await window.mimiApi.autoArrangePinboard(width)
    flashHint('已按瀑布流整齐排布参考图')
  }

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault()
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.mimiApi.getPathForFile(f))
      .filter((p) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(p))
    if (paths.length === 0) return
    await window.mimiApi.addPinboardFromFiles(paths)
    flashHint(`已拖入 ${paths.length} 张参考图`)
  }

  const bringToFront = (item: PinboardItem): number => {
    const maxZ = items.reduce((m, i) => Math.max(m, i.zIndex), 0)
    return item.zIndex >= maxZ ? item.zIndex : maxZ + 1
  }

  const handleImageWheel = (item: PinboardItem, e: React.WheelEvent) => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.08 : 0.92
    const nextW = Math.max(96, Math.min(1400, Math.round(item.width * factor)))
    const ratio = item.width > 0 ? item.height / item.width : 1
    const nextH = Math.max(72, Math.round(nextW * ratio))
    setItems((prev) =>
      prev.map((curr) => (curr.id === item.id ? { ...curr, width: nextW, height: nextH } : curr))
    )
    void window.mimiApi.updatePinboardItem(item.id, { width: nextW, height: nextH })
  }

  const samplePixelFromImage = async (
    imgEl: HTMLImageElement,
    item: PinboardItem,
    e: React.MouseEvent<HTMLImageElement>
  ) => {
    const rect = imgEl.getBoundingClientRect()
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    const effectiveFlipX = item.flipX !== globalFlip
    const sampleX = Math.min(
      imgEl.naturalWidth - 1,
      Math.max(0, Math.floor((effectiveFlipX ? 1 - relX : relX) * imgEl.naturalWidth))
    )
    const sampleY = Math.min(
      imgEl.naturalHeight - 1,
      Math.max(0, Math.floor(relY * imgEl.naturalHeight))
    )

    const canvas = document.createElement('canvas')
    canvas.width = imgEl.naturalWidth
    canvas.height = imgEl.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(imgEl, 0, 0)
    const data = ctx.getImageData(sampleX, sampleY, 1, 1).data
    const r = data[0]
    const g = data[1]
    const b = data[2]
    const hex = rgbToHex({ r, g, b })
    const hsl = rgbToHsl({ r, g, b })
    setPickedColor({
      hex,
      rgb: `RGB(${r}, ${g}, ${b})`,
      hsl: `HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`
    })
    setRecentSwatches((prev) => [hex, ...prev.filter((c) => c !== hex)].slice(0, 8))
    try {
      await navigator.clipboard.writeText(hex)
      flashHint(`已吸取并复制 ${hex}，可直接粘贴进 SAI2`)
    } catch {
      flashHint(`已吸取 ${hex}`)
    }
  }

  return (
    <div
      className={`pinboard-root bg-${winState.bgMode}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => void handleDropFiles(e)}
    >
      {/* Top Compact Frameless Control Bar */}
      <div className="pinboard-topbar">
        <span style={{ fontWeight: 600, fontSize: 12, letterSpacing: '0.03em', marginRight: 4 }}>
          MIMI 浮窗
        </span>

        <button
          className={`pin-tool-btn no-drag ${winState.alwaysOnTop ? 'active' : ''}`}
          onClick={() => void handleTogglePin()}
          title="切换窗口置顶"
        >
          {winState.alwaysOnTop ? <Pin size={13} /> : <PinOff size={13} />}
        </button>

        <button
          className={`pin-tool-btn no-drag ${eyedropperOn ? 'active' : ''}`}
          onClick={() => {
            const next = !eyedropperOn
            setEyedropperOn(next)
            flashHint(next ? '吸色滴管已开启：点击图上任意位置即可取色并复制 HEX' : '已退出吸色模式')
          }}
          title="吸色滴管（点击图片任意像素复制 HEX 到剪贴板）"
        >
          <Pipette size={13} />
          吸色
        </button>

        <button
          className={`pin-tool-btn no-drag ${globalFlip ? 'active' : ''}`}
          onClick={() => setGlobalFlip((f) => !f)}
          title="全部水平镜像翻转"
        >
          <FlipHorizontal2 size={13} />
        </button>

        <button
          className={`pin-tool-btn no-drag ${globalGray ? 'active' : ''}`}
          onClick={() => setGlobalGray((g) => !g)}
          title="全部黑白明度检查"
        >
          <Contrast size={13} />
        </button>

        <button
          className="pin-tool-btn no-drag"
          onClick={() => void handlePasteClipboard()}
          title="粘贴剪贴板图片 (Ctrl+V)"
        >
          <ClipboardPaste size={13} />
        </button>

        <button
          className="pin-tool-btn no-drag"
          onClick={() => void handleCaptureScreen()}
          title="一键抓取 SAI2 窗口或主屏画面"
        >
          <Camera size={13} />
        </button>

        <button
          className="pin-tool-btn no-drag"
          onClick={() => void handleAutoArrange()}
          title="一键整齐排版"
        >
          <LayoutGrid size={13} />
        </button>

        <button
          className="pin-tool-btn no-drag"
          onClick={() => void handleCycleBg()}
          title="切换中性灰底色（深灰 / 中灰 / 浅灰，绝不偏色）"
        >
          灰底
        </button>

        <input
          className="no-drag"
          type="range"
          min={0.35}
          max={1}
          step={0.05}
          value={winState.opacity}
          onChange={(e) => void handleOpacityChange(Number(e.target.value))}
          title={`窗口透明度 ${Math.round(winState.opacity * 100)}%`}
          style={{ width: 58, marginLeft: 'auto', accentColor: '#b86b52' }}
        />

        {items.length > 0 && (
          <button
            className="pin-tool-btn no-drag"
            onClick={() => void window.mimiApi.clearPinboard()}
            title="清空浮窗贴图"
          >
            <Trash2 size={12} />
          </button>
        )}

        <button
          className="pin-tool-btn no-drag"
          onClick={() => void window.mimiApi.closePinboard()}
          title="关闭浮窗"
        >
          <X size={13} />
        </button>
      </div>

      {/* Neutral Gray Reference Canvas */}
      <div
        ref={stageRef}
        className={`pinboard-stage ${eyedropperOn ? 'eyedropper-active' : ''}`}
      >
        {items.length === 0 ? (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              textAlign: 'center',
              opacity: 0.72,
              fontSize: 13
            }}
          >
            <p style={{ margin: '0 0 8px', fontWeight: 600 }}>中性灰无干扰参考画板</p>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6 }}>
              把参考图直接拖进来、按 <span className="mono">Ctrl+V</span> 粘贴截图，
              <br />
              或在主工作台点击「贴到浮窗」即可同时挂多张图对照手绘。
            </p>
          </div>
        ) : (
          items.map((item) => {
            const effectiveFlip = item.flipX !== globalFlip
            const effectiveGray = item.grayscale || globalGray
            return (
              <div
                key={item.id}
                className="pin-card"
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.width,
                  height: item.height,
                  zIndex: item.zIndex
                }}
                onWheel={(e) => handleImageWheel(item, e)}
                onPointerDown={(e) => {
                  if (eyedropperOn) return
                  const target = e.target as HTMLElement
                  if (target.closest('button') || target.dataset.role === 'resize') return
                  const nextZ = bringToFront(item)
                  setItems((prev) =>
                    prev.map((i) => (i.id === item.id ? { ...i, zIndex: nextZ } : i))
                  )
                  dragStateRef.current = {
                    mode: 'move',
                    itemId: item.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: item.x,
                    origY: item.y,
                    origW: item.width,
                    origH: item.height
                  }
                }}
              >
                {/* Permanent AI Isolation Badge when image came from AI Inspiration */}
                {item.isAiIsolated && (
                  <span
                    className="pill-ai-isolated"
                    style={{ position: 'absolute', top: 6, left: 6, zIndex: 5, pointerEvents: 'none' }}
                  >
                    AI 灵感参考
                  </span>
                )}

                {!eyedropperOn && (
                  <div className="pin-card-controls">
                    <button
                      className="pin-mini-btn"
                      title="单图水平翻转"
                      onClick={() =>
                        void window.mimiApi.updatePinboardItem(item.id, { flipX: !item.flipX })
                      }
                    >
                      <FlipHorizontal2 size={12} />
                    </button>
                    <button
                      className="pin-mini-btn"
                      title="单图黑白明度"
                      onClick={() =>
                        void window.mimiApi.updatePinboardItem(item.id, {
                          grayscale: !item.grayscale
                        })
                      }
                    >
                      <Contrast size={12} />
                    </button>
                    <button
                      className="pin-mini-btn"
                      title="移除此贴图"
                      onClick={() => void window.mimiApi.deletePinboardItem(item.id)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}

                <img
                  src={window.mimiApi.toFileUrl(item.filePath)}
                  alt={item.label}
                  draggable={false}
                  crossOrigin="anonymous"
                  onClick={(e) => {
                    if (eyedropperOn) {
                      void samplePixelFromImage(e.currentTarget, item, e)
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    transform: effectiveFlip ? 'scaleX(-1)' : undefined,
                    filter: effectiveGray ? 'grayscale(100%)' : undefined,
                    pointerEvents: 'auto'
                  }}
                />

                {!eyedropperOn && (
                  <div
                    className="pin-resize-handle"
                    data-role="resize"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      dragStateRef.current = {
                        mode: 'resize',
                        itemId: item.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: item.x,
                        origY: item.y,
                        origW: item.width,
                        origH: item.height
                      }
                    }}
                  />
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Bottom Color Swatch & Status Strip */}
      <div className="pinboard-bottombar">
        {pickedColor ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                background: pickedColor.hex,
                border: '1px solid rgba(255,255,255,0.4)',
                flexShrink: 0
              }}
            />
            <span className="mono" style={{ fontWeight: 700, color: '#fff' }}>
              {pickedColor.hex}
            </span>
            <span className="mono" style={{ opacity: 0.72, fontSize: 10.5 }}>
              {pickedColor.hsl}
            </span>
            <span style={{ color: '#84a18d', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <Check size={12} /> 已复制
            </span>
          </div>
        ) : (
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              opacity: 0.82
            }}
          >
            {statusHint}
          </span>
        )}

        {recentSwatches.length > 0 && (
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            {recentSwatches.map((hex) => (
              <button
                key={hex}
                onClick={async () => {
                  await navigator.clipboard.writeText(hex)
                  flashHint(`已复制 ${hex}`)
                }}
                title={`点击复制 ${hex}`}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  background: hex,
                  border: `1px solid ${isLightColor(hex) ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.35)'}`,
                  cursor: 'pointer'
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
