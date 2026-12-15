import React, { useEffect, useState } from 'react'
import {
  Camera,
  FolderOpen,
  FolderPlus,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  X
} from 'lucide-react'
import type { AppConfig, BackupArtwork, BackupSnapshot, BackupStatus } from '@shared/types'
import { formatBytes } from '@shared/color-utils'

interface BackupsPageProps {
  config: AppConfig
  backupStatus: BackupStatus | null
  onConfigUpdated: (next: AppConfig) => void
  onToast: (msg: string) => void
}

export const BackupsPage: React.FC<BackupsPageProps> = ({
  config,
  backupStatus,
  onConfigUpdated,
  onToast
}) => {
  const [artworks, setArtworks] = useState<BackupArtwork[]>([])
  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<BackupSnapshot[]>([])
  const [scanning, setScanning] = useState(false)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')

  const loadArtworks = async () => {
    const list = await window.mimiApi.listBackupArtworks()
    setArtworks(list)
    if (!selectedArtworkId && list.length > 0) {
      setSelectedArtworkId(list[0].id)
    } else if (selectedArtworkId && !list.some((a) => a.id === selectedArtworkId)) {
      setSelectedArtworkId(list[0]?.id ?? null)
    }
  }

  const loadSnapshots = async (artworkId: string | null) => {
    if (!artworkId) {
      setSnapshots([])
      return
    }
    const list = await window.mimiApi.listBackupSnapshots(artworkId)
    setSnapshots(list)
  }

  useEffect(() => {
    void loadArtworks()
  }, [backupStatus])

  useEffect(() => {
    void loadSnapshots(selectedArtworkId)
  }, [selectedArtworkId, backupStatus])

  const selectedArtwork = artworks.find((a) => a.id === selectedArtworkId) ?? null

  const handleAddWatchedFolder = async () => {
    const folder = await window.mimiApi.pickFolder('选择需要守护防崩备份的 SAI2 画稿文件夹')
    if (!folder) return
    if (config.backup.watchedFolders.includes(folder)) {
      onToast('这个文件夹已经在守护列表里啦')
      return
    }
    const updated = await window.mimiApi.updateConfig({
      backup: {
        enabled: true,
        watchedFolders: [...config.backup.watchedFolders, folder]
      }
    })
    onConfigUpdated(updated)
    setScanning(true)
    try {
      const res = await window.mimiApi.scanBackupsNow()
      onToast(`已添加守护目录并扫描：发现 ${res.scanned} 份画稿，新增 ${res.created} 份快照`)
      await loadArtworks()
    } finally {
      setScanning(false)
    }
  }

  const handleRemoveWatchedFolder = async (folder: string) => {
    const updated = await window.mimiApi.updateConfig({
      backup: {
        watchedFolders: config.backup.watchedFolders.filter((f) => f !== folder)
      }
    })
    onConfigUpdated(updated)
    onToast('已停止监听该文件夹（已有历史快照仍会保留）')
  }

  const handleScanNow = async () => {
    setScanning(true)
    try {
      const res = await window.mimiApi.scanBackupsNow()
      onToast(`扫描完成：检查 ${res.scanned} 份画稿，新增 ${res.created} 份防崩快照`)
      await loadArtworks()
      await loadSnapshots(selectedArtworkId)
    } finally {
      setScanning(false)
    }
  }

  const handleManualSnapshot = async (artwork: BackupArtwork) => {
    const snap = await window.mimiApi.triggerManualBackup(
      artwork.sourcePath,
      '手动里程碑快照',
      true
    )
    if (snap) {
      onToast(`已为《${artwork.displayName}》手动拍下星标里程碑快照`)
      await loadArtworks()
      await loadSnapshots(artwork.id)
    } else {
      onToast('源文件当前不可访问，请确认文件是否被移动')
    }
  }

  const handleToggleStar = async (snap: BackupSnapshot) => {
    await window.mimiApi.toggleSnapshotStar(snap.id)
    onToast(snap.isStarred ? '已取消星标锁定' : '已星标锁定：此版本永不被自动滚动清理')
    await loadSnapshots(selectedArtworkId)
  }

  const handleRestoreCopy = async (snap: BackupSnapshot) => {
    try {
      const dest = await window.mimiApi.restoreSnapshotAsCopy(snap.id)
      onToast(`已安全恢复为新副本（未覆盖原稿）：${dest}`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '恢复失败')
    }
  }

  const handleSaveNote = async (snap: BackupSnapshot) => {
    await window.mimiApi.updateSnapshotNote(snap.id, noteDraft.trim())
    setEditingNoteId(null)
    await loadSnapshots(selectedArtworkId)
  }

  const handleDeleteSnapshot = async (snap: BackupSnapshot) => {
    await window.mimiApi.deleteSnapshot(snap.id)
    onToast('已删除该条历史快照')
    await loadArtworks()
    await loadSnapshots(selectedArtworkId)
  }

  const quotaPct =
    backupStatus && backupStatus.quotaBytes > 0
      ? Math.min(100, Math.round((backupStatus.totalBytes / backupStatus.quotaBytes) * 100))
      : 0

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">SAI2 防崩增量备份库</h2>
          <p className="page-subtitle">
            在 SAI2 里按 `Ctrl+S` 时静默留存历史快照；恢复时永远生成新副本，绝不覆盖原文件。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" disabled={scanning} onClick={() => void handleScanNow()}>
            <RefreshCw size={15} />
            {scanning ? '扫描中…' : '立即扫描'}
          </button>
          <button className="btn btn-sage" onClick={() => void handleAddWatchedFolder()}>
            <FolderPlus size={15} />
            添加画稿守护目录
          </button>
        </div>
      </div>

      {/* Watched Folders & Quota Summary */}
      <div className="paper-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`pill ${backupStatus?.isWatching ? 'pill-sage' : 'pill-ochre'}`}>
              <ShieldCheck size={13} />
              {backupStatus?.isWatching ? '后台静默守护中' : '未开启或暂无守护目录'}
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              策略：每 {config.backup.throttleMinutes} 分钟节流 · 单稿保留最近{' '}
              {config.backup.maxSnapshotsPerArtwork} 份（星标不计入上限）· 总上限{' '}
              {config.backup.maxTotalStorageGb} GB
            </span>
          </div>
          <div className="mono" style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            已用 {formatBytes(backupStatus?.totalBytes ?? 0)} / {config.backup.maxTotalStorageGb} GB（{quotaPct}%）
          </div>
        </div>

        <div
          style={{
            marginTop: 10,
            height: 6,
            borderRadius: 999,
            background: 'var(--paper-sunken)',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${Math.max(2, quotaPct)}%`,
              height: '100%',
              background: quotaPct > 85 ? 'var(--accent-ochre)' : 'var(--accent-sage)',
              transition: 'width 200ms ease'
            }}
          />
        </div>

        {config.backup.watchedFolders.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {config.backup.watchedFolders.map((folder) => (
              <span key={folder} className="pill mono" style={{ padding: '4px 10px', fontSize: 11.5 }}>
                {folder}
                <button
                  onClick={() => void handleRemoveWatchedFolder(folder)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'var(--ink-muted)' }}
                  title="移除该守护目录"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--ink-muted)' }}>
            点击右上角「添加画稿守护目录」，选择平时存放 `.sai2` / `.psd` 的文件夹即可开始自动保护。
          </p>
        )}
      </div>

      {/* Two-Column Artwork List + Snapshot Timeline */}
      <div style={{ display: 'grid', gridTemplateColumns: '320px minmax(0, 1fr)', gap: 18 }}>
        {/* Artworks List */}
        <div className="paper-card" style={{ padding: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 10, color: 'var(--ink-secondary)' }}>
            已守护画稿（{artworks.length}）
          </div>
          {artworks.length === 0 ? (
            <div style={{ padding: '32px 12px', textAlign: 'center', fontSize: 13, color: 'var(--ink-muted)' }}>
              暂无画稿记录
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {artworks.map((art) => {
                const active = art.id === selectedArtworkId
                return (
                  <button
                    key={art.id}
                    onClick={() => setSelectedArtworkId(art.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      padding: 10,
                      borderRadius: 'var(--radius-md)',
                      border: `1px solid ${active ? 'var(--accent-terracotta)' : 'var(--border-subtle)'}`,
                      background: active ? 'var(--accent-terracotta-soft)' : 'var(--paper-surface)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      color: 'var(--ink-primary)'
                    }}
                  >
                    <div
                      className="neutral-frame"
                      style={{ width: 42, height: 42, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {art.thumbPath ? (
                        <img
                          src={window.mimiApi.toFileUrl(art.thumbPath)}
                          alt={art.displayName}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <span className="mono" style={{ fontSize: 10.5, color: '#bbb' }}>
                          {art.ext.replace('.', '').toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 13,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {art.displayName}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {art.snapshotCount} 份快照 · {formatBytes(art.totalBytes)}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Snapshot Timeline */}
        <div className="paper-card">
          {!selectedArtwork ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--ink-muted)' }}>
              <History size={30} style={{ marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 13.5 }}>在左侧选择一份画稿，查看它的防崩时光机版本</p>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingBottom: 14,
                  marginBottom: 16,
                  borderBottom: '1px dashed var(--border-subtle)'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 19 }}>
                    {selectedArtwork.displayName}
                  </h3>
                  <div
                    className="mono"
                    style={{
                      fontSize: 11.5,
                      color: 'var(--ink-muted)',
                      marginTop: 4,
                      wordBreak: 'break-all'
                    }}
                  >
                    {selectedArtwork.sourcePath}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => void window.mimiApi.openInExplorer(selectedArtwork.sourcePath)}
                  >
                    <FolderOpen size={13} />
                    定位原稿
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={!selectedArtwork.existsOnDisk}
                    onClick={() => void handleManualSnapshot(selectedArtwork)}
                    title="立刻拍下一份带星标锁定的里程碑快照（跳过 5 分钟节流）"
                  >
                    <Camera size={13} />
                    立刻拍星标快照
                  </button>
                </div>
              </div>

              {snapshots.length === 0 ? (
                <p style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>暂无历史快照</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {snapshots.map((snap, index) => (
                    <div
                      key={snap.id}
                      className="paper-card-soft"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        borderColor: snap.isStarred ? 'var(--accent-ochre)' : undefined
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontWeight: 600, fontSize: 13 }}>
                            {new Date(snap.createdAt).toLocaleString('zh-CN', { hour12: false })}
                          </span>
                          {index === 0 && <span className="pill pill-sage">最新</span>}
                          {snap.isStarred && (
                            <span className="pill pill-ochre">
                              <Star size={11} fill="currentColor" />
                              星标锁定
                            </span>
                          )}
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                            {formatBytes(snap.fileSize)}
                          </span>
                        </div>

                        <div style={{ marginTop: 6 }}>
                          {editingNoteId === snap.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault()
                                void handleSaveNote(snap)
                              }}
                              style={{ display: 'flex', gap: 6 }}
                            >
                              <input
                                className="input"
                                style={{ padding: '4px 8px', fontSize: 12 }}
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder="例如：草稿通过甲方确认 / 准备合并图层前"
                                autoFocus
                              />
                              <button className="btn btn-primary btn-sm" type="submit">
                                保存
                              </button>
                            </form>
                          ) : (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 4px', fontSize: 12, color: 'var(--ink-secondary)' }}
                              onClick={() => {
                                setEditingNoteId(snap.id)
                                setNoteDraft(snap.note)
                              }}
                            >
                              备注：{snap.note || '点击添加版本备注…'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => void handleToggleStar(snap)}
                          title={snap.isStarred ? '取消星标锁定' : '星标锁定（永不自动清理）'}
                          style={{
                            color: snap.isStarred ? 'var(--accent-ochre)' : undefined,
                            borderColor: snap.isStarred ? 'var(--accent-ochre)' : undefined
                          }}
                        >
                          <Star size={13} fill={snap.isStarred ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleRestoreCopy(snap)}
                          title="将此历史快照恢复成一份新文件副本，不覆盖当前原稿"
                        >
                          <RotateCcw size={13} />
                          恢复为新副本
                        </button>
                        <button
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => void handleDeleteSnapshot(snap)}
                          title="删除此快照"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
