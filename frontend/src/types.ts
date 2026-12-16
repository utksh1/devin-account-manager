// Shared types for the Devin Account Manager frontend.

export type AccountStatus = 'active' | 'expired' | 'error' | 'unknown'

export interface Account {
  id: string
  email: string
  nickname?: string | null
  userId?: string | null
  plan: string
  planTitle?: string | null
  sessionToken?: string | null
  sessionUserId?: string | null
  status: AccountStatus
  lastError?: string | null
  isActive: boolean
  groupId?: string | null
  proxyId?: string | null
  machineId?: string | null
  acuUsed: number
  acuLimit: number
  planExpiresAt?: number | null
  daysRemaining?: number | null
  lastCheckedAt?: number | null
  lastUsedAt?: number | null
  createdAt: number
  updatedAt: number
  tags: string[]
}

export interface Group {
  id: string
  name: string
  description?: string | null
  color?: string | null
  sortOrder: number
  createdAt: number
}

export interface Tag {
  id: string
  name: string
  color: string
}

export interface ActivityEntry {
  id: number
  ts: number
  level: string
  event: string
  accountId?: string | null
  message: string
}

export interface Stats {
  total: number
  active: number
  error: number
  expiringSoon: number
  highUsage: number
}

export interface Settings {
  theme: string
  darkMode: boolean
  privacyMode: boolean
  language: string
  checkIntervalSecs: number
  autoSwitch: boolean
  acuWarnThreshold: number
  schedulerEnabled?: boolean
  [key: string]: unknown
}

export type ProxyStatus = 'untested' | 'testing' | 'alive' | 'dead' | 'slow'

export interface Proxy {
  id: string
  label?: string | null
  protocol: string
  host: string
  port: number
  username?: string | null
  password?: string | null
  status: ProxyStatus
  latencyMs?: number | null
  lastTestedAt?: number | null
  lastError?: string | null
  usedCount: number
  failCount: number
  lastUsedAt?: number | null
  enabled: boolean
  createdAt: number
}

export type WebhookKind =
  | 'dingtalk'
  | 'wechat-work'
  | 'feishu'
  | 'telegram'
  | 'discord'
  | 'slack'
  | 'custom'

export type WebhookEvent =
  | 'batch-completed'
  | 'batch-error'
  | 'account-switched'
  | 'account-expired'
  | 'check-failed'
  | 'login-success'
  | 'login-failed'

export interface Webhook {
  id: string
  kind: WebhookKind | string
  url: string
  label?: string | null
  enabled: boolean
  telegramChatId?: string | null
  customTemplate?: string | null
  events: string[]
  lastStatus?: string | null
  lastSentAt?: number | null
  createdAt: number
}

export interface WebhookEventInfo {
  value: WebhookEvent
  label: string
}

export interface Task {
  id: string
  kind: string
  status: string
  progress: number
  total: number
  done: number
  failed: number
  message?: string | null
  createdAt: number
  updatedAt: number
}

export interface MachineId {
  id: string
  value: string
  accountId?: string | null
  label?: string | null
  createdAt: number
}

export interface DiagResult {
  name: string
  ok: boolean
  latencyMs?: number | null
  detail: string
}

export interface DiagnosticsReport {
  overallOk: boolean
  checks: DiagResult[]
}

export type PageType =
  | 'home'
  | 'accounts'
  | 'registration'
  | 'proxies'
  | 'webhooks'
  | 'machineIds'
  | 'activity'
  | 'tasks'
  | 'diagnostics'
  | 'settings'
  | 'about'
