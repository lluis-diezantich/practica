# Tocar d'oïda

*Catalan for "playing by ear".*

A local web app for practising along with a song. Open an audio file and it finds the sections (intro, verse, chorus…), bars, beats and tempo, and splits the song into drums, bass, vocals and other. Analysis runs on your machine with [allin1](https://github.com/mir-aidj/all-in-one), about 5–7 minutes per song.

## What it does

- Loop any section or stretch of bars, and slow the song down without changing its pitch.
- Mute, solo or turn down each instrument.
- Play a click on the detected beats, with a count-in.
- Correct the sections by hand: rename, move, split, merge, delete, undo. Edits are saved, and the detected sections can always be restored.

Press **?** in the app to see the keys and gestures.

## Setup

Needs [uv](https://docs.astral.sh/uv/), and Node.js for development only.

```
uv sync
uv run tocardoida
```

Open <http://localhost:8000>. Songs are kept in `library/`; use `--port` and `--library <dir>` to change either.

The first `uv sync` compiles `natten`, which takes a minute. `pyproject.toml` pins the versions this needs on macOS (see `docs/decisions.md`, D1); if the build fails and you retry, run `uv cache clean natten` first.

To get a song from YouTube (needs `ffmpeg`):

```
uvx yt-dlp -x --audio-format mp3 -o song.mp3 "<youtube-url>"
```

## Project layout

```
tocardoida/   Python server: HTTP API, song library, background analysis and stem separation
web/          The page: plain HTML, CSS and JavaScript modules, no build step (wavesurfer.js in vendor/)
tests/        pytest tests for the server
e2e/          Playwright browser tests and their generated test song
docs/         decisions.md (why things are the way they are), TODO.md (bugs and ideas)
```

Each song lives in `library/<id>/`: the audio, allin1's analysis, your section edits and the stems. The id comes from the file's contents, so opening the same file twice reuses it.

## Development

```
uv run pytest                          # Python tests
uv run ruff check . && uv run ruff format --check .
npm install                            # once: development tools for the web code
npm test                               # JavaScript unit tests
npm run test:e2e                       # browser tests
npm run lint && npm run format:check
```

GitHub Actions runs these on every push.
