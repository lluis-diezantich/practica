import { api, flash } from './api.js'
import { $ } from './dom.js'
import { formatTime } from './music.js'
import { ws } from './player.js'
import { state } from './state.js'

const STEMS = ['drums', 'bass', 'vocals', 'other']
const DRIFT = 0.08
const POLL_MS = 3000

let stems = null
let pollTimer = null
let playbackRate = 1
const muted = new Set()
const soloed = new Set()
const stemVolume = Object.fromEntries(STEMS.map((n) => [n, 1]))

const musicVolume = () => Number($('musicVol').value)
const each = (fn) => stems && Object.values(stems).forEach(fn)

export function applyGains() {
  if (!stems) {
    ws.setVolume(musicVolume())
    return
  }
  for (const n of STEMS) {
    const audible = soloed.size ? soloed.has(n) : !muted.has(n)
    stems[n].volume = audible ? stemVolume[n] * musicVolume() : 0
  }
}

export function setStemRate(r) {
  playbackRate = r
  each((a) => {
    a.playbackRate = r
    a.preservesPitch = true
  })
}

export function syncStems(force = false) {
  const t = ws.getCurrentTime()
  each((a) => {
    if (force || Math.abs(a.currentTime - t) > DRIFT) a.currentTime = t
  })
}

export const playStems = () => {
  syncStems(true)
  each((a) => a.play())
}

export const pauseStems = () => each((a) => a.pause())

function loadStems(id) {
  stems = Object.fromEntries(
    STEMS.map((n) => {
      const a = new Audio(`/api/song/${id}/stem/${n}`)
      a.preload = 'auto'
      return [n, a]
    }),
  )
  ws.setMuted(true)
  setStemRate(playbackRate)
  applyGains()
  if (ws.isPlaying()) playStems()
  else syncStems(true)
}

export function unloadStems() {
  clearTimeout(pollTimer)
  each((a) => {
    a.pause()
    a.removeAttribute('src')
    a.load()
  })
  stems = null
  ws.setMuted(false)
  applyGains()
  $('mixer').replaceChildren()
}

function toggleIn(set, name, button) {
  if (set.has(name)) set.delete(name)
  else set.add(name)
  button.classList.toggle('on', set.has(name))
  applyGains()
}

function stemControl(name) {
  const box = document.createElement('span')
  box.className = 'stem'
  const mute = Object.assign(document.createElement('button'), { type: 'button', className: 'mute', textContent: 'M' })
  const solo = Object.assign(document.createElement('button'), { type: 'button', className: 'solo', textContent: 'S' })
  const vol = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.05 })
  mute.title = `Mute ${name}`
  solo.title = `Solo ${name}`
  vol.value = stemVolume[name]
  vol.setAttribute('aria-label', `${name} volume`)
  mute.classList.toggle('on', muted.has(name))
  solo.classList.toggle('on', soloed.has(name))
  mute.onclick = () => toggleIn(muted, name, mute)
  solo.onclick = () => toggleIn(soloed, name, solo)
  vol.oninput = () => {
    stemVolume[name] = Number(vol.value)
    applyGains()
  }
  box.append(name, mute, solo, vol)
  return box
}

function renderMixer(stemState, seconds) {
  const mixer = $('mixer')
  if (stemState === 'ready' && stems) {
    mixer.replaceChildren(...STEMS.map(stemControl))
    return
  }
  if (stemState === 'queued' || stemState === 'working') {
    const spinner = Object.assign(document.createElement('span'), { className: 'spinner small' })
    const text = stemState === 'working' ? `Separating stems… ${formatTime(seconds ?? 0)}` : 'Stems: waiting in line…'
    mixer.replaceChildren(spinner, ` ${text}`)
    return
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = stemState === 'error' ? 'Stems failed — retry' : 'Separate stems'
  button.onclick = async () => {
    const id = state.songId
    try {
      await api(`/api/song/${id}/stems`, { method: 'POST' })
      pollStems(id)
    } catch (err) {
      flash(`Could not start stem separation: ${err.message}`)
    }
  }
  mixer.replaceChildren(button)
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
  renderMixer(song.stems, song.stemsElapsed)
  if (song.stems === 'queued' || song.stems === 'working') {
    pollTimer = setTimeout(() => pollStems(id), POLL_MS)
  }
}
