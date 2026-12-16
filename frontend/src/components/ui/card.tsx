import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

export const Card = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & {
  variant?: 'glass' | 'glass-strong' | 'glass-subtle' | 'solid'
  interactive?: boolean
}>(({ className, variant = 'glass', interactive, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'rounded-2xl',
      variant === 'glass' && 'glass-card text-card-foreground',
      variant === 'glass-strong' && 'glass-card-strong text-card-foreground',
      variant === 'glass-subtle' && 'glass-card-subtle text-card-foreground',
      variant === 'solid' && 'bg-solid-card text-card-foreground border shadow',
      interactive && 'hover-lift cursor-pointer',
      className,
    )}
    {...props}
  />
))
Card.displayName = 'Card'

export const CardHeader = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('flex flex-col space-y-1.5 p-6', className)} {...props} />
  ),
)
CardHeader.displayName = 'CardHeader'

export const CardTitle = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('font-semibold leading-none tracking-tight', className)} {...props} />
  ),
)
CardTitle.displayName = 'CardTitle'

export const CardContent = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
  ),
)
CardContent.displayName = 'CardContent'
