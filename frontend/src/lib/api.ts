// REST client for the Rust backend. All calls are same-origin.
import type {
  Account, ActivityEntry, DiagnosticsReport, Group, MachineId, Proxy,
  Settings, Stats, Tag, Task, Webhook, WebhookEventInfo,
} from '@/types'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body?.error) detail = body.error
    } catch { /* keep status text */ }
    throw new Error(detail)
  }
  return res.json()
}

export const api = {
  // ---- accounts ----
  listAccounts: () =>
    req<{ accounts: Account[] }>('/api/accounts').then((r) => r.accounts),

  getAccount: (id: string) =>
    req<{ account: Account }>(`/api/accounts/${id}`).then((r) => r.account),

  createAccount: (body: Partial<Account> & { email: string }) =>
    req<{ account: Account }>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.account),

  updateAccount: (id: string, body: Record<string, unknown>) =>
    req<{ account: Account }>(`/api/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }).then((r) => r.account),

  deleteAccount: (id: string) =>
    req<{ ok: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),

  switchAccount: (id: string) =>
    req<{ ok: boolean; activeAccountId: string }>(`/api/accounts/${id}/switch`, {
      method: 'POST',
    }),

  checkAccount: (id: string) =>
    req<{ account: Account }>(`/api/accounts/${id}/check`, { method: 'POST' }).then((r) => r.account),

  checkAllAccounts: () =>
    req<{ ok: boolean; task: string; done: number; failed: number }>('/api/accounts/check-all', {
      method: 'POST',
    }),

  loginCapture: (body: {
    email: string
    password?: string
    sessionToken?: string
    nickname?: string
    groupId?: string
    proxyId?: string
  }) =>
    req<{ account: Account }>('/api/accounts/login-capture', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.account),

  batchLogin: (accounts: { email: string; password?: string; sessionToken?: string }[]) =>
    req<{ success: number; failed: number; errors: string[]; task: string }>('/api/accounts/batch-login', {
      method: 'POST',
      body: JSON.stringify({ accounts }),
    }),

  importAccounts: (accounts: unknown[]) =>
    req<{ success: number; failed: number; errors: string[] }>('/api/accounts/import', {
      method: 'POST',
      body: JSON.stringify({ accounts }),
    }),

  importConfig: (data: string, passphrase?: string) =>
    req<{ ok: boolean; counts: Record<string, number> }>('/api/accounts/config-import', {
      method: 'POST',
      body: JSON.stringify({ data, passphrase }),
    }),

  // raw export (JSON body, or encrypted blob with passphrase)
  rawExport: (passphrase?: string) =>
    fetch(`/api/accounts/export${passphrase ? `?passphrase=${encodeURIComponent(passphrase)}` : ''}`).then((r) =>
      r.json(),
    ),

  // ---- stats / activity / settings ----
  stats: () => req<Stats>('/api/stats'),

  activity: (limit = 200, opts?: { q?: string; level?: string; event?: string }) => {
    const p = new URLSearchParams({ limit: String(limit) })
    if (opts?.q) p.set('q', opts.q)
    if (opts?.level && opts.level !== 'all') p.set('level', opts.level)
    if (opts?.event) p.set('event', opts.event)
    return req<{ activity: ActivityEntry[] }>(`/api/activity?${p}`).then((r) => r.activity)
  },

  clearActivity: () => req<{ ok: boolean }>('/api/activity', { method: 'DELETE' }),

  getSettings: () => req<Settings>('/api/settings'),
  updateSettings: (body: Partial<Record<string, unknown>>) =>
    req<{ ok: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),

  schedulerTick: () => req<{ ok: boolean }>('/api/scheduler/tick', { method: 'POST' }),

  // ---- groups / tags ----
  listGroups: () => req<{ groups: Group[] }>('/api/groups').then((r) => r.groups),
  createGroup: (body: Pick<Group, 'name'> & Partial<Group>) =>
    req<{ id: string }>('/api/groups', { method: 'POST', body: JSON.stringify(body) }),
  deleteGroup: (id: string) => req<{ ok: boolean }>(`/api/groups/${id}`, { method: 'DELETE' }),

  listTags: () => req<{ tags: Tag[] }>('/api/tags').then((r) => r.tags),
  createTag: (body: Pick<Tag, 'name' | 'color'>) =>
    req<{ id: string }>('/api/tags', { method: 'POST', body: JSON.stringify(body) }),
  deleteTag: (id: string) => req<{ ok: boolean }>(`/api/tags/${id}`, { method: 'DELETE' }),

  // ---- proxies ----
  listProxies: () => req<{ proxies: Proxy[] }>('/api/proxies').then((r) => r.proxies),
  createProxy: (body: {
    host: string
    port: number
    protocol?: string
    label?: string
    username?: string
    password?: string
  }) => req<{ id: string }>('/api/proxies', { method: 'POST', body: JSON.stringify(body) }),
  deleteProxy: (id: string) => req<{ ok: boolean }>(`/api/proxies/${id}`, { method: 'DELETE' }),
  checkProxy: (id: string) =>
    req<{ ok: boolean; latencyMs?: number; error?: string }>(`/api/proxies/${id}/check`, {
      method: 'POST',
    }),
  checkAllProxies: () =>
    req<{ ok: boolean; alive: number; total: number; task: string }>('/api/proxies/check-all', {
      method: 'POST',
    }),
  pickProxy: (strategy: string) =>
    req<{ proxy: Proxy | null; strategy: string }>(`/api/proxies/pick?strategy=${strategy}`),

  // ---- webhooks ----
  listWebhooks: () =>
    req<{ webhooks: Webhook[]; events: WebhookEventInfo[] }>('/api/webhooks'),
  createWebhook: (body: {
    kind: string
    url: string
    label?: string
    telegramChatId?: string
    customTemplate?: string
    events: string[]
  }) => req<{ id: string }>('/api/webhooks', { method: 'POST', body: JSON.stringify(body) }),
  deleteWebhook: (id: string) => req<{ ok: boolean }>(`/api/webhooks/${id}`, { method: 'DELETE' }),
  testWebhook: (id: string, message: string) =>
    req<{ ok: boolean; detail: string }>(`/api/webhooks/${id}/test`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  // ---- machine ids ----
  listMachineIds: () =>
    req<{ machineIds: MachineId[] }>('/api/machine-ids').then((r) => r.machineIds),
  createMachineId: (body: { value?: string; label?: string; bindAccountId?: string }) =>
    req<{ id: string; value: string }>('/api/machine-ids', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteMachineId: (id: string) =>
    req<{ ok: boolean }>(`/api/machine-ids/${id}`, { method: 'DELETE' }),

  // ---- tasks ----
  listTasks: () => req<{ tasks: Task[] }>('/api/tasks').then((r) => r.tasks),

  // ---- diagnostics ----
  runDiagnostics: () => req<DiagnosticsReport>('/api/diagnostics', { method: 'POST' }),
}
