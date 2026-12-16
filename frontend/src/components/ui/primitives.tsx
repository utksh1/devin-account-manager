import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning'

const variantCls: Record<Variant, string> = {
  default: 'bg-primary/10 text-primary border border-primary/20',
  secondary: 'bg-muted text-foreground border-transparent',
  destructive: 'bg-destructive/10 text-destructive border border-destructive/25',
  outline: 'border border-[var(--glass-border)] text-muted-foreground bg-[var(--glass-bg-subtle)]',
  success: 'bg-success/10 text-success border border-success/25',
  warning: 'bg-warning/10 text-[#b45309] dark:text-warning border border-warning/25',
}

export const Badge = forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement> & { variant?: Variant }>(
  ({ className, variant = 'default', ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap',
        variantCls[variant],
        className,
      )}
      {...props}
    />
  ),
)
Badge.displayName = 'Badge'

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-xl border border-input bg-[var(--glass-bg-subtle)] px-3 py-1 text-sm',
        'backdrop-blur-md transition-all placeholder:text-muted-foreground/60',
        'focus:outline-none focus:ring-2 focus:ring-[var(--color-ring)]/40 focus:border-primary/30',
        className,
      )}
      {...props}
    />
  ),
)
Input.displayName = 'Input'

export const Label = forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('text-sm font-medium leading-none text-foreground/90', className)}
      {...props}
    />
  ),
)
Label.displayName = 'Label'

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative w-10 h-6 rounded-full transition-colors shrink-0 cursor-pointer',
        checked ? 'bg-primary' : 'bg-muted-foreground/30',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      <span
        className={cn(
          'absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform',
          checked && 'translate-x-4',
        )}
      />
    </button>
  )
}
