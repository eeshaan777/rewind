import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.monaco-editor')).toBeVisible()
})

test('recorded line navigation, keyboard markers and pausing on a repeat', async ({ page }) => {
  const slider = page.getByRole('slider')
  const line = page.locator('.line-numbers').getByText('9', { exact: true })
  await line.click()
  await expect(slider).toHaveValue('12')
  await line.click()
  await expect(slider).toHaveValue('7')
  await page.keyboard.press('F9')
  await expect(page.locator('.glyph-margin-widgets .marker')).toHaveCount(1)
  await page.keyboard.press('F8')
  await expect(slider).toHaveValue('12')
  await page.keyboard.press('Shift+F8')
  await expect(slider).toHaveValue('7')
  await page.getByLabel('Playback speed').selectOption('8')
  await page.getByTitle('Play', { exact: true }).click()
  await expect(page.getByTitle('Play', { exact: true })).toBeVisible()
  await expect(slider).toHaveValue('12')
  await page.locator('.glyph-margin-widgets .marker').click()
  await expect(page.locator('.glyph-margin-widgets .marker')).toHaveCount(0)
})

test('step over and step out find an actual recorded ancestor', async ({ page }) => {
  await page.getByLabel('Example file').selectOption('fibonacci.cpp')
  const slider = page.getByRole('slider')
  await slider.press('Home')
  await page.getByTitle('Step over (F10)').click()
  const after = await slider.inputValue()
  expect(Number(after)).toBeGreaterThan(30)
  await expect(page.locator('.current-number')).toHaveText('15')
  await slider.press('Home')
  await slider.press('ArrowRight')
  await expect(page.locator('.current-number')).toHaveText('4')
  await page.keyboard.press('Shift+F10')
  await expect(slider).toHaveValue(after)
  await expect(page.getByTitle('Step out (Shift+F10)')).toBeDisabled()
})

test('a local file stays in its own draft, can be downloaded and never auto-runs', async ({ page }) => {
  const code = 'int main() { return 42; }'
  let runs = 0
  page.on('request', req => { if (req.url().endsWith('/api/trace')) runs++ })
  await page.locator('input[type=file]').setInputFiles({
    name: 'search.cpp', mimeType: 'text/plain', buffer: Buffer.from(code),
  })
  await expect(page.locator('.monaco-editor')).toContainText('42')
  await expect(page.locator('.file h2')).toContainText('search (2).cpp')
  await expect(page.getByRole('slider')).toBeDisabled()
  const download = page.waitForEvent('download')
  await page.getByTitle('Download source').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('search (2).cpp')
  expect(readFileSync(await file.path(), 'utf8')).toBe(code)
  await page.getByLabel('Example file').selectOption('search.cpp')
  await expect(page.getByRole('slider')).toHaveValue('7')
  await page.getByLabel('Example file').selectOption('search (2).cpp')
  await expect(page.locator('.monaco-editor')).toContainText('42')
  expect(runs).toBe(0)
})

test('restore replaces edited code and diagnostics with the matching native example', async ({ page }) => {
  await page.locator('.monaco-editor').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('int main() { return missing; }')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('log')).toContainText('missing')
  await page.locator('.diagnostics button').first().click()
  await expect(page.locator('.error-number')).toHaveText('1')
  page.once('dialog', dialog => dialog.accept())
  await page.getByTitle('Restore original file').click()
  await expect(page.locator('.monaco-editor')).toContainText('target')
  await expect(page.locator('.current-number')).toHaveText('9')
  await expect(page.locator('.error-number')).toHaveCount(0)
  await expect(page.getByRole('log')).toHaveText('Found at index 5')
})

test('help pauses playback and owns keyboard focus while open', async ({ page }) => {
  await page.getByTitle('Play', { exact: true }).click()
  await page.keyboard.press('?')
  const help = page.getByRole('dialog')
  await expect(help).toBeVisible()
  await expect(help).toContainText('trusted C++')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await expect(page.getByRole('slider')).toHaveValue('7')
  await expect(page.getByTitle('Play', { exact: true })).toBeVisible()
})

test('a partial trace remains inspectable when the depth limit is reached', async ({ page }) => {
  await page.locator('.monaco-editor').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('int f(int n){return n ? f(n-1) : 1;} int main(){return f(250);}')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.status')).toHaveText('Trace limit reached', { timeout: 18000 })
  await page.getByRole('slider').press('End')
  await expect(page.locator('.stack button')).toHaveCount(128)
  await expect(page.getByRole('log')).toContainText('Partial trace')
})
