import { useEffect } from 'react'
import { Settings as SettingsIcon, Palette, Shield, RefreshCw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, Toggle, Button } from '@/components/ui'
import { useStore } from '@/store/useStore'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

const THEMES: { id: string; label: string; color: string }[] = [
  { id: 'blue', label: 'Blue', color: '#5b8cff' },
  { id: 'purple', label: 'Purple', color: '#a855f7' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'orange', label: 'Orange', color: '#f97316' },
  { id: 'rose', label: 'Rose', color: '#f43f5e' },
  { id: 'cyan', label: 'Cyan', color: '#06b6d4' },
  { id: 'teal', label: 'Teal', color: '#14b8a6' },
  { id: 'indigo', label: 'Indigo', color: '#6366f1' },
  { id: 'pink', label: 'Pink', color: '#ec4899' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
  { id: 'violet', label: 'Violet', color: '#8b5cf6' },
  { id: 'red', label: 'Red', color: '#ef4444' },
  { id: 'green', label: 'Green', color: '#22c55e' },
  { id: 'navy', label: 'Navy', color: '#1e40af' },
  { id: 'gold', label: 'Gold', color: '#c9a227' },
]

export function SettingsPage() {
  const { darkMode, setDarkMode, privacyMode, setPrivacyMode, theme, setTheme, settings, saveSettings, refreshAll, loadSettings } = useStore()

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <SettingsIcon className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Settings</h1>
      </div>

      {/* Appearance */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Palette className="h-4 w-4 text-primary" />
            Appearance
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Dark mode</p>
              <p className="text-xs text-muted-foreground">Deep space blue theme</p>
            </div>
            <Toggle checked={darkMode} onChange={setDarkMode} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Privacy mode</p>
              <p className="text-xs text-muted-foreground">Mask emails and tokens in the UI</p>
            </div>
            <Toggle checked={privacyMode} onChange={setPrivacyMode} />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Theme color</p>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTheme(t.id)}
                  title={t.label}
                  className={cn(
                    'h-8 rounded-xl border-2 transition-all cursor-pointer',
                    theme === t.id ? 'scale-105 border-foreground/60 shadow-md' : 'border-transparent hover:scale-105',
                  )}
                  style={{ background: `linear-gradient(135deg, ${t.color}, ${t.color}cc)` }}
                />
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Selected: <span className="text-foreground font-medium capitalize">{theme}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Automation */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" />
            Automation
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Auto-switch on quota exhaustion</p>
              <p className="text-xs text-muted-foreground">
                Switch to the next active account when the current one hits its ACU limit
              </p>
            </div>
            <Toggle
              checked={!!settings?.autoSwitch}
              onChange={(v) => void saveSettings({ autoSwitch: v })}
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Background check interval</p>
              <p className="text-xs text-muted-foreground">
                Periodically verify all sessions (seconds, 0 = disabled)
              </p>
            </div>
            <input
              type="number"
              min={0}
              max={86400}
              defaultValue={settings?.checkIntervalSecs ?? 0}
              onBlur={(e) => {
                const v = Math.max(0, parseInt(e.target.value || '0', 10) || 0)
                void saveSettings({ checkIntervalSecs: v })
              }}
              className="w-24 h-9 rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 text-sm text-center"
            />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">ACU warning threshold</p>
              <p className="text-xs text-muted-foreground">
                Percent at which usage counts as "high" ({settings?.acuWarnThreshold ?? 80}%)
              </p>
            </div>
            <input
              type="range"
              min={50}
              max={100}
              defaultValue={settings?.acuWarnThreshold ?? 80}
              onBlur={(e) => {
                void saveSettings({ acuWarnThreshold: parseInt(e.target.value, 10) })
              }}
              className="w-32 accent-[var(--color-primary)]"
            />
          </div>
          <div className="flex items-center justify-between pt-2 border-t">
            <div>
              <p className="text-sm font-medium">Refresh all accounts now</p>
              <p className="text-xs text-muted-foreground">Check plan + usage for every account</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refreshAll()}
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Data */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" />
            Data & Privacy
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            All data (accounts, session tokens, groups, tags, activity) is stored locally in an SQLite
            database file next to the server binary. Nothing is sent anywhere except direct API calls
            to <code className="text-xs px-1 bg-muted rounded">app.devin.ai</code> when you explicitly
            click Check.
          </p>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Export data</p>
              <p className="text-xs text-muted-foreground">Download a JSON backup of everything</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                fetch('/api/accounts/export')
                  .then((r) => r.json())
                  .then((data) => {
                    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = 'devin-accounts-backup.json'
                    a.click()
                    URL.revokeObjectURL(url)
                  })
              }
            >
              Download
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Reset API activity</p>
              <p className="text-xs text-muted-foreground">Clear the activity log entries</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={async () => {
                if (confirm('Clear the activity log?')) {
                  await api.updateSettings({ clearActivity: Date.now() })
                  void useStore.getState().loadActivity()
                }
              }}
            >
              Clear
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
