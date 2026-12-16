import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'outline' | 'ghost' | 'destructive' | 'secondary'
type Size = 'default' | 'sm' | 'icon'

const variantCls: Record<Variant, string> = {
  default: 'gradient-bg-primary border-0',
  outline: 'border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] hover:bg-muted',
  ghost: 'hover:bg-muted',
  destructive: 'bg-destructive text-destructive-foreground border-0 hover:bg-destructive/90',
  secondary: 'bg-muted text-foreground border-0 hover:bg-muted/70',
}

const sizeCls: Record<Size, string> = {
  default: 'h-9 px-4 text-sm rounded-xl',
  sm: 'h-8 px-3 text-xs rounded-lg',
  icon: 'h-9 w-9 rounded-xl',
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 font-medium transition-all',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]/50',
        'disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
        variantCls[variant],
        sizeCls[size],
        className,
      )}
      {...props}
    />
  ),
)
Button.displayName = 'Button'
