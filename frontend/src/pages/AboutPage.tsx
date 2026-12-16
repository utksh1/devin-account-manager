import { Info } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui'

export function AboutPage() {
  return (
    <div className="flex-1 p-6 space-y-4 overflow-auto">
      <div className="page-hero p-6">
        <div className="relative flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl gradient-bg-primary flex items-center justify-center font-bold text-2xl">
            D
          </div>
          <div>
            <h1 className="text-2xl font-bold text-primary">Devin Account Manager</h1>
            <p className="text-muted-foreground">v0.1.0 · web-based, local-first</p>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Info className="h-4 w-4 text-primary" />
            About this project
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            A multi-account manager for <strong className="text-foreground">Devin</strong> (the AI software
            engineer from Cognition), inspired by the layout and UX of the Kiro Account Manager — re-built as
            a web app: <strong className="text-foreground">Rust (Axum)</strong> backend with
            <strong className="text-foreground"> SQLite</strong> storage and a
            <strong className="text-foreground"> React + Vite + Tailwind</strong> frontend.
          </p>
          <p>Features: multi-account storage with session cookies, one-click switching, ACU usage and plan checks against the Devin API, groups, tags, filters, import/export, an activity log, 15 theme colors, dark mode, and privacy mode.</p>
          <div className="border-t pt-3 space-y-1.5 text-xs">
            <p><strong className="text-foreground">Data:</strong> everything is stored locally in SQLite (<code>devin_accounts.db</code>); no third-party services.</p>
            <p><strong className="text-foreground">API:</strong> only calls app.devin.ai endpoints when you click Check or Switch (usage-limit, subscription, auth1).</p>
            <p><strong className="text-foreground">License:</strong> AGPL-3.0, same spirit as the original Kiro Account Manager.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
