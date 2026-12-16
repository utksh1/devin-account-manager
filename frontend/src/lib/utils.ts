import { clsx, type ClassValue } from 'clsx'

export function cn(...inputs: ClassValue[]): string {
  return clsx(...inputs)
}

/** Mask an email for privacy mode: alice@example.com → a•••c@e•••.com */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@')
  if (!domain) return mask(name)
  return `${mask(name)}@${mask(domain.split('.')[0])}.${domain.split('.').slice(1).join('.')}`
  function mask(s: string): string {
    if (s.length <= 2) return s[0] + '•'
    return s[0] + '•'.repeat(Math.min(s.length - 2, 6)) + s[s.length - 1]
  }
}

export function maskText(text: string): string {
  if (!text) return text
  return text[0] + '•'.repeat(Math.min(text.length - 1, 8))
}

/** Convert hex color to rgba with alpha (from Kiro's toRgba helper). */
export function toRgba(hex: string, alpha = 1): string {
  let h = hex.replace('#', '')
  if (h.length === 8) h = h.slice(2)
  if (h.length === 6) h = h.slice(0, 6)
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hex
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function formatAcu(v: number): string {
  return v.toLocaleString(undefined, { maximumFractionDigits: 1 })
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleString()
}

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}

export const PLAN_COLORS: Record<string, string> = {
  Free: 'bg-gray-500',
  Core: 'bg-blue-500',
  Pro: 'bg-purple-500',
  Team: 'bg-amber-500',
  Enterprise: 'bg-emerald-600',
}
