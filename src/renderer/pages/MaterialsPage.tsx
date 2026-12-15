import React, { useEffect, useMemo, useState } from 'react'
import {
  ClipboardPaste,
  ImagePlus,
  PictureInPicture2,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X
} from 'lucide-react'
import type { MaterialItem } from '@shared/types'
import { ColorPaletteBar } from '../components/ColorPaletteBar'

interface MaterialsPageProps {
  onToast: (msg: string) => void
}

export const MaterialsPage: React.FC<MaterialsPageProps> = ({ onToast }) => {
  const [items, setItems] = useState<MaterialItem[]>([])
  const [search, setSearch] = useState('')
  const [selectedTag, setSelectedTag] = useState<string>('')
  const [dragActive, setDragActive] = useState(false)
  const [taggingId, setTaggingId] = useState<string | null>(null)
  const [editingTagsId, setEditingTagsId] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState('')

  const load = async (q = search, tag = selectedTag) => {
    const list = await window.mimiApi.listMaterials({ search: q, tag })
    setItems(list)
  }

  useEffect(() => {
    void load()
  }, [search, selectedTag])

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of items) {
      for (const t of item.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  }, [items])

  const handleImportFiles = async () => {
    const picked = await window.mimiApi.pickImageFiles('导入本地参考素材')
    if (picked.length === 0) return
    const imported = await window.mimiApi.importMaterialFiles(picked)
    onToast(`已导入 ${imported.length} 张参考素材并提取色卡`)
    await load()
  }

  const handlePasteClipboard = async () => {
    try {
      await window.mimiApi.importMaterialFromClipboard()
      onToast('已从剪贴板收藏参考图并提取色卡')
      await load()
    } catch (err) {
      onToast(err instanceof Error ? err.message : '剪贴板导入失败')
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    const files = Array.from(e.dataTransfer.files)
    const paths = files
      .map((f) => window.mimiApi.getPathForFile(f))
      .filter((p) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(p))
    if (paths.length === 0) {
      onToast('请拖入 PNG / JPG / WEBP 图片文件')
      return
    }
    const imported = await window.mimiApi.importMaterialFiles(paths)
    onToast(`已拖入收藏 ${imported.length} 张素材`)
    await load()
  }

  const handleAutoTag = async (item: MaterialItem) => {
    setTaggingId(item.id)
    try {
      const updated = await window.mimiApi.autoTagMaterial(item.id)
      onToast(`AI 已为《${item.title}》打上 ${updated.tags.length} 个标签`)
      await load()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI 打标失败，请检查设置中的视觉 API')
    } finally {
      setTaggingId(null)
    }
  }

  const handleAddManualTag = async (item: MaterialItem) => {
    const clean = tagDraft.trim().replace(/^#/, '')
    if (!clean) return
    const merged = Array.from(new Set([...item.tags, clean]))
    await window.mimiApi.updateMaterial(item.id, { tags: merged })
    setTagDraft('')
    setEditingTagsId(null)
    await load()
  }

  const handleRemoveTag = async (item: MaterialItem, tagToRemove: string) => {
    const next = item.tags.filter((t) => t !== tagToRemove)
    await window.mimiApi.updateMaterial(item.id, { tags: next })
    await load()
  }

  const handleSendToPinboard = async (item: MaterialItem) => {
    await window.mimiApi.addToPinboard({
      sourceKind: 'material',
      sourceId: item.id,
      openWindow: true
    })
    onToast(`已将《${item.title}》贴入置顶参考浮窗`)
  }

  const handleDelete = async (item: MaterialItem) => {
    await window.mimiApi.deleteMaterial(item.id)
    onToast(`已移除素材《${item.title}》`)
    await load()
  }

  return (
    <div
      className="page-container"
      onDragOver={(e) => {
        e.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => void handleDrop(e)}
    >
      <div className="page-header">
        <div>
          <h2 className="page-title">参考素材库</h2>
          <p className="page-subtitle">
            拖入花瓣/小红书参考图或人设图，自动提取配色卡，支持 AI 自动打中文标签并一键贴入置顶参考浮窗。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" onClick={() => void handlePasteClipboard()}>
            <ClipboardPaste size={15} />
            粘贴剪贴板图片
          </button>
          <button className="btn btn-primary" onClick={() => void handleImportFiles()}>
            <ImagePlus size={15} />
            导入参考图
          </button>
        </div>
      </div>

      {/* Search & Tags Bar */}
      <div className="paper-card" style={{ padding: 14, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="按名称、备注或中文标签搜索（例如：逆光、长发、半身、复古）…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {(search || selectedTag) && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearch('')
                setSelectedTag('')
              }}
            >
              清空筛选
            </button>
          )}
        </div>

        {allTags.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            <button
              className={`tag-chip ${selectedTag === '' ? 'selected' : ''}`}
              onClick={() => setSelectedTag('')}
            >
              全部
            </button>
            {allTags.map(([tag, count]) => (
              <button
                key={tag}
                className={`tag-chip ${selectedTag === tag ? 'selected' : ''}`}
                onClick={() => setSelectedTag((prev) => (prev === tag ? '' : tag))}
              >
                <Tag size={11} />
                {tag} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Dropzone Hint */}
      {dragActive && (
        <div
          style={{
            marginBottom: 16,
            padding: 22,
            borderRadius: 'var(--radius-lg)',
            border: '2px dashed var(--accent-terracotta)',
            background: 'var(--accent-terracotta-soft)',
            textAlign: 'center',
            fontWeight: 600,
            color: 'var(--accent-terracotta)'
          }}
        >
          松开鼠标，立即将参考图收入 MIMI 画室素材库
        </div>
      )}

      {/* Gallery */}
      {items.length === 0 ? (
        <div className="paper-card" style={{ textAlign: 'center', padding: '56px 24px' }}>
          <ImagePlus size={36} color="var(--ink-muted)" style={{ marginBottom: 10 }} />
          <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-serif)' }}>素材库还是空的</h3>
          <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            直接把参考图拖进这个窗口，或点击右上角“导入参考图 / 粘贴剪贴板图片”即可开始整理。
          </p>
          <button className="btn btn-primary" onClick={() => void handleImportFiles()}>
            <ImagePlus size={15} />
            导入第一批参考图
          </button>
        </div>
      ) : (
        <div className="grid-cards">
          {items.map((item) => (
            <div key={item.id} className="paper-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="neutral-frame" style={{ aspectRatio: '4 / 3' }}>
                <img
                  src={window.mimiApi.toFileUrl(item.thumbPath || item.filePath)}
                  alt={item.title}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  loading="lazy"
                />
              </div>

              <div>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 13.5,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                  title={item.title}
                >
                  {item.title}
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {item.width > 0 ? `${item.width} × ${item.height}` : '本地图片'}
                </div>
              </div>

              <ColorPaletteBar
                colors={item.palette}
                compact
                onCopied={(hex) => onToast(`已复制色值 ${hex}，可直接粘贴进 SAI2`)}
              />

              {/* Tags */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                {item.tags.map((tag) => (
                  <span key={tag} className="pill" style={{ padding: '2px 8px', fontSize: 11 }}>
                    {tag}
                    <button
                      onClick={() => void handleRemoveTag(item, tag)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        padding: 0,
                        display: 'inline-flex',
                        color: 'var(--ink-muted)'
                      }}
                      title="删除标签"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}

                {editingTagsId === item.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleAddManualTag(item)
                    }}
                    style={{ display: 'inline-flex', gap: 4 }}
                  >
                    <input
                      className="input"
                      style={{ width: 96, padding: '3px 7px', fontSize: 11.5 }}
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="输入标签"
                      autoFocus
                      onBlur={() => setEditingTagsId(null)}
                    />
                  </form>
                ) : (
                  <button
                    className="pill"
                    style={{ border: '1px dashed var(--border-strong)', background: 'transparent', cursor: 'pointer', fontSize: 11 }}
                    onClick={() => {
                      setEditingTagsId(item.id)
                      setTagDraft('')
                    }}
                  >
                    <Plus size={10} />
                    加标签
                  </button>
                )}
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, borderTop: '1px dashed var(--border-subtle)' }}>
                <button
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleSendToPinboard(item)}
                >
                  <PictureInPicture2 size={13} />
                  贴到浮窗
                </button>
                <button
                  className="btn btn-sm"
                  disabled={taggingId === item.id}
                  onClick={() => void handleAutoTag(item)}
                  title="调用视觉 AI 自动生成中文检索标签（图片自动缩放到 <=1536px）"
                >
                  <Sparkles size={13} />
                  {taggingId === item.id ? '识别中…' : 'AI 打标'}
                </button>
                <button
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => void handleDelete(item)}
                  title="删除素材"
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
