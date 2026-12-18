import WaveSurfer from '../vendor/wavesurfer.esm.js'

import { $ } from './dom.js'
import { countIn } from './metronome.js'
import { beatsPerBar, medianBeatGap } from './music.js'
import { beats, state } from './state.js'
import { setStemRate, stemsReady } from './stems.js'

export const INITIAL_ZOOM = 40
const BPM_MIN = 20
const BPM_MAX = 400

export const ws = WaveSurfer.create({
  container: '#waveform',
  height: 80,
  waveColor: '#6cc3a8',
  progressColor: '#4f9c85',
  cursorWidth: 0,
  minPxPerSec: INITIAL_ZOOM,
  hideScrollbar: true,
  autoScroll: true,
  autoCenter: true,
})

export const rate = () => ws.getPlaybackRate()

let cancelCountIn = null
let buffering = false

export async function startPlayback() {
  // Already playing (a section clicked meanwhile): just go on from where it was moved to.
  if (cancelCountIn || ws.isPlaying() || buffering) return
  buffering = true
  await stemsReady()
  buffering = false
  if (!$('countIn').checked || !state.analysis) {
    ws.play()
    return
  }
  const n = beatsPerBar(state.analysis.beat_positions)
  cancelCountIn = countIn(n, medianBeatGap(beats()) / rate(), () => {
    cancelCountIn = null
    ws.play()
  })
}

// Stop playing, and any count-in still under way (when another song is opened).
export function stopPlayback() {
  cancelCountIn?.()
  cancelCountIn = null
  ws.pause()
}

export function togglePlay() {
  if (cancelCountIn) {
    cancelCountIn()
    cancelCountIn = null
  } else if (ws.isPlaying()) {
    ws.pause()
  } else {
    // With the loop on and the playhead outside it, playing starts at the loop.
    const loop = state.active
    const t = ws.getCurrentTime()
    if (loop && (t < loop.start || t >= loop.end)) ws.setTime(loop.start)
    startPlayback()
  }
}

export function playFrom(t) {
  ws.setTime(t)
  startPlayback()
}

export function applyBpm() {
  if (!state.analysis) return
  const target = Number($('bpm').value)
  if (!(target >= BPM_MIN && target <= BPM_MAX)) return
  const r = target / state.analysis.bpm
  ws.setPlaybackRate(r, true)
  setStemRate(r)
  $('info').textContent = `detected ${Math.round(state.analysis.bpm)} BPM · ${r.toFixed(2)}×`
}

export function resetBpm() {
  if (!state.analysis) return
  $('bpm').value = Math.round(state.analysis.bpm)
  applyBpm()
}
