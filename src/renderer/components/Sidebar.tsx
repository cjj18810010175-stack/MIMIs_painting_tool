import React from 'react'
import {
  ArrowUpCircle,
  BookOpen,
  CalendarClock,
  FolderHeart,
  Layers,
  Moon,
  Palette,
  PictureInPicture2,
  ScanEye,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Wand2
} from 'lucide-react'
import type { BackupStatus, ThemeMode, UpdateStatus } from '@shared/types'

export type NavTab =
  | 'home'
  | 'orders'
  | 'materials'
  | 'inspiration'
  | 'critique'
  | 'backups'
  | 'postprocess'
  | 'settings'

interface SidebarProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  onOpenPinboard: () => void
  theme: ThemeMode
  onToggleTheme: () => void
  backupStatus: BackupStatus | null
  updateStatus: UpdateStatus | null
  appVersion: string
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenPinboard,
  theme,
  onToggleTheme,
  backupStatus,
  updateStatus,
  appVersion
}) => {
  const hasUpdateNotice =
    updateStatus &&
    (updateStatus.state === 'available' ||
      updateStatus.state === 'downloading' ||
      updateStatus.state === 'ready')

  return (
    <aside className="studio-sidebar">
      <div className="studio-brand">
        <div className="studio-brand-mark">
          <Palette size={20} />
        </div>
        <div>
          <h1>MIMI 画室</h1>
          <span>SAI2 全流程创作伴侣</span>
        </div>
      </div>

      <button
        className="btn btn-primary"
        style={{ width: '100%', marginBottom: 12 }}
        onClick={onOpenPinboard}
      >
        <PictureInPicture2 size={15} />
        呼出置顶参考浮窗
      </button>

      <div className="nav-group-label">画前与接单</div>
      <button
        className={`nav-item ${activeTab === 'home' ? 'active' : ''}`}
        onClick={() => onSelectTab('home')}
      >
        <BookOpen size={16} />
        画室手账概览
      </button>
      <button
        className={`nav-item ${activeTab === 'orders' ? 'active' : ''}`}
        onClick={() => onSelectTab('orders')}
      >
        <CalendarClock size={16} />
        约稿排单管家
      </button>
      <button
        className={`nav-item ${activeTab === 'materials' ? 'active' : ''}`}
        onClick={() => onSelectTab('materials')}
      >
        <FolderHeart size={16} />
        参考素材库
      </button>
      <button
        className={`nav-item ${activeTab === 'inspiration' ? 'active' : ''}`}
        onClick={() => onSelectTab('inspiration')}
      >
        <Sparkles size={16} />
        AI 灵感参考
        <span className="nav-badge ai-pill">隔离区</span>
      </button>

      <div className="nav-group-label" style={{ marginTop: 6 }}>
        画中与交付
      </div>
      <button
        className={`nav-item ${activeTab === 'critique' ? 'active' : ''}`}
        onClick={() => onSelectTab('critique')}
      >
        <ScanEye size={16} />
        AI 审图与体检
      </button>
      <button
        className={`nav-item ${activeTab === 'backups' ? 'active' : ''}`}
        onClick={() => onSelectTab('backups')}
      >
        <ShieldCheck size={16} />
        SAI2 防崩备份
        {backupStatus?.isWatching && (
          <span className="nav-badge" style={{ color: 'var(--accent-sage)' }}>
            守护中
          </span>
        )}
      </button>
      <button
        className={`nav-item ${activeTab === 'postprocess' ? 'active' : ''}`}
        onClick={() => onSelectTab('postprocess')}
      >
        <Wand2 size={16} />
        后期与防盗交稿
      </button>

      <div className="sidebar-footer">
        {hasUpdateNotice && (
          <button
            className="btn btn-sage btn-sm"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            onClick={() => onSelectTab('settings')}
          >
            <ArrowUpCircle size={14} />
            {updateStatus.state === 'ready'
              ? `v${updateStatus.latestVersion} 已就绪 · 点击安装`
              : updateStatus.state === 'downloading'
                ? `下载更新中 ${updateStatus.progressPct ?? 0}%`
                : `发现新版本 v${updateStatus.latestVersion}`}
          </button>
        )}

        <button
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onSelectTab('settings')}
          style={{ marginBottom: 0 }}
        >
          <Settings size={16} />
          设置、AI 与更新
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 6px'
          }}
        >
          <span
            className="mono"
            style={{
              fontSize: 11.5,
              color: 'var(--ink-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5
            }}
          >
            <Layers size={12} />v{appVersion}
          </span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={onToggleTheme}
            title="切换浅色画纸 / 深色护眼模式"
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            {theme === 'light' ? '护眼深色' : '画纸浅色'}
          </button>
        </div>
      </div>
    </aside>
  )
}
