import { describe, it, expect, vi, beforeEach } from 'vitest'

// mock the api module so store tests don't hit network
vi.mock('@/lib/api', () => ({
  api: {
    listAccounts: vi.fn(),
    listGroups: vi.fn(),
    listTags: vi.fn(),
    stats: vi.fn(),
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    createAccount: vi.fn(),
    updateAccount: vi.fn(),
    deleteAccount: vi.fn(),
    switchAccount: vi.fn(),
    checkAccount: vi.fn(),
    checkAllAccounts: vi.fn(),
    loginCapture: vi.fn(),
    batchLogin: vi.fn(),
    importAccounts: vi.fn(),
    importConfig: vi.fn(),
    clearActivity: vi.fn(),
    activity: vi.fn(),
    listProxies: vi.fn(),
    createProxy: vi.fn(),
    deleteProxy: vi.fn(),
    checkProxy: vi.fn(),
    checkAllProxies: vi.fn(),
    pickProxy: vi.fn(),
    listWebhooks: vi.fn(),
    createWebhook: vi.fn(),
    deleteWebhook: vi.fn(),
    testWebhook: vi.fn(),
    listMachineIds: vi.fn(),
    createMachineId: vi.fn(),
    deleteMachineId: vi.fn(),
    listTasks: vi.fn(),
    runDiagnostics: vi.fn(),
    schedulerTick: vi.fn(),
  },
}))

import { useStore, getFilteredAccounts, getUsageStats, applyTheme } from '@/store/useStore'
import type { Account } from '@/types'

const acc = (over: Partial<Account> = {}): Account => ({
  id: 'a1',
  email: 'alice@example.com',
  nickname: null,
  userId: null,
  plan: 'Free',
  planTitle: null,
  sessionToken: 'auth1=xyz',
  sessionUserId: null,
  status: 'active',
  lastError: null,
  isActive: false,
  groupId: null,
  proxyId: null,
  machineId: null,
  acuUsed: 0,
  acuLimit: 0,
  planExpiresAt: null,
  daysRemaining: null,
  lastCheckedAt: null,
  lastUsedAt: null,
  createdAt: 1,
  updatedAt: 1,
  tags: [],
  ...over,
})

beforeEach(() => {
  useStore.setState({
    accounts: [],
    selectedIds: new Set(),
    filter: { search: '', status: 'all', groupId: 'all', tagIds: [] },
  })
})

describe('getFilteredAccounts', () => {
  const list = [
    acc({ id: 'a', email: 'alice@x.io', nickname: 'Ali', tags: ['t1'], status: 'active' }),
    acc({ id: 'b', email: 'bob@x.io', status: 'expired', groupId: 'g1' }),
    acc({ id: 'c', email: 'carol@x.io', status: 'active', tags: ['t1', 't2'] }),
  ]

  it('returns all with empty filter', () => {
    expect(getFilteredAccounts(list, { search: '', status: 'all', groupId: 'all', tagIds: [] })).toHaveLength(3)
  })

  it('searches email and nickname', () => {
    expect(
      getFilteredAccounts(list, { search: 'alice', status: 'all', groupId: 'all', tagIds: [] }),
    ).toHaveLength(1)
    expect(
      getFilteredAccounts(list, { search: 'ali', status: 'all', groupId: 'all', tagIds: [] }),
    ).toHaveLength(1)
  })

  it('filters by status', () => {
    expect(
      getFilteredAccounts(list, { search: '', status: 'expired', groupId: 'all', tagIds: [] }),
    ).toHaveLength(1)
  })

  it('filters by group and ungrouped', () => {
    expect(
      getFilteredAccounts(list, { search: '', status: 'all', groupId: 'g1', tagIds: [] }),
    ).toHaveLength(1)
    expect(
      getFilteredAccounts(list, { search: '', status: 'all', groupId: 'ungrouped', tagIds: [] }),
    ).toHaveLength(2)
  })

  it('requires all tag filters (AND)', () => {
    expect(
      getFilteredAccounts(list, { search: '', status: 'all', groupId: 'all', tagIds: ['t1'] }),
    ).toHaveLength(2)
    expect(
      getFilteredAccounts(list, { search: '', status: 'all', groupId: 'all', tagIds: ['t1', 't2'] }),
    ).toHaveLength(1)
  })
})

describe('getUsageStats', () => {
  it('aggregates only active accounts with limits', () => {
    const list = [
      acc({ status: 'active', acuUsed: 30, acuLimit: 100 }),
      acc({ status: 'expired', acuUsed: 50, acuLimit: 100 }), // ignored
      acc({ status: 'active', acuUsed: 0, acuLimit: 0 }), // no limit → ignored
    ]
    const s = getUsageStats(list)
    expect(s.validCount).toBe(1)
    expect(s.totalLimit).toBe(100)
    expect(s.totalUsed).toBe(30)
    expect(s.remaining).toBe(70)
    expect(s.percentUsed).toBeCloseTo(30)
  })

  it('empty list → zeros', () => {
    const s = getUsageStats([])
    expect(s.percentUsed).toBe(0)
  })
})

describe('useStore selection', () => {
  it('toggleSelect adds and removes', () => {
    const { toggleSelect } = useStore.getState()
    toggleSelect('x')
    expect(useStore.getState().selectedIds.has('x')).toBe(true)
    toggleSelect('x')
    expect(useStore.getState().selectedIds.has('x')).toBe(false)
  })

  it('selectAll replaces, deselectAll clears', () => {
    useStore.getState().selectAll(['a', 'b'])
    expect(useStore.getState().selectedIds.size).toBe(2)
    useStore.getState().deselectAll()
    expect(useStore.getState().selectedIds.size).toBe(0)
  })
})

describe('applyTheme', () => {
  it('sets theme class and dark toggle', () => {
    applyTheme('purple', false)
    expect(document.documentElement.className).toContain('theme-purple')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    applyTheme('purple', true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    // restore
    applyTheme('blue', false)
  })
})

describe('store loadAll', () => {
  it('loads accounts/groups/tags/stats and computes active', async () => {
    const { api } = await import('@/lib/api')
    ;(api.listAccounts as ReturnType<typeof vi.fn>).mockResolvedValue([
      acc({ id: 'one', isActive: true }),
      acc({ id: 'two' }),
    ])
    ;(api.listGroups as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 'g', name: 'G', sortOrder: 0, createdAt: 1 }])
    ;(api.listTags as ReturnType<typeof vi.fn>).mockResolvedValue([])
    ;(api.stats as ReturnType<typeof vi.fn>).mockResolvedValue({ total: 2, active: 1, error: 0, expiringSoon: 0, highUsage: 0 })

    await useStore.getState().loadAll()
    expect(useStore.getState().accounts).toHaveLength(2)
    expect(useStore.getState().activeAccountId).toBe('one')
    expect(useStore.getState().stats?.total).toBe(2)
  })

  it('loadAll swallows errors', async () => {
    const { api } = await import('@/lib/api')
    ;(api.listAccounts as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'))
    ;(api.listGroups as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'))
    ;(api.listTags as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'))
    ;(api.stats as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'))
    await expect(useStore.getState().loadAll()).resolves.toBeUndefined()
    expect(useStore.getState().isLoading).toBe(false)
  })
})

describe('store settings', () => {
  it('loadSettings applies theme/dark/privacy', async () => {
    const { api } = await import('@/lib/api')
    ;(api.getSettings as ReturnType<typeof vi.fn>).mockResolvedValue({
      theme: 'emerald',
      darkMode: true,
      privacyMode: true,
      language: 'en',
      checkIntervalSecs: 0,
      autoSwitch: false,
      acuWarnThreshold: 80,
    })
    await useStore.getState().loadSettings()
    expect(useStore.getState().theme).toBe('emerald')
    expect(useStore.getState().darkMode).toBe(true)
    expect(useStore.getState().privacyMode).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    // cleanup
    applyTheme('blue', false)
  })

  it('setPrivacyMode persists', async () => {
    const { api } = await import('@/lib/api')
    ;(api.updateSettings as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true })
    ;(api.getSettings as ReturnType<typeof vi.fn>).mockResolvedValue({
      theme: 'blue', darkMode: false, privacyMode: true, language: 'en',
      checkIntervalSecs: 0, autoSwitch: false, acuWarnThreshold: 80,
    })
    useStore.getState().setPrivacyMode(true)
    await new Promise((r) => setTimeout(r, 0))
    expect(useStore.getState().privacyMode).toBe(true)
  })
})
