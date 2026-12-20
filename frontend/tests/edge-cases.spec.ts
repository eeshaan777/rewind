import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'

async function paste(page: Page, source: string) {
  await page.locator('.monaco-editor').click()
  await page.keyboard.press('Control+a')
  await page.evaluate(text => navigator.clipboard.writeText(text), source)
  await page.keyboard.press('Control+v')
  await expect(page.locator('.status')).toHaveText('Ready to run')
}

test.beforeEach(async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await expect(page.locator('.monaco-editor')).toBeVisible()
})

test('a signal leaves earlier steps playable', async ({ page }) => {
  await paste(page, `#include <csignal>
int main() {
    int n = 3;
    raise(SIGTERM);
    return n;
}`)
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status')).toHaveText('Signal received')
  await expect(page.locator('.console h2')).toContainText('SIGTERM')
  await page.getByRole('slider').press('End')
  await expect(page.locator('tbody')).toContainText('3')
  await expect(page.getByTitle('Previous step', { exact: false })).toBeEnabled()
})

test('500-stop cutoff remains seekable', async ({ page }) => {
  await paste(page, 'int main() {\n int n = 0;\n while (n < 600)\n ++n;\n return 0;\n}')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status')).toHaveText('Step limit reached', { timeout: 18000 })
  const slider = page.getByRole('slider')
  await slider.press('End')
  await expect(page.locator('.step')).toHaveText('Step 500 / 500')
  await expect(page.getByTitle('Last step')).toBeDisabled()
  await slider.press('ArrowLeft')
  await expect(slider).toHaveValue('499')
})

test('narrow desktop, long arrays and focus stay independent of playback', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 })
  await paste(page, 'int main() {\n int a[72] = {1, 2};\n a[63] = 4;\n return 42;\n}')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.console h2')).toContainText('Exit code 42')
  await page.getByRole('slider').press('End')
  const cells = page.getByRole('region', { name: 'a elements' })
  await expect(page.locator('.array-name')).toContainText('Showing 64 of 72')
  await expect(cells.locator('b')).toHaveCount(64)
  const step = await page.getByRole('slider').inputValue()
  await cells.press('ArrowRight')
  await expect.poll(() => cells.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
  const divider = page.getByRole('separator', { name: 'Editor width' })
  await divider.press('End')
  await expect(divider).toHaveAttribute('aria-valuenow', '70')
  await divider.press('ArrowLeft')
  await expect(divider).toHaveAttribute('aria-valuenow', '68')
  await expect(page.getByRole('slider')).toHaveValue(step)
  await expect(page.locator('footer')).toBeInViewport({ ratio: 1 })
  for (const selector of ['body', 'aside', '.console h2']) {
    expect(await page.locator(selector).evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
  }
  await page.getByTitle('Expand console').click()
  await expect(page.getByTitle('Collapse console')).toHaveAttribute('aria-expanded', 'true')
})

for (const action of ['edit', 'Stop', 'Escape']) {
  test(`${action} cancels a running native program`, async ({ page }, testInfo) => {
    const marker = testInfo.outputPath('target.pid')
    await paste(page, `#include <cstdio>
#include <unistd.h>
int main() {
    auto file = fopen(${JSON.stringify(marker)}, "w");
    if (!file) return 1;
    fprintf(file, "%d", getpid());
    fclose(file);
    sleep(10);
    return 0;
}`)
    await page.keyboard.press('Control+Enter')
    await expect.poll(() => existsSync(marker) && readFileSync(marker, 'utf8')).toMatch(/^\d+$/)
    const proc = '/proc/' + readFileSync(marker, 'utf8')
    expect(existsSync(proc)).toBe(true)
    if (action === 'edit') await paste(page, 'int main() { return 42; }')
    else if (action === 'Stop') await page.getByRole('button', { name: /Stop/ }).click()
    else await page.keyboard.press('Escape')
    await expect(page.getByRole('slider')).toBeDisabled()
    await expect(page.locator('.status')).toHaveText('Ready to run')
    await expect.poll(() => existsSync(proc), { timeout: 4000 }).toBe(false)
    if (action === 'edit') {
      await page.keyboard.press('Control+Enter')
      await expect(page.locator('.console h2')).toContainText('Exit code 42')
    }
  })
}

test('backward seeks show changes relative to the previous recorded stop', async ({ page }) => {
  const slider = page.getByRole('slider')
  await slider.press('ArrowRight')
  await slider.press('ArrowRight')
  await slider.press('ArrowRight')
  const low = page.locator('tbody tr').filter({ hasText: 'low' })
  await expect(low.locator('del')).toHaveText('0')
  await expect(low.locator('.changed')).toContainText('4')
  await slider.press('ArrowRight')
  await expect(low.locator('del')).toHaveCount(0)
  await slider.press('ArrowLeft')
  await expect(low.locator('del')).toHaveText('0')
  await slider.press('ArrowLeft')
  await expect(low.locator('.changed')).toHaveCount(0)
})

test('selecting recursive callers compares each frame at its own depth', async ({ page }) => {
  await paste(page, `int count(int n) {
    if (n == 0) return 0;
    return count(n - 1);
}
int main() {
    return count(2);
}`)
  const response = page.waitForResponse('**/api/trace')
  await page.keyboard.press('Control+Enter')
  const trace = await (await response).json()
  const deepest = trace.steps.findIndex((s: {frames: unknown[]}) => s.frames.length === 4)
  expect(deepest).toBeGreaterThan(0)
  const slider = page.getByRole('slider')
  await expect(slider).toBeEnabled()
  for (let i = 0; i < deepest; i++) await slider.press('ArrowRight')
  const stack = page.locator('.stack button')
  await expect(stack).toHaveCount(4)
  for (const depth of [0, 1, 2]) {
    await stack.nth(depth).click()
    await expect(page.locator('.value')).toHaveText(String(depth))
    await expect(page.locator('td.changed')).toHaveCount(0)
  }
  await slider.press('ArrowLeft')
  await expect(stack.first()).toHaveAttribute('aria-pressed', 'true')
})

test('the console discloses output truncation before the captured text', async ({ page }) => {
  await paste(page, '#include <cstdio>\nint main() {\n std::printf("%065537d", 0);\n return 0;\n}')
  await page.keyboard.press('Control+Enter')
  const log = page.getByRole('log')
  await expect(log.locator('.warning')).toBeInViewport()
  await expect(log.locator('.warning')).toContainText('64 KiB')
  expect((await log.textContent())?.endsWith('0'.repeat(65536))).toBe(true)
})

test('shadowed names never produce a guessed change', async ({ page }) => {
  await paste(page, `int main() {
    int x = 1;
    {
        int x = 2;
        ++x;
    }
    return 0;
}`)
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status')).toHaveText('Trace ready')
  const slider = page.getByRole('slider')
  await slider.press('ArrowRight')
  await slider.press('ArrowRight')
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await expect(page.locator('td.changed')).toHaveCount(0)
  await slider.press('ArrowRight')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('td.changed')).toHaveCount(0)
})
