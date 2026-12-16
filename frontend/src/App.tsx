import { useEffect, useState, useCallback } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Sidebar } from '@/components/layout/Sidebar'
import { TitleBar } from '@/components/layout/TitleBar'
import { HomePage } from '@/pages/HomePage'
import { AccountsManager } from '@/pages/AccountsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { AboutPage } from '@/pages/AboutPage'
import { ProxiesPage, WebhooksPage, MachineIdsPage, TasksPage, DiagnosticsPage } from '@/pages/FeaturesPages'
import { RegistrationPage } from '@/pages/RegistrationPage'
import { LogsPage } from '@/pages/LogsPage'
import { useStore } from '@/store/useStore'
import type { PageType } from '@/types'

export default function App() {
  const [page, setPage] = useState<PageType>('home')
  const { loadAll, loadSettings, accounts } = useStore()
  const [isRefreshing, setIsRefreshing] = useState(false)

  useEffect(() => {
    void loadAll()
    void loadSettings()
  }, [loadAll, loadSettings])

  // Auto background refresh (optional, from settings)
  const checkIntervalSecs = useStore((s) => s.settings?.checkIntervalSecs ?? 0)
  useEffect(() => {
    if (!checkIntervalSecs || checkIntervalSecs < 60 || accounts.length === 0) return
    const t = setInterval(() => void useStore.getState().refreshAll(), checkIntervalSecs * 1000)
    return () => clearInterval(t)
  }, [checkIntervalSecs, accounts.length])

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await Promise.all([useStore.getState().loadAll(), useStore.getState().loadActivity()])
    } finally {
      setIsRefreshing(false)
    }
  }, [])

  const renderPage = () => {
    switch (page) {
      case 'home':
        return <HomePage onNavigate={(p) => setPage(p)} />
      case 'accounts':
        return <AccountsManager />
      case 'registration':
        return <RegistrationPage />
      case 'proxies':
        return <ProxiesPage />
      case 'webhooks':
        return <WebhooksPage />
      case 'machineIds':
        return <MachineIdsPage />
      case 'tasks':
        return <TasksPage />
      case 'diagnostics':
        return <DiagnosticsPage />
      case 'activity':
        return <LogsPage />
      case 'settings':
        return <SettingsPage />
      case 'about':
        return <AboutPage />
      default:
        return <HomePage onNavigate={() => setPage('home')} />
    }
  }

  return (
    <div className="h-screen ambient-bg overflow-hidden flex flex-col">
      <TitleBar onRefresh={handleRefresh} isRefreshing={isRefreshing} />
      <div className="flex-1 min-h-0 flex gap-2 p-2">
        <Sidebar currentPage={page} onPageChange={setPage} />
        <main className="flex-1 min-w-0 overflow-hidden rounded-3xl page-surface">
          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
              className="h-full flex flex-col"
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
