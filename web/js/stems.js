import { api, flash } from './api.js'
import { $ } from './dom.js'
import { knob } from './knob.js'
import { formatTime } from './music.js'
import { ws } from './player.js'
import { state } from './state.js'

const STEMS = ['drums', 'bass', 'vocals', 'other']
const COLORS = { drums: '#d99a6c', bass: '#b3d36b', vocals: '#e3b04b', other: '#a98fe0' }
// Further off than this, a stem is put back in step with the drums, and the full mix follows them.
const DRIFT = 0.05
const POLL_MS = 3000

let stems = null
let peaks = null
let pollTimer = null
let drawQueued = false
let playbackRate = 1
const muted = new Set()
const soloed = new Set()
const stemVolume = Object.fromEntries(STEMS.map((n) => [n, 1]))

const musicVolume = () => Number($('musicVol').value)
const each = (fn) => stems && Object.values(stems).forEach(fn)
const audible = (name) => (soloed.size ? soloed.has(name) : !muted.has(name))

export function applyGains() {
  if (!stems) {
    ws.setVolume(musicVolume())
    return
  }
  for (const n of STEMS) {
    stems[n].volume = audible(n) ? stemVolume[n] * musicVolume() : 0
    document.querySelector(`.stem-head[data-stem="${n}"]`)?.classList.toggle('off', !audible(n))
  }
  drawLanes()
}

export function setStemRate(r) {
  playbackRate = r
  each((a) => {
    a.playbackRate = r
    a.preservesPitch = true
  })
}

const master = () => stems?.[STEMS[0]]

export function syncStems(force = false) {
  const t = ws.getCurrentTime()
  if (force) return each((a) => (a.currentTime = t))
  const m = master()
  // One still seeking reads as late; seeking it again would only make it stutter.
  // The full mix seeking is a jump of its own, which followSeek hands on to the stems.
  if (!m || m.seeking || ws.getMediaElement().seeking) return
  const ref = m.currentTime
  // The full mix is muted, so moving it is silent: it follows the stems rather than leading them.
  if (Math.abs(ref - t) > DRIFT) ws.setTime(ref)
  each((a) => {
    if (a !== m && !a.seeking && Math.abs(a.currentTime - ref) > DRIFT) a.currentTime = ref
  })
}

// A seek of the full mix the stems didn't cause.
export function followSeek(t) {
  if (stems && Math.abs(master().currentTime - t) > DRIFT) syncStems(true)
}

export const playStems = () => {
  syncStems()
  each((a) => a.play().catch(() => {}))
}

// Resolves once every stem has buffered enough to play through from where it is.
export function stemsReady() {
  if (!stems) return Promise.resolve()
  syncStems()
  return Promise.all(
    Object.values(stems).map((a) =>
      a.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && !a.seeking
        ? null
        : new Promise((ok) => {
            a.addEventListener('canplaythrough', ok, { once: true })
            a.addEventListener('error', ok, { once: true })
            setTimeout(ok, 3000)
          }),
    ),
  )
}

export function pauseStems() {
  each((a) => a.pause())
  syncStems(true)
}

function drawLane(canvas, data, rate, color, dim) {
  const dpr = devicePixelRatio || 1
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const g = canvas.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  g.fillStyle = color
  g.globalAlpha = dim ? 0.25 : 0.9
  const scroll = ws.getScroll()
  const perPx = rate / state.pps
  const mid = h / 2
  const maxBar = h - 8
  for (let x = 0; x < w; x++) {
    const from = Math.floor((scroll + x) * perPx)
    const to = Math.min(data.length, Math.max(from + 1, Math.floor((scroll + x + 1) * perPx)))
    let loudest = 0
    for (let i = from; i < to; i++) if (data[i] > loudest) loudest = data[i]
    const bar = Math.max(1, (loudest / 255) * maxBar)
    g.fillRect(x, mid - bar / 2, 1, bar)
  }
}

export function drawLanes() {
  if (!peaks || drawQueued) return
  drawQueued = true
  requestAnimationFrame(() => {
    drawQueued = false
    if (!peaks) return
    for (const n of STEMS) {
      const canvas = document.querySelector(`.stem-lane[data-stem="${n}"] canvas`)
      if (canvas) drawLane(canvas, peaks.stems[n], peaks.rate, COLORS[n], !audible(n))
    }
  })
}

const decodePeaks = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

async function loadPeaks(id) {
  try {
    const data = await api(`/api/song/${id}/peaks`)
    if (id !== state.songId) return
    peaks = { rate: data.rate, stems: Object.fromEntries(STEMS.map((n) => [n, decodePeaks(data.stems[n])])) }
    drawLanes()
  } catch (err) {
    flash(`Could not load stem waveforms: ${err.message}`)
  }
}

function loadStems(id) {
  stems = Object.fromEntries(
    STEMS.map((n) => {
      const a = new Audio(`/api/song/${id}/stem/${n}`)
      a.preload = 'auto'
      // One that won't load would leave the song silent (the full mix is muted): go back to the full mix.
      a.addEventListener('error', () => {
        if (id !== state.songId || !stems) return
        flash(`Could not load the ${n} stem: playing the full mix instead.`)
        unloadStems()
        renderStems('error', 0, `the ${n} stem could not be loaded`)
      })
      return [n, a]
    }),
  )
  ws.setMuted(true)
  setStemRate(playbackRate)
  if (ws.isPlaying()) playStems()
  else syncStems(true)
  loadPeaks(id)
}

export function unloadStems() {
  clearTimeout(pollTimer)
  each((a) => {
    a.pause()
    a.removeAttribute('src')
    a.load()
  })
  stems = null
  peaks = null
  ws.setMuted(false)
  applyGains()
  $('stemHeads').replaceChildren()
  $('stemLanes').replaceChildren()
}

function toggleIn(set, name, button) {
  if (set.has(name)) set.delete(name)
  else set.add(name)
  button.classList.toggle('on', set.has(name))
  applyGains()
}

function button(className, text, title) {
  return Object.assign(document.createElement('button'), { type: 'button', className, textContent: text, title })
}

function stemHead(name) {
  const row = document.createElement('div')
  row.className = 'stem-head'
  row.dataset.stem = name
  row.style.setProperty('--c', COLORS[name])
  const label = Object.assign(document.createElement('span'), { className: 'name', textContent: name })
  const mute = button('mute', 'M', `Mute ${name}`)
  const solo = button('solo', 'S', `Solo ${name}`)
  const vol = knob(document.createElement('div'), {
    value: stemVolume[name],
    label: `${name} volume`,
    color: COLORS[name],
  })
  mute.classList.toggle('on', muted.has(name))
  solo.classList.toggle('on', soloed.has(name))
  mute.onclick = () => toggleIn(muted, name, mute)
  solo.onclick = () => toggleIn(soloed, name, solo)
  vol.oninput = () => {
    stemVolume[name] = Number(vol.value)
    applyGains()
  }
  const buttons = Object.assign(document.createElement('div'), { className: 'ms' })
  buttons.append(mute, solo)
  row.append(label, buttons, vol)
  return row
}

function stemLane(name) {
  const lane = document.createElement('div')
  lane.className = 'stem-lane'
  lane.dataset.stem = name
  lane.append(document.createElement('canvas'))
  return lane
}

function message(...content) {
  const row = Object.assign(document.createElement('div'), { className: 'stem-lane stem-message' })
  row.append(...content)
  return row
}

function renderStems(stemState, seconds, reason) {
  const heads = $('stemHeads')
  const lanes = $('stemLanes')
  if (stemState === 'ready' && stems) {
    heads.replaceChildren(...STEMS.map(stemHead))
    lanes.replaceChildren(...STEMS.map(stemLane))
    applyGains()
    return
  }
  const title = Object.assign(document.createElement('div'), { className: 'stem-head', textContent: 'Stems' })
  heads.replaceChildren(title)
  if (stemState === 'queued' || stemState === 'working') {
    const spinner = Object.assign(document.createElement('span'), { className: 'spinner small' })
    const text = stemState === 'working' ? `Separating stems… ${formatTime(seconds ?? 0)}` : 'Waiting in line…'
    lanes.replaceChildren(message(spinner, text))
    return
  }
  const start = button('', stemState === 'error' ? 'Stems failed — retry' : 'Separate stems', reason ?? '')
  start.onclick = async () => {
    const id = state.songId
    try {
      await api(`/api/song/${id}/stems`, { method: 'POST' })
      pollStems(id)
    } catch (err) {
      flash(`Could not start stem separation: ${err.message}`)
    }
  }
  const why =
    stemState === 'error' && reason ? Object.assign(document.createElement('span'), { textContent: reason }) : null
  lanes.replaceChildren(why ? message(start, why) : message(start))
}

export async function pollStems(id, known) {
  clearTimeout(pollTimer)
  if (id !== state.songId) return
  let song = known
  try {
    song ??= await api(`/api/song/${id}`)
  } catch {
    pollTimer = setTimeout(() => pollStems(id), POLL_MS)
    return
  }
  if (id !== state.songId) return
  if (song.stems === 'ready' && !stems) loadStems(id)
  renderStems(song.stems, song.stemsElapsed, song.stemsError)
  if (song.stems === 'queued' || song.stems === 'working') {
    pollTimer = setTimeout(() => pollStems(id), POLL_MS)
  }
}
