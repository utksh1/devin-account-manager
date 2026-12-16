import { useEffect, useMemo, useState } from 'react'
import {
  ScrollText, Search, RefreshCw, Download, Trash2, Loader2, Pause, ChevronDown,
} from 'lucide-react'
import { Card, CardContent, Button, Badge, Input } from '@/components/ui'
import { useStore } from '@/store/useStore'
import { cn, relativeTime } from '@/lib/utils'
import {
  filterLogs, distinctEvents, logsToCsv, downloadText,
  type LogFilter, type LogLevel,
} from '@/lib/registration'
import type { ActivityEntry } from '@/types'

const LEVELS: ('all' | LogLevel)[] = ['all', 'info', 'warn', 'error']
const LEVEL_CLS: Record<string, string> = {
  info: 'text-primary bg-primary/10',
  warn: 'text-warning bg-warning/10',
  error: 'text-destructive bg-destructive/10',
  success: 'text-success bg-success/10',
}

/** Logs page: searchable, level/event-filtered, auto-refreshing, CSV-exportable event log. */
export function LogsPage() {
  const { activity, loadActivity, clearActivity } = useStore()
  const [filter, setFilter] = useState<LogFilter>({ q: '', level: 'all', event: '' })
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [eventDropdownOpen, setEventDropdownOpen] = useState(false)
  const [limit, setLimit] = useState(500)

  useEffect(() => {
    void loadActivity()
  }, [loadActivity])

  // auto-refresh every 5s while enabled
  useEffect(() => {
    if (!autoRefresh) return
    const t = setInterval(() => void loadActivity(), 5000)
    return () => clearInterval(t)
  }, [autoRefresh, loadActivity])

  const filtered = useMemo(() => filterLogs(activity, filter), [activity, filter])
  const events = useMemo(() => distinctEvents(activity), [activity])

  const exportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10)
    downloadText(`devin-activity-${stamp}.csv`, logsToCsv(filtered))
  }

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="p-2 rounded-lg bg-primary/10">
          <ScrollText className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Logs</h1>
        <span className="text-sm text-muted-foreground">
          {filtered.length} of {activity.length} entries
        </span>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAutoRefresh((v) => !v)}
            title={autoRefresh ? 'Pause auto-refresh' : 'Resume auto-refresh'}
          >
            {autoRefresh ? <Pause className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
            {autoRefresh ? 'Live' : 'Paused'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadActivity()}
            title="Reload now"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            title="Export filtered rows as CSV"
          >
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => {
              if (confirm('Clear the entire activity log?')) {
                void clearActivity()
                setFilter({ q: '', level: 'all', event: '' })
              }
            }}
          >
            <Trash2 className="h-4 w-4" /> Clear
          </Button>
        </div>
      </div>

      {/* filter bar */}
      <Card>
        <CardContent className="p-3 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search message or event…"
                value={filter.q}
                onChange={(e) => setFilter({ ...filter, q: e.target.value })}
              />
            </div>

            {/* level chips */}
            <div className="flex gap-1">
              {LEVELS.map((lv) => (
                <button
                  key={lv}
                  onClick={() => setFilter({ ...filter, level: lv })}
                  className={cn(
                    'px-2.5 py-1 text-[10px] font-medium rounded-full border transition-colors capitalize',
                    filter.level === lv
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-[var(--glass-border)] text-muted-foreground hover:text-foreground',
                  )}
                >
                  {lv}
                </button>
              ))}
            </div>

            {/* event dropdown */}
            <div className="relative">
              <button
                onClick={() => setEventDropdownOpen((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded-full border border-[var(--glass-border)] text-muted-foreground hover:text-foreground"
              >
                {filter.event || 'all events'}
                <ChevronDown className="h-3 w-3" />
              </button>
              {eventDropdownOpen && (
                <div className="absolute right-0 top-8 z-20 w-44 max-h-56 overflow-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur p-1 shadow-lg">
                  <button
                    className="w-full text-left px-2 py-1.5 text-xs rounded-lg hover:bg-muted text-muted-foreground"
                    onClick={() => { setFilter({ ...filter, event: '' }); setEventDropdownOpen(false) }}
                  >
                    all events
                  </button>
                  {events.map((ev) => (
                    <button
                      key={ev}
                      className={cn(
                        'w-full text-left px-2 py-1.5 text-xs rounded-lg hover:bg-muted',
                        filter.event === ev ? 'text-primary font-medium' : 'text-foreground',
                      )}
                      onClick={() => { setFilter({ ...filter, event: ev }); setEventDropdownOpen(false) }}
                    >
                      {ev}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* row limit */}
            <select
              className="h-8 rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-2 text-xs"
              value={limit}
              onChange={(e) => { setLimit(Number(e.target.value)); void loadActivity() }}
              title="Rows to load"
            >
              {[200, 500, 1000].map((n) => (
                <option key={n} value={n}>{n} rows</option>
              ))}
            </select>
          </div>
          {(filter.q || filter.level !== 'all' || filter.event) && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-muted-foreground">filters active</span>
              <button
                className="text-[10px] text-primary hover:underline"
                onClick={() => setFilter({ q: '', level: 'all', event: '' })}
              >
                reset
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* log table */}
      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <ScrollText className="h-10 w-10 mx-auto opacity-20 mb-2" />
              <p className="text-sm">{activity.length === 0 ? 'No log entries yet' : 'No entries match the filters'}</p>
            </div>
          ) : (
            <div className="divide-y divide-border/40 max-h-[60vh] overflow-auto">
              {filtered.map((l) => (
                <div key={l.id} className="flex items-start gap-3 p-2.5 px-3 hover:bg-muted/30 text-xs">
                  <span className="text-[10px] text-muted-foreground tabular-nums w-20 shrink-0 pt-0.5">
                    {relativeTime(l.ts)}
                  </span>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full text-[9px] font-medium shrink-0',
                      LEVEL_CLS[l.level] ?? 'text-muted-foreground bg-muted',
                    )}
                  >
                    {l.level}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground w-32 shrink-0 truncate pt-0.5" title={l.event}>
                    {l.event}
                  </span>
                  <span className="flex-1 min-w-0 break-words">{l.message}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
