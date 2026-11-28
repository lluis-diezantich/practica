import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  barNumber,
  barsIn,
  beatAfter,
  beatAtOrBefore,
  beatsPerBar,
  formatTime,
  isDownbeat,
  medianBeatGap,
  nearestBeat,
} from './music.js'

const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]
const downbeats = [0.5, 2.5]

test('bar helpers count downbeats', () => {
  assert.equal(barsIn(downbeats, 0, 3), 2)
  assert.equal(barsIn(downbeats, 1, 2), 0)
  assert.equal(barNumber(downbeats, 0.2), 0)
  assert.equal(barNumber(downbeats, 0.5), 1)
  assert.equal(barNumber(downbeats, 3), 2)
})

test('beat snapping', () => {
  assert.equal(beatAtOrBefore(beats, 1.2), 1)
  assert.equal(beatAtOrBefore(beats, 0.1), 0)
  assert.equal(beatAfter(beats, 1.2, 10), 1.5)
  assert.equal(beatAfter(beats, 4, 10), 10)
  assert.equal(nearestBeat(beats, 1.6, 10), 1.5)
  assert.equal(nearestBeat(beats, 9, 10), 10)
})

test('downbeat and meter helpers', () => {
  assert.ok(isDownbeat(downbeats, 2.505))
  assert.ok(!isDownbeat(downbeats, 2))
  assert.equal(beatsPerBar([1, 2, 3, 1, 2, 3]), 3)
  assert.equal(beatsPerBar([]), 4)
  assert.equal(medianBeatGap(beats), 0.5)
  assert.equal(medianBeatGap([]), 0.5)
})

test('formatTime', () => {
  assert.equal(formatTime(0), '0:00')
  assert.equal(formatTime(65.9), '1:05')
  assert.equal(formatTime(-3), '0:00')
})
