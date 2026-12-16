import { useEffect, useMemo, useState } from 'react'
import {
  UserPlus, Loader2, Play, RotateCcw, CheckCircle2, XCircle, Plus, History, ChevronDown,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, Button, Badge, Input, Label } from '@/components/ui'
import { useStore } from '@/store/useStore'
import { cn, relativeTime } from '@/lib/utils'
import { parseCredentialBatch, type ParsedCredential } from '@/lib/registration'

/**
 * Registration = login-capture: authenticate existing Devin accounts
 * (email/password or pasted auth1 token) and store the resulting session.
 * Single capture, batch queue with per-item results, retry-failed, history.
 */
export function RegistrationPage() {
  const { loginCapture, batchLoginCapture, groups, proxies, loadAll, loadGroups, loadProxies, loadTasks, tasks, loadActivity } = useStore()

  const [tab, setTab] = useState<'single' | 'batch'>('single')

  // single form
  const [form, setForm] = useState({ email: '', password: '', sessionToken: '', nickname: '', groupId: '', proxyId: '' })
  const [singleBusy, setSingleBusy] = useState(false)
  const [singleErr, setSingleErr] = useState<string | null>(null)
  const [singleOk, setSingleOk] = useState<string | null>(null)

  // batch state
  const [batchText, setBatchText] = useState('')
  const [batchProxyId, setBatchProxyId] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchResult, setBatchResult] = useState<{ success: number; failed: number; errors: string[] } | null>(null)
  const [retryText, setRetryText] = useState<string | null>(null)

  // history of past batch attempts (parsed failed lines → retryable)
  const [failedLines, setFailedLines] = useState<string[]>([])

  useEffect(() => {
    void loadGroups()
    void loadProxies()
    void loadTasks()
  }, [loadGroups, loadProxies, loadTasks])

  const parsed = useMemo(() => parseCredentialBatch(batchText), [batchText])
  const captureTasks = useMemo(() => tasks.filter((t) => t.kind === 'batch-login'), [tasks])

  const submitSingle = async () => {
    if (!form.email.trim() || (!form.password && !form.sessionToken)) {
      setSingleErr('Email and a password or session token are required')
      return
    }
    setSingleBusy(true)
    setSingleErr(null)
    setSingleOk(null)
    try {
      const acc = await loginCapture({
        email: form.email.trim(),
        password: form.password || undefined,
        sessionToken: form.sessionToken || undefined,
        nickname: form.nickname.trim() || undefined,
        groupId: form.groupId || undefined,
        proxyId: form.proxyId || undefined,
      })
      setSingleOk(`Session captured for ${acc.email}`)
      setForm({ email: '', password: '', sessionToken: '', nickname: '', groupId: '', proxyId: '' })
    } catch (e) {
      setSingleErr(e instanceof Error ? e.message : 'Login capture failed')
    } finally {
      setSingleBusy(false)
    }
  }

  const runBatch = async (lines: string) => {
    const { items, errors } = parseCredentialBatch(lines)
    if (items.length === 0) {
      setBatchResult({ success: 0, failed: 0, errors: ['no valid lines — check the format'] })
      return
    }
    setBatchBusy(true)
    setBatchResult(null)
    try {
      const res = await batchLoginCapture(
        items.map((c) => ({
          email: c.email,
          password: c.password,
          sessionToken: c.sessionToken,
        })),
      )
      setBatchResult(res)
      void loadActivity().catch(() => {})
      // if some failed, keep their lines for retry
      if (res.failed > 0) {
        const failedEmails = new Set(
          res.errors.map((e) => e.split(':')[0].trim()).filter((s) => s.includes('@')),
        )
        setFailedLines(
          lines
            .split('\n')
            .filter((l) => {
              const email = l.split(/[\t,]/)[0]?.trim() ?? ''
              return failedEmails.has(email)
            }),
        )
      } else {
        setFailedLines([])
        setBatchText('')
      }
    } finally {
      setBatchBusy(false)
    }
  }

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <UserPlus className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Registration</h1>
        <span className="text-sm text-muted-foreground">Login-capture of Devin accounts you control</span>
      </div>

      {/* tab switch */}
      <div className="flex gap-1 p-1 rounded-xl bg-muted w-fit">
        {(['single', 'batch'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-4 py-1.5 text-xs font-medium rounded-lg transition-colors',
              tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t === 'single' ? 'Single account' : 'Batch queue'}
          </button>
        ))}
      </div>

      {tab === 'single' && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Capture a session</CardTitle>
            <p className="text-xs text-muted-foreground">
              Log in with the account's email + password (the session cookie is captured automatically),
              or paste an existing <code className="text-[10px]">auth1</code> token as a fallback.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Nickname (optional)</Label>
                <Input
                  value={form.nickname}
                  onChange={(e) => setForm({ ...form, nickname: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Password</Label>
                <Input
                  type="password"
                  placeholder="Devin account password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>…or auth1 token (fallback)</Label>
                <Input
                  placeholder="auth1=eyJ… (from DevTools cookies)"
                  value={form.sessionToken}
                  onChange={(e) => setForm({ ...form, sessionToken: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Group</Label>
                <select
                  className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
                  value={form.groupId}
                  onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                >
                  <option value="">Ungrouped</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
              {proxies.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Egress proxy (optional)</Label>
                  <select
                    className="h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
                    value={form.proxyId}
                    onChange={(e) => setForm({ ...form, proxyId: e.target.value })}
                  >
                    <option value="">Direct connection</option>
                    {proxies.map((p) => (
                      <option key={p.id} value={p.id}>{p.protocol}://{p.host}:{p.port}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {singleErr && (
              <div className="text-xs bg-destructive/10 text-destructive p-2.5 rounded-lg">{singleErr}</div>
            )}
            {singleOk && (
              <div className="text-xs bg-success/10 text-success p-2.5 rounded-lg flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5" /> {singleOk}
              </div>
            )}
            <div className="flex justify-end">
              <Button onClick={submitSingle} disabled={singleBusy}>
                {singleBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Capture Session
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'batch' && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Batch capture queue</CardTitle>
              <p className="text-xs text-muted-foreground">
                One account per line: <code className="text-[10px]">email,password</code> ·{' '}
                <code className="text-[10px]">email,auth1=…</code> ·{' '}
                <code className="text-[10px]">email,password,auth1=…</code> — <code className="text-[10px]">#</code> lines are comments.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                className="w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[140px]"
                placeholder={'alice@example.com,herpassword\nbob@example.com,auth1=eyJhbGciOi...\n# comment line\ncarol@example.com,pass,auth1=extra'}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
              />
              {parsed.errors.length > 0 && (
                <div className="text-[10px] text-destructive bg-destructive/10 rounded-lg p-2">
                  {parsed.errors.length} unparsable line{parsed.errors.length > 1 ? 's' : ''}:{' '}
                  {parsed.errors.slice(0, 3).map((e) => `L${e.line}`).join(', ')}
                  {parsed.errors.length > 3 && ` +${parsed.errors.length - 3} more`}
                </div>
              )}
              {parsed.items.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  <CheckCircle2 className="inline h-3 w-3 text-success" /> {parsed.items.length} valid
                  account{parsed.items.length > 1 ? 's' : ''} queued
                  {batchProxyId && ' · via proxy'}
                </p>
              )}
              {proxies.length > 0 && (
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Egress proxy for all:</Label>
                  <select
                    className="h-8 rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-2 text-xs"
                    value={batchProxyId}
                    onChange={(e) => setBatchProxyId(e.target.value)}
                  >
                    <option value="">Direct connection</option>
                    {proxies.map((p) => (
                      <option key={p.id} value={p.id}>{p.protocol}://{p.host}:{p.port}</option>
                    ))}
                  </select>
                </div>
              )}
              {batchBusy && (
                <div className="flex items-center gap-2 text-xs text-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> capturing sessions…
                </div>
              )}
              {batchResult && (
                <div className={cn(
                  'text-xs p-2.5 rounded-lg',
                  batchResult.failed > 0 ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success',
                )}>
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" /> captured {batchResult.success}
                    {batchResult.failed > 0 && (
                      <><XCircle className="h-3.5 w-3.5" /> failed {batchResult.failed}</>
                    )}
                  </div>
                  {batchResult.errors.length > 0 && (
                    <ul className="mt-1 list-disc list-inside text-[10px] opacity-80">
                      {batchResult.errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}
                      {batchResult.errors.length > 8 && <li>+{batchResult.errors.length - 8} more</li>}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex justify-between items-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={batchBusy || failedLines.length === 0}
                  onClick={() => {
                    setBatchText(failedLines.join('\n'))
                    setFailedLines([])
                    setBatchResult(null)
                    setRetryText(`${failedLines.length} failed line(s) loaded — edit and retry`)
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry failed ({failedLines.length})
                </Button>
                <Button onClick={() => void runBatch(batchText)} disabled={batchBusy || parsed.items.length === 0}>
                  {batchBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Start Batch ({parsed.items.length})
                </Button>
              </div>
              {retryText && <p className="text-[10px] text-muted-foreground">{retryText}</p>}
            </CardContent>
          </Card>

          {/* history */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" /> Capture history
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {captureTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No batch runs yet — your captures will appear here with progress and results
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {captureTasks.map((t) => (
                    <div key={t.id} className="flex items-center gap-3 p-3 text-sm">
                      <Badge
                        variant={t.status === 'completed' ? 'secondary' : 'default'}
                        className={cn(t.status === 'completed' && 'text-success bg-success/10')}
                      >
                        {t.status}
                      </Badge>
                      <span className="font-medium">{t.done}/{t.total} accounts</span>
                      {t.failed > 0 && (
                        <span className="text-xs text-destructive">{t.failed} failed</span>
                      )}
                      {t.message && (
                        <span className="text-xs text-muted-foreground truncate flex-1">{t.message}</span>
                      )}
                      <span className="text-[10px] text-muted-foreground">{relativeTime(t.updatedAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
