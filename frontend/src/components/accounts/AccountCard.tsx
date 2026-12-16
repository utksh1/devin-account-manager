import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check, Power, RefreshCw, Copy, Edit, Trash2, AlertTriangle, AlertCircle,
  Clock, KeyRound, Info, FolderOpen, ExternalLink,
} from 'lucide-react'
import { Card, CardContent, Badge, Button } from '@/components/ui'
import { useStore } from '@/store/useStore'
import { cn, maskEmail, maskText, formatAcu, PLAN_COLORS, toRgba } from '@/lib/utils'
import type { Account, AccountStatus } from '@/types'

const STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Active',
  expired: 'Expired',
  error: 'Error',
  unknown: 'Unknown',
}

const STATUS_CLS: Record<AccountStatus, string> = {
  active: 'text-success bg-success/10',
  expired: 'text-warning bg-warning/10',
  error: 'text-destructive bg-destructive/10',
  unknown: 'text-muted-foreground bg-muted',
}

export const AccountCard = memo(function AccountCard({
  account,
  isSelected,
  onEdit,
  onShowDetail,
}: {
  account: Account
  isSelected: boolean
  onEdit: () => void
  onShowDetail: () => void
}) {
  const {
    switchAccount,
    removeAccount,
    checkAccount,
    toggleSelect,
    privacyMode,
    tags,
    groups,
  } = useStore()

  const [isChecking, setIsChecking] = useState(false)
  const [copied, setCopied] = useState(false)

  const isExpiringSoon = account.daysRemaining !== null && account.daysRemaining !== undefined && account.daysRemaining <= 7
  const pct = account.acuLimit > 0 ? account.acuUsed / account.acuLimit : 0
  const isHighUsage = pct > 0.8
  const isCritical = pct > 1

  const accountTags = account.tags
    .map((id) => tags.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => !!t)
  const accountGroup = account.groupId ? groups.find((g) => g.id === account.groupId) : undefined

  const displayName = account.nickname || account.email

  const handleCheck = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsChecking(true)
    try {
      await checkAccount(account.id)
    } finally {
      setIsChecking(false)
    }
  }

  const handleCopyToken = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const token = account.sessionToken
    if (!token) return
    await navigator.clipboard.writeText(token)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (confirm(`Delete account ${displayName}?`)) {
      void removeAccount(account.id)
    }
  }

  const handleSwitch = async (e: React.MouseEvent) => {
    e.stopPropagation()
    await switchAccount(account.id)
  }

  // Unauthorized (expired/error) card styling
  const isUnauthorized = account.status === 'expired' || account.status === 'error'
  const unauthorizedStyle: React.CSSProperties = isUnauthorized && !account.isActive ? {
    backgroundColor: 'var(--card-unauthorized-bg)',
    borderColor: 'var(--card-unauthorized-border)',
    boxShadow: '0 0 0 1px var(--card-unauthorized-ring), 0 4px 20px -2px var(--card-unauthorized-shadow)',
  } : {}

  // Tag ring style (from Kiro)
  const glowStyle: React.CSSProperties = accountTags.length > 0 && !account.isActive && !isUnauthorized
    ? {
        background: `linear-gradient(var(--card-solid), var(--card-solid)) padding-box, linear-gradient(135deg, ${accountTags.map((t) => t.color).join(', ')}) border-box`,
        border: '1.5px solid transparent',
        boxShadow: '0 4px 12px -2px rgba(0, 0, 0, 0.05)',
      }
    : {}

  const finalStyle = account.isActive ? {
    boxShadow: '0 8px 24px -4px var(--card-active-shadow)',
  } : isUnauthorized ? unauthorizedStyle : glowStyle

  return (
    <Card
      className={cn(
        'relative cursor-pointer h-full flex flex-col overflow-hidden bg-solid-card',
        !account.isActive && !isUnauthorized && 'hover-lift',
        account.isActive && 'border-transparent active-glow-border',
        isUnauthorized && !account.isActive && 'border-destructive/50',
        accountTags.length > 0 && !account.isActive && !isUnauthorized && 'border-transparent',
      )}
      style={finalStyle}
      onClick={() => toggleSelect(account.id)}
    >
      {isSelected && !account.isActive && !isUnauthorized && (
        <div className="absolute inset-0 pointer-events-none rounded-[inherit] ring-2 ring-inset ring-primary/60 bg-primary/[0.08] z-10" />
      )}

      <CardContent className="p-4 flex-1 flex flex-col gap-3 overflow-hidden">
        {/* Header: checkbox + name */}
        <div className="flex gap-3 items-start">
          <div
            className={cn(
              'w-5 h-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0 mt-0.5 cursor-pointer',
              isSelected
                ? 'bg-primary border-primary text-primary-foreground'
                : 'border-muted-foreground/30 hover:border-primary',
            )}
            onClick={(e) => {
              e.stopPropagation()
              toggleSelect(account.id)
            }}
          >
            {isSelected && <Check className="h-3.5 w-3.5" />}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3
                className="font-semibold text-sm truncate cursor-pointer transition-colors hover:text-primary"
                title={`${displayName}`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (account.email) {
                    void navigator.clipboard.writeText(account.email)
                  }
                }}
              >
                {privacyMode ? maskText(displayName) : displayName}
              </h3>
              <div
                className={cn(
                  'text-[10px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1 flex-shrink-0',
                  STATUS_CLS[account.status],
                )}
              >
                {isUnauthorized && <AlertCircle className="h-3 w-3" />}
                {STATUS_LABELS[account.status]}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-xs text-muted-foreground truncate">
                {privacyMode ? maskEmail(account.email) : account.email}
              </span>
              {accountGroup && (
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1"
                  style={{
                    color: accountGroup.color ?? undefined,
                    backgroundColor: accountGroup.color ? toRgba(accountGroup.color, 0.12) : undefined,
                  }}
                >
                  <FolderOpen className="w-3 h-3" />
                  {accountGroup.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Badges row */}
        <div className="flex items-center gap-2 flex-wrap">
          <Badge
            className={cn('text-white text-[10px] h-5 px-2 border-0', PLAN_COLORS[account.plan] ?? 'bg-gray-500')}
          >
            {account.planTitle || account.plan}
          </Badge>
          {account.sessionToken ? (
            <Badge variant="outline" className="text-[10px] h-5 px-2">
              Session
            </Badge>
          ) : (
            <Badge variant="warning" className="text-[10px] h-5 px-2">
              No token
            </Badge>
          )}
          {account.isActive && (
            <Badge className="text-white h-5 px-2 bg-success border-0">Active</Badge>
          )}
        </div>

        {/* Usage section */}
        <div className="bg-muted/30 p-3 rounded-lg space-y-2 border border-border/50">
          <div className="flex justify-between items-end text-xs">
            <span className="text-muted-foreground font-medium">ACU Usage</span>
            <span
              className={cn(
                'font-mono font-medium tabular-nums',
                isCritical ? 'text-destructive' : isHighUsage ? 'text-warning' : 'text-foreground',
              )}
            >
              {account.acuLimit > 0 ? `${(pct * 100).toFixed(0)}%` : '—'}
            </span>
          </div>
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
            <div
              className={cn(
                'absolute inset-y-0 left-0 transition-all duration-300',
                isCritical ? 'bg-red-500' : isHighUsage ? 'bg-warning' : 'bg-primary',
              )}
              style={{ width: `${Math.min(pct * 100, 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground pt-0.5">
            <span>
              {formatAcu(account.acuUsed)} / {account.acuLimit > 0 ? formatAcu(account.acuLimit) : '∞'}
            </span>
            {account.lastCheckedAt && (
              <span title={new Date(account.lastCheckedAt).toLocaleString()}>
                checked {new Date(account.lastCheckedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        {/* Error message */}
        {account.lastError && (
          <div
            className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-[10px] p-1.5 rounded flex items-center gap-1.5 truncate"
            title={account.lastError}
          >
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span className="truncate">{account.lastError}</span>
          </div>
        )}

        {/* Tags */}
        {accountTags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-auto pt-2">
            {accountTags.slice(0, 4).map((tag) => (
              <span
                key={tag.id}
                className="px-1.5 py-0.5 text-[10px] rounded-sm text-white font-medium shadow-sm"
                style={{ backgroundColor: tag.color }}
              >
                {tag.name}
              </span>
            ))}
            {accountTags.length > 4 && (
              <span className="px-1.5 py-0.5 text-[10px] text-muted-foreground bg-muted rounded-sm">
                +{accountTags.length - 4}
              </span>
            )}
          </div>
        )}

        {/* Footer actions */}
        <div className="pt-3 border-t flex items-center justify-between mt-auto gap-2 shrink-0">
          <div className="text-[10px] text-muted-foreground flex flex-col leading-tight gap-0.5">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span className={isExpiringSoon ? 'text-warning font-medium' : ''}>
                {account.daysRemaining !== null && account.daysRemaining !== undefined
                  ? `${account.daysRemaining}d left`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <KeyRound className="h-3 w-3" />
              <span>
                Session: {account.sessionToken ? (privacyMode ? '•••••' : 'stored') : 'none'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            {!account.isActive && (
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 hover:bg-primary/10 hover:text-primary transition-colors"
                onClick={handleSwitch}
                title="Switch to this account"
                disabled={!account.sessionToken}
              >
                <Power className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={handleCheck}
              disabled={isChecking || !account.sessionToken}
              title="Check account info (usage, plan, session validity)"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isChecking && 'animate-spin')} />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className={cn('h-7 w-7 text-muted-foreground hover:text-foreground', copied && 'text-success')}
              onClick={handleCopyToken}
              disabled={!account.sessionToken}
              title="Copy session token"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation()
                onShowDetail()
              }}
              title="Details"
            >
              <Info className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation()
                onEdit()
              }}
              title="Edit"
            >
              <Edit className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              onClick={handleDelete}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
})

export function AccountDetailDialog({
  account,
  onClose,
}: {
  account: Account | null
  onClose: () => void
}) {
  const { privacyMode } = useStore()
  if (!account) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative glass-card-strong rounded-2xl w-full max-w-lg max-h-[90vh] overflow-auto">
        <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-[var(--glass-bg-strong)] z-10 rounded-t-2xl">
          <div className="font-bold text-lg">Account Details</div>
          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-destructive hover:text-white" onClick={onClose}>
            ×
          </Button>
        </div>
        <div className="p-5 space-y-4 text-sm">
          <dl className="grid grid-cols-[140px_1fr] gap-y-2 gap-x-3">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium break-all">{privacyMode ? maskEmail(account.email) : account.email}</dd>
            <dt className="text-muted-foreground">Nickname</dt>
            <dd className="font-medium">{account.nickname || '—'}</dd>
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="font-medium">{account.planTitle || account.plan}</dd>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="font-medium">{account.status}</dd>
            <dt className="text-muted-foreground">ACU Used / Limit</dt>
            <dd className="font-medium">
              {formatAcu(account.acuUsed)} / {account.acuLimit > 0 ? formatAcu(account.acuLimit) : '∞'}
            </dd>
            <dt className="text-muted-foreground">Days remaining</dt>
            <dd className="font-medium">
              {account.daysRemaining ?? '—'}
            </dd>
            <dt className="text-muted-foreground">Session token</dt>
            <dd className="font-mono text-xs break-all">
              {account.sessionToken
                ? privacyMode
                  ? '••••••••'
                  : account.sessionToken.slice(0, 24) + '…'
                : 'not set'}
            </dd>
            <dt className="text-muted-foreground">Last checked</dt>
            <dd className="font-medium">
              {account.lastCheckedAt ? new Date(account.lastCheckedAt).toLocaleString() : 'never'}
            </dd>
            <dt className="text-muted-foreground">Created</dt>
            <dd className="font-medium">{new Date(account.createdAt).toLocaleString()}</dd>
          </dl>
          {account.lastError && (
            <div className="text-xs bg-destructive/10 text-destructive p-3 rounded-lg">
              {account.lastError}
            </div>
          )}
          <a
            href="https://app.devin.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            <ExternalLink className="h-3 w-3" />
            Open Devin
          </a>
        </div>
      </div>
    </div>,
    document.body,
  )
}
