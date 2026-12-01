import { $ } from './dom.js'
import { isDownbeat } from './music.js'
import { beats, downbeats, state } from './state.js'

const LOOKAHEAD = 0.15
const TICK_MS = 25
const ACCENT_HZ = 1600
const BEAT_HZ = 1000

let audioCtx = null
const audio = () => (audioCtx ??= new AudioContext())
const volume = () => Number($('clickVol').value)

function tick(when, accent) {
  const ctx = audio()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = accent ? ACCENT_HZ : BEAT_HZ
  gain.gain.setValueAtTime(Math.max(volume(), 0.0001), when)
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.05)
  osc.connect(gain).connect(ctx.destination)
  osc.start(when)
  osc.stop(when + 0.06)
  return osc
}

// Returns a function that cancels it, silencing the clicks still to come.
export function countIn(count, gapSeconds, onDone) {
  const start = audio().currentTime + 0.05
  const clicks = Array.from({ length: count }, (_, i) => tick(start + i * gapSeconds, i === 0))
  const timer = setTimeout(onDone, (count * gapSeconds + 0.05) * 1000)
  return () => {
    clearTimeout(timer)
    for (const osc of clicks) osc.stop()
  }
}

let nextBeat = 0
let lastTime = 0

export function resetMetronome(t) {
  const index = beats().findIndex((b) => b >= t - 0.005)
  nextBeat = index < 0 ? beats().length : index
  lastTime = t
}

export function startMetronome(player, getRate) {
  setInterval(() => {
    if (!$('click').checked || !player.isPlaying() || !state.analysis) return
    const t = player.getCurrentTime()
    if (t < lastTime - 0.02 || t > lastTime + 0.5) resetMetronome(t)
    lastTime = t
    const b = beats()
    const r = getRate()
    const now = audio().currentTime
    // The beat at the loop's end isn't clicked: the one at its start is, straight after.
    const end = state.active ? state.active.end - 0.005 : Infinity
    while (nextBeat < b.length && b[nextBeat] < t + LOOKAHEAD * r && b[nextBeat] < end) {
      const dt = (b[nextBeat] - t) / r
      if (dt > -0.02) tick(now + Math.max(0, dt), isDownbeat(downbeats(), b[nextBeat]))
      nextBeat++
    }
  }, TICK_MS)
}
