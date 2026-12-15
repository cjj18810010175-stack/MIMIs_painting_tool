import React, { useEffect, useState } from 'react'
import type { AppConfig, BackupStatus, UpdateStatus } from '@shared/types'
import { Sidebar, type NavTab } from './components/Sidebar'
import { SetupWizard } from './components/SetupWizard'
import { StudioHome } from './pages/StudioHome'
import { OrdersPage } from './pages/OrdersPage'
import { MaterialsPage } from './pages/MaterialsPage'
import { InspirationPage } from './pages/InspirationPage'
import { CritiquePage } from './pages/CritiquePage'
import { BackupsPage } from './pages/BackupsPage'
import { PostProcessPage } from './pages/PostProcessPage'
import { SettingsPage } from './pages/SettingsPage'
import { PinboardWindow } from './pages/PinboardWindow'

const MainWorkbench: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null)
  const [appVersion, setAppVersion] = useState<string>('1.0.0')
  const [activeTab, setActiveTab] = useState<NavTab>('home')
  const [critiqueOrderId, setCritiqueOrderId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
  }

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3400)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    void Promise.all([
      window.mimiApi.getConfig(),
      window.mimiApi.getBackupStatus(),
      window.mimiApi.getUpdaterStatus(),
      window.mimiApi.getAppVersion()
    ]).then(([cfg, bStatus, uStatus, ver]) => {
      setConfig(cfg)
      setBackupStatus(bStatus)
      setUpdateStatus(uStatus)
      setAppVersion(ver)
    })

    const unsubBackup = window.mimiApi.onBackupUpdated((status) => {
      setBackupStatus(status)
    })
    const unsubConfig = window.mimiApi.onConfigUpdated((cfg) => {
      setConfig(cfg)
    })
    const unsubUpdater = window.mimiApi.onUpdaterUpdated((status) => {
      setUpdateStatus(status)
    })

    return () => {
      unsubBackup()
      unsubConfig()
      unsubUpdater()
    }
  }, [])

  useEffect(() => {
    if (!config) return
    document.documentElement.setAttribute('data-theme', config.theme)
  }, [config?.theme])

  const handleToggleTheme = async () => {
    if (!config) return
    const nextTheme = config.theme === 'light' ? 'dark' : 'light'
    const updated = await window.mimiApi.updateConfig({ theme: nextTheme })
    setConfig(updated)
  }

  const handleOpenPinboard = async () => {
    await window.mimiApi.openPinboard()
  }

  if (!config) {
    return (
      <div
        className="atelier-shell"
        style={{ alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)' }}
      >
        正在打开 MIMI 画室…
      </div>
    )
  }

  if (!config.setupCompleted) {
    return <SetupWizard config={config} onCompleted={(updated) => setConfig(updated)} />
  }

  return (
    <div className="atelier-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenPinboard={() => void handleOpenPinboard()}
        theme={config.theme}
        onToggleTheme={() => void handleToggleTheme()}
        backupStatus={backupStatus}
        updateStatus={updateStatus}
        appVersion={appVersion}
      />

      <main className="studio-main">
        {activeTab === 'home' && (
          <StudioHome
            config={config}
            backupStatus={backupStatus}
            onNavigate={setActiveTab}
            onOpenPinboard={() => void handleOpenPinboard()}
            onToast={showToast}
          />
        )}
        {activeTab === 'orders' && (
          <OrdersPage
            onToast={showToast}
            onJumpToCritiqueWithOrder={(orderId) => {
              setCritiqueOrderId(orderId)
              setActiveTab('critique')
            }}
          />
        )}
        {activeTab === 'materials' && <MaterialsPage onToast={showToast} />}
        {activeTab === 'inspiration' && (
          <InspirationPage
            onToast={showToast}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}
        {activeTab === 'critique' && (
          <CritiquePage initialOrderId={critiqueOrderId} onToast={showToast} />
        )}
        {activeTab === 'backups' && (
          <BackupsPage
            config={config}
            backupStatus={backupStatus}
            onConfigUpdated={setConfig}
            onToast={showToast}
          />
        )}
        {activeTab === 'postprocess' && <PostProcessPage onToast={showToast} />}
        {activeTab === 'settings' && (
          <SettingsPage
            config={config}
            updateStatus={updateStatus}
            appVersion={appVersion}
            onConfigUpdated={setConfig}
            onToast={showToast}
          />
        )}
      </main>

      {toast && <div className="studio-toast">{toast}</div>}
    </div>
  )
}

const App: React.FC = () => {
  const [hash, setHash] = useState(() => window.location.hash)

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (hash.startsWith('#/pinboard')) {
    return <PinboardWindow />
  }

  return <MainWorkbench />
}

export default App
