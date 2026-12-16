import { create } from 'zustand'
import { api } from '@/lib/api'
import type { Account, ActivityEntry, DiagnosticsReport, Group, MachineId, Proxy, Settings, Stats, Tag, Task, Webhook } from '@/types'

interface Store {
  // data
  accounts: Account[]
  groups: Group[]
  tags: Tag[]
  proxies: Proxy[]
  webhooks: Webhook[]
  machineIds: MachineId[]
  tasks: Task[]
  stats: Stats | null
  activity: ActivityEntry[]
  settings: Settings | null
  activeAccountId: string | null
  // ui state
  isLoading: boolean
  isRefreshing: boolean
  privacyMode: boolean
  darkMode: boolean
  theme: string
  selectedIds: Set<string>
  filter: { search: string; status: string; groupId: string; tagIds: string[] }
  // actions
  loadAll: () => Promise<void>
  loadSettings: () => Promise<void>
  saveSettings: (patch: Record<string, unknown>) => Promise<void>
  setPrivacyMode: (v: boolean) => void
  setDarkMode: (v: boolean) => void
  setTheme: (t: string) => void
  setFilter: (patch: Partial<Store['filter']>) => void
  toggleSelect: (id: string) => void
  selectAll: (ids: string[]) => void
  deselectAll: () => void
  addAccount: (body: Partial<Account> & { email: string }) => Promise<Account>
  updateAccount: (id: string, body: Record<string, unknown>) => Promise<void>
  removeAccount: (id: string) => Promise<void>
  removeAccounts: (ids: string[]) => Promise<void>
  switchAccount: (id: string) => Promise<void>
  checkAccount: (id: string) => Promise<void>
  checkAll: () => Promise<{ done: number; failed: number }>
  refreshAll: () => Promise<void>
  loadActivity: (limit?: number) => Promise<void>
  clearActivity: () => Promise<void>
  loginCapture: (body: { email: string; password?: string; sessionToken?: string; nickname?: string; groupId?: string; proxyId?: string }) => Promise<Account>
  batchLoginCapture: (items: { email: string; password?: string; sessionToken?: string }[]) => Promise<{ success: number; failed: number; errors: string[] }>
  // groups/tags
  loadGroups: () => Promise<void>
  createGroup: (body: { name: string; color?: string }) => Promise<void>
  removeGroup: (id: string) => Promise<void>
  createTag: (body: { name: string; color: string }) => Promise<void>
  removeTag: (id: string) => Promise<void>
  // proxies
  loadProxies: () => Promise<void>
  createProxy: (body: { host: string; port: number; protocol?: string; label?: string; username?: string; password?: string }) => Promise<void>
  removeProxy: (id: string) => Promise<void>
  checkProxy: (id: string) => Promise<{ ok: boolean; latencyMs?: number; error?: string }>
  checkAllProxies: () => Promise<void>
  pickProxy: (strategy: string) => Promise<Proxy | null>
  // webhooks
  loadWebhooks: () => Promise<void>
  createWebhook: (body: { kind: string; url: string; label?: string; telegramChatId?: string; customTemplate?: string; events: string[] }) => Promise<void>
  removeWebhook: (id: string) => Promise<void>
  testWebhook: (id: string, message: string) => Promise<{ ok: boolean; detail: string }>
  // machine ids
  loadMachineIds: () => Promise<void>
  createMachineId: (body: { value?: string; label?: string; bindAccountId?: string }) => Promise<void>
  removeMachineId: (id: string) => Promise<void>
  // tasks
  loadTasks: () => Promise<void>
  // diagnostics
  runDiagnostics: () => Promise<DiagnosticsReport>
  // import/export
  importAccounts: (items: unknown[]) => Promise<{ success: number; failed: number; errors: string[] }>
  importConfig: (data: string, passphrase?: string) => Promise<Record<string, number>>
  schedulerTick: () => Promise<void>
}

function computeActive(accounts: Account[]): string | null {
  return accounts.find((a) => a.isActive)?.id ?? null
}

export const useStore = create<Store>((set, get) => ({
  accounts: [],
  groups: [],
  tags: [],
  proxies: [],
  webhooks: [],
  machineIds: [],
  tasks: [],
  stats: null,
  activity: [],
  settings: null,
  activeAccountId: null,
  isLoading: false,
  isRefreshing: false,
  privacyMode: false,
  darkMode: false,
  theme: 'blue',
  selectedIds: new Set<string>(),
  filter: { search: '', status: 'all', groupId: 'all', tagIds: [] },

  loadAll: async () => {
    set({ isLoading: true })
    try {
      const [accounts, groups, tags, stats] = await Promise.all([
        api.listAccounts(),
        api.listGroups(),
        api.listTags(),
        api.stats(),
      ])
      set({
        accounts,
        groups,
        tags,
        stats,
        activeAccountId: computeActive(accounts),
        isLoading: false,
      })
    } catch {
      set({ isLoading: false })
    }
  },

  loadSettings: async () => {
    const s = await api.getSettings()
    set({
      settings: s,
      privacyMode: !!s.privacyMode,
      darkMode: !!s.darkMode,
      theme: s.theme || 'blue',
    })
    applyTheme(s.theme || 'blue', !!s.darkMode)
  },

  saveSettings: async (patch) => {
    await api.updateSettings(patch)
    await get().loadSettings()
  },

  setPrivacyMode: (v) => {
    set({ privacyMode: v })
    void get().saveSettings({ privacyMode: v })
  },

  setDarkMode: (v) => {
    set({ darkMode: v })
    applyTheme(get().theme, v)
    void get().saveSettings({ darkMode: v })
  },

  setTheme: (t) => {
    set({ theme: t })
    applyTheme(t, get().darkMode)
    void get().saveSettings({ theme: t })
  },

  setFilter: (patch) => set({ filter: { ...get().filter, ...patch } }),

  toggleSelect: (id) => {
    const sel = new Set(get().selectedIds)
    if (sel.has(id)) sel.delete(id)
    else sel.add(id)
    set({ selectedIds: sel })
  },

  selectAll: (ids) => set({ selectedIds: new Set(ids) }),
  deselectAll: () => set({ selectedIds: new Set<string>() }),

  addAccount: async (body) => {
    const account = await api.createAccount(body)
    await get().loadAll()
    return account
  },

  updateAccount: async (id, body) => {
    await api.updateAccount(id, body)
    await get().loadAll()
  },

  removeAccount: async (id) => {
    await api.deleteAccount(id)
    get().selectedIds.delete(id)
    await get().loadAll()
  },

  removeAccounts: async (ids) => {
    for (const id of ids) await api.deleteAccount(id)
    await get().loadAll()
  },

  switchAccount: async (id) => {
    await api.switchAccount(id)
    await get().loadAll()
  },

  checkAccount: async (id) => {
    await api.checkAccount(id).catch(() => null)
    await get().loadAll()
  },

  checkAll: async () => {
    const res = await api.checkAllAccounts()
    await get().loadAll()
    await get().loadTasks()
    return { done: res.done ?? 0, failed: res.failed ?? 0 }
  },

  refreshAll: async () => {
    set({ isRefreshing: true })
    try {
      const ids = get().accounts.map((a) => a.id)
      for (const id of ids) {
        await api.checkAccount(id).catch(() => null)
      }
      await get().loadAll()
    } finally {
      set({ isRefreshing: false })
    }
  },

  loadActivity: async (limit?: number) => {
    const activity = await api.activity(limit ?? 500)
    set({ activity })
  },

  clearActivity: async () => {
    await api.clearActivity()
    set({ activity: [] })
  },

  loginCapture: async (body) => {
    const account = await api.loginCapture(body)
    await get().loadAll()
    return account
  },

  batchLoginCapture: async (items) => {
    const res = await api.batchLogin(items)
    await get().loadAll()
    await get().loadTasks()
    return res
  },

  loadGroups: async () => {
    const groups = await api.listGroups()
    set({ groups })
  },

  createGroup: async (body) => {
    await api.createGroup(body)
    await get().loadAll()
  },

  removeGroup: async (id) => {
    await api.deleteGroup(id)
    await get().loadAll()
  },

  createTag: async (body) => {
    await api.createTag(body)
    await get().loadAll()
  },

  removeTag: async (id) => {
    await api.deleteTag(id)
    await get().loadAll()
  },

  loadProxies: async () => {
    const proxies = await api.listProxies()
    set({ proxies })
  },

  createProxy: async (body) => {
    await api.createProxy(body)
    await get().loadProxies()
  },

  removeProxy: async (id) => {
    await api.deleteProxy(id)
    await get().loadProxies()
    await get().loadAll()
  },

  checkProxy: async (id) => {
    const res = await api.checkProxy(id)
    await get().loadProxies()
    return res
  },

  checkAllProxies: async () => {
    await api.checkAllProxies()
    await get().loadProxies()
    await get().loadTasks()
  },

  pickProxy: async (strategy) => {
    const res = await api.pickProxy(strategy)
    return res.proxy ?? null
  },

  loadWebhooks: async () => {
    const res = await api.listWebhooks()
    set({ webhooks: res.webhooks })
  },

  createWebhook: async (body) => {
    await api.createWebhook(body)
    await get().loadWebhooks()
  },

  removeWebhook: async (id) => {
    await api.deleteWebhook(id)
    await get().loadWebhooks()
  },

  testWebhook: async (id, message) => {
    const res = await api.testWebhook(id, message)
    await get().loadWebhooks()
    return res
  },

  loadMachineIds: async () => {
    const res = await api.listMachineIds()
    set({ machineIds: res })
  },

  createMachineId: async (body) => {
    await api.createMachineId(body)
    await get().loadMachineIds()
    await get().loadAll()
  },

  removeMachineId: async (id) => {
    await api.deleteMachineId(id)
    await get().loadMachineIds()
  },

  loadTasks: async () => {
    const res = await api.listTasks()
    set({ tasks: res })
  },

  runDiagnostics: async () => {
    return api.runDiagnostics()
  },

  importAccounts: async (items) => {
    const res = await api.importAccounts(items)
    await get().loadAll()
    return res
  },

  importConfig: async (data, passphrase) => {
    const res = await api.importConfig(data, passphrase)
    await get().loadAll()
    await get().loadProxies()
    await get().loadWebhooks()
    return res.counts ?? {}
  },

  schedulerTick: async () => {
    await api.schedulerTick()
    await get().loadAll()
  },
}))

export function applyTheme(theme: string, dark: boolean): void {
  const root = document.documentElement
  root.className = `theme-${theme}`
  root.classList.toggle('dark', dark)
}

// Derived helpers (plain functions, used with useStore(s => ...))
export function getFilteredAccounts(accounts: Account[], filter: Store['filter']): Account[] {
  let list = accounts
  if (filter.search) {
    const q = filter.search.toLowerCase()
    list = list.filter(
      (a) =>
        a.email.toLowerCase().includes(q) ||
        (a.nickname ?? '').toLowerCase().includes(q) ||
        a.planTitle?.toLowerCase().includes(q),
    )
  }
  if (filter.status !== 'all') {
    list = list.filter((a) => a.status === filter.status)
  }
  if (filter.groupId === 'ungrouped') {
    list = list.filter((a) => !a.groupId)
  } else if (filter.groupId !== 'all') {
    list = list.filter((a) => a.groupId === filter.groupId)
  }
  if (filter.tagIds.length > 0) {
    list = list.filter((a) => filter.tagIds.every((t) => a.tags.includes(t)))
  }
  return list
}

export function getUsageStats(accounts: Account[]): {
  totalLimit: number
  totalUsed: number
  remaining: number
  percentUsed: number
  validCount: number
} {
  let totalLimit = 0
  let totalUsed = 0
  let validCount = 0
  for (const a of accounts) {
    if (a.status === 'active' && a.acuLimit > 0) {
      totalLimit += a.acuLimit
      totalUsed += a.acuUsed
      validCount++
    }
  }
  return {
    totalLimit,
    totalUsed,
    remaining: totalLimit - totalUsed,
    percentUsed: totalLimit > 0 ? (totalUsed / totalLimit) * 100 : 0,
    validCount,
  }
}
