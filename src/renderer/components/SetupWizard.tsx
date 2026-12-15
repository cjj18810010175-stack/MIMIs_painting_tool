import React, { useEffect, useState } from 'react'
import { CheckCircle2, FolderOpen, Palette, ShieldCheck, Sparkles } from 'lucide-react'
import type { AppConfig } from '@shared/types'

interface SetupWizardProps {
  config: AppConfig
  onCompleted: (updated: AppConfig) => void
}

export const SetupWizard: React.FC<SetupWizardProps> = ({ config, onCompleted }) => {
  const [dataRoot, setDataRoot] = useState(config.dataRoot)
  const [sai2Folder, setSai2Folder] = useState(config.backup.watchedFolders[0] ?? '')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!config.dataRoot) {
      void window.mimiApi.getDefaultDataRoot().then((recommended) => {
        setDataRoot(recommended)
      })
    }
  }, [config.dataRoot])

  const handlePickDataRoot = async () => {
    const picked = await window.mimiApi.pickFolder('选择 MIMI 画室数据存放目录（建议选 D 盘等非系统盘）')
    if (picked) setDataRoot(picked)
  }

  const handlePickSai2Folder = async () => {
    const picked = await window.mimiApi.pickFolder('选择平时保存 .sai2 画稿的文件夹（可稍后添加）')
    if (picked) setSai2Folder(picked)
  }

  const handleFinish = async () => {
    if (!dataRoot.trim()) return
    setSaving(true)
    try {
      const updated = await window.mimiApi.updateConfig({
        dataRoot: dataRoot.trim(),
        setupCompleted: true,
        backup: {
          enabled: true,
          watchedFolders: sai2Folder.trim() ? [sai2Folder.trim()] : config.backup.watchedFolders
        }
      })
      if (sai2Folder.trim()) {
        void window.mimiApi.scanBackupsNow()
      }
      onCompleted(updated)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 28,
        background: 'var(--paper-bg)',
        backgroundImage:
          'radial-gradient(circle at 20% 20%, rgba(184, 107, 82, 0.08), transparent 45%), radial-gradient(circle at 85% 80%, rgba(100, 125, 108, 0.08), transparent 45%)'
      }}
    >
      <div className="paper-card" style={{ width: '100%', maxWidth: 620, padding: '32px 36px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
          <div className="studio-brand-mark" style={{ width: 46, height: 46, borderRadius: 14 }}>
            <Palette size={24} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 24 }}>
              欢迎来到 MIMI 画室
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              只需 30 秒选好画室文件夹，之后就可以直接在 SAI2 旁安心画画啦
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 22 }}>
          <div className="paper-card-soft">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
              <FolderOpen size={16} color="var(--accent-terracotta)" />
              1. 选择画室专属数据目录（建议放在 D 盘）
            </div>
            <p style={{ margin: '6px 0 12px', fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
              素材库、AI 灵感隔离区、`.sai2` 防崩快照都会整齐保存在这一个目录里；以后换电脑直接拷走整个文件夹即可完整迁移。
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input mono"
                value={dataRoot}
                onChange={(e) => setDataRoot(e.target.value)}
                placeholder="例如 D:\MIMI_Studio_Data"
              />
              <button className="btn" onClick={() => void handlePickDataRoot()}>
                浏览选择
              </button>
            </div>
          </div>

          <div className="paper-card-soft">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
              <ShieldCheck size={16} color="var(--accent-sage)" />
              2. 关联平时存放 .sai2 画稿的目录（可选）
            </div>
            <p style={{ margin: '6px 0 12px', fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
              关联后，每次你在 SAI2 里按 `Ctrl+S`，画室会在后台静默留存一份历史快照（默认 5 分钟节流、单稿留 20 份、总上限 10GB），再也不怕闪退坏档。
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input mono"
                value={sai2Folder}
                onChange={(e) => setSai2Folder(e.target.value)}
                placeholder="暂不选也可以，稍后在【SAI2 防崩备份】随时添加"
              />
              <button className="btn" onClick={() => void handlePickSai2Folder()}>
                选择画稿目录
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 12.5,
              color: 'var(--ink-secondary)',
              padding: '2px 4px'
            }}
          >
            <Sparkles size={15} color="var(--accent-indigo)" style={{ flexShrink: 0 }} />
            <span>
              AI 接口密钥采用 Windows 本机加密保存；不填 API Key 也能 100% 离线使用参考浮窗、素材库和防崩备份。
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 26 }}>
          <button
            className="btn btn-primary"
            style={{ padding: '11px 24px', fontSize: 14 }}
            disabled={saving || !dataRoot.trim()}
            onClick={() => void handleFinish()}
          >
            <CheckCircle2 size={16} />
            {saving ? '正在布置画室…' : '布置完成，进入画室'}
          </button>
        </div>
      </div>
    </div>
  )
}
