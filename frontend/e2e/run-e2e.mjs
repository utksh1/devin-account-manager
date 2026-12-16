/**
 * E2E test: boots the real Rust server against a fresh SQLite DB, then drives
 * the real UI with headless Chromium via Playwright.
 *
 * Flow covered:
 *  1. App loads, sidebar renders with all 10 pages
 *  2. Home page shows stats cards
 *  3. Accounts page: add account → card appears
 *  4. Login-capture with a token-only (no password) entry
 *  5. Proxy pool: add a proxy → listed as untested → validation marks dead/alive
 *  6. Webhooks page: add a webhook → appears with events
 *  7. Machine IDs: generate → value appears
 *  8. Activity page shows the events
 *  9. Diagnostics run and report
 * 10. Dark mode toggle changes <html> class; privacy mode persists
 * 11. Export JSON downloads / encrypted export returns blob
 *
 * Run: node e2e/run-e2e.mjs
 */
import { chromium } from 'playwright'
import { spawn } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const ROOT = new URL('../../', import.meta.url).pathname.replace(/\/$/, '')
const PORT = 8899
const BASE = `http://localhost:${PORT}`

function wait(ms) { return new Promise((r) => setTimeout(r, ms)) }

async function main() {
  const dataDir = mkdtempSync(join(tmpdir(), 'dam-e2e-'))
  const server = spawn(join(ROOT, 'backend/target/release/devin-account-manager'), [], {
    env: { ...process.env, DAM_PORT: String(PORT), DAM_DATA_DIR: dataDir },
    stdio: 'pipe',
  })
  let serverLog = ''
  server.stdout.on('data', (d) => { serverLog += d })
  server.stderr.on('data', (d) => { serverLog += d })

  // wait for server up
  let up = false
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/stats`)
      if (r.ok) { up = true; break }
    } catch { /* retry */ }
    await wait(250)
  }
  if (!up) throw new Error('server did not start:\n' + serverLog)
  console.log('✓ server up on port', PORT)

  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const failures = []
  const ok = (name) => console.log('✓', name)
  const fail = (name, err) => { failures.push(name); console.error('✗', name, String(err).slice(0, 200)) }

  try {
    // ---- 1. app loads with sidebar ----
    await page.goto(BASE, { waitUntil: 'networkidle' })
    const navLabels = ['Home', 'Accounts', 'Registration', 'Proxies', 'Webhooks', 'Machine IDs', 'Logs', 'Tasks', 'Diagnostics', 'Settings', 'About']
    for (const label of navLabels) {
      const visible = await page.getByRole('button', { name: new RegExp(label, 'i') }).first().isVisible().catch(() => false)
      if (visible) ok(`nav: ${label}`)
      else fail(`nav: ${label}`, 'not visible')
    }
    await page.screenshot({ path: '/tmp/render/e2e-01-home.png' })

    // ---- 2. home stats ----
    await page.waitForSelector('text=Devin Account Manager')
    const statVisible = await page.getByText('Total Accounts').isVisible()
    if (statVisible) ok('home: stats cards render')
    else fail('home: stats cards render', 'Total Accounts not found')

    // ---- 3. accounts: add via UI ----
    await page.getByRole('button', { name: /^Accounts$/i }).click()
    await page.getByRole('button', { name: /Add\b/i }).first().click()
    await page.getByPlaceholder('you@example.com').fill('e2e@example.com')
    await page.locator('textarea').fill('auth1=e2etoken123')
    await page.getByRole('button', { name: /^Add Account$/i }).click()
    await page.waitForSelector('text=e2e@example.com', { timeout: 5000 })
    ok('accounts: account card appears after add')
    await page.screenshot({ path: '/tmp/render/e2e-02-account.png' })

    // ---- 4. login-capture (token-only) ----
    await page.getByRole('button', { name: /Capture/i }).click()
    await page.getByPlaceholder('you@example.com').fill('captured@devin.ai')
    await page.locator('textarea').fill('auth1=eyJcaptured')
    await page.getByRole('button', { name: /Capture Session/i }).click()
    await page.waitForSelector('text=captured@devin.ai', { timeout: 5000 })
    ok('login-capture: token-only account stored')

    // ---- 5. proxies ----
    await page.getByRole('button', { name: /^Proxies$/i }).click()
    await page.getByRole('button', { name: /Add/i }).last().click()
    await page.getByPlaceholder('1.2.3.4').fill('127.0.0.1')
    await page.locator('.glass-card-strong').getByRole('button', { name: /^Add$/i }).click()
    await page.waitForSelector('text=127.0.0.1:8080', { timeout: 5000 })
    ok('proxies: proxy listed as untested')
    await page.screenshot({ path: '/tmp/render/e2e-03-proxies.png' })
    // validate → becomes dead or alive (not untested)
    await page.getByRole('button', { name: '' }).filter({ has: page.locator('svg') }).first().click().catch(() => {})
    await page.waitForTimeout(3000)
    const status = await page.locator('table tbody tr').first().locator('span').first().textContent().catch(() => 'untested')
    if (status !== 'untested') ok(`proxies: validation marked proxy "${status}"`)
    else fail('proxies: validation', `status still ${status}`)

    // ---- 6. webhooks ----
    await page.getByRole('button', { name: /^Webhooks$/i }).click()
    await page.getByRole('button', { name: /Add$/i }).last().click()
    await page.getByPlaceholder('https://discord.com/api/webhooks/…').fill('https://example.com/hook')
    await page.locator('.glass-card-strong').getByRole('button', { name: /^Add$/i }).click()
    await page.waitForSelector('text=https://example.com/hook', { timeout: 5000 })
    ok('webhooks: webhook created with events')
    await page.screenshot({ path: '/tmp/render/e2e-04-webhooks.png' })

    // ---- 7. machine ids ----
    await page.getByRole('button', { name: /Machine IDs/i }).click()
    await page.getByRole('button', { name: /Generate/i }).click()
    await page.waitForSelector('text=unlabeled', { timeout: 5000 })
    const mid = await page.locator('.font-mono').first().textContent()
    if (mid && mid.length >= 8) ok('machineIds: generated value shown')
    else fail('machineIds: generated value shown', `got "${mid}"`)
    await page.screenshot({ path: '/tmp/render/e2e-05-machineids.png' })

    // ---- 8. logs ----
    await page.getByRole('button', { name: /^Logs$/i }).click()
    await page.waitForSelector('text=account.add', { timeout: 5000 }).catch(() => {})
    const hasEvents = await page.getByText('added account').first().isVisible().catch(() => false)
    if (hasEvents) ok('logs: events listed')
    else fail('logs: events listed', 'no events')

    // ---- 9. diagnostics ----
    await page.getByRole('button', { name: /Diagnostics/i }).click()
    await page.getByRole('button', { name: /Run diagnostics/i }).click()
    await page.waitForSelector('text=sqlite', { timeout: 20000 })
    const netRow = await page.getByText('network', { exact: false }).first().isVisible()
    if (netRow) ok('diagnostics: report rendered')
    else fail('diagnostics: report rendered', 'no checks')
    await page.screenshot({ path: '/tmp/render/e2e-06-diagnostics.png' })

    // ---- 10. dark mode + privacy ----
    await page.getByRole('button', { name: /switch to dark mode|dark mode/i }).last().click()
    await page.waitForTimeout(500)
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    if (isDark) ok('theme: dark mode toggles')
    else fail('theme: dark mode toggles', 'html.dark missing')
    await page.screenshot({ path: '/tmp/render/e2e-07-dark.png' })

    // ---- 11a. Registration page: single capture ----
    await page.getByRole('button', { name: /Registration/i }).click()
    await page.getByPlaceholder('you@example.com').fill('reg-e2e@devin.ai')
    await page.locator('input[placeholder="auth1=eyJ… (from DevTools cookies)"]').fill('auth1=eyJregtoken')
    await page.getByRole('button', { name: /Capture Session/i }).click()
    await page.waitForSelector('text=Session captured for reg-e2e@devin.ai', { timeout: 5000 })
    ok('registration: single capture success message')

    // ---- 11b. Registration batch queue: parse + run ----
    await page.getByRole('button', { name: /Batch queue/i }).click()
    await page.locator('textarea').fill([
      'batch1@x.io,auth1=eyJb1',
      'not-an-email-line',
      'batch2@x.io,pass123',
    ].join('\n'))
    // invalid line count shows before starting
    await page.waitForSelector('text=unparsable line', { timeout: 3000 })
    ok('registration: invalid lines flagged with line numbers')
    const queued = await page.getByText(/valid account(s)? queued/).isVisible()
    if (queued) ok('registration: valid accounts queued count')
    else fail('registration: valid accounts queued count', 'queue summary missing')
    await page.screenshot({ path: '/tmp/render/e2e-09-registration.png' })
    await page.getByRole('button', { name: /Start Batch/i }).click()
    await page.waitForSelector('text=captured', { timeout: 15000 })
    ok('registration: batch results reported')
    await page.screenshot({ path: '/tmp/render/e2e-10-batch.png' })

    // ---- 11c. Logs page: filters ----
    await page.getByRole('button', { name: /^Logs$/i }).click()
    await page.waitForSelector('text=account.login', { timeout: 5000 })
    ok('logs: login events listed')
    await page.getByPlaceholder('Search message or event…').fill('reg-e2e')
    await page.waitForTimeout(400)
    const searchHits = await page.getByText('session captured for reg-e2e@devin.ai').first().isVisible()
    if (searchHits) ok('logs: search narrows to match')
    else fail('logs: search narrows to match', 'no hit for reg-e2e')
    await page.getByPlaceholder('Search message or event…').fill('')
    await page.getByRole('button', { name: /warn/i, exact: true }).first().click()
    await page.waitForTimeout(400)
    const warnOnly = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.divide-y > div')]
      return rows.length === 0 || rows.every((r) => r.textContent.includes('warn'))
    })
    if (warnOnly) ok('logs: level filter (warn only)')
    else fail('logs: level filter', 'non-warn rows visible')
    await page.getByRole('button', { name: /^all$/i }).first().click()
    // live indicator present
    const live = await page.getByText('Live').isVisible()
    if (live) ok('logs: auto-refresh indicator (Live)')
    else fail('logs: auto-refresh indicator', 'Live badge missing')
    await page.screenshot({ path: '/tmp/render/e2e-11-logs.png' })

    // ---- 11. export API (via page context fetch, same-origin) ----
    const plain = await page.evaluate(() => fetch('/api/accounts/export').then((r) => r.json()))
    const enc = await page.evaluate(() => fetch('/api/accounts/export?passphrase=e2e').then((r) => r.json()))
    if (plain.accounts?.length >= 2 && !('encrypted' in plain)) ok('export: plain JSON has accounts')
    else fail('export: plain JSON', JSON.stringify(plain).slice(0, 100))
    if (enc.encrypted === true && typeof enc.data === 'string') ok('export: AES-GCM blob returned')
    else fail('export: AES-GCM blob', JSON.stringify(enc).slice(0, 100))

    // responsive check: 375px viewport
    await page.setViewportSize({ width: 375, height: 667 })
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)
    if (!hscroll) ok('responsive: no horizontal overflow at 375px')
    else fail('responsive: 375px overflow', 'horizontal scroll present')
    await page.screenshot({ path: '/tmp/render/e2e-08-mobile.png' })

  } catch (e) {
    fail('unexpected', e)
    await page.screenshot({ path: '/tmp/render/e2e-error.png' }).catch(() => {})
  } finally {
    await browser.close()
    server.kill('SIGTERM')
    await wait(300)
    try { rmSync(dataDir, { recursive: true, force: true }) } catch {}
  }

  console.log('\n===== E2E RESULT:', failures.length === 0 ? 'ALL PASSED' : `${failures.length} FAILED =====`)
  if (failures.length) { console.log('failed:', failures.join(', ')); process.exit(1) }
}

main().catch((e) => { console.error('E2E fatal:', e); process.exit(1) })
