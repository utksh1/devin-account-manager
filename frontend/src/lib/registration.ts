// Registration (login-capture) line parsing and log filtering helpers.
// Pure functions — unit-tested in registration.test.ts.

export interface ParsedCredential {
  email: string
  password?: string
  sessionToken?: string
}

/**
 * Parse one line of the batch capture box.
 * Accepted forms (comma or tab separated, trailing commas tolerated):
 *   email
 *   email,password
 *   email,auth1=eyJ…            (long/token-looking second field)
 *   email,token                  (same — anything with auth1= or >40 chars)
 *   email,password,token         (mixed)
 * Whitespace is trimmed; blank lines and # comments are skipped.
 */
export function parseCredentialLine(line: string): ParsedCredential | null {
  const raw = line.trim();
  if (!raw || raw.startsWith('#')) return null;

  const sep = raw.includes('\t') ? '\t' : ',';
  const parts = raw
    .split(sep)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const email = parts[0] ?? '';
  if (!isPlausibleEmail(email)) return null;

  const second = parts[1] ?? '';
  const third = parts[2] ?? '';
  const looksLikeToken = (v: string) => v.startsWith('auth1=') || v.length > 40;

  if (second === '') {
    return { email };
  }
  if (looksLikeToken(second)) {
    // email,token — password (if any) is third
    return {
      email,
      sessionToken: second,
      password: third || undefined,
    };
  }
  // email,password[,token]
  return {
    email,
    password: second || undefined,
    sessionToken: third && looksLikeToken(third) ? third : third || undefined,
  };
}

/**
 * Parse a whole paste. Returns {items, errors} with 1-based line numbers in
 * the errors so the UI can point at the exact bad line.
 */
export function parseCredentialBatch(
  text: string,
): { items: ParsedCredential[]; errors: { line: number; text: string }[] } {
  const items: ParsedCredential[] = [];
  const errors: { line: number; text: string }[] = [];
  text
    .split('\n')
    .forEach((line, i) => {
      if (!line.trim() || line.trim().startsWith('#')) return; // skip silently
      const parsed = parseCredentialLine(line);
      if (parsed) items.push(parsed);
      else errors.push({ line: i + 1, text: line.trim().slice(0, 60) });
    });
  return { items, errors };
}

/** Loose email shape check: something@domain.tld */
export function isPlausibleEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

// ---------------------------------------------------------------------------
// Log helpers
// ---------------------------------------------------------------------------

export type LogLevel = 'info' | 'warn' | 'error' | 'success'

export interface LogFilter {
  q: string
  level: 'all' | LogLevel
  event: string // '' = all
}

export function filterLogs<
  T extends { level: string; event: string; message: string },
>(logs: T[], filter: LogFilter): T[] {
  return logs.filter((l) => {
    if (filter.level !== 'all' && l.level !== filter.level) return false;
    if (filter.event && l.event !== filter.event) return false;
    if (filter.q) {
      const q = filter.q.toLowerCase();
      const hit =
        l.message.toLowerCase().includes(q) || l.event.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export function distinctEvents<
  T extends { event: string },
>(logs: T[]): string[] {
  return [...new Set(logs.map((l) => l.event))].sort();
}

/** CSV export for the currently filtered log view. */
export function logsToCsv<
  T extends { id: number; ts: number; level: string; event: string; message: string },
>(logs: T[]): string {
  const esc = (v: string) => {
    const needs = v.includes(',') || v.includes('"') || v.includes('\n');
    return needs ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const head = 'id,timestamp,level,event,message';
  const rows = logs.map((l) =>
    [
      String(l.id),
      new Date(l.ts).toISOString(),
      l.level,
      l.event,
      esc(l.message),
    ].join(','),
  );
  return [head, ...rows].join('\n');
}

/** Trigger a browser download of text content. */
export function downloadText(filename: string, text: string, mime = 'text/csv'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
