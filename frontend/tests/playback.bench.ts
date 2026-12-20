import { test, expect, type Page } from '@playwright/test'
import { appendFileSync } from 'node:fs'

// Discard 10 warm-ups. Include state commit and a synchronous layout read.
// No frame, graphics driver or paint time is implied by this measurement.
async function sample(page: Page, first: number, range: number) {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(async ({ first, range }) => {
    const slider = document.querySelector('input[type=range]')!
    const step = document.querySelector('.step strong')!
    const inspector = document.querySelector('aside')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const times: number[] = []
    for (let i = 0; i < 110; i++) {
      const target = String(first + i % range)
      const start = performance.now()
      set.call(slider, target)
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      if (step.textContent !== target) throw new Error('Step was not committed')
      void inspector.scrollHeight
      if (i >= 10) times.push(Number((performance.now() - start).toFixed(3)))
    }
    const sorted = [...times].sort((a, b) => a - b)
    return { medianMs: (sorted[49] + sorted[50]) / 2, p95Ms: sorted[94], samplesMs: times }
  }, { first, range })
}

test('production startup, search and high-density scrubbing', async ({ page }, info) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!performance.getEntriesByName('controls').length && document.querySelector('.timeline input')) {
        performance.mark('controls')
      }
      if (document.querySelector('.current-number')) {
        performance.mark('editor')
        observer.disconnect()
      }
    })
    observer.observe(document, { subtree: true, childList: true })
  })
  await page.goto('/')
  await expect(page.locator('.current-number')).toHaveText('9')
  const [controlsMs, editorMs] = await page.evaluate(() => ['controls','editor'].map(n =>
    Math.round(performance.getEntriesByName(n)[0].startTime)))
  const search = await sample(page, 2, 14)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const vars = Array.from({ length: 120 }, (_, i) => 'v' + i + '=' + i).join(',')
  const source = `int main() {
    int ${vars};
    int a[64] = {};
    int i = 0;
    while (i < 12) {
        a[i] = i;
        ++i;
    }
    return 0;
}`
  await page.locator('.monaco-editor').click()
  await page.keyboard.press('Control+a')
  await page.evaluate(text => navigator.clipboard.writeText(text), source)
  await page.keyboard.press('Control+v')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status')).toHaveText('Trace ready', { timeout: 18000 })
  const dense = await sample(page, 6, 30)
  await expect(page.locator('tbody tr')).toHaveCount(121)
  await expect(page.locator('.cells b')).toHaveCount(64)
  console.log('Navigation to controls and editor marker (ms)', controlsMs, editorMs)
  for (const [name, sample] of Object.entries({ search, dense })) {
    console.log(name, 'slider to layout', sample.medianMs.toFixed(2), 'ms median,', sample.p95Ms.toFixed(2), 'ms p95')
  }
  if (process.env.REWIND_BENCH_RESULTS) {
    const row = { run: info.repeatEachIndex + 1, controlsMs, editorMs, search, dense }
    appendFileSync(process.env.REWIND_BENCH_RESULTS, JSON.stringify(row) + '\n')
  }
})
