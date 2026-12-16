import { describe, it, expect } from 'vitest'
import { maskEmail, maskText, toRgba, formatAcu, relativeTime, PLAN_COLORS, cn } from '@/lib/utils'

describe('maskEmail', () => {
  it('masks local part and domain of a long email', () => {
    expect(maskEmail('alice@example.com')).toBe('a•••e@e•••••e.com') // keeps first+last, dots = min(len-2, 6)
  })
  it('keeps short names partially', () => {
    expect(maskEmail('ab@cd.io')).toBe('a•@c•.io')
  })
  it('passes through plain text without @', () => {
    expect(maskEmail('plainuser')).toBe('p••••••r')
  })
})

describe('maskText', () => {
  it('masks everything but first char', () => {
    expect(maskText('secret123')).toBe('s••••••••')
  })
  it('handles empty', () => {
    expect(maskText('')).toBe('')
  })
})

describe('toRgba', () => {
  it('converts hex to rgba', () => {
    expect(toRgba('#5B8CFF')).toBe('rgba(91, 140, 255, 1)')
    expect(toRgba('#22C55E', 0.5)).toBe('rgba(34, 197, 94, 0.5)')
  })
  it('handles ARGB 8-digit', () => {
    expect(toRgba('#FF22C55E', 1)).toBe('rgba(34, 197, 94, 1)')
  })
  it('passes through invalid hex', () => {
    expect(toRgba('nope')).toBe('nope')
  })
})

describe('formatAcu', () => {
  it('formats numbers with fraction limit', () => {
    expect(formatAcu(12.5)).toBe('12.5')
    expect(formatAcu(1234.567)).toBe('1,234.6')
    expect(formatAcu(0)).toBe('0')
  })
})

describe('relativeTime', () => {
  it('says just now for <1m', () => {
    expect(relativeTime(Date.now() - 1000)).toBe('just now')
  })
  it('minutes', () => {
    expect(relativeTime(Date.now() - 5 * 60000)).toBe('5m ago')
  })
  it('hours', () => {
    expect(relativeTime(Date.now() - 3 * 3600000)).toBe('3h ago')
  })
  it('days', () => {
    expect(relativeTime(Date.now() - 2 * 86400000)).toBe('2d ago')
  })
})

describe('PLAN_COLORS', () => {
  it('covers known plans', () => {
    expect(PLAN_COLORS.Free).toBeTruthy()
    expect(PLAN_COLORS.Pro).toBeTruthy()
    expect(PLAN_COLORS.Team).toBeTruthy()
  })
})

describe('cn', () => {
  it('joins classes', () => {
    expect(cn('a', false && 'b', 'c')).toBe('a c')
  })
})
