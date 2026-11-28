export const MIN_LEN = 0.05

const HIDDEN_LABELS = new Set(['start', 'end'])
const JOIN_EPS = 1e-3

const COLORS = {
  intro: '#8ecae6',
  verse: '#90be6d',
  chorus: '#f9c74f',
  bridge: '#f8961e',
  solo: '#f94144',
  inst: '#c77dff',
  break: '#adb5bd',
  outro: '#577590',
}

export const colorOf = (label) => COLORS[label.toLowerCase()] ?? '#666'

export const clone = (sections) => sections.map(({ start, end, label }) => ({ start, end, label }))

export const fromAnalysis = (segments) => clone(segments.filter((s) => !HIDDEN_LABELS.has(s.label)))

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function rename(sections, i, label) {
  const value = label.trim()
  if (!value || value === sections[i].label) return sections
  const out = clone(sections)
  out[i].label = value
  return out
}

export function split(sections, i, t) {
  const s = sections[i]
  if (t <= s.start + MIN_LEN || t >= s.end - MIN_LEN) return sections
  return [
    ...clone(sections.slice(0, i)),
    { start: s.start, end: t, label: s.label },
    { start: t, end: s.end, label: s.label },
    ...clone(sections.slice(i + 1)),
  ]
}

export function mergeNext(sections, i) {
  if (i >= sections.length - 1) return sections
  const out = clone(sections)
  out[i].end = out[i + 1].end
  out.splice(i + 1, 1)
  return out
}

export function remove(sections, i) {
  if (sections.length < 2) return sections
  const out = clone(sections)
  if (i > 0) out[i - 1].end = out[i].end
  else out[1].start = out[0].start
  out.splice(i, 1)
  return out
}

export function boundaryAt(sections, t, tolerance) {
  if (sections.length && Math.abs(t - sections[0].start) < tolerance) return { index: 0, side: 'start' }
  const index = sections.findIndex((s) => Math.abs(t - s.end) < tolerance)
  return index < 0 ? null : { index, side: 'end' }
}

export function moveBoundary(sections, { index, side }, t, duration) {
  const out = clone(sections)
  const cur = out[index]
  const next = out[index + 1]
  if (side === 'start') {
    cur.start = clamp(t, 0, cur.end - MIN_LEN)
    return out
  }
  const joined = next && Math.abs(next.start - cur.end) < JOIN_EPS
  const max = joined ? next.end - MIN_LEN : next ? next.start : duration
  cur.end = clamp(t, cur.start + MIN_LEN, max)
  if (joined) next.start = cur.end
  return out
}

export class History {
  constructor(limit = 100) {
    this.limit = limit
    this.clear()
  }

  clear() {
    this.past = []
    this.future = []
  }

  record(snapshot) {
    this.past.push(snapshot)
    if (this.past.length > this.limit) this.past.shift()
    this.future = []
  }

  undo(current) {
    if (!this.past.length) return null
    this.future.push(current)
    return this.past.pop()
  }

  redo(current) {
    if (!this.future.length) return null
    this.past.push(current)
    return this.future.pop()
  }
}
