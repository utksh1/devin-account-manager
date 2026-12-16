import { useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { Button, Input, Label } from '@/components/ui'
import { Dialog } from '@/components/ui/dialog'
import { useStore } from '@/store/useStore'
import { toRgba } from '@/lib/utils'

export function GroupManageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { groups, accounts, createGroup, removeGroup, updateAccount } = useStore()
  const [name, setName] = useState('')
  const [color, setColor] = useState('#5B8CFF')
  const [busy, setBusy] = useState(false)

  const countByGroup = new Map<string, number>()
  for (const a of accounts) {
    if (a.groupId) countByGroup.set(a.groupId, (countByGroup.get(a.groupId) ?? 0) + 1)
  }

  const add = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await createGroup({ name: name.trim(), color })
      setName('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Manage Groups" subtitle="Organize accounts into colored groups">
      <div className="space-y-5">
        {/* create */}
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <Label>New group</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Color</Label>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 w-12 rounded-lg border border-input bg-transparent cursor-pointer"
            />
          </div>
          <Button onClick={add} disabled={busy || !name.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add'}
          </Button>
        </div>

        {/* list */}
        <div className="space-y-1.5">
          {groups.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">No groups yet</p>
          )}
          {groups.map((g) => (
            <div
              key={g.id}
              className="flex items-center gap-3 p-2.5 rounded-xl bg-muted/40 hover:bg-muted transition-colors"
            >
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: g.color ?? '#888' }}
              />
              <span className="text-sm font-medium flex-1 truncate">{g.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {countByGroup.get(g.id) ?? 0} accounts
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                onClick={async () => {
                  const affected = accounts.filter((a) => a.groupId === g.id)
                  if (
                    confirm(
                      `Delete group "${g.name}"? ${affected.length} accounts will be moved to Ungrouped.`,
                    )
                  ) {
                    for (const a of affected) {
                      await updateAccount(a.id, { groupId: null })
                    }
                    await removeGroup(g.id)
                  }
                }}
                title="Delete group"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}

const TAG_PRESETS = ['#22C55E', '#5B8CFF', '#8B5CF6', '#F97316', '#EF4444', '#06B6D4', '#F59e0B', '#EC4899']

export function TagManageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tags, accounts, createTag, removeTag } = useStore()
  const [name, setName] = useState('')
  const [color, setColor] = useState(TAG_PRESETS[0])
  const [busy, setBusy] = useState(false)

  const countByTag = new Map<string, number>()
  for (const a of accounts) {
    for (const t of a.tags) countByTag.set(t, (countByTag.get(t) ?? 0) + 1)
  }

  const add = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      await createTag({ name: name.trim(), color })
      setName('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Manage Tags" subtitle="Labels with colors for filtering">
      <div className="space-y-5">
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <Label>New tag</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tag name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Color</Label>
            <div className="flex gap-1.5 flex-wrap w-40">
              {TAG_PRESETS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${color === c ? 'scale-110 border-foreground' : 'border-transparent'}`}
                  style={{ backgroundColor: toRgba(c) }}
                  type="button"
                />
              ))}
            </div>
          </div>
          <Button onClick={add} disabled={busy || !name.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add'}
          </Button>
        </div>

        <div className="space-y-1.5">
          {tags.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-4">No tags yet</p>
          )}
          {tags.map((t) => (
            <div
              key={t.id}
              className="flex items-center gap-3 p-2.5 rounded-xl bg-muted/40 hover:bg-muted transition-colors"
            >
              <span
                className="px-2 py-0.5 text-[10px] rounded-sm text-white font-medium"
                style={{ backgroundColor: t.color }}
              >
                {t.name}
              </span>
              <span className="text-xs text-muted-foreground flex-1 tabular-nums">
                {countByTag.get(t.id) ?? 0} accounts
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                onClick={() => {
                  if (confirm(`Delete tag "${t.name}"?`)) void removeTag(t.id)
                }}
                title="Delete tag"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}

export function EditAccountDialog({
  account,
  onClose,
}: {
  account: import('@/types').Account | null
  onClose: () => void
}) {
  const { updateAccount, groups, tags } = useStore()
  const [email, setEmail] = useState(account?.email ?? '')
  const [nickname, setNickname] = useState(account?.nickname ?? '')
  const [sessionToken, setSessionToken] = useState(account?.sessionToken ?? '')
  const [groupId, setGroupId] = useState(account?.groupId ?? '')
  const [selectedTags, setSelectedTags] = useState<string[]>(account?.tags ?? [])
  const [busy, setBusy] = useState(false)

  if (!account) return null

  const save = async () => {
    setBusy(true)
    try {
      await updateAccount(account.id, {
        email: email.trim(),
        nickname: nickname.trim() || null,
        sessionToken: sessionToken.trim() || null,
        groupId: groupId || null,
        tags: selectedTags,
      })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!account} onClose={onClose} title="Edit Account" subtitle={account.email}>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="edit-email">Email</Label>
          <Input id="edit-email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-nick">Nickname</Label>
          <Input id="edit-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-token">Session token</Label>
          <textarea
            id="edit-token"
            className="flex w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs font-mono min-h-[64px] backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]/40"
            value={sessionToken}
            onChange={(e) => setSessionToken(e.target.value)}
            placeholder="auth1=…"
          />
        </div>
        {groups.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="edit-group">Group</Label>
            <select
              id="edit-group"
              className="flex h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
            >
              <option value="">Ungrouped</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {tags.length > 0 && (
          <div className="space-y-2">
            <Label>Tags</Label>
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const on = selectedTags.includes(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedTags(on ? selectedTags.filter((x) => x !== t.id) : [...selectedTags, t.id])
                    }
                    className={`px-2.5 py-1 text-[10px] rounded-full font-medium transition-all border ${on ? 'text-white border-transparent' : 'text-muted-foreground border-[var(--glass-border)] bg-[var(--glass-bg-subtle)]'}`}
                    style={on ? { backgroundColor: t.color } : undefined}
                  >
                    {t.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
