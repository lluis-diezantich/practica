const EPS = 1e-3

export const barsIn = (downbeats, start, end) => downbeats.filter((d) => d >= start && d < end).length

export const barNumber = (downbeats, t) => downbeats.filter((d) => d <= t + EPS).length

export const beatAtOrBefore = (beats, t) => beats.filter((b) => b <= t).at(-1) ?? 0

export const beatAfter = (beats, t, duration) => beats.find((b) => b > t) ?? duration

export const nearestBeat = (beats, t, duration) =>
  [0, ...beats, duration].reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best))

export const isDownbeat = (downbeats, t) => downbeats.some((d) => Math.abs(d - t) < 0.01)

export const beatsPerBar = (positions) => (positions?.length ? Math.max(...positions) : 4)

export function medianBeatGap(beats, fallback = 0.5) {
  const gaps = beats
    .slice(1)
    .map((b, i) => b - beats[i])
    .sort((a, b) => a - b)
  return gaps.length ? gaps[gaps.length >> 1] : fallback
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
