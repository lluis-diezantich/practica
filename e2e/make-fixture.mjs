// Writes a library with two already-analyzed test songs (one with stems), so the e2e tests need neither allin1
// nor real music. The stems come from e2e/fixtures/stems (see make_stems.py there).
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SONG_ID = 'e2etest0001'
export const STEMS_SONG_ID = 'e2estems001'
const FIXTURE_STEMS = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'stems')
const SECONDS = 24
const RATE = 8000
const BPM = 120

function toneWav() {
  const samples = SECONDS * RATE
  const buf = Buffer.alloc(44 + samples * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples * 2, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(RATE, 24)
  buf.writeUInt32LE(RATE * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i++) {
    const t = i / RATE
    const pulse = Math.exp(-((t % 0.5) * 12))
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 220 * t) * pulse * 12000), 44 + i * 2)
  }
  return buf
}

function analysis() {
  const beat = 60 / BPM
  const beats = []
  for (let t = 0.5; t < SECONDS; t += beat) beats.push(Number(t.toFixed(3)))
  return {
    bpm: BPM,
    beats,
    downbeats: beats.filter((_, i) => i % 4 === 0),
    beat_positions: beats.map((_, i) => (i % 4) + 1),
    segments: [
      { start: 0, end: 0.5, label: 'start' },
      { start: 0.5, end: 4.5, label: 'intro' },
      { start: 4.5, end: 12.5, label: 'verse' },
      { start: 12.5, end: 20.5, label: 'chorus' },
      { start: 20.5, end: 23.5, label: 'outro' },
      { start: 23.5, end: 24, label: 'end' },
    ],
  }
}

function addSong(root, id, name) {
  const dir = join(root, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ name, ext: '.wav' }))
  writeFileSync(join(dir, 'audio.wav'), toneWav())
  writeFileSync(join(dir, 'audio.json'), JSON.stringify(analysis()))
  return dir
}

export function makeLibrary(root) {
  rmSync(root, { recursive: true, force: true })
  addSong(root, SONG_ID, 'E2E Test Song')
  const withStems = addSong(root, STEMS_SONG_ID, 'E2E Stems Song')
  cpSync(FIXTURE_STEMS, join(withStems, 'stems'), { recursive: true })
}

if (import.meta.url === `file://${process.argv[1]}`) makeLibrary(process.argv[2] ?? 'e2e/.library')
