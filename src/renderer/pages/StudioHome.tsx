import React, { useEffect, useState } from 'react'
import {
  CalendarClock,
  Camera,
  FolderHeart,
  FolderOpen,
  PictureInPicture2,
  RefreshCw,
  ScanEye,
  ShieldCheck,
  Sparkles,
  Wand2
} from 'lucide-react'
import type { AppConfig, BackupArtwork, BackupStatus } from '@shared/types'
import { formatBytes } from '@shared/color-utils'
import type { NavTab } from '../components/Sidebar'

interface StudioHomeProps {
  config: AppConfig
  backupStatus: BackupStatus | null
  onNavigate: (tab: NavTab) => void
  onOpenPinboard: () => void
  onToast: (msg: string) => void
}

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了，记得早点休息护眼哦'
  if (hour < 12) return '早安，今天也要开开心心画画'
  if (hour < 18) return '下午好，来杯温水再接着画吧'
  return '晚上好，画完记得随时 Ctrl+S'
}

export const StudioHome: React.FC<StudioHomeProps> = ({
  config,
  backupStatus,
  onNavigate,
  onOpenPinboard,
  onToast
}) => {
  const [stats, setStats] = useState({
    materialCount: 0,
    inspirationCount: 0,
    pinboardCount: 0,
    activeOrderCount: 0,
    reviewCount: 0
  })
  const [recentArtworks, setRecentArtworks] = useState<BackupArtwork[]>([])
  const [capturing, setCapturing] = useState(false)

  const refresh = async () => {
    const [s, artworks] = await Promise.all([
      window.mimiApi.getStats(),
      window.mimiApi.listBackupArtworks()
    ])
    setStats({
      materialCount: s.materialCount,
      inspirationCount: s.inspirationCount,
      pinboardCount: s.pinboardCount,
      activeOrderCount: s.activeOrderCount,
      reviewCount: s.reviewCount
    })
    setRecentArtworks(artworks.slice(0, 4))
  }

  useEffect(() => {
    void refresh()
  }, [backupStatus])

  const handleQuickCapture = async () => {
    setCapturing(true)
    try {
      const res = await window.mimiApi.captureScreenToPinboard()
      onToast(res.message || (res.ok ? '已抓取画面并贴入浮窗' : '抓屏失败'))
      if (res.ok) await refresh()
    } finally {
      setCapturing(false)
    }
  }

  const quotaPct =
    backupStatus && backupStatus.quotaBytes > 0
      ? Math.min(100, Math.round((backupStatus.totalBytes / backupStatus.quotaBytes) * 100))
      : 0

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">{getGreeting()}</h2>
          <p className="page-subtitle">
            在 SAI2 里专注纯手搓，参考贴图、防崩快照和灵感收集都交给我来照看。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn"
            disabled={capturing}
            onClick={() => void handleQuickCapture()}
          >
            <Camera size={15} />
            {capturing ? '抓取中…' : '抓 SAI2 画面贴浮窗'}
          </button>
          <button className="btn btn-primary" onClick={onOpenPinboard}>
            <PictureInPicture2 size={15} />
            打开置顶参考浮窗
          </button>
        </div>
      </div>

      {/* Top Atelier Status Row */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div
          className="paper-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('backups')}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="pill pill-sage">
              <ShieldCheck size={13} />
              {backupStatus?.isWatching ? 'SAI2 防崩守护中' : '防崩备份待添加目录'}
            </span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {quotaPct}% 配额
            </span>
          </div>
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: 30, fontWeight: 700 }}>
              {backupStatus?.totalSnapshots ?? 0}
            </span>
            <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
              份历史快照 · {backupStatus?.totalArtworks ?? 0} 份画稿
            </span>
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
                width: `${Math.max(4, quotaPct)}%`,
                height: '100%',
                background: 'var(--accent-sage)',
                borderRadius: 999
              }}
            />
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
            已占用 {formatBytes(backupStatus?.totalBytes ?? 0)} / {config.backup.maxTotalStorageGb} GB
          </p>
        </div>

        <div
          className="paper-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('orders')}
        >
          <span className="pill pill-ochre">
            <CalendarClock size={13} />
            约稿排单管家
          </span>
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: 30, fontWeight: 700 }}>
              {stats.activeOrderCount}
            </span>
            <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
              个进行中约稿 · 已审图 {stats.reviewCount} 次
            </span>
          </div>
          <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            粘贴聊天自动提 OC 人设卡，一键联动浮窗参考、审图查漏与高情商话术。
          </p>
        </div>

        <div
          className="paper-card"
          style={{ cursor: 'pointer' }}
          onClick={() => onNavigate('materials')}
        >
          <span className="pill pill-terracotta">
            <FolderHeart size={13} />
            素材与灵感隔离区
          </span>
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: 30, fontWeight: 700 }}>
              {stats.materialCount}
            </span>
            <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
              本地素材 · {stats.inspirationCount} 张 AI 灵感
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
            <button
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation()
                onNavigate('critique')
              }}
            >
              <ScanEye size={13} />
              去画面体检
            </button>
            <button
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation()
                onNavigate('postprocess')
              }}
            >
              <Wand2 size={13} />
              后期交稿打包
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 2-column Studio Desk */}
      <div className="grid-2">
        <div className="paper-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 17 }}>
              最近守护的 SAI2 画稿
            </h3>
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const res = await window.mimiApi.scanBackupsNow()
                onToast(`扫描完成：发现 ${res.scanned} 份画稿，新增 ${res.created} 份快照`)
                await refresh()
              }}
            >
              <RefreshCw size={13} />
              立即扫描
            </button>
          </div>

          {recentArtworks.length === 0 ? (
            <div className="paper-card-soft" style={{ textAlign: 'center', padding: '26px 16px' }}>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                还没有监测到 `.sai2` 或 `.psd` 画稿
              </p>
              <button
                className="btn btn-sage btn-sm"
                style={{ marginTop: 12 }}
                onClick={() => onNavigate('backups')}
              >
                去添加画稿文件夹
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentArtworks.map((art) => (
                <div
                  key={art.id}
                  className="paper-card-soft"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    cursor: 'pointer'
                  }}
                  onClick={() => onNavigate('backups')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div
                      className="neutral-frame"
                      style={{ width: 44, height: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {art.thumbPath ? (
                        <img
                          src={window.mimiApi.toFileUrl(art.thumbPath)}
                          alt={art.displayName}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <span className="mono" style={{ fontSize: 11, color: '#bbb' }}>
                          {art.ext.replace('.', '').toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 13.5,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {art.displayName}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {art.snapshotCount} 份快照 · {formatBytes(art.totalBytes)}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', flexShrink: 0 }}>
                    {art.lastBackedUpAt
                      ? new Date(art.lastBackedUpAt).toLocaleTimeString('zh-CN', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })
                      : '待首次保存'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="paper-card">
          <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-serif)', fontSize: 17 }}>
            画室快捷小贴士
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
            <div className="paper-card-soft">
              <strong style={{ color: 'var(--ink-primary)' }}>全局快捷键呼出参考浮窗：</strong>
              画画时按下 <span className="pill mono">{config.hotkeys.togglePinboard}</span>{' '}
              可随时显示/隐藏置顶参考窗（可在设置中修改或关闭，绝不抢 SAI2 快捷键）。
            </div>
            <div className="paper-card-soft">
              <strong style={{ color: 'var(--ink-primary)' }}>关闭主窗口不会中断备份：</strong>
              右上角关闭主窗口时，画室会最小化到右下角系统托盘，安静守护你的 `.sai2` 工程。
            </div>
            <div className="paper-card-soft" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ color: 'var(--ink-primary)', display: 'block' }}>当前画室数据根目录</strong>
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink-muted)',
                    display: 'block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {config.dataRoot}
                </span>
              </div>
              <button
                className="btn btn-sm"
                onClick={() => void window.mimiApi.openInExplorer(config.dataRoot)}
              >
                <FolderOpen size={13} />
                打开目录
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
