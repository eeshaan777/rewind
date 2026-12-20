import { expect, test } from '@playwright/test'

test('production assets use local URLs, immutable hashes and negotiated compressed bytes', async ({ request }) => {
  const html = await request.get('/')
  expect(html.ok()).toBeTruthy()
  expect(html.headers()['cache-control']).toBe('no-cache')
  const source = await html.text()
  const assets = Array.from(source.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), m => m[1])
  expect(assets.length).toBeGreaterThan(1)
  expect(source).not.toContain('monaco-')
  for (const path of assets) {
    const compressed = await request.get(path, { headers: { 'Accept-Encoding': 'gzip' } })
    const plain = await request.get(path, { headers: { 'Accept-Encoding': 'identity' } })
    expect(compressed.headers()['content-encoding']).toBe('gzip')
    expect(compressed.headers()['cache-control']).toContain('immutable')
    expect(plain.headers()['content-encoding']).toBeUndefined()
    expect(await compressed.text()).toBe(await plain.text())
  }
  for (const path of ['/backend/main.py', '/.env', '/AGENTS.md', '/src/player.ts', '/package-lock.json']) {
    expect((await request.get(path)).status()).toBe(404)
  }
})

test('playback is available while Monaco loads, then the production API records locally', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.protocol.startsWith('http') && url.origin !== 'http://127.0.0.1:8000') errors.push(req.url())
  })
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/monaco-*.js', async route => {
    await gate
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  try {
    await expect(page.getByRole('slider')).toHaveValue('7')
    await page.getByTitle('Next step', { exact: false }).click()
    await expect(page.getByRole('slider')).toHaveValue('8')
    await expect(page.locator('.monaco-editor')).toHaveCount(0)
  } finally { release() }
  await expect(page.locator('.current-number')).toHaveText('13')
  await page.getByRole('button', { name: /^Run/ }).click()
  await expect(page.getByRole('log')).toContainText('Found at index 5')
  await expect(page.getByRole('slider')).toHaveValue('1')
  await expect(page.locator('.status')).toHaveText('Trace ready')
  expect(errors).toEqual([])
})
