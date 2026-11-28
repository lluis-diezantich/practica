import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { History, boundaryAt, fromAnalysis, mergeNext, moveBoundary, remove, rename, split } from './sections.js'

const base = () => [
  { start: 0, end: 10, label: 'intro' },
  { start: 10, end: 20, label: 'verse' },
  { start: 20, end: 30, label: 'chorus' },
]

describe('sections', () => {
  test('fromAnalysis hides start/end markers and copies the rest', () => {
    const segments = [
      { start: 0, end: 1, label: 'start' },
      { start: 1, end: 5, label: 'intro', extra: 1 },
    ]
    assert.deepEqual(fromAnalysis(segments), [{ start: 1, end: 5, label: 'intro' }])
  })

  test('rename trims and ignores empty or unchanged names', () => {
    const s = base()
    assert.equal(rename(s, 1, '  Verse A ')[1].label, 'Verse A')
    assert.equal(rename(s, 1, '   '), s)
    assert.equal(rename(s, 1, 'verse'), s)
    assert.equal(s[1].label, 'verse')
  })

  test('split creates two halves and refuses splits too close to an edge', () => {
    const s = base()
    assert.deepEqual(split(s, 1, 15).slice(1, 3), [
      { start: 10, end: 15, label: 'verse' },
      { start: 15, end: 20, label: 'verse' },
    ])
    assert.equal(split(s, 1, 10.01), s)
    assert.equal(split(s, 1, 20), s)
  })

  test('mergeNext joins with the following section', () => {
    const out = mergeNext(base(), 0)
    assert.deepEqual(out[0], { start: 0, end: 20, label: 'intro' })
    assert.equal(out.length, 2)
    const s = base()
    assert.equal(mergeNext(s, 2), s)
  })

  test('remove gives the time to the previous section, or the next one for the first', () => {
    assert.deepEqual(remove(base(), 1)[0], { start: 0, end: 20, label: 'intro' })
    assert.deepEqual(remove(base(), 0)[0], { start: 0, end: 20, label: 'verse' })
    const one = [{ start: 0, end: 5, label: 'x' }]
    assert.equal(remove(one, 0), one)
  })

  test('boundaryAt finds the first start or any end within tolerance', () => {
    const s = base()
    assert.deepEqual(boundaryAt(s, 0.1, 0.5), { index: 0, side: 'start' })
    assert.deepEqual(boundaryAt(s, 19.8, 0.5), { index: 1, side: 'end' })
    assert.equal(boundaryAt(s, 15, 0.5), null)
  })

  test('moveBoundary moves joined neighbours together and clamps', () => {
    const out = moveBoundary(base(), { index: 0, side: 'end' }, 12, 30)
    assert.equal(out[0].end, 12)
    assert.equal(out[1].start, 12)
    const clamped = moveBoundary(base(), { index: 0, side: 'end' }, 99, 30)
    assert.ok(clamped[0].end < 20)
    assert.equal(moveBoundary(base(), { index: 0, side: 'start' }, -5, 30)[0].start, 0)
  })

  test('operations never mutate their input', () => {
    const s = base()
    const before = JSON.stringify(s)
    split(s, 0, 5)
    mergeNext(s, 0)
    remove(s, 1)
    rename(s, 0, 'new')
    moveBoundary(s, { index: 1, side: 'end' }, 25, 30)
    assert.equal(JSON.stringify(s), before)
  })
})

describe('History', () => {
  test('undo and redo walk back and forth', () => {
    const h = new History()
    h.record('a')
    h.record('b')
    assert.equal(h.undo('c'), 'b')
    assert.equal(h.undo('b'), 'a')
    assert.equal(h.undo('a'), null)
    assert.equal(h.redo('a'), 'b')
    assert.equal(h.redo('b'), 'c')
    assert.equal(h.redo('c'), null)
  })

  test('recording clears the redo stack and respects the limit', () => {
    const h = new History(2)
    h.record(1)
    h.record(2)
    h.record(3)
    assert.deepEqual(h.past, [2, 3])
    h.undo(4)
    h.record(5)
    assert.deepEqual(h.future, [])
  })
})
