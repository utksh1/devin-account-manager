import { useEffect } from 'react'
import { ScrollText } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@/components/ui'
import { useStore } from '@/store/useStore'
import { relativeTime } from '@/lib/utils'
import { cn } from '@/lib/utils'

export function ActivityPage() {
  const { activity, loadActivity } = useStore()

  useEffect(() => {
    void loadActivity()
    const t = setInterval(() => void loadActivity(), 10000)
    return () => clearInterval(t)
  }, [loadActivity])

  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <ScrollText className="h-5 w-5 text-primary" />
        </div>
        <h1 className="text-lg font-semibold text-primary">Activity Log</h1>
        <span className="text-sm text-muted-foreground">{activity.length} recent events</span>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Recent Events</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {activity.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No activity yet — events appear when accounts are added, checked, or switched.
            </p>
          ) : (
            <div className="divide-y divide-border/40 max-h-[calc(100vh-220px)] overflow-auto">
              {activity.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3 px-4 py-2.5 hover:bg-muted/30 transition-colors">
                  <Badge
                    variant={
                      entry.level === 'error'
                        ? 'destructive'
                        : entry.level === 'warn'
                          ? 'warning'
                          : 'secondary'
                    }
                    className="mt-0.5 shrink-0"
                  >
                    {entry.event}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{entry.message}</p>
                    {entry.accountId && (
                      <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        {entry.accountId.slice(0, 8)}…
                      </p>
                    )}
                  </div>
                  <span
                    className={cn(
                      'text-[10px] text-muted-foreground whitespace-nowrap shrink-0 mt-0.5',
                    )}
                    title={new Date(entry.ts).toLocaleString()}
                  >
                    {relativeTime(entry.ts)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
