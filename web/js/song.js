import { api, flash } from './api.js'
import { $ } from './dom.js'
import { flushSave, resetEditor } from './editor.js'
import { formatTime } from './music.js'
import { resetBpm, stopPlayback, ws } from './player.js'
import { fromAnalysis } from './sections.js'
import { state } from './state.js'
import { pollStems, unloadStems } from './stems.js'
import { clearTimeline, layout } from './timeline.js'

const POLL_MS = 4000

let busyTimer = null
// Only one song's analysis is waited for at a time.
let pollTimer = null

function showBusy(kind, seconds, reason) {
  clearInterval(busyTimer)
  const busy = $('busy')
  const text = $('busyText')
  busy.style.display = kind ? 'flex' : 'none'
  busy.classList.toggle('error', kind === 'error')
  if (!kind) return
  const messages = {
    error: 'Analysis failed — see the terminal running the server',
    queued: 'Waiting in line…',
    offline: 'Lost connection to the server — retrying…',
  }
  if (kind === 'error' && reason) {
    text.textContent = `Analysis failed: ${reason}`
    return
  }
  if (messages[kind]) {
    text.textContent = messages[kind]
    return
  }
  const t0 = Date.now() - (seconds ?? 0) * 1000
  const draw = () => {
    text.textContent = `Analyzing… ${formatTime((Date.now() - t0) / 1000)} elapsed · usually 5–7 min`
  }
  draw()
  busyTimer = setInterval(draw, 1000)
}

export async function refreshLibrary() {
  let songs
  try {
    songs = await api('/api/library')
  } catch {
    flash('Cannot reach the server — is it running?')
    return
  }
  const select = $('library')
  const placeholder = Object.assign(document.createElement('option'), { value: '', textContent: '—' })
  select.replaceChildren(
    placeholder,
    ...songs.map((s) =>
      Object.assign(document.createElement('option'), {
        value: s.id,
        textContent: s.status === 'done' ? s.name : `⏳ ${s.name}`,
      }),
    ),
  )
  select.value = state.songId ?? ''
}

async function poll(id) {
  clearTimeout(pollTimer)
  if (id !== state.songId) return
  let song
  try {
    song = await api(`/api/song/${id}`)
  } catch {
    if (id !== state.songId) return
    showBusy('offline')
    pollTimer = setTimeout(() => poll(id), POLL_MS)
    return
  }
  if (id !== state.songId) return
  if (song.status !== 'done') {
    showBusy(song.status === 'working' ? 'analyzing' : song.status, song.elapsed, song.error)
    if (song.status !== 'error') pollTimer = setTimeout(() => poll(id), POLL_MS)
    return
  }
  showBusy(null)
  state.analysis = song.analysis
  state.sections = song.edited?.segments ?? fromAnalysis(song.analysis.segments)
  state.edited = Boolean(song.edited)
  resetBpm()
  pollStems(id, song)
  layout()
  refreshLibrary()
}

export function openSong(id) {
  clearTimeout(pollTimer)
  stopPlayback()
  flushSave()
  resetEditor()
  unloadStems()
  Object.assign(state, { songId: id, analysis: null, sections: [], edited: false })
  clearTimeline()
  $('info').textContent = ''
  ws.load(`/api/song/${id}/audio`)
  refreshLibrary()
  poll(id)
}

export async function upload(file) {
  $('status').textContent = 'Uploading…'
  try {
    const { id } = await api(`/api/upload?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file })
    $('status').textContent = ''
    openSong(id)
  } catch (err) {
    flash(`Upload failed: ${err.message}`)
  }
}
