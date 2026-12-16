import { Moon, Sun, Eye, EyeOff, Activity } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store/useStore'

export function TitleBar({ onRefresh, isRefreshing }: { onRefresh: () => void; isRefreshing: boolean }) {
  const { darkMode, setDarkMode, privacyMode, setPrivacyMode, stats } = useStore()

  return (
    <div
      className="flex items-center h-9 w-full flex-shrink-0 px-3 gap-2 select-none rounded-xl mt-1 glass-card-subtle"
    >
      <div className="w-5 h-5 rounded-md gradient-bg-primary flex items-center justify-center font-bold text-[10px]">
        D
      </div>
      <span className="text-xs font-medium tracking-wide text-foreground/70">
        Devin Account Manager
      </span>
      <span className="text-[10px] text-muted-foreground/60">v0.1.0</span>

      <div className="flex-1" />

      {stats && stats.total > 0 && (
        <span className="hidden sm:flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Activity className="h-3 w-3" />
          {stats.active}/{stats.total} active
        </span>
      )}

      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        onClick={onRefresh}
        disabled={isRefreshing}
        title="Refresh all data"
      >
        <Activity className={isRefreshing ? 'h-3.5 w-3.5 animate-pulse' : 'h-3.5 w-3.5'} />
      </Button>

      <Button
        variant={privacyMode ? 'default' : 'ghost'}
        size="icon"
        className="h-7 w-7"
        onClick={() => setPrivacyMode(!privacyMode)}
        title={privacyMode ? 'Disable privacy mode' : 'Enable privacy mode'}
      >
        {privacyMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </Button>

      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        onClick={() => setDarkMode(!darkMode)}
        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      </Button>
    </div>
  )
}
