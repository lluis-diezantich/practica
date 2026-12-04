import { expect, test } from '@playwright/test'

import { SONG_ID, STEMS_SONG_ID } from './make-fixture.mjs'

const blocks = (page) => page.locator('#lane .block')
const loopBox = (page) => page.locator('#loopBox')
// A trackpad pinch arrives as a wheel event with Ctrl held.
const zoomIn = async (page, times = 1) => {
  const box = await page.locator('#waveform').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.down('Control')
  for (let i = 0; i < times; i++) await page.mouse.wheel(0, -40)
  await page.keyboard.up('Control')
}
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
  await expect(page.locator('#stemLanes')).toHaveText('Separate stems')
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
  await zoomIn(page, 3)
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

test('pinching zooms, and BPM changes the speed', async ({ page }) => {
  await openSong(page)
  const before = (await page.locator('#lane').boundingBox()).width
  await zoomIn(page)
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

// Largest alpha value drawn on a stem lane's canvas: ~230 when audible, ~64 when greyed out, 0 when empty.
const laneAlpha = (page, stem) =>
  page.locator(`.stem-lane[data-stem="${stem}"] canvas`).evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let max = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > max) max = data[i]
    return max
  })

async function openStemsSong(page) {
  await page.goto('/')
  await page.locator('#library').selectOption(STEMS_SONG_ID)
  await expect(page.locator('.stem-head')).toHaveCount(4)
  await expect.poll(() => laneAlpha(page, 'drums')).toBeGreaterThan(150)
}

test('stem lanes draw a waveform per stem, aligned with the timeline', async ({ page }) => {
  await openStemsSong(page)
  await expect(page.locator('.stem-head .name')).toHaveText(['drums', 'bass', 'vocals', 'other'])
  for (const stem of ['bass', 'vocals', 'other']) expect(await laneAlpha(page, stem)).toBeGreaterThan(150)

  const left = async (sel) => Math.round((await page.locator(sel).boundingBox()).x)
  const x = await left('#ruler')
  for (const sel of ['#lane', '#waveform', '.stem-lane[data-stem="drums"]']) expect(await left(sel)).toBe(x)

  await blocks(page).nth(2).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Loop this section (chorus)' }).click()
  const box = await loopBox(page).boundingBox()
  const lanes = await page.locator('#stemLanes').boundingBox()
  expect(box.y + box.height).toBeGreaterThanOrEqual(lanes.y + lanes.height - 1)
})

test('mute and solo grey out the right stem lanes', async ({ page }) => {
  await openStemsSong(page)
  const head = (stem) => page.locator(`.stem-head[data-stem="${stem}"]`)

  await head('drums').getByRole('button', { name: 'M' }).click()
  await expect(head('drums')).toHaveClass(/off/)
  await expect.poll(() => laneAlpha(page, 'drums')).toBeLessThan(100)
  expect(await laneAlpha(page, 'bass')).toBeGreaterThan(150)

  await head('vocals').getByRole('button', { name: 'S' }).click()
  for (const stem of ['drums', 'bass', 'other']) await expect(head(stem)).toHaveClass(/off/)
  await expect(head('vocals')).not.toHaveClass(/off/)
  await expect.poll(() => laneAlpha(page, 'bass')).toBeLessThan(100)

  await head('vocals').getByRole('button', { name: 'S' }).click()
  await head('drums').getByRole('button', { name: 'M' }).click()
  for (const stem of ['drums', 'bass', 'vocals', 'other']) await expect(head(stem)).not.toHaveClass(/off/)
})

test('stem lanes redraw when zooming', async ({ page }) => {
  await openStemsSong(page)
  const snapshot = () => page.locator('.stem-lane[data-stem="drums"] canvas').evaluate((c) => c.toDataURL())
  const before = await snapshot()
  await zoomIn(page)
  await expect.poll(snapshot).not.toBe(before)
})

test('volume knobs turn by dragging, scrolling and keys, reset on double-click, and Music is remembered', async ({
  page,
}) => {
  await openStemsSong(page)
  const drums = page.locator('.stem-head[data-stem="drums"] .knob')
  const value = (loc) => loc.getAttribute('aria-valuenow').then(Number)
  await expect(drums).toHaveAttribute('aria-valuetext', '100%')

  const box = await drums.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 75, { steps: 5 })
  await page.mouse.up()
  await expect(drums).toHaveAttribute('aria-valuetext', '50%')

  await drums.focus()
  await page.keyboard.press('ArrowUp')
  expect(await value(drums)).toBeCloseTo(0.55)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, 90)
  expect(await value(drums)).toBeCloseTo(0.4)
  await drums.dblclick()
  await expect(drums).toHaveAttribute('aria-valuetext', '100%')

  const music = page.locator('#musicVol')
  await music.focus()
  await page.keyboard.press('Home')
  await expect(music).toHaveAttribute('aria-valuetext', '0%')
  await page.reload()
  await expect(page.locator('#musicVol')).toHaveAttribute('aria-valuetext', '0%')
  await page.locator('#musicVol').dblclick()
  await expect(page.locator('#musicVol')).toHaveAttribute('aria-valuetext', '100%')
})

test('works with no internet access', async ({ page }) => {
  const external = []
  await page.route('**/*', (route) => {
    const { hostname } = new URL(route.request().url())
    if (hostname === '127.0.0.1' || hostname === 'localhost') return route.continue()
    external.push(route.request().url())
    return route.abort('internetdisconnected')
  })
  await openStemsSong(page)
  await expect(blocks(page)).toHaveCount(4)
  await page.keyboard.press('Space')
  await expect.poll(() => playheadX(page)).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  expect(external, 'the page made no requests outside this machine').toEqual([])
})

test('a section loop stays on its section when an earlier one is deleted', async ({ page }) => {
  await openSong(page)
  await blocks(page).nth(2).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Loop this section (chorus)' }).click()
  await page.keyboard.press('Space')
  const chorus = async () => (await blocks(page).filter({ hasText: 'chorus' }).boundingBox()).x
  const loop = async () => (await loopBox(page).boundingBox()).x
  expect(await loop()).toBeCloseTo(await chorus(), 0)
  const saved = savedSections(page)
  await blocks(page).first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await saved
  await expect(blocks(page)).toHaveCount(3)
  // The chorus is now third of three: the loop is still on it.
  expect(await loop()).toBeCloseTo(await chorus(), 0)
})

test('undo in the BPM box undoes the typing, not a section edit', async ({ page }) => {
  await openSong(page)
  await blocks(page).first().dblclick()
  const saved = savedSections(page)
  await page.locator('input.rename').fill('Intro A')
  await page.locator('input.rename').press('Enter')
  await saved
  await page.locator('#bpm').click()
  await page.keyboard.press(undoKey)
  await expect(blocks(page).first()).toHaveText('Intro A')
})

test('holding Space starts playback once', async ({ page }) => {
  await openSong(page)
  await page.keyboard.down('Space')
  await page.keyboard.down('Space')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect.poll(() => playheadX(page)).toBeGreaterThan(2)
  await page.keyboard.press('Space')
})

test('? shows the shortcuts, and Esc or ? hides them', async ({ page }) => {
  await openSong(page)
  const list = page.locator('dialog.shortcuts')
  await page.keyboard.press('?')
  await expect(list).toBeVisible()
  await expect(list).toContainText('Drag on the bar numbers')
  // Keys don't reach the song behind it.
  await page.keyboard.press('Space')
  expect(await playheadX(page)).toBe(0)
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await page.getByRole('button', { name: 'Shortcuts' }).click()
  await expect(list).toBeVisible()
  await page.keyboard.press('?')
  await expect(list).toBeHidden()
})

// A loop made by dragging on the bar numbers, as in Overdub.
async function rulerLoop(page) {
  const ruler = await page.locator('#ruler').boundingBox()
  const y = ruler.y + ruler.height / 2
  await page.mouse.move(ruler.x + 200, y)
  await page.mouse.down()
  await page.mouse.move(ruler.x + 420, y, { steps: 5 })
  await page.mouse.up()
  await expect(loopBox(page)).toBeVisible()
  return { ruler, y, middle: ruler.x + 310 }
}

test('the loop turns off and on with a click or L, and a double-click removes it', async ({ page }) => {
  await openSong(page)
  const { y, middle } = await rulerLoop(page)
  await page.mouse.click(middle, y)
  await expect(loopBox(page)).toHaveClass(/off/)
  await page.keyboard.press('l')
  await expect(loopBox(page)).not.toHaveClass(/off/)
  await page.mouse.click(middle, y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Turn loop off' }).click()
  await expect(loopBox(page)).toHaveClass(/off/)
  await page.mouse.dblclick(middle, y)
  await expect(loopBox(page)).toBeHidden()
  await page.mouse.click(middle, y, { button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Remove loop' })).toHaveAttribute('aria-disabled', 'true')
})

test('clicking elsewhere keeps the loop, and playing from outside it starts at the loop', async ({ page }) => {
  await openSong(page)
  const { ruler, y } = await rulerLoop(page)
  const loopStart = await loopBox(page).evaluate((el) => parseFloat(el.style.left))
  // A click on the bar numbers outside the loop only moves the playhead.
  await page.mouse.click(ruler.x + 60, y)
  await expect(loopBox(page)).toBeVisible()
  expect(await playheadX(page)).toBeLessThan(loopStart)
  // Clicking a section plays from it; the loop stays.
  await blocks(page).first().click()
  await expect.poll(() => playheadX(page)).toBeGreaterThan(0)
  await expect(loopBox(page)).toBeVisible()
  await page.keyboard.press('Space')
  await page.mouse.click(ruler.x + 60, y)
  await page.keyboard.press('Space')
  await expect.poll(() => playheadX(page)).toBeGreaterThanOrEqual(loopStart - 1)
  await page.keyboard.press('Space')
})
