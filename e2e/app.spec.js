import { expect, test } from '@playwright/test'

import { SONG_ID } from './make-fixture.mjs'

const blocks = (page) => page.locator('#lane .block')
const loopBox = (page) => page.locator('#loopBox')
const playheadX = (page) => page.locator('#playhead').evaluate((el) => parseFloat(el.style.left) || 0)
const scrollX = (page) => page.locator('#lane').evaluate((el) => el.style.transform)
const undoKey = 'ControlOrMeta+z'
const redoKey = 'ControlOrMeta+Shift+z'

let problems = []

async function openSong(page) {
  await page.goto('/')
  await expect(page.locator(`#library option[value="${SONG_ID}"]`)).toHaveText('E2E Test Song')
  await page.locator('#library').selectOption(SONG_ID)
  await expect(blocks(page)).toHaveCount(4)
}

const savedSections = (page) =>
  page.waitForResponse((r) => r.url().endsWith(`/api/song/${SONG_ID}/sections`) && r.request().method() === 'PUT')

test.beforeEach(async ({ page, request }) => {
  await request.delete(`/api/song/${SONG_ID}/sections`)
  problems = []
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`)
  })
})

test.afterEach(() => {
  expect(problems, 'no errors in the browser').toEqual([])
})

test('opens a song with sections, bars and beats', async ({ page }) => {
  await openSong(page)
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'chorus', 'outro'])
  expect(await page.locator('#ruler .bar').count()).toBeGreaterThan(5)
  expect(await page.locator('#beats .beat').count()).toBeGreaterThan(20)
  await expect(page.locator('#info')).toHaveText('detected 120 BPM · 1.00×')
  await expect(page.locator('#mixer')).toHaveText('Separate stems')
})

test('rename with double-click, undo and redo, and the edit is saved', async ({ page }) => {
  await openSong(page)
  await blocks(page).first().dblclick()
  const saved = savedSections(page)
  await page.locator('input.rename').fill('Intro A')
  await page.locator('input.rename').press('Enter')
  await expect(blocks(page).first()).toHaveText('Intro A')
  await saved

  await page.keyboard.press(undoKey)
  await expect(blocks(page).first()).toHaveText('intro')
  await page.keyboard.press(redoKey)
  await expect(blocks(page).first()).toHaveText('Intro A')

  await savedSections(page)
  await openSong(page)
  await expect(blocks(page).first()).toHaveText('Intro A')
})

test('escape cancels a rename', async ({ page }) => {
  await openSong(page)
  await blocks(page).nth(1).dblclick()
  await page.locator('input.rename').fill('nope')
  await page.locator('input.rename').press('Escape')
  await expect(blocks(page).nth(1)).toHaveText('verse')
})

test('context menu: split, merge, delete and revert', async ({ page }) => {
  await openSong(page)
  const verse = blocks(page).nth(1)

  await verse.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Split here' }).click()
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'verse', 'chorus', 'outro'])

  await blocks(page).nth(1).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Merge with next' }).click()
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'chorus', 'outro'])

  await blocks(page).nth(2).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'outro'])

  await blocks(page).first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Revert to detected' }).click()
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'chorus', 'outro'])

  await page.keyboard.press(undoKey)
  await expect(blocks(page)).toHaveText(['intro', 'verse', 'outro'])
})

test('dragging a section boundary moves it and snaps to a beat', async ({ page }) => {
  await openSong(page)
  const verse = await blocks(page).nth(1).boundingBox()
  const intro = await blocks(page).first().boundingBox()
  const y = verse.y + verse.height / 2

  await page.mouse.move(verse.x + 1, y)
  await page.mouse.down()
  await page.mouse.move(verse.x + 60, y, { steps: 5 })
  const saved = savedSections(page)
  await page.mouse.up()
  const body = JSON.parse((await saved).request().postData())

  expect((await blocks(page).first().boundingBox()).width).toBeGreaterThan(intro.width + 40)
  expect(body[0].end).toBe(body[1].start)
  expect((body[0].end * 2) % 1).toBe(0)
})

test('section loop from the menu; Enter returns to the loop start, Stop looping clears it', async ({ page }) => {
  await openSong(page)
  // Zoom in so the timeline is wider than the screen and can scroll.
  for (let i = 0; i < 3; i++) await page.locator('#zoomIn').click()
  await expect(loopBox(page)).toBeHidden()
  await blocks(page).nth(2).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Loop this section (chorus)' }).click()
  await expect(loopBox(page)).toBeVisible()

  const loopStart = await loopBox(page).evaluate((el) => parseFloat(el.style.left))
  await expect.poll(() => playheadX(page)).toBeGreaterThan(loopStart + 5)
  await page.keyboard.press('Space')
  await page.waitForTimeout(250)
  const scrollBefore = await scrollX(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => playheadX(page)).toBeCloseTo(loopStart, 0)
  await expect(loopBox(page)).toBeVisible()
  expect(await scrollX(page), 'Enter does not scroll when the loop start is on screen').toBe(scrollBefore)

  await blocks(page).nth(2).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Stop looping' }).click()
  await expect(loopBox(page)).toBeHidden()
})

test('without a loop, Enter returns to the start of the song', async ({ page }) => {
  await openSong(page)
  await page.keyboard.press('Space')
  await expect.poll(() => playheadX(page)).toBeGreaterThan(5)
  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await expect.poll(() => playheadX(page)).toBe(0)
})

test('dragging on the ruler creates a loop without starting playback', async ({ page }) => {
  await openSong(page)
  const ruler = await page.locator('#ruler').boundingBox()
  const y = ruler.y + ruler.height / 2
  await page.mouse.move(ruler.x + 200, y)
  await page.mouse.down()
  await page.mouse.move(ruler.x + 420, y, { steps: 5 })
  await page.mouse.up()

  await expect(loopBox(page)).toBeVisible()
  expect((await loopBox(page).boundingBox()).width).toBeGreaterThan(150)
  const x = await playheadX(page)
  await page.waitForTimeout(500)
  expect(await playheadX(page)).toBe(x)
})

test('zoom buttons and BPM change the view and speed', async ({ page }) => {
  await openSong(page)
  const before = (await page.locator('#lane').boundingBox()).width
  await page.locator('#zoomIn').click()
  await expect.poll(async () => (await page.locator('#lane').boundingBox()).width).toBeGreaterThan(before)

  await page.locator('#bpm').fill('132')
  await expect(page.locator('#info')).toHaveText('detected 120 BPM · 1.10×')
  await page.locator('#bpmReset').click()
  await expect(page.locator('#info')).toHaveText('detected 120 BPM · 1.00×')
})

test('space starts and stops playback', async ({ page }) => {
  await openSong(page)
  await page.keyboard.press('Space')
  await expect.poll(() => playheadX(page)).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  // The browser sends one last position update right after pausing; let it settle first.
  await page.waitForTimeout(250)
  const stopped = await playheadX(page)
  await page.waitForTimeout(500)
  expect(await playheadX(page)).toBeCloseTo(stopped, 0)
})
