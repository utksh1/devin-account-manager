import { useEffect, useMemo, useState } from 'react'
import {
  Network, CheckCircle2, XCircle, Loader2, Play, Zap, Trash2, Plus,
  Globe, Fingerprint, Bell, ListTodo, Stethoscope, Loader, Users, Link2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, Button, Badge, Input, Label } from '@/components/ui'
import { Dialog } from '@/components/ui/dialog'
import { useStore } from '@/store/useStore'
import { cn, relativeTime } from '@/lib/utils'

// ============================================================================
// Proxy Pool page
// ============================================================================

const PROXY_STATUS_CLS: Record<string, string> = {
  alive: 'text-success bg-success/10',
  dead: 'text-destructive bg-destructive/10',
  untested: 'text-muted-foreground bg-muted',
  slow: 'text-warning bg-warning/10',
  testing: 'text-primary bg-primary/10',
}

export function ProxiesPage() {
  const { proxies, loadProxies, createProxy, removeProxy, checkProxy, checkAllProxies, pickProxy, accounts } = useStore()
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ host: '', port: 8080, protocol: 'http', label: '', username: '', password: '' })
  const [checking, setChecking] = useState<string | null>(null)
  const [checkingAll, setCheckingAll] = useState(false)
  const [strategy, setStrategy] = useState('round_robin')

  useEffect(() => {
    void loadProxies()
  }, [loadProxies])

  const boundCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of accounts) {
      if (a.proxyId) m.set(a.proxyId, (m.get(a.proxyId) ?? 0) + 1)
    }
    return m
  }, [accounts])

  const submit = async () => {
    if (!form.host.trim() || !form.port) return
    await createProxy({
      host: form.host.trim(),
      port: Number(form.port),
      protocol: form.protocol,
      label: form.label.trim() || undefined,
      username: form.username.trim() || undefined,
      password: form.password.trim() || undefined,
    })
    setForm({ host: '', port: 8080, protocol: 'http', label: '', username: '', password: '' })
    setShowAdd(false)
  }

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="p-2 rounded-lg bg-primary/10">
          <Network className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Proxy Pool</h1>
        <span className="text-sm text-muted-foreground">
          {proxies.length} proxies · {proxies.filter((p) => p.status === 'alive').length} alive
        </span>
        <div className="ml-auto flex gap-2 items-center">
          <select
            className="h-9 rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-2 text-xs"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            title="Dispatch strategy"
          >
            <option value="round_robin">Round Robin</option>
            <option value="random">Random</option>
            <option value="least_used">Least Used</option>
            <option value="first_alive">First Alive</option>
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const p = await pickProxy(strategy)
              if (p) alert(`Picked proxy: ${p.host}:${p.port} (${strategy})`)
              else alert('No eligible proxy in the pool')
            }}
          >
            <Zap className="h-4 w-4" /> Pick
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              setCheckingAll(true)
              try { await checkAllProxies() } finally { setCheckingAll(false) }
            }}
            disabled={checkingAll || proxies.length === 0}
          >
            {checkingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Validate All
          </Button>
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {proxies.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Globe className="h-10 w-10 mx-auto opacity-20 mb-2" />
              <p className="text-sm">No proxies — add http/https/socks5 egress proxies here</p>
              <p className="text-xs mt-1">Accounts bound to a proxy route their API calls through it</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="p-3">Endpoint</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Latency</th>
                  <th className="p-3">Bound accounts</th>
                  <th className="p-3">Used/Fail</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {proxies.map((p) => (
                  <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3">
                      <span className="font-mono text-xs">
                        {p.protocol}://{p.host}:{p.port}
                      </span>
                      {p.label && <span className="ml-2 text-xs text-muted-foreground">{p.label}</span>}
                    </td>
                    <td className="p-3">
                      <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-medium', PROXY_STATUS_CLS[p.status] ?? '')}>
                        {p.status}
                      </span>
                    </td>
                    <td className="p-3 text-xs tabular-nums">
                      {p.latencyMs !== null && p.latencyMs !== undefined ? `${p.latencyMs}ms` : '—'}
                    </td>
                    <td className="p-3 text-xs">{boundCount.get(p.id) ?? 0}</td>
                    <td className="p-3 text-xs tabular-nums text-muted-foreground">
                      {p.usedCount}/{p.failCount}
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={async () => {
                          setChecking(p.id)
                          try { await checkProxy(p.id) } finally { setChecking(null) }
                        }}
                        title="Validate this proxy"
                      >
                        {checking === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => { if (confirm(`Delete proxy ${p.host}:${p.port}?`)) void removeProxy(p.id) }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdd} onClose={() => setShowAdd(false)} title="Add Proxy" subtitle="http / https / socks5 egress proxy">
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label>Host</Label>
              <Input value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} placeholder="1.2.3.4" />
            </div>
            <div className="space-y-1.5">
              <Label>Port</Label>
              <Input type="number" value={form.port} onChange={(e) => setForm({ ...form, port: Number(e.target.value) })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Protocol</Label>
              <select
                className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
                value={form.protocol}
                onChange={(e) => setForm({ ...form, protocol: e.target.value })}
              >
                <option value="http">http</option>
                <option value="https">https</option>
                <option value="socks5">socks5</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Label (optional)</Label>
              <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="us-east-1" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Username (optional)</Label>
              <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Password (optional)</Label>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={submit} disabled={!form.host.trim()}>Add</Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

// ============================================================================
// Webhooks page
// ============================================================================

export function WebhooksPage() {
  const { webhooks, loadWebhooks, createWebhook, removeWebhook, testWebhook } = useStore()
  const [events, setEvents] = useState<{ value: string; label: string }[]>([])
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ kind: 'discord', url: '', label: '', telegramChatId: '', customTemplate: '', events: ['batch-completed'] as string[] })
  const [testing, setTesting] = useState<string | null>(null)
  const [testMsg, setTestMsg] = useState<string | null>(null)

  useEffect(() => {
    void loadWebhooks().then(() => {
      void apiEvents()
    })
    async function apiEvents() {
      // events catalog comes bundled with list; re-derive from api
      const { api } = await import('@/lib/api')
      const res = await api.listWebhooks()
      setEvents(res.events)
    }
  }, [loadWebhooks])

  const toggleEvent = (ev: string) => {
    setForm((f) => ({
      ...f,
      events: f.events.includes(ev) ? f.events.filter((e) => e !== ev) : [...f.events, ev],
    }))
  }

  const submit = async () => {
    if (!form.url.trim()) return
    await createWebhook({
      kind: form.kind,
      url: form.url.trim(),
      label: form.label.trim() || undefined,
      telegramChatId: form.kind === 'telegram' ? form.telegramChatId.trim() : undefined,
      customTemplate: form.kind === 'custom' ? form.customTemplate.trim() : undefined,
      events: form.events,
    })
    setForm({ kind: 'discord', url: '', label: '', telegramChatId: '', customTemplate: '', events: ['batch-completed'] })
    setShowAdd(false)
  }

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <Bell className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Webhooks</h1>
        <span className="text-sm text-muted-foreground">{webhooks.length} configured</span>
        <Button size="sm" className="ml-auto" onClick={() => setShowAdd(true)}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {webhooks.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Bell className="h-10 w-10 mx-auto opacity-20 mb-2" />
              <p className="text-sm">No webhooks — get notified about account events in your IM</p>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {webhooks.map((w) => (
                <div key={w.id} className="p-4 flex items-start gap-3">
                  <Badge variant="secondary" className="capitalize shrink-0 mt-1">{w.kind}</Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{w.label || w.kind}</p>
                    <p className="text-xs text-muted-foreground truncate font-mono">{w.url}</p>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {w.events.map((ev) => (
                        <span key={ev} className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                          {events.find((e) => e.value === ev)?.label ?? ev}
                        </span>
                      ))}
                    </div>
                    {w.lastStatus && (
                      <p className="text-[10px] text-muted-foreground mt-1">
                        last delivery: {w.lastStatus}
                        {w.lastSentAt ? ` · ${relativeTime(w.lastSentAt)}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        setTesting(w.id)
                        try {
                          const r = await testWebhook(w.id, testMsg || 'Test notification from Devin Account Manager')
                          setTestMsg(null)
                          alert(r.ok ? 'Delivered!' : `Failed: ${r.detail}`)
                        } finally { setTesting(null) }
                      }}
                      disabled={testing === w.id}
                    >
                      {testing === w.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send test'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={() => { if (confirm('Delete this webhook?')) void removeWebhook(w.id) }}
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdd} onClose={() => setShowAdd(false)} title="Add Webhook" subtitle="DingTalk · WeCom · Feishu · Telegram · Discord · Slack · Custom">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Kind</Label>
              <select
                className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                <option value="discord">Discord</option>
                <option value="slack">Slack</option>
                <option value="telegram">Telegram</option>
                <option value="dingtalk">DingTalk</option>
                <option value="wechat-work">WeCom</option>
                <option value="feishu">Feishu</option>
                <option value="custom">Custom JSON</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Label (optional)</Label>
              <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="ops-channel" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Webhook URL</Label>
            <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://discord.com/api/webhooks/…" />
          </div>
          {form.kind === 'telegram' && (
            <div className="space-y-1.5">
              <Label>Telegram chat ID</Label>
              <Input value={form.telegramChatId} onChange={(e) => setForm({ ...form, telegramChatId: e.target.value })} placeholder="-1001234567890" />
            </div>
          )}
          {form.kind === 'custom' && (
            <div className="space-y-1.5">
              <Label>JSON template</Label>
              <textarea
                className="w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[80px]"
                placeholder={"{\"text\":\"{{title}}: {{message}}\"}"}
                value={form.customTemplate}
                onChange={(e) => setForm({ ...form, customTemplate: e.target.value })}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Subscribe to events</Label>
            <div className="flex flex-wrap gap-1.5">
              {events.map((ev) => (
                <button
                  key={ev.value}
                  type="button"
                  onClick={() => toggleEvent(ev.value)}
                  className={cn(
                    'px-2.5 py-1 text-[10px] rounded-full border transition-colors',
                    form.events.includes(ev.value)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-[var(--glass-border)] text-muted-foreground hover:text-foreground',
                  )}
                >
                  {ev.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={submit} disabled={!form.url.trim()}>Add</Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

// ============================================================================
// Machine IDs page
// ============================================================================

export function MachineIdsPage() {
  const { machineIds, loadMachineIds, createMachineId, removeMachineId, accounts, privacyMode } = useStore()
  const [label, setLabel] = useState('')
  const [bindAccountId, setBindAccountId] = useState('')

  useEffect(() => {
    void loadMachineIds()
  }, [loadMachineIds])

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <Fingerprint className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Machine IDs</h1>
        <span className="text-sm text-muted-foreground">{machineIds.length} values</span>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Generate / bind device identifiers</CardTitle>
          <p className="text-xs text-muted-foreground">
            Store per-account device identifiers used for your own tooling (e.g. request fingerprinting in scripts).
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-end gap-2 flex-wrap">
            <div className="flex-1 min-w-[160px] space-y-1.5">
              <Label>Label (optional)</Label>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="device-01" />
            </div>
            <div className="flex-1 min-w-[160px] space-y-1.5">
              <Label>Bind to account (optional)</Label>
              <select
                className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
                value={bindAccountId}
                onChange={(e) => setBindAccountId(e.target.value)}
              >
                <option value="">None</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.nickname || a.email}</option>
                ))}
              </select>
            </div>
            <Button
              onClick={async () => {
                await createMachineId({ label: label.trim() || undefined, bindAccountId: bindAccountId || undefined })
                setLabel('')
                setBindAccountId('')
              }}
            >
              <Fingerprint className="h-4 w-4" /> Generate
            </Button>
          </div>

          <div className="divide-y divide-border/40 rounded-xl overflow-hidden border">
            {machineIds.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">No machine IDs yet</p>
            )}
            {machineIds.map((m) => (
              <div key={m.id} className="flex items-center gap-3 p-3 hover:bg-muted/30">
                <Fingerprint className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-mono text-xs truncate">
                    {privacyMode ? '•'.repeat(Math.min(m.value.length, 16)) : m.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {m.label ?? 'unlabeled'}
                    {m.accountId && ' · bound'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  onClick={() => { if (confirm('Delete this machine ID?')) void removeMachineId(m.id) }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ============================================================================
// Task Center page
// ============================================================================

const TASK_STATUS_CLS: Record<string, string> = {
  completed: 'text-success bg-success/10',
  running: 'text-primary bg-primary/10',
  queued: 'text-muted-foreground bg-muted',
  failed: 'text-destructive bg-destructive/10',
}

export function TasksPage() {
  const { tasks, loadTasks } = useStore()

  useEffect(() => {
    void loadTasks()
    const t = setInterval(() => void loadTasks(), 3000)
    return () => clearInterval(t)
  }, [loadTasks])

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <ListTodo className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Task Center</h1>
        <span className="text-sm text-muted-foreground">
          {tasks.filter((t) => t.status === 'running').length} running · {tasks.length} total
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          {tasks.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <ListTodo className="h-10 w-10 mx-auto opacity-20 mb-2" />
              <p className="text-sm">No tasks yet — batch operations appear here</p>
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {tasks.map((t) => (
                <div key={t.id} className="p-4">
                  <div className="flex items-center gap-2 text-sm">
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-medium', TASK_STATUS_CLS[t.status] ?? '')}>
                      {t.status}
                    </span>
                    <span className="font-medium">{t.kind}</span>
                    <span className="text-xs text-muted-foreground">{t.done}/{t.total}</span>
                    {t.failed > 0 && <Badge variant="destructive" className="text-[10px]">{t.failed} failed</Badge>}
                    <span className="ml-auto text-[10px] text-muted-foreground">{relativeTime(t.updatedAt)}</span>
                  </div>
                  {t.message && <p className="text-xs text-muted-foreground mt-1">{t.message}</p>}
                  <div className="relative h-1.5 w-full mt-2 rounded-full bg-foreground/10 overflow-hidden">
                    <div
                      className={cn('absolute inset-y-0 left-0 transition-all', t.failed > 0 ? 'bg-warning' : 'bg-primary')}
                      style={{ width: `${Math.min(t.progress * 100, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ============================================================================
// Diagnostics page
// ============================================================================

export function DiagnosticsPage() {
  const [report, setReport] = useState<{ overallOk: boolean; checks: { name: string; ok: boolean; latencyMs?: number | null; detail: string }[] } | null>(null)
  const [running, setRunning] = useState(false)
  const { runDiagnostics } = useStore()

  const run = async () => {
    setRunning(true)
    try {
      setReport(await runDiagnostics())
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <Stethoscope className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Diagnostics</h1>
        <Button size="sm" className="ml-auto" onClick={run} disabled={running}>
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Run diagnostics
        </Button>
      </div>

      {report && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              {report.overallOk ? (
                <><CheckCircle2 className="h-5 w-5 text-success" /> All systems operational</>
              ) : (
                <><XCircle className="h-5 w-5 text-destructive" /> Some checks failed</>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.checks.map((c) => (
              <div key={c.name} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40">
                {c.ok ? <CheckCircle2 className="h-4 w-4 text-success shrink-0" /> : <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                <span className="font-medium text-sm capitalize w-24 shrink-0">{c.name}</span>
                <span className="text-xs text-muted-foreground flex-1 truncate">{c.detail}</span>
                {c.latencyMs !== null && c.latencyMs !== undefined && (
                  <span className="text-[10px] text-muted-foreground tabular-nums">{c.latencyMs}ms</span>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ============================================================================
// Login-capture dialog (used by Accounts page)
// ============================================================================

export function LoginCaptureDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { loginCapture, groups, proxies } = useStore()
  const [form, setForm] = useState({ email: '', password: '', sessionToken: '', nickname: '', groupId: '', proxyId: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!form.email.trim()) { setError('Email is required'); return }
    if (!form.password && !form.sessionToken) { setError('Provide a password or a session token'); return }
    setBusy(true)
    setError(null)
    try {
      await loginCapture({
        email: form.email.trim(),
        password: form.password || undefined,
        sessionToken: form.sessionToken || undefined,
        nickname: form.nickname.trim() || undefined,
        groupId: form.groupId || undefined,
        proxyId: form.proxyId || undefined,
      })
      setForm({ email: '', password: '', sessionToken: '', nickname: '', groupId: '', proxyId: '' })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login capture failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Login & Capture Session" subtitle="Uses email/password login and stores the resulting session automatically">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
        </div>
        <div className="space-y-1.5">
          <Label>Password</Label>
          <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Devin account password" />
        </div>
        <div className="space-y-1.5">
          <Label>…or session token (fallback)</Label>
          <textarea
            className="w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[60px]"
            placeholder="auth1=… (cookie from DevTools)"
            value={form.sessionToken}
            onChange={(e) => setForm({ ...form, sessionToken: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Nickname</Label>
            <Input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Group</Label>
            <select
              className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
              value={form.groupId}
              onChange={(e) => setForm({ ...form, groupId: e.target.value })}
            >
              <option value="">Ungrouped</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
        </div>
        {proxies.length > 0 && (
          <div className="space-y-1.5">
            <Label>Egress proxy</Label>
            <select
              className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
              value={form.proxyId}
              onChange={(e) => setForm({ ...form, proxyId: e.target.value })}
            >
              <option value="">Direct connection</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.protocol}://{p.host}:{p.port}</option>)}
            </select>
          </div>
        )}
        {error && <div className="text-xs bg-destructive/10 text-destructive p-2.5 rounded-lg">{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            Capture Session
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

// ============================================================================
// Batch login-capture dialog (registration queue)
// ============================================================================

export function BatchLoginDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { batchLoginCapture } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ success: number; failed: number; errors: string[] } | null>(null)

  const submit = async () => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    const items = lines.map((line) => {
      // email,password  |  email,sessionToken (auth1=...)  |  email<TAB>password<TAB>token
      const sep = line.includes('\t') ? '\t' : ','
      const parts = line.split(sep)
      const email = parts[0]?.trim() ?? ''
      const second = parts[1]?.trim() ?? ''
      const third = parts[2]?.trim() ?? ''
      const isToken = second.startsWith('auth1=') || second.length > 40
      return {
        email,
        password: isToken ? (third || undefined) : second || undefined,
        sessionToken: isToken ? second : (third || undefined),
      }
    })
    setBusy(true)
    try {
      const r = await batchLoginCapture(items)
      setResult(r)
      if (r.failed === 0) { setText(''); setTimeout(() => { onClose(); setResult(null) }, 1200) }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Batch Login Capture" subtitle="One account per line: email,password — or email,auth1=token">
      <div className="space-y-3">
        <textarea
          className="w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[140px]"
          placeholder={'alice@example.com,herpassword\nbob@example.com,auth1=eyJhbGciOi...\ncarol@example.com,pass123,auth1=extra'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {result && (
          <div className={cn('text-xs p-2.5 rounded-lg', result.failed > 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success')}>
            Captured {result.success}, failed {result.failed}
            {result.errors.length > 0 && (
              <ul className="mt-1 list-disc list-inside text-[10px] opacity-80">
                {result.errors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={submit} disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
            Start Batch
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

export { Loader as LoaderIcon }
