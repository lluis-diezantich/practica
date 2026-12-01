# Tocar d'oïda

*Catalan for "playing by ear".*

A local web app for practicing along with a song. Upload an audio file and it finds the sections (intro, verse, chorus…), bars, beats and tempo, and splits the song into drums, bass, vocals and other. You can loop any section or bar range, slow it down, mute instruments, play a click along, and correct the sections by hand.

Analysis runs on your machine with [allin1](https://github.com/mir-aidj/all-in-one) (CPU, about 5–7 minutes per song).

## Setup

Needs [uv](https://docs.astral.sh/uv/) and, for development only, Node.js.

```
uv sync
```

This creates `.venv/` in the project folder; nothing is installed system-wide. The first run compiles `natten`, which takes a minute. `pyproject.toml` carries the macOS workarounds this needs:

- `natten==0.15.1`: newer versions removed functions allin1 uses.
- `torch==2.2.2`: newer torch needs C++20, and natten 0.15.1 builds with C++17.
- `cmake` override: natten asks for cmake 3.20.3, which macOS blocks as "damaged".
- `CXXFLAGS`: recent Apple compilers reject something in torch 2.2's headers that older ones only warned about.

If the natten build fails and you retry, run `uv cache clean natten` first.

## Run

```
uv run tocardoida
```

Open http://localhost:8000 and pick an audio file. The analysis runs in the background (one song at a time) and the song opens when it's done; the terminal prints a line when each job starts and finishes. Songs are kept in `library/` and can be reopened from the Library menu.

Options: `--port`, `--library <dir>`, `--verbose` (log every request). See `uv run tocardoida --help`.

To get a song from YouTube (`uvx` runs yt-dlp without installing it; needs `ffmpeg`):

```
uvx yt-dlp -x --audio-format mp3 -o song.mp3 "<youtube-url>"
```

## Use

Press **?** (or the ? button) for a list of the keys and gestures.

- Space: play / pause. Enter: back to the start of the loop, or of the song when there's no loop. Cmd+Z / Cmd+Shift+Z: undo / redo section edits.
- Click a section to play from it. Right-click it to loop, rename, split, merge, delete, or revert to the detected sections.
- Double-click a section to rename it. Drag the line between two sections to move it.
- Drag on the bar numbers to make a loop; drag its edges or middle to change it. Snaps to beats; hold Alt for exact positions.
- Pinch on the touchpad (or Ctrl + scroll) to zoom. The BPM box changes playback speed without changing pitch.
- Stems: each stem has its own waveform lane, with M = mute, S = solo and a volume knob on the left; muted lanes are greyed out. Music sets the volume of the whole song; Click has its own volume.
- Volume knobs: drag up/down (Shift for fine), scroll, or use the arrow keys; double-click resets.
- Click: metronome on the detected beats (accent on beat 1). Count-in: one bar of clicks before playback starts.

Edits are saved automatically. The original analysis is kept, so "Revert to detected" undoes them.

## Project layout

```
tocardoida/       Python server
  __main__.py     command line entry point
  server.py       HTTP API and static files
  library.py      songs on disk, input validation
  jobs.py         background analysis and stem separation
web/              browser app (no build step)
  index.html, styles.css
  js/             ES modules; sections.js and music.js hold the pure logic
  vendor/         wavesurfer.js 7.12.12 and its license (shipped, so the app works offline)
tests/            pytest tests for the server
e2e/              Playwright browser tests and their generated test song
docs/             decisions.md (why things are the way they are), TODO.md (bugs and ideas)
```

Each song lives in `library/<id>/`: the uploaded audio, `audio.json` (allin1's analysis), `edited.json` (your section edits), and `stems/*.mp3` with `stems/peaks.json` (the stem waveforms). The id is derived from the file's contents, so uploading the same file twice reuses it.

## Development

```
uv run pytest              # Python tests
uv run ruff check .        # Python lint
uv run ruff format .       # Python format

npm install                # once, for the JS tools
npm test                   # JS unit tests (node:test)
npm run test:e2e           # browser tests (Playwright, uses your installed Chrome)
npm run lint               # ESLint
npm run format             # Prettier
```

GitHub Actions runs all of these on every push (`.github/workflows/ci.yml`). Decisions are recorded in `docs/decisions.md`.

## Known issues

- `allin1 --visualize` crashes with demucs 4.1; the app doesn't use it.
- The four stems play as separate audio streams kept in sync by the page; on a busy machine you may hear them drift slightly.
