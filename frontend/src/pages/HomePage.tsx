import { useMemo } from 'react'
import {
  Users, CheckCircle, AlertTriangle, Clock, Zap, TrendingUp, Activity as ActivityIcon,
  BarChart3, ChevronRight, Ban, Info,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui'
import { useStore, getUsageStats } from '@/store/useStore'
import { cn, formatAcu, maskEmail } from '@/lib/utils'

const EXPIRE_WARN_DAYS = 7
const QUOTA_WARN_RATIO = 0.9

export function HomePage({ onNavigate }: { onNavigate: (p: 'accounts') => void }) {
  const { accounts, stats, privacyMode, activeAccountId, setFilter } = useStore()

  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? null

  const usage = useMemo(() => getUsageStats(accounts), [accounts])

  const warnings = useMemo(() => {
    const expired: typeof accounts = []
    const expiring: typeof accounts = []
    const quotaHigh: typeof accounts = []
    for (const a of accounts) {
      if (a.status === 'expired' || a.status === 'error') {
        expired.push(a)
        continue
      }
      if (a.daysRemaining !== null && a.daysRemaining !== undefined && a.daysRemaining <= EXPIRE_WARN_DAYS) {
        expiring.push(a)
      }
      if (a.status === 'active' && a.acuLimit > 0 && a.acuUsed / a.acuLimit >= QUOTA_WARN_RATIO) {
        quotaHigh.push(a)
      }
    }
    return { expired, expiring, quotaHigh }
  }, [accounts])

  const jumpToAccounts = (patch: Record<string, unknown>) => {
    setFilter({ groupId: 'all', search: '', status: 'all' })
    onNavigate('accounts')
    void patch // filters are extended incrementally via setFilter after navigation
  }

  const statCards = [
    { label: 'Total Accounts', value: stats?.total ?? accounts.length, icon: Users, color: 'text-blue-500', bg: 'bg-blue-500/10' },
    { label: 'Active', value: stats?.active ?? 0, icon: CheckCircle, color: 'text-green-500', bg: 'bg-green-500/10' },
    { label: 'Expired / Error', value: stats?.error ?? 0, icon: AlertTriangle, color: 'text-red-500', bg: 'bg-red-500/10' },
    { label: 'Expiring Soon', value: stats?.expiringSoon ?? 0, icon: Clock, color: 'text-amber-500', bg: 'bg-amber-500/10' },
  ]

  const warnRows = [
    {
      key: 'expired',
      list: warnings.expired,
      icon: Ban,
      iconBg: 'bg-red-500/10',
      iconColor: 'text-red-500',
      label: 'Expired / Error',
      hint: 'Session needs re-login',
    },
    {
      key: 'expiring',
      list: warnings.expiring,
      icon: Clock,
      iconBg: 'bg-amber-500/10',
      iconColor: 'text-amber-500',
      label: `Expiring (≤${EXPIRE_WARN_DAYS}d)`,
      hint: 'Renew soon',
    },
    {
      key: 'quota',
      list: warnings.quotaHigh,
      icon: Zap,
      iconBg: 'bg-orange-500/10',
      iconColor: 'text-orange-500',
      label: `ACU ≥${Math.round(QUOTA_WARN_RATIO * 100)}%`,
      hint: 'Almost exhausted',
    },
  ].filter((r) => r.list.length > 0)

  return (
    <div className="flex-1 p-6 space-y-6 overflow-auto">
      {/* Hero */}
      <div className="page-hero p-6">
        <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-primary/20 to-transparent rounded-full blur-2xl" />
        <div className="absolute bottom-0 left-0 w-24 h-24 bg-gradient-to-tr from-primary/20 to-transparent rounded-full blur-2xl" />
        <div className="relative flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl gradient-bg-primary flex items-center justify-center font-bold text-2xl">
            D
          </div>
          <div>
            <h1 className="text-2xl font-bold text-primary">Devin Account Manager</h1>
            <p className="text-muted-foreground">Manage your Devin accounts, usage, and sessions in one place</p>
          </div>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statCards.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="hover-lift">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${stat.bg}`}>
                    <Icon className={`h-5 w-5 ${stat.color}`} />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{stat.value}</p>
                    <p className="text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Attention needed */}
      {warnRows.length > 0 && (
        <Card className="hover-lift border-amber-500/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/10">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              </div>
              Attention Needed
              <span className="text-xs font-normal text-muted-foreground">
                Accounts that need a session refresh
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {warnRows.map((row) => {
              const Icon = row.icon
              const preview = row.list
                .slice(0, 3)
                .map((a) => (privacyMode ? maskEmail(a.email) : a.email))
                .join(', ')
              const more = row.list.length > 3 ? ` +${row.list.length - 3} more` : ''
              return (
                <button
                  key={row.key}
                  onClick={() => jumpToAccounts({})}
                  className="w-full flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted transition-colors text-left group"
                >
                  <div className={cn('p-2 rounded-lg shrink-0', row.iconBg)}>
                    <Icon className={cn('h-4 w-4', row.iconColor)} />
                  </div>
                  <div className="flex items-baseline gap-2 shrink-0">
                    <span className="text-lg font-bold tabular-nums">{row.list.length}</span>
                    <span className="text-sm font-medium">{row.label}</span>
                  </div>
                  <span className="text-xs text-muted-foreground truncate flex-1 min-w-0">
                    {preview}
                    {more}
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* Usage stats */}
      {usage.validCount > 0 && (
        <Card className="hover-lift">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <BarChart3 className="h-4 w-4 text-primary" />
              </div>
              ACU Usage Stats
              <span className="text-xs font-normal text-muted-foreground">
                ({usage.validCount} valid accounts)
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <div className="p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2 mb-1">
                  <TrendingUp className="h-4 w-4 text-blue-500" />
                  <span className="text-xs text-muted-foreground">Total Limit</span>
                </div>
                <p className="text-xl font-bold">{formatAcu(usage.totalLimit)}</p>
              </div>
              <div className="p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2 mb-1">
                  <ActivityIcon className="h-4 w-4 text-orange-500" />
                  <span className="text-xs text-muted-foreground">Used</span>
                </div>
                <p className="text-xl font-bold">{formatAcu(usage.totalUsed)}</p>
              </div>
              <div className="p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2 mb-1">
                  <Zap className="h-4 w-4 text-green-500" />
                  <span className="text-xs text-muted-foreground">Remaining</span>
                </div>
                <p className="text-xl font-bold text-green-600">{formatAcu(usage.remaining)}</p>
              </div>
              <div className="p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2 mb-1">
                  <BarChart3 className="h-4 w-4 text-purple-500" />
                  <span className="text-xs text-muted-foreground">Usage %</span>
                </div>
                <p className="text-xl font-bold">{usage.percentUsed.toFixed(1)}%</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Overall Progress</span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">
                    {formatAcu(usage.totalUsed)} / {formatAcu(usage.totalLimit)}
                  </span>
                  <span
                    className={cn(
                      'font-bold px-2 py-0.5 rounded-md',
                      usage.percentUsed >= 80 && 'bg-orange-500/15 text-orange-600',
                      usage.percentUsed >= 50 && usage.percentUsed < 80 && 'bg-yellow-500/15 text-yellow-600',
                      usage.percentUsed < 50 && 'bg-green-500/15 text-green-600',
                    )}
                  >
                    {usage.percentUsed.toFixed(1)}%
                  </span>
                </span>
              </div>
              <div className="relative h-3 bg-muted rounded-full overflow-hidden">
                <div
                  className={cn(
                    'absolute inset-y-0 left-0 transition-all',
                    usage.percentUsed >= 80 && 'bg-orange-500',
                    usage.percentUsed >= 50 && usage.percentUsed < 80 && 'bg-yellow-500',
                    usage.percentUsed < 50 && 'bg-green-500',
                  )}
                  style={{ width: `${Math.min(usage.percentUsed, 100)}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Current account */}
      {activeAccount && (
        <Card className="hover-lift bg-gradient-to-r from-primary/5 to-primary/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              Current Account
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                  {(activeAccount.nickname || activeAccount.email || '?')[0].toUpperCase()}
                </div>
                <div>
                  <p className="font-medium">{activeAccount.nickname || activeAccount.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {privacyMode ? maskEmail(activeAccount.email) : activeAccount.email}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium text-white bg-primary">
                {activeAccount.planTitle || activeAccount.plan}
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">ACU Usage</p>
                <p className="text-sm font-medium">
                  {formatAcu(activeAccount.acuUsed)} / {activeAccount.acuLimit > 0 ? formatAcu(activeAccount.acuLimit) : '∞'}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Days Left</p>
                <p className="text-sm font-medium">
                  {activeAccount.daysRemaining !== null && activeAccount.daysRemaining !== undefined
                    ? `${activeAccount.daysRemaining} days`
                    : '—'}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Status</p>
                <p className="text-sm font-medium capitalize">{activeAccount.status}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Last Checked</p>
                <p className="text-sm font-medium">
                  {activeAccount.lastCheckedAt
                    ? new Date(activeAccount.lastCheckedAt).toLocaleDateString()
                    : 'never'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Getting started / tips */}
      <Card className="hover-lift">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <Info className="h-4 w-4 text-primary" />
            </div>
            How it works
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li className="flex items-start gap-2">
              <span className="text-primary">•</span>
              Add an account with its <code className="text-[11px] px-1 bg-muted rounded">auth1</code> session
              cookie from app.devin.ai (DevTools → Application → Cookies).
            </li>
            <li className="flex items-start gap-2">
              <span className="text-primary">•</span>
              Click <strong className="text-foreground">Check</strong> on a card to fetch the current plan and
              ACU usage from Devin's API and verify the session.
            </li>
            <li className="flex items-start gap-2">
              <span className="text-primary">•</span>
              Organize accounts with colored groups and tags; switch the active account with the power button.
            </li>
            <li className="flex items-start gap-2">
              <span className="text-primary">•</span>
              Use privacy mode (top bar) to mask emails; toggle dark mode and theme color in Settings.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
