import { describe, it, expect } from 'vitest'
import {
  parseCredentialLine,
  parseCredentialBatch,
  isPlausibleEmail,
  filterLogs,
  distinctEvents,
  logsToCsv,
} from '@/lib/registration'

describe('parseCredentialLine', () => {
  it('parses email only', () => {
    expect(parseCredentialLine('a@x.io')).toEqual({ email: 'a@x.io' })
  })

  it('parses email,password', () => {
    expect(parseCredentialLine('a@x.io,pw123')).toEqual({
      email: 'a@x.io',
      password: 'pw123',
      sessionToken: undefined,
    })
  })

  it('detects auth1= token in second field', () => {
    expect(parseCredentialLine('a@x.io,auth1=eyJabc')).toEqual({
      email: 'a@x.io',
      sessionToken: 'auth1=eyJabc',
      password: undefined,
    })
  })

  it('detects long token (>40 chars) without auth1= prefix', () => {
    const tok = 'x'.repeat(50)
    expect(parseCredentialLine(`a@x.io,${tok}`)).toEqual({
      email: 'a@x.io',
      sessionToken: tok,
      password: undefined,
    })
  })

  it('parses email,password,token triple', () => {
    expect(parseCredentialLine('a@x.io,pw,auth1=zzz')).toEqual({
      email: 'a@x.io',
      password: 'pw',
      sessionToken: 'auth1=zzz',
    })
  })

  it('supports tab separators and trims whitespace', () => {
    expect(parseCredentialLine('  a@x.io \t pw  ')).toEqual({
      email: 'a@x.io',
      password: 'pw',
      sessionToken: undefined,
    })
  })

  it('rejects blank and comment lines', () => {
    expect(parseCredentialLine('')).toBeNull()
    expect(parseCredentialLine('   ')).toBeNull()
    expect(parseCredentialLine('# comment')).toBeNull()
  })

  it('rejects lines without a plausible email', () => {
    expect(parseCredentialLine('not-an-email,pw')).toBeNull()
    expect(parseCredentialLine('@x.io')).toBeNull()
    expect(parseCredentialLine('a@x')).toBeNull()
  })
})

describe('parseCredentialBatch', () => {
  it('parses a mixed batch and reports bad lines with numbers', () => {
    const text = [
      'alice@x.io,pw1',
      'garbage line here',
      'bob@x.io,auth1=eyJtok',
      '# note',
      '',
      'carol@x.io,pw3,auth1=extra',
    ].join('\n')
    const { items, errors } = parseCredentialBatch(text)
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ email: 'alice@x.io', password: 'pw1' })
    expect(items[1]).toMatchObject({ email: 'bob@x.io', sessionToken: 'auth1=eyJtok' })
    expect(items[2]).toMatchObject({ email: 'carol@x.io', password: 'pw3', sessionToken: 'auth1=extra' })
    expect(errors).toHaveLength(1)
    expect(errors[0].line).toBe(2) // 1-based
  })

  it('empty text → empty results', () => {
    const r = parseCredentialBatch('')
    expect(r.items).toHaveLength(0)
    expect(r.errors).toHaveLength(0)
  })
})

describe('isPlausibleEmail', () => {
  it('accepts normal emails', () => {
    for (const good of ['a@b.io', 'first.last@sub.domain.co', 'x_y@z.tv']) {
      expect(isPlausibleEmail(good)).toBe(true)
    }
  })
  it('rejects malformed', () => {
    for (const bad of ['a@b', 'ab.io', 'a b@c.io', '@c.io', '']) {
      expect(isPlausibleEmail(bad)).toBe(false)
    }
  })
})

describe('filterLogs', () => {
  const logs = [
    { level: 'info', event: 'account.add', message: 'added account alice' },
    { level: 'warn', event: 'account.check', message: 'check failed: expired' },
    { level: 'error', event: 'batch-error', message: 'batch login failed' },
    { level: 'info', event: 'proxy.check', message: 'proxy alive' },
  ]

  it('all filter passes everything', () => {
    expect(filterLogs(logs, { q: '', level: 'all', event: '' })).toHaveLength(4)
  })

  it('level filter', () => {
    expect(filterLogs(logs, { q: '', level: 'warn', event: '' })).toHaveLength(1)
  })

  it('event filter', () => {
    expect(filterLogs(logs, { q: '', level: 'all', event: 'proxy.check' })).toHaveLength(1)
  })

  it('q matches message case-insensitively', () => {
    expect(filterLogs(logs, { q: 'ALICE', level: 'all', event: '' })).toHaveLength(1)
  })

  it('q matches event too', () => {
    expect(filterLogs(logs, { q: 'batch', level: 'all', event: '' })).toHaveLength(1)
  })

  it('combined filters are ANDed', () => {
    expect(filterLogs(logs, { q: 'failed', level: 'error', event: '' })).toHaveLength(1)
    expect(filterLogs(logs, { q: 'proxy', level: 'error', event: '' })).toHaveLength(0)
  })
})

describe('distinctEvents', () => {
  it('dedupes and sorts', () => {
    const logs = [
      { event: 'b' }, { event: 'a' }, { event: 'b' },
    ]
    expect(distinctEvents(logs)).toEqual(['a', 'b'])
  })
})

describe('logsToCsv', () => {
  it('escapes commas and quotes, ISO timestamps', () => {
    const logs = [
      { id: 1, ts: new Date('2026-12-16T12:00:00Z').getTime(), level: 'info', event: 'account.add', message: 'added a, b "and" c' },
    ]
    const csv = logsToCsv(logs)
    const lines = csv.split('\n')
    expect(lines[0]).toBe('id,timestamp,level,event,message')
    expect(lines[1]).toContain('2026-12-16T12:00:00.000Z')
    expect(lines[1]).toContain('"added a, b ""and"" c"')
  })

  it('no escaping needed for simple messages', () => {
    const logs = [
      { id: 2, ts: 1000, level: 'info', event: 'x', message: 'plain' },
    ]
    expect(logsToCsv(logs).split('\n')[1]).toBe('2,1970-01-01T00:00:01.000Z,info,x,plain')
  })

  it('empty logs → header only', () => {
    expect(logsToCsv([])).toBe('id,timestamp,level,event,message')
  })
})
