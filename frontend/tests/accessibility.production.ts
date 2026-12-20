import { expect, test } from '@playwright/test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

test('automated accessibility checks across workspace views', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') })
  await page.goto('/')
  const example = page.getByLabel('Example file')
  async function check(state: string) {
    await page.evaluate(() => document.fonts.ready)
    const problems = await page.evaluate(async () => {
      const { axe } = window as typeof window & { axe: typeof import('axe-core') }
      const result = await axe.run()
      return result.violations.map(rule => [rule.id, rule.help, rule.nodes.map(n => n.target)])
    })
    expect.soft(problems, state).toEqual([])
  }
  await expect(page.locator('.current-number')).toHaveText('9')
  await check('Binary search')
  await page.locator('.guides summary').click()
  await check('Guide selection')
  await page.keyboard.press('Escape')
  await page.locator('.help').click()
  await check('Help')
  await page.keyboard.press('Escape')
  await example.selectOption('fibonacci.cpp')
  await expect(page.locator('.tree button')).toHaveCount(10)
  await check('Call tree')
  await example.selectOption('references.cpp')
  await expect(page.locator('.binding')).toHaveCount(5)
  await check('Memory')
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await check('History')
  await page.getByRole('button', { name: 'Input', exact: true }).click()
  await check('Program input')
  await page.setViewportSize({ width: 800, height: 600 })
  await example.selectOption('search.cpp')
  await check('Compact desktop')
})

test('themes preserve playback, update Monaco and persist across reloads', async ({ page }) => {
  await page.addInitScript({ path: require.resolve('axe-core/axe.min.js') })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto('/')
  const background = page.locator('.monaco-editor .monaco-editor-background').first()
  const choose = async (name: string) => {
    await page.getByTitle('Change theme').click()
    await page.getByRole('button', { name, exact: true }).click()
  }
  await expect(page.locator('.current-number')).toHaveText('9')
  await page.getByRole('slider').press('ArrowRight')
  for (const [theme, color] of [['Paper', 'rgb(252, 252, 250)'], ['Lagoon', 'rgb(8, 27, 35)']]) {
    await choose(theme)
    await expect(background).toHaveCSS('background-color', color)
    await expect(page.getByRole('slider')).toHaveValue('8')
    const issues = await page.evaluate(async () => {
      const { axe } = window as typeof window & { axe: typeof import('axe-core') }
      return (await axe.run()).violations.map(r => [r.id, r.nodes.map(n => n.target)])
    })
    expect.soft(issues).toEqual([])
  }
  await page.reload()
  await expect(background).toHaveCSS('background-color', 'rgb(8, 27, 35)')
  await choose('System')
  await expect(background).toHaveCSS('background-color', 'rgb(252, 252, 250)')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(background).toHaveCSS('background-color', 'rgb(13, 17, 23)')
})
