import { $, positioned } from './dom.js'
import { renameSection, sectionMenu, setSectionsLive, commitSections } from './editor.js'
import { openMenu } from './menu.js'
import { barNumber, barsIn, beatAfter, beatAtOrBefore, isDownbeat, nearestBeat } from './music.js'
import { INITIAL_ZOOM, playFrom, ws } from './player.js'
import { MIN_LEN, boundaryAt, colorOf, moveBoundary } from './sections.js'
import { beats, downbeats, state } from './state.js'

const MIN_LABEL_PX = 28
const ZOOM_MAX = 400
const EDGE_PX = 6
const DRAG_PX = 4
const DBLCLICK_MS = 220
const CURSORS = { start: 'ew-resize', end: 'ew-resize', move: 'grab' }

let zoomLevel = INITIAL_ZOOM
let blocks = []

const stage = () => $('stage')
// The scrolling column (right of the lane labels); all time <-> pixel maths is relative to it.
const track = () => $('ruler').parentElement
const scrollers = () => document.querySelectorAll('.scrolls')
const duration = () => ws.getDuration()

export const timeAt = (clientX) =>
  Math.min(duration(), Math.max(0, (clientX - track().getBoundingClientRect().left + ws.getScroll()) / state.pps))

const snap = (t, free) => (free ? t : nearestBeat(beats(), t, duration()))
const inLoop = (t) => state.loop && t >= state.loop.start && t < state.loop.end

export const makeLoop = (start, end) => ({
  start,
  end,
  loop: true,
  label: `bars ${barNumber(downbeats(), start)}–${barNumber(downbeats(), end - 1e-3)}`,
})

export function applyScroll() {
  const x = ws.getScroll()
  scrollers().forEach((s) => {
    s.style.transform = `translateX(${-x}px)`
  })
}

// Make `loop` the loop, turned on (or, with null, remove it).
export function setActive(loop, on = true) {
  state.loop = loop
  state.active = loop && on ? loop : null
  drawLoop()
}

// Turn the loop off and on again; while off it stays on screen, greyed out, and doesn't repeat.
export function toggleLoop() {
  if (state.loop) setActive(state.loop, !state.active)
}

function drawLoop() {
  const box = $('loopBox')
  const loop = state.loop
  box.style.display = loop ? 'block' : 'none'
  box.classList.toggle('off', Boolean(loop) && !state.active)
  if (!loop) return
  box.style.left = `${loop.start * state.pps}px`
  box.style.width = `${(loop.end - loop.start) * state.pps}px`
}

// A loop going on while playing, with the playhead outside it, takes the playhead to its start.
function enterLoop() {
  const t = ws.getCurrentTime()
  if (ws.isPlaying() && state.active && (t < state.active.start || t >= state.active.end)) {
    ws.setTime(state.active.start)
  }
}

export const loopSection = (i) => setActive({ ...state.sections[i], section: i })

export function renderLane() {
  const lane = $('lane')
  lane.replaceChildren()
  blocks = state.sections.map((s, i) => {
    const block = positioned('block', lane, s.start * state.pps, (s.end - s.start) * state.pps)
    block.style.setProperty('--c', colorOf(s.label))
    block.textContent = s.label
    block.title = `${s.label} · ${barsIn(downbeats(), s.start, s.end)} bars · double-click to rename, right-click for more`
    let clickTimer
    block.onclick = () => {
      clearTimeout(clickTimer)
      clickTimer = setTimeout(() => playFrom(s.start), DBLCLICK_MS)
    }
    block.ondblclick = () => {
      clearTimeout(clickTimer)
      renameSection(i)
    }
    block.oncontextmenu = (e) => {
      e.preventDefault()
      sectionMenu(i, e)
    }
    return block
  })
  // A section loop follows its section by where it is, not its place in the list, which edits change.
  const on = Boolean(state.active)
  if (state.loop?.section != null) {
    const { start, end } = state.loop
    const i = state.sections.findIndex((s) => s.start === start && s.end === end)
    setActive(i >= 0 ? { ...state.sections[i], section: i } : { ...state.loop, section: undefined }, on)
  } else {
    setActive(state.loop, on)
  }
}

export const blockAt = (i) => blocks[i]

export function highlightPlaying(t) {
  state.sections.forEach((s, i) => blocks[i]?.classList.toggle('playing', t >= s.start && t < s.end))
}

export function movePlayhead(t) {
  $('playhead').style.left = `${t * state.pps}px`
}

export function clearTimeline() {
  for (const id of ['ruler', 'lane', 'beats']) $(id).replaceChildren()
  blocks = []
  setActive(null)
}

export function layout() {
  if (!state.analysis || !duration()) return
  const width = ws.getWrapper().clientWidth
  state.pps = width / duration()
  scrollers().forEach((s) => {
    s.style.width = `${width}px`
  })

  const ruler = $('ruler')
  const beatLane = $('beats')
  ruler.replaceChildren()
  beatLane.replaceChildren()

  const db = downbeats()
  const barPx = db.length > 1 ? ((db.at(-1) - db[0]) / (db.length - 1)) * state.pps : Infinity
  const labelEvery = Math.max(1, Math.ceil(MIN_LABEL_PX / barPx))
  db.forEach((t, i) => {
    const bar = positioned('bar', ruler, t * state.pps)
    if (i % labelEvery === 0) bar.append(Object.assign(document.createElement('span'), { textContent: i + 1 }))
  })

  for (const t of beats()) {
    // The same test as the click's accent, so what's drawn is what's heard.
    const down = isDownbeat(db, t)
    positioned(down ? 'beat down' : 'beat', beatLane, t * state.pps).style.height = down ? '26px' : '14px'
  }

  renderLane()
  movePlayhead(ws.getCurrentTime())
  applyScroll()
}

const fitLevel = () => track().clientWidth / duration()

export function setZoom(level, clientX) {
  const z = Math.min(ZOOM_MAX, Math.max(fitLevel(), level))
  if (!duration() || z === zoomLevel) return
  const rect = track().getBoundingClientRect()
  const offset = (clientX ?? rect.left + rect.width / 2) - rect.left
  const t = (ws.getScroll() + offset) / state.pps
  zoomLevel = z
  ws.zoom(z)
  state.pps = ws.getWrapper().clientWidth / duration()
  ws.setScroll(t * state.pps - offset)
}

export function zoomToFit() {
  if (!duration()) return
  zoomLevel = fitLevel()
  ws.zoom(zoomLevel)
  ws.setScroll(0)
}

function onWheel(e) {
  if (e.target.closest('.knob')) return
  if (e.ctrlKey) {
    e.preventDefault()
    setZoom(zoomLevel * Math.exp(-e.deltaY * 0.01), e.clientX)
  } else if (!$('waveform').contains(e.target)) {
    // Up and down scrolls the page; only sideways moves the timeline.
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    e.preventDefault()
    ws.setScroll(ws.getScroll() + e.deltaX)
  }
}

function loopEdgeAt(t) {
  if (!state.loop) return null
  if (Math.abs(t - state.loop.start) * state.pps < EDGE_PX) return 'start'
  if (Math.abs(t - state.loop.end) * state.pps < EDGE_PX) return 'end'
  return inLoop(t) ? 'move' : null
}

// Follow a drag on `el` until the pointer is let go or the drag is cancelled; `end(ev, cancelled)`.
function followDrag(el, e, move, end) {
  el.setPointerCapture(e.pointerId)
  const stop = (ev) => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', stop)
    el.removeEventListener('pointercancel', stop)
    end(ev, ev.type === 'pointercancel')
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', stop)
  el.addEventListener('pointercancel', stop)
}

function dragLoop(e) {
  if (e.button !== 0 || !state.analysis) return
  const ruler = $('ruler')
  const x0 = e.clientX
  const t0 = timeAt(x0)
  const mode = loopEdgeAt(t0) ?? 'new'
  const orig = state.loop && { ...state.loop }
  const wasOn = Boolean(state.active)
  let dragged = false

  const move = (ev) => {
    if (!dragged && Math.abs(ev.clientX - x0) < DRAG_PX) return
    dragged = true
    const t = timeAt(ev.clientX)
    if (mode === 'new') {
      const a = Math.min(t0, t)
      const b = Math.max(t0, t)
      setActive(ev.altKey ? makeLoop(a, b) : makeLoop(beatAtOrBefore(beats(), a), beatAfter(beats(), b, duration())))
    } else if (mode === 'move') {
      const len = orig.end - orig.start
      const s = Math.min(duration() - len, Math.max(0, snap(orig.start + (t - t0), ev.altKey)))
      setActive(makeLoop(s, s + len))
    } else {
      const v = snap(t, ev.altKey)
      setActive(
        mode === 'start'
          ? makeLoop(Math.min(v, orig.end - MIN_LEN), orig.end)
          : makeLoop(orig.start, Math.max(v, orig.start + MIN_LEN)),
      )
    }
  }
  const up = (ev, cancelled) => {
    if (cancelled) {
      if (dragged) setActive(orig, wasOn)
      return
    }
    // A click on the loop turns it off and on; anywhere else on the ruler it moves the playhead.
    if (!dragged) {
      if (mode === 'new') ws.setTime(timeAt(ev.clientX))
      else toggleLoop()
    } else {
      enterLoop()
    }
  }
  followDrag(ruler, e, move, up)
}

function dragBoundary(e) {
  if (e.button !== 0 || e.target.tagName === 'INPUT') return
  const boundary = boundaryAt(state.sections, timeAt(e.clientX), EDGE_PX / state.pps)
  if (!boundary) return
  e.preventDefault()
  const lane = $('lane')
  const x0 = e.clientX
  const before = state.sections
  let moved = false

  const move = (ev) => {
    // A shaky click isn't a drag, and mustn't make an empty undo step.
    if (!moved && Math.abs(ev.clientX - x0) < DRAG_PX) return
    moved = true
    setSectionsLive(moveBoundary(before, boundary, snap(timeAt(ev.clientX), ev.altKey), duration()))
  }
  const up = (_, cancelled) => {
    if (!moved) return
    if (cancelled) return setSectionsLive(before)
    commitSections(state.sections, before)
    lane.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true })
  }
  followDrag(lane, e, move, up)
}

export function initTimeline() {
  const ruler = $('ruler')
  const lane = $('lane')
  stage().addEventListener('wheel', onWheel, { passive: false, capture: true })

  ruler.addEventListener('pointermove', (e) => {
    if (!e.buttons) ruler.style.cursor = CURSORS[loopEdgeAt(timeAt(e.clientX))] ?? 'pointer'
  })
  ruler.addEventListener('pointerdown', dragLoop)
  ruler.addEventListener('dblclick', (e) => {
    if (inLoop(timeAt(e.clientX))) setActive(null)
  })
  ruler.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    const loop = state.loop
    openMenu(
      [
        {
          label: state.active ? 'Turn loop off' : 'Turn loop on',
          disabled: !loop,
          run: () => (toggleLoop(), enterLoop()),
        },
        { label: 'Remove loop', disabled: !loop, run: () => setActive(null) },
      ],
      e.clientX,
      e.clientY,
    )
  })

  lane.addEventListener('pointermove', (e) => {
    if (e.buttons) return
    const near = boundaryAt(state.sections, timeAt(e.clientX), EDGE_PX / state.pps)
    lane.style.cursor = near ? 'ew-resize' : ''
  })
  lane.addEventListener('pointerdown', dragBoundary)
}
