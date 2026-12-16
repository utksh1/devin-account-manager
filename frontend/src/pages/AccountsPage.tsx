import { useMemo, useState } from 'react'
import {
  Search, Plus, Upload, Download, Trash2, Tag, FolderPlus, RefreshCw,
  CheckSquare, Square, Users, Inbox, Loader2, Activity, LogIn,
} from 'lucide-react'
import { Button, Badge, Input } from '@/components/ui'
import { useStore, getFilteredAccounts } from '@/store/useStore'
import { AccountCard, AccountDetailDialog } from '@/components/accounts/AccountCard'
import { EditAccountDialog, GroupManageDialog, TagManageDialog } from '@/components/accounts/dialogs'
import { AddAccountDialog } from '@/components/accounts/AddAccountDialog'
import { LoginCaptureDialog, BatchLoginDialog } from './FeaturesPages'
import { Dialog } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { Account } from '@/types'

export function AccountsManager() {
  const {
    accounts,
    groups,
    tags,
    filter,
    setFilter,
    selectedIds,
    selectAll,
    deselectAll,
    toggleSelect,
    stats,
    removeAccounts,
    refreshAll,
    importAccounts,
  } = useStore()

  const [showAdd, setShowAdd] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [detail, setDetail] = useState<Account | null>(null)
  const [showGroups, setShowGroups] = useState(false)
  const [showTags, setShowTags] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [showBatchLogin, setShowBatchLogin] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [groupMenuOpen, setGroupMenuOpen] = useState(false)

  const filtered = useMemo(() => getFilteredAccounts(accounts, filter), [accounts, filter])
  const selectedCount = selectedIds.size

  // batch tag toggle helpers
  const setTagOnSelected = async (tagId: string, on: boolean) => {
    const selected = accounts.filter((x) => selectedIds.has(x.id))
    for (const acc of selected) {
      const next = on ? Array.from(new Set([...acc.tags, tagId])) : acc.tags.filter((t) => t !== tagId)
      const before = [...acc.tags].sort().join(',')
      const after = [...next].sort().join(',')
      if (before !== after) {
        await useStore.getState().updateAccount(acc.id, { tags: next })
      }
    }
  }
  const tagInSelected = (tagId: string) =>
    accounts.filter((x) => selectedIds.has(x.id)).every((x) => x.tags.includes(tagId))
  const someInSelected = (tagId: string) =>
    accounts.filter((x) => selectedIds.has(x.id)).some((x) => x.tags.includes(tagId))

  const groupCounts = useMemo(() => {
    const byGroup = new Map<string, number>()
    let ungrouped = 0
    for (const a of accounts) {
      if (!a.groupId) ungrouped++
      else byGroup.set(a.groupId, (byGroup.get(a.groupId) ?? 0) + 1)
    }
    return { all: accounts.length, ungrouped, byGroup }
  }, [accounts])

  const handleBatchRefresh = async () => {
    setIsRefreshing(true)
    try {
      await refreshAll()
    } finally {
      setIsRefreshing(false)
    }
  }

  const handleBatchCheckSelected = async () => {
    setIsRefreshing(true)
    try {
      const { checkAccount } = useStore.getState()
      for (const id of selectedIds) await checkAccount(id)
    } finally {
      setIsRefreshing(false)
    }
  }

  if (useStore.getState().isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <header className="relative z-20 flex items-center justify-between gap-4 px-3 py-3 glass-toolbar flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <h1 className="text-lg font-semibold text-primary">Accounts</h1>
          <span className="text-sm text-muted-foreground">
            {filtered.length}
            {filtered.length !== accounts.length && ` of ${accounts.length}`} accounts
          </span>
          {stats && stats.expiringSoon > 0 && (
            <Badge variant="destructive">{stats.expiringSoon} expiring</Badge>
          )}
        </div>

        <div className="flex items-center gap-2 ml-auto flex-wrap">
          <div className="relative max-w-[220px] w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search accounts…"
              value={filter.search}
              onChange={(e) => setFilter({ search: e.target.value })}
            />
          </div>

          {/* status filter */}
          <select
            className="h-9 rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-2 text-xs backdrop-blur-md"
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value })}
            title="Filter by status"
          >
            <option value="all">All status</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="error">Error</option>
            <option value="unknown">Unknown</option>
          </select>

          {/* group tab switcher */}
          <div className="relative">
            <Button variant="ghost" size="sm" onClick={() => setGroupMenuOpen(!groupMenuOpen)}>
              <FolderPlus className="h-4 w-4" />
              {filter.groupId === 'all' ? 'All' : filter.groupId === 'ungrouped' ? 'Ungrouped' : groups.find((g) => g.id === filter.groupId)?.name ?? 'All'}
              <Badge variant="secondary" className="ml-1 h-4 px-1 text-[10px]">
                {filter.groupId === 'all' ? groupCounts.all : filter.groupId === 'ungrouped' ? groupCounts.ungrouped : groupCounts.byGroup.get(filter.groupId) ?? 0}
              </Badge>
            </Button>
            {groupMenuOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 w-56 bg-popover border rounded-lg shadow-lg p-1.5">
                <button
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-muted text-left"
                  onClick={() => { setFilter({ groupId: 'all' }); setGroupMenuOpen(false) }}
                >
                  <Users className="h-3.5 w-3.5" /> All
                  <span className="ml-auto text-[10px] text-muted-foreground">{groupCounts.all}</span>
                </button>
                <button
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-muted text-left"
                  onClick={() => { setFilter({ groupId: 'ungrouped' }); setGroupMenuOpen(false) }}
                >
                  <Inbox className="h-3.5 w-3.5" /> Ungrouped
                  <span className="ml-auto text-[10px] text-muted-foreground">{groupCounts.ungrouped}</span>
                </button>
                {groups.map((g) => (
                  <button
                    key={g.id}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-muted text-left"
                    onClick={() => { setFilter({ groupId: g.id }); setGroupMenuOpen(false) }}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: g.color ?? '#888' }} />
                    <span className="truncate">{g.name}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {groupCounts.byGroup.get(g.id) ?? 0}
                    </span>
                  </button>
                ))}
                <div className="border-t my-1" />
                <button
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-muted text-primary text-left"
                  onClick={() => { setGroupMenuOpen(false); setShowGroups(true) }}
                >
                  <FolderPlus className="h-3.5 w-3.5" /> Manage groups
                </button>
              </div>
            )}
          </div>

          {/* tag menu (batch set) */}
          <div className="relative group">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 relative"
              onClick={() => setShowTags(selectedCount > 0 ? true : !showTags)}
              title={selectedCount > 0 ? `Set tags for ${selectedCount} selected` : 'Manage tags'}
            >
              <Tag className="h-4 w-4" />
              {selectedCount > 0 && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </Button>
          </div>

          <Button variant="outline" size="sm" onClick={() => setShowBatchLogin(true)} title="Batch login capture">
            <Users className="h-4 w-4" /> Batch
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowLogin(true)} title="Login & capture session">
            <LogIn className="h-4 w-4" /> Capture
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4" /> Import
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}>
            <Download className="h-4 w-4" /> Export
          </Button>
          <Button onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </header>

      {/* Selection toolbar */}
      {selectedCount > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 text-sm border-b border-border/40 bg-primary/5 flex-wrap">
          <span className="text-primary font-medium">{selectedCount} selected</span>
          <div className="flex items-center gap-1 flex-wrap">
            {tags.map((t) => {
              const all = selectedCount > 0 && tagInSelected(t.id)
              const some = someInSelected(t.id)
              return (
                <button
                  key={t.id}
                  onClick={() => void setTagOnSelected(t.id, !all)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border transition-colors"
                  style={{
                    backgroundColor: all ? t.color : 'transparent',
                    color: all ? 'white' : 'inherit',
                    borderColor: t.color,
                  }}
                  title={all ? 'Remove from all selected' : 'Add to all selected'}
                >
                  {all ? '✓' : some ? '±' : '+'} {t.name}
                </button>
              )
            })}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleBatchCheckSelected}
              disabled={isRefreshing}
              title="Check selected accounts"
            >
              {isRefreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
              Check
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10"
              onClick={() => {
                if (confirm(`Delete ${selectedCount} selected accounts?`)) {
                  void removeAccounts([...selectedIds]).then(() => deselectAll())
                }
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={deselectAll}>
              <Square className="h-4 w-4" /> Clear
            </Button>
          </div>
        </div>
      )}

      {/* Grid */}
      <div className="flex-1 overflow-auto p-3">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-4 text-muted-foreground">
            <Users className="h-12 w-12 opacity-20" />
            <p className="text-sm">{accounts.length === 0 ? 'No accounts yet' : 'No accounts match the filters'}</p>
            {accounts.length === 0 && (
              <Button onClick={() => setShowAdd(true)}>
                <Plus className="h-4 w-4" /> Add your first account
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
            {filtered.map((acc) => (
              <AccountCard
                key={acc.id}
                account={acc}
                isSelected={selectedIds.has(acc.id)}
                onEdit={() => setEditing(acc)}
                onShowDetail={() => setDetail(acc)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer: select all */}
      <div className="flex items-center gap-2 px-4 py-2 border-t border-border/40 text-xs text-muted-foreground">
        <button
          onClick={() =>
            selectedCount === filtered.length && filtered.length > 0
              ? deselectAll()
              : selectAll(filtered.map((a) => a.id))
          }
          className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
        >
          {selectedCount === filtered.length && filtered.length > 0 ? (
            <CheckSquare className="h-3.5 w-3.5" />
          ) : (
            <Square className="h-3.5 w-3.5" />
          )}
          {selectedCount > 0 ? `${selectedCount} selected` : 'Select all'}
        </button>
        <button
          onClick={handleBatchRefresh}
          className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer ml-4"
          title="Refresh usage for all accounts"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
          Refresh all
        </button>
        <span className="ml-auto">
          {filter.tagIds.length > 0 && `tag filter: ${filter.tagIds.length} · `}
          {filtered.length}/{accounts.length}
        </span>
      </div>

      {/* Dialogs */}
      <AddAccountDialog open={showAdd} onClose={() => setShowAdd(false)} />
      {editing && (
        <EditAccountDialog
          key={editing.id}
          account={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {detail && <AccountDetailDialog account={detail} onClose={() => setDetail(null)} />}
      <GroupManageDialog open={showGroups} onClose={() => setShowGroups(false)} />
      <TagManageDialog open={showTags} onClose={() => setShowTags(false)} />
      <ImportDialog open={showImport} onClose={() => setShowImport(false)} />
      <LoginCaptureDialog open={showLogin} onClose={() => setShowLogin(false)} />
      <BatchLoginDialog open={showBatchLogin} onClose={() => setShowBatchLogin(false)} />
      <ExportDialog open={showExport} onClose={() => setShowExport(false)} />
    </div>
  )
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { importAccounts } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ success: number; failed: number; errors: string[] } | null>(null)

  const submit = async () => {
    let items: unknown[] = []
    try {
      const parsed = JSON.parse(text)
      items = Array.isArray(parsed) ? parsed : [parsed]
    } catch {
      // plain lines: email<TAB or ,>token
      items = text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.includes('\t') ? line.split('\t') : line.split(',')
          return { email: parts[0]?.trim(), sessionToken: parts[1]?.trim() }
        })
        .filter((x) => x.email)
    }
    setBusy(true)
    try {
      const r = await importAccounts(items)
      setResult(r)
      if (r.failed === 0) {
        setText('')
        setTimeout(() => { onClose(); setResult(null) }, 900)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        setText('')
        setResult(null)
        onClose()
      }}
      title="Import Accounts"
      subtitle="Paste a JSON export or plain lines (email,sessionToken)"
    >
      <div className="space-y-4">
        <textarea
          className="flex w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[140px] backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]/40"
          placeholder={'alice@example.com,auth1=eyJ...\nbob@example.com,auth1=eyJ...\n\n— or a JSON array of {email, sessionToken} objects'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {result && (
          <div className={`text-xs p-2.5 rounded-lg ${result.failed > 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'}`}>
            Imported {result.success}, failed {result.failed}
            {result.errors.length > 0 && (
              <ul className="mt-1 list-disc list-inside text-[10px] opacity-80">
                {result.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !text.trim()}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Import
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const exportUrl = async () => {
    setBusy(true)
    try {
      await fetch('/api/accounts/export')
        .then((r) => r.json())
        .then((data) => {
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = `devin-accounts-${new Date().toISOString().slice(0, 10)}.json`
          a.click()
          URL.revokeObjectURL(url)
        })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Export Accounts" subtitle="Download all accounts as JSON">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Exports accounts, groups, and tags as a JSON file (including session tokens — treat it as
          sensitive). This file can be re-imported on another machine.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={exportUrl} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Download JSON
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
