import React, { useState } from 'react'
import {
  ArrowDownToLine,
  CheckCircle2,
  FolderOpen,
  KeyRound,
  PlugZap,
  RefreshCw,
  RotateCw,
  Save,
  Shield,
  Sliders,
  XCircle
} from 'lucide-react'
import type {
  AiChannelKey,
  AiConnectionTestResult,
  AppConfig,
  ImageApiMode,
  UpdateStatus
} from '@shared/types'
import { AI_PROVIDER_PRESETS } from '@shared/ai-presets'
import { formatBytes } from '@shared/color-utils'

interface SettingsPageProps {
  config: AppConfig
  updateStatus: UpdateStatus | null
  appVersion: string
  onConfigUpdated: (next: AppConfig) => void
  onToast: (msg: string) => void
}

const CHANNEL_META: Record<AiChannelKey, { title: string; desc: string }> = {
  text: {
    title: '① 文本辅助通道',
    desc: '负责把中文美术标签润色为英文生图提示词，以及 M2 的甲方需求整理与高情商话术。'
  },
  vision: {
    title: '② 视觉识别与审图通道（Vision）',
    desc: '负责参考素材自动中文打标，以及 M2 的 AI 审图与人设查漏（上传前自动缩放保护原稿）。'
  },
  image: {
    title: '③ 灵感参考图生成通道',
    desc: '负责生成画前构图/打光/配色灵感参考图，严格保存在独立隔离区。'
  }
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  config,
  updateStatus,
  appVersion,
  onConfigUpdated,
  onToast
}) => {
  const [dataRoot, setDataRoot] = useState(config.dataRoot)
  const [aiForm, setAiForm] = useState({
    text: { baseUrl: config.ai.text.baseUrl, model: config.ai.text.model, apiKey: '' },
    vision: { baseUrl: config.ai.vision.baseUrl, model: config.ai.vision.model, apiKey: '' },
    image: {
      baseUrl: config.ai.image.baseUrl,
      model: config.ai.image.model,
      apiKey: '',
      imageMode: (config.ai.image.imageMode ?? 'images_api') as ImageApiMode
    }
  })
  const [visionMaxEdgePx, setVisionMaxEdgePx] = useState(config.visionMaxEdgePx)
  const [throttleMinutes, setThrottleMinutes] = useState(config.backup.throttleMinutes)
  const [maxSnapshots, setMaxSnapshots] = useState(config.backup.maxSnapshotsPerArtwork)
  const [maxGb, setMaxGb] = useState(config.backup.maxTotalStorageGb)
  const [backupEnabled, setBackupEnabled] = useState(config.backup.enabled)
  const [hotkeysEnabled, setHotkeysEnabled] = useState(config.hotkeys.enabled)
  const [togglePinboardKey, setTogglePinboardKey] = useState(config.hotkeys.togglePinboard)
  const [repoOwner, setRepoOwner] = useState(config.updater.repoOwner)
  const [repoName, setRepoName] = useState(config.updater.repoName)
  const [autoCheckUpdate, setAutoCheckUpdate] = useState(config.updater.autoCheckOnLaunch)
  const [mirrorPrefix, setMirrorPrefix] = useState(config.updater.mirrorPrefix)
  const [saving, setSaving] = useState(false)
  const [testingChannel, setTestingChannel] = useState<AiChannelKey | null>(null)
  const [testResults, setTestResults] = useState<Partial<Record<AiChannelKey, AiConnectionTestResult>>>({})

  const handleApplyPreset = (presetId: string) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    setAiForm((prev) => ({
      text: { ...prev.text, baseUrl: preset.textBaseUrl, model: preset.textModel },
      vision: { ...prev.vision, baseUrl: preset.visionBaseUrl, model: preset.visionModel },
      image: {
        ...prev.image,
        baseUrl: preset.imageBaseUrl,
        model: preset.imageModel,
        imageMode: preset.imageMode
      }
    }))
    onToast(`已填入「${preset.name}」推荐地址与模型，填写你的 API Key 后点保存即可`)
  }

  const handleSaveAll = async () => {
    setSaving(true)
    try {
      const updated = await window.mimiApi.updateConfig({
        dataRoot: dataRoot.trim() || config.dataRoot,
        visionMaxEdgePx,
        backup: {
          enabled: backupEnabled,
          throttleMinutes: Math.max(1, Number(throttleMinutes) || 5),
          maxSnapshotsPerArtwork: Math.max(2, Number(maxSnapshots) || 20),
          maxTotalStorageGb: Math.max(1, Number(maxGb) || 10)
        },
        hotkeys: {
          enabled: hotkeysEnabled,
          togglePinboard: togglePinboardKey.trim() || 'Alt+R'
        },
        updater: {
          repoOwner: repoOwner.trim() || 'cjj18810010175-stack',
          repoName: repoName.trim() || 'MIMIs_painting_tool',
          autoCheckOnLaunch: autoCheckUpdate,
          mirrorPrefix: mirrorPrefix.trim()
        },
        ai: {
          text: {
            baseUrl: aiForm.text.baseUrl.trim(),
            model: aiForm.text.model.trim(),
            apiKey: aiForm.text.apiKey.trim() || undefined
          },
          vision: {
            baseUrl: aiForm.vision.baseUrl.trim(),
            model: aiForm.vision.model.trim(),
            apiKey: aiForm.vision.apiKey.trim() || undefined
          },
          image: {
            baseUrl: aiForm.image.baseUrl.trim(),
            model: aiForm.image.model.trim(),
            imageMode: aiForm.image.imageMode,
            apiKey: aiForm.image.apiKey.trim() || undefined
          }
        }
      })
      // Clear plaintext inputs after encrypted save
      setAiForm((prev) => ({
        text: { ...prev.text, apiKey: '' },
        vision: { ...prev.vision, apiKey: '' },
        image: { ...prev.image, apiKey: '' }
      }))
      onConfigUpdated(updated)
      onToast('画室设置已保存（API Key 已使用 Windows 本机加密保护）')
    } finally {
      setSaving(false)
    }
  }

  const handleClearKey = async (channel: AiChannelKey) => {
    const updated = await window.mimiApi.updateConfig({
      ai: {
        [channel]: {
          baseUrl: aiForm[channel].baseUrl,
          model: aiForm[channel].model,
          clearApiKey: true
        }
      }
    })
    onConfigUpdated(updated)
    onToast(`已清除 ${CHANNEL_META[channel].title} 的 API Key`)
  }

  const handleTest = async (channel: AiChannelKey) => {
    await handleSaveAll()
    setTestingChannel(channel)
    try {
      const res = await window.mimiApi.testAiConnection(channel)
      setTestResults((prev) => ({ ...prev, [channel]: res }))
      onToast(res.message)
    } finally {
      setTestingChannel(null)
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h2 className="page-title">画室设置与 AI 接口</h2>
          <p className="page-subtitle">
            三组 OpenAI 兼容通道各自独立配置，密钥仅用 Windows 本机加密保存；不配 Key 时离线功能仍 100% 可用。
          </p>
        </div>
        <button className="btn btn-primary" disabled={saving} onClick={() => void handleSaveAll()}>
          <Save size={15} />
          {saving ? '保存中…' : '保存全部设置'}
        </button>
      </div>

      {/* AI Presets & 3-Channel Config */}
      <div className="paper-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <KeyRound size={17} color="var(--accent-terracotta)" />
          <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 18 }}>
            AI 服务快捷预设（通用 OpenAI 兼容协议）
          </h3>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
          {AI_PROVIDER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-sm"
              onClick={() => handleApplyPreset(preset.id)}
              title={preset.description}
            >
              一键填入：{preset.name}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {(['text', 'vision', 'image'] as AiChannelKey[]).map((ch) => {
            const meta = CHANNEL_META[ch]
            const stored = config.ai[ch]
            const testRes = testResults[ch]
            return (
              <div key={ch} className="paper-card-soft">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{meta.title}</strong>
                    <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {meta.desc}
                    </span>
                  </div>
                  <button
                    className="btn btn-sm"
                    disabled={testingChannel === ch}
                    onClick={() => void handleTest(ch)}
                  >
                    <PlugZap size={13} />
                    {testingChannel === ch ? '测试中…' : '测试连通'}
                  </button>
                </div>

                <div className="grid-3" style={{ gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                      Base URL
                    </label>
                    <input
                      className="input mono"
                      style={{ fontSize: 12.5 }}
                      value={aiForm[ch].baseUrl}
                      onChange={(e) =>
                        setAiForm((prev) => ({
                          ...prev,
                          [ch]: { ...prev[ch], baseUrl: e.target.value }
                        }))
                      }
                      placeholder="https://api.siliconflow.cn/v1"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                      Model 模型名
                    </label>
                    <input
                      className="input mono"
                      style={{ fontSize: 12.5 }}
                      value={aiForm[ch].model}
                      onChange={(e) =>
                        setAiForm((prev) => ({
                          ...prev,
                          [ch]: { ...prev[ch], model: e.target.value }
                        }))
                      }
                      placeholder="例如 Qwen/Qwen2.5-VL-72B-Instruct"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                      API Key（{stored.hasApiKey ? `已加密保存 ${stored.apiKeyHint}` : '未配置'}）
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input mono"
                        type="password"
                        style={{ fontSize: 12.5 }}
                        value={aiForm[ch].apiKey}
                        onChange={(e) =>
                          setAiForm((prev) => ({
                            ...prev,
                            [ch]: { ...prev[ch], apiKey: e.target.value }
                          }))
                        }
                        placeholder={stored.hasApiKey ? '留空保持已保存的 Key 不变' : '粘贴 sk-...'}
                      />
                      {stored.hasApiKey && (
                        <button
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => void handleClearKey(ch)}
                        >
                          清除
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {ch === 'image' && (
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <span style={{ color: 'var(--ink-secondary)' }}>生图协议模式：</span>
                    <select
                      className="select"
                      style={{ width: 290, padding: '5px 10px', fontSize: 12.5 }}
                      value={aiForm.image.imageMode}
                      onChange={(e) =>
                        setAiForm((prev) => ({
                          ...prev,
                          image: { ...prev.image, imageMode: e.target.value as ImageApiMode }
                        }))
                      }
                    >
                      <option value="images_api">标准 /images/generations（硅基流动 / Flux / GPT-Image）</option>
                      <option value="chat_completions">对话出图 /chat/completions（OpenRouter Gemini 出图）</option>
                    </select>
                  </div>
                )}

                {testRes && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: testRes.ok ? 'var(--accent-sage)' : 'var(--accent-rose)'
                    }}
                  >
                    {testRes.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    {testRes.message}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Data Root, Privacy & Backup Policy */}
      <div className="grid-2">
        <div className="paper-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Shield size={17} color="var(--accent-sage)" />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 17 }}>
              数据根目录与隐私保护
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                画室单一数据目录（素材、隔离灵感、备份均存于此）
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input mono"
                  value={dataRoot}
                  onChange={(e) => setDataRoot(e.target.value)}
                />
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.mimiApi.pickFolder('选择新的画室数据根目录')
                    if (picked) setDataRoot(picked)
                  }}
                >
                  更换
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => void window.mimiApi.openInExplorer(config.dataRoot)}
                  title="在资源管理器中打开"
                >
                  <FolderOpen size={14} />
                </button>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                视觉 AI 上传最大长边限制（默认 1536px）：<span className="mono">{visionMaxEdgePx} px</span>
              </label>
              <input
                type="range"
                min={768}
                max={2048}
                step={128}
                value={visionMaxEdgePx}
                onChange={(e) => setVisionMaxEdgePx(Number(e.target.value))}
                style={{ width: '100%' }}
              />
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                打标与审图前会在本地先等比缩小，绝不上传 4K/8K 超清原稿，也更省 API 费用。
              </div>
            </div>
          </div>
        </div>

        <div className="paper-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Sliders size={17} color="var(--accent-ochre)" />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 17 }}>
              防崩备份规则与快捷键
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={backupEnabled}
                onChange={(e) => setBackupEnabled(e.target.checked)}
              />
              开启后台 `.sai2` / `.psd` 自动防崩守护
            </label>

            <div className="grid-3" style={{ gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  节流间隔（分钟）
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={60}
                  value={throttleMinutes}
                  onChange={(e) => setThrottleMinutes(Number(e.target.value))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  单稿保留份数
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={3}
                  max={100}
                  value={maxSnapshots}
                  onChange={(e) => setMaxSnapshots(Number(e.target.value))}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  总上限（GB）
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={200}
                  value={maxGb}
                  onChange={(e) => setMaxGb(Number(e.target.value))}
                />
              </div>
            </div>

            <div style={{ paddingTop: 6, borderTop: '1px dashed var(--border-subtle)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={hotkeysEnabled}
                  onChange={(e) => setHotkeysEnabled(e.target.checked)}
                />
                启用全局快捷键（如担心与 SAI2 冲突可随时关闭）
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                  显隐置顶参考浮窗：
                </span>
                <input
                  className="input mono"
                  style={{ width: 160, padding: '5px 8px', fontSize: 12 }}
                  value={togglePinboardKey}
                  disabled={!hotkeysEnabled}
                  onChange={(e) => setTogglePinboardKey(e.target.value)}
                  placeholder="Alt+R"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Remote Auto-Updater Card */}
      <div className="paper-card" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RefreshCw size={17} color="var(--accent-indigo)" />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 17 }}>
              远程版本自动更新（GitHub Releases）
            </h3>
            <span className="pill mono">当前 v{appVersion}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-sm"
              disabled={updateStatus?.state === 'checking' || updateStatus?.state === 'downloading'}
              onClick={async () => {
                await handleSaveAll()
                const res = await window.mimiApi.checkForUpdates()
                if (res.message) onToast(res.message)
              }}
            >
              <RefreshCw size={13} />
              {updateStatus?.state === 'checking' ? '检查中…' : '立即检查远程更新'}
            </button>

            {updateStatus?.state === 'available' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => void window.mimiApi.downloadUpdate()}
              >
                <ArrowDownToLine size={13} />
                一键下载 v{updateStatus.latestVersion}
              </button>
            )}

            {updateStatus?.state === 'ready' && (
              <button
                className="btn btn-sage btn-sm"
                onClick={() => void window.mimiApi.installDownloadedUpdate()}
              >
                <RotateCw size={13} />
                立即重启安装更新
              </button>
            )}
          </div>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
          开发者在 GitHub 推送新版本 Release 后，软件会自动检测并支持一键下载安装（含 SHA-256 完整性校验），升级过程<strong>完全保留</strong>你的画室数据目录与加密密钥。
        </p>

        {updateStatus && updateStatus.state !== 'idle' && (
          <div
            className="paper-card-soft"
            style={{
              marginBottom: 14,
              borderColor:
                updateStatus.state === 'ready' || updateStatus.state === 'available'
                  ? 'var(--accent-sage)'
                  : updateStatus.state === 'error'
                    ? 'var(--accent-rose)'
                    : undefined
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {updateStatus.message || `状态：${updateStatus.state}`}
            </div>
            {updateStatus.state === 'downloading' && (
              <div style={{ marginTop: 8 }}>
                <div style={{ height: 6, borderRadius: 999, background: 'var(--paper-sunken)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${updateStatus.progressPct ?? 0}%`,
                      height: '100%',
                      background: 'var(--accent-sage)',
                      transition: 'width 180ms ease'
                    }}
                  />
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                  {formatBytes(updateStatus.downloadedBytes ?? 0)}
                  {updateStatus.totalBytes ? ` / ${formatBytes(updateStatus.totalBytes)}` : ''} ({updateStatus.progressPct ?? 0}%)
                </div>
              </div>
            )}
            {updateStatus.notes && (updateStatus.state === 'available' || updateStatus.state === 'ready') && (
              <pre
                style={{
                  margin: '8px 0 0',
                  fontSize: 12,
                  color: 'var(--ink-secondary)',
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'var(--font-sans)'
                }}
              >
                {updateStatus.notes}
              </pre>
            )}
          </div>
        )}

        <div className="grid-3" style={{ gap: 10 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
              GitHub 仓库拥有者
            </label>
            <input
              className="input mono"
              style={{ fontSize: 12 }}
              value={repoOwner}
              onChange={(e) => setRepoOwner(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
              仓库名称
            </label>
            <input
              className="input mono"
              style={{ fontSize: 12 }}
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
              国内下载加速镜像前缀（选填，留空直连 GitHub）
            </label>
            <input
              className="input mono"
              style={{ fontSize: 12 }}
              value={mirrorPrefix}
              onChange={(e) => setMirrorPrefix(e.target.value)}
              placeholder="例如 https://gh-proxy.com/"
            />
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={autoCheckUpdate}
            onChange={(e) => setAutoCheckUpdate(e.target.checked)}
          />
          每次打开 MIMI 画室时自动静默检查新版本
        </label>
      </div>
    </div>
  )
}
