import { useState } from 'react'
import { Loader2, Info } from 'lucide-react'
import { Button, Input, Label } from '@/components/ui'
import { Dialog } from '@/components/ui/dialog'
import { useStore } from '@/store/useStore'

export function AddAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addAccount, groups } = useStore()
  const [email, setEmail] = useState('')
  const [nickname, setNickname] = useState('')
  const [sessionToken, setSessionToken] = useState('')
  const [groupId, setGroupId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reset = () => {
    setEmail('')
    setNickname('')
    setSessionToken('')
    setGroupId('')
    setError(null)
  }

  const submit = async () => {
    if (!email.trim()) {
      setError('Email is required')
      return
    }
    if (!sessionToken.trim()) {
      setError('Session token is required — see the hint below on how to get it')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await addAccount({
        email: email.trim(),
        nickname: nickname.trim() || undefined,
        sessionToken: sessionToken.trim(),
        groupId: groupId || undefined,
      })
      reset()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add account')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset()
        onClose()
      }}
      title="Add Account"
      subtitle="Add a Devin account by its session cookie"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="nickname">Nickname (optional)</Label>
          <Input
            id="nickname"
            placeholder="Display name"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="token">Session Token / Cookie</Label>
          <textarea
            id="token"
            className="flex w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[72px] backdrop-blur-md transition-all placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]/40"
            placeholder="auth1=eyJhbGciOi...  (paste the auth1 cookie value or full cookie header)"
            value={sessionToken}
            onChange={(e) => setSessionToken(e.target.value)}
          />
          <div className="text-[11px] text-muted-foreground bg-muted/40 rounded-lg p-2.5 flex gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <div>
              Log in at app.devin.ai, open DevTools → Application → Cookies, and copy the{' '}
              <code className="text-[10px] px-1 bg-muted rounded">auth1</code> cookie value (or the whole
              Cookie header). It is stored only in your local SQLite database.
            </div>
          </div>
        </div>

        {groups.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="group">Add to group</Label>
            <select
              id="group"
              className="flex h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm backdrop-blur-md"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
            >
              <option value="">Default (Ungrouped)</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {error && (
          <div className="text-xs bg-destructive/10 text-destructive p-2.5 rounded-lg">{error}</div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Add Account
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
