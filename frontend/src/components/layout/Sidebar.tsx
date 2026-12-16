import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Home, Users, ScrollText, Settings, Info, ChevronRight, Activity,
  Network, Bell, Fingerprint, ListTodo, Stethoscope, UserPlus,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/store/useStore'
import type { PageType } from '@/types'

export type { PageType }

const NAV_ITEMS: { id: PageType; label: string; icon: React.ElementType }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'registration', label: 'Registration', icon: UserPlus },
  { id: 'proxies', label: 'Proxies', icon: Network },
  { id: 'webhooks', label: 'Webhooks', icon: Bell },
  { id: 'machineIds', label: 'Machine IDs', icon: Fingerprint },
  { id: 'activity', label: 'Logs', icon: ScrollText },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'diagnostics', label: 'Diagnostics', icon: Stethoscope },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
]

export function Sidebar({
  currentPage,
  onPageChange,
}: {
  currentPage: PageType
  onPageChange: (p: PageType) => void
}) {
  const [collapsed, setCollapsed] = useState(true)
  const { accounts } = useStore()

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 64 : 224 }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      className="glass-sidebar rounded-3xl flex flex-col overflow-hidden shrink-0 h-full"
    >
      {/* Logo */}
      <div className="h-14 flex items-center justify-center px-3 gap-2 overflow-hidden border-b border-white/10 dark:border-white/5">
        <AnimatePresence mode="wait" initial={false}>
          {collapsed ? (
            <motion.div
              key="logo-mark"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.2 }}
              className="w-10 h-10 rounded-xl gradient-bg-primary flex items-center justify-center font-bold text-lg"
              title="Devin Account Manager"
            >
              D
            </motion.div>
          ) : (
            <motion.div
              key="logo-full"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
              className="flex items-center gap-2"
            >
              <div className="w-7 h-7 rounded-lg gradient-bg-primary flex items-center justify-center font-bold text-sm">
                D
              </div>
              <span className="font-semibold text-foreground whitespace-nowrap text-sm">
                Account Manager
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 px-2 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = currentPage === item.id
          const badge = item.id === 'accounts' && accounts.length > 0 ? accounts.length : undefined
          return (
            <button
              key={item.id}
              onClick={() => onPageChange(item.id)}
              title={collapsed ? item.label : undefined}
              className={cn(
                'group relative w-full flex items-center rounded-xl text-sm font-medium transition-all overflow-hidden',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                isActive
                  ? 'text-primary-foreground shadow-[0_4px_16px_rgba(91,140,255,0.35)]'
                  : 'text-muted-foreground hover:text-foreground hover:bg-white/40 dark:hover:bg-white/5',
                collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="sidebar-active-pill"
                  className="absolute inset-0 rounded-xl"
                  style={{
                    background: 'linear-gradient(135deg, var(--gradient-from), var(--gradient-to))',
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className={cn('h-5 w-5 shrink-0 relative z-10', isActive && 'text-white')} />
              <AnimatePresence initial={false}>
                {!collapsed && (
                  <motion.span
                    key="label"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.15 }}
                    className={cn('whitespace-nowrap relative z-10', isActive && 'text-white')}
                  >
                    {item.label}
                    {badge !== undefined && !isActive && (
                      <span className="ml-1.5 text-[10px] text-muted-foreground tabular-nums">{badge}</span>
                    )}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          )
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="p-2 border-t border-white/10 dark:border-white/5">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="group w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm text-muted-foreground hover:text-primary hover:bg-white/40 dark:hover:bg-white/5 transition-all overflow-hidden focus:outline-none"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <motion.div
            animate={{ rotate: collapsed ? 0 : 180 }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            className="shrink-0"
          >
            <ChevronRight className="h-4 w-4" />
          </motion.div>
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.span
                key="collapse-label"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 'auto' }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.15 }}
                className="whitespace-nowrap overflow-hidden"
              >
                Collapse
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </div>
    </motion.aside>
  )
}
