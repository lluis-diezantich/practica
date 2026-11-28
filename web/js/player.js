import WaveSurfer from 'https://unpkg.com/wavesurfer.js@7.12.12/dist/wavesurfer.esm.js'

import { $ } from './dom.js'
import { countIn } from './metronome.js'
import { beatsPerBar, medianBeatGap } from './music.js'
import { beats, state } from './state.js'
import { setStemRate } from './stems.js'

export const INITIAL_ZOOM = 40
const BPM_MIN = 20
const BPM_MAX = 400

export const ws = WaveSurfer.create({
  container: '#waveform',
  height: 140,
  waveColor: '#4fb0f0',
  progressColor: '#3a8fd0',
  cursorWidth: 0,
  minPxPerSec: INITIAL_ZOOM,
  hideScrollbar: true,
  autoScroll: true,
  autoCenter: true,
})

export const rate = () => ws.getPlaybackRate()

let cancelCountIn = null

export function startPlayback() {
  if (cancelCountIn) return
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

export function togglePlay() {
  if (cancelCountIn) {
    cancelCountIn()
    cancelCountIn = null
  } else if (ws.isPlaying()) {
    ws.pause()
  } else {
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
