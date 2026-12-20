import { expect, test, type Locator, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const media = resolve('../docs/media')
const size = { width: 1440, height: 900 }

// Headless video omits the OS pointer. Follow real mouse events with a visual
// pointer during the walkthrough. Leave the underlying app and trace untouched.
async function showPointer(page: Page) {
  await page.evaluate(() => {
    const pointer = document.createElement('div')
    pointer.id = 'demo-pointer'
    Object.assign(pointer.style, { position: 'fixed', left: 0, top: 0, width: '17px', height: '22px',
      zIndex: 99999, pointerEvents: 'none', display: 'none',
      filter: 'drop-shadow(0 2px 3px #0009) drop-shadow(0 0 1px #000)' })
    pointer.innerHTML = '<svg viewBox="0 0 17 22"><path fill="#fff" stroke="#202531" stroke-width="1" d="M1 1L16 13H9.5L13 19.5L9.6 21L6.4 14.5L1 19Z"/></svg>'
    document.body.appendChild(pointer)
    addEventListener('mousemove', e => {
      pointer.style.display = 'block'
      pointer.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    })
    addEventListener('mousedown', () => {
      pointer.firstElementChild!.animate([{ scale: '1' }, { scale: '.74' }, { scale: '1' }], { duration: 240 })
    })
  })
}

test('record the local walkthrough from working controls', async ({ browser, baseURL }, info) => {
  test.setTimeout(120000)
  mkdirSync(media, { recursive: true })
  const context = await browser.newContext({ baseURL, viewport: size,
    recordVideo: { dir: info.outputPath('video'), size } })
  const page = await context.newPage()
  const wait = (ms: number) => page.waitForTimeout(ms)
  const file = page.getByLabel('Example file')
  const slider = page.getByRole('slider')
  const run = page.getByRole('button', { name: /^Run/ })
  const play = page.getByTitle('Play', { exact: true })
  async function hover(control: Locator) {
    const box = await control.boundingBox()
    if (!box) throw new Error('Missing demo control ' + control)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 16 })
    await wait(170)
  }
  async function click(control: Locator) {
    await hover(control)
    await control.click()
  }
  async function example(name: string) {
    await hover(file)
    await file.selectOption(name + '.cpp')
    await page.mouse.move(636, 30, { steps: 12 })
    await wait(800)
  }
  async function screenshot(name: string) {
    await page.screenshot({ path: resolve(media, name + '.png'), animations: 'disabled',
      style: '#demo-pointer { visibility: hidden }' })
  }

  await page.goto('/')
  await expect(page.locator('.current-number')).toHaveText('9')
  await page.evaluate(() => document.fonts.ready)
  await wait(400)
  await screenshot('search')
  const theme = async (name: string) => {
    await page.getByTitle('Change theme').click()
    await page.getByRole('button', { name, exact: true }).click()
    await page.mouse.move(650, 50)
    await wait(300)
  }
  await theme('Paper')
  await screenshot('paper')
  await theme('Lagoon')
  await screenshot('lagoon')
  await theme('Graphite')
  await showPointer(page)
  await page.mouse.move(650, 50)
  await wait(1500)
  await click(page.locator('.line-tag'))
  const speed = page.getByLabel('Playback speed')
  await hover(speed)
  await speed.selectOption('2')
  await click(run)
  await expect(page.locator('.status')).toHaveText('Trace ready')
  await expect(slider).toHaveValue('1')
  await click(play)
  await expect(slider).toHaveValue('7')
  await wait(1100)
  await click(play)
  await expect(slider).toHaveValue('12')
  await wait(1350)
  await click(page.getByRole('button', { name: 'mid', exact: true }))
  await wait(1200)
  await click(page.locator('.intervals button').first())
  await wait(1050)
  await click(page.getByRole('button', { name: 'Inspector', exact: true }))
  await wait(850)
  await speed.selectOption('1')
  await example('fibonacci')
  await expect(page.locator('.tree button')).toHaveCount(10)
  await screenshot('calls')
  await wait(800)
  await click(page.getByRole('button', { name: /#5 fib\(1\) · Go to step/ }))
  await wait(1050)
  await click(page.getByRole('button', { name: /#2 fib\(4\) · Inspect/ }))
  await wait(800)
  await click(page.getByRole('button', { name: /Call stack/ }))
  await wait(1250)
  await example('references')
  await expect(page.locator('.binding')).toHaveCount(5)
  await screenshot('memory')
  await wait(950)
  await click(page.locator('.binding').filter({ hasText: 'item' }).getByRole('button', { name: /prices/ }))
  await wait(1300)
  await click(page.getByRole('button', { name: 'Inspector', exact: true }))
  await wait(1250)
  await example('vector')
  await click(page.getByTitle('Previous step (←)'))
  await wait(850)
  await click(page.getByTitle('Next step (→)'))
  await wait(1000)
  await click(page.getByRole('button', { name: 'Step notes' }))
  await wait(1450)
  await example('prefix')
  await click(page.getByRole('button', { name: 'Input', exact: true }))
  const stdin = page.getByRole('textbox', { name: 'Program input' })
  await stdin.selectText()
  await page.keyboard.type('10 20 30 40 50', { delay: 65 })
  await click(run)
  await expect(page.getByRole('log')).toContainText('Sum = 150')
  await click(page.getByTitle('Last step'))
  await expect(page.locator('.cells b')).toHaveText(['10','30','60','100','150'])
  await wait(1600)
  await example('search')
  await wait(1450)
  const video = page.video()!
  await context.close()
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '2.8', '-i', await video.path(),
    '-an', '-c:v', 'libx264', '-threads', '4', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', resolve(media, 'rewind.mp4')])
})
