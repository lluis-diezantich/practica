# Decisions

One entry per decision. Never edit an old entry; when a decision changes, add a new one that replaces it and mark the old one as superseded.

## D1 — Pin natten 0.15.1, torch 2.2.2 and cmake 3.31 (2026-11-28, accepted)

allin1 only works with natten 0.15.1, and on macOS that version only builds with torch 2.2.2, cmake 3.31 and a compiler flag, so `pyproject.toml` locks all of them to keep the install from breaking.

## D2 — Server uses only Python's standard library (2026-11-28, accepted)

The server is a small local app, so it uses Python's built-in `http.server` instead of a web framework: fewer dependencies to install and less to break.

## D3 — No build step for the web app (2026-11-28, accepted)

The page is plain HTML, CSS and JavaScript modules that the browser loads directly, so there's no bundler to set up and editing a file then reloading is enough.

## D4 — Stems saved as MP3 and played as separate audio streams (2026-11-28, accepted)

Stems are stored as MP3 (about 20 MB per song instead of 200 MB as WAV) and each plays as its own audio stream so it can be muted or soloed, at the cost of the page having to keep them in sync.

## D5 — CI runs on Linux without allin1/torch (2026-11-28, accepted)

The tests never import allin1 or torch, so CI installs only the dev tools on a fast Linux runner instead of doing the full macOS install; the real analysis install is not tested in CI.

## D6 — Browser tests use a generated test song, not real analysis (2026-11-28, accepted)

The Playwright tests run the real server and page against a 24-second generated tone with a hand-written analysis, so they are fast and need neither allin1 nor real music; allin1's own output is not tested.

## D7 — Separate stems on the Mac GPU, analyze on the CPU (2026-11-28, accepted)

Demucs runs on the GPU (`mps`) when available, falling back to the CPU if it fails: on an M4 that took separation from 113 s to 41 s, with GPU stems as close to a CPU run as two CPU runs are to each other (19–25 dB difference, from Demucs' random shifts). The analysis model stays on the CPU because natten 0.15.1 has no GPU support.

## D8 — Stem waveforms drawn from server-made peaks, not decoded audio (2026-11-28, accepted)

When encoding stems the server also saves each stem's loudness in 1/200 s steps (`stems/peaks.json`, about 300 KB per 5-minute song), and the page draws the stem lanes from that; decoding four stems in the browser would cost about 400 MB of memory and seconds of loading. Songs separated earlier get peaks computed from their MP3s on first request (about 1 s).

## D9 — Ship wavesurfer.js in the repo instead of loading it from a CDN (2026-11-28, accepted)

`web/vendor/wavesurfer.esm.js` (7.12.12, byte-identical to the npm package, BSD-3 license alongside) is served by the app itself, so the page works with no internet, can't change underneath us, and doesn't contact a third party on every load. To upgrade, replace the file from the npm package and update this entry.

## D10 — The loop works as in Overdub (2026-12-04, accepted)

A loop stays until it's removed, and can be turned off and on: a click on it, L, or the menu on the bar numbers turns it off (it stays on screen, greyed out, and doesn't repeat) or on again; a double-click or "Remove loop" removes it. Clicking elsewhere on the bar numbers, on the waveform or on a section moves the playhead and keeps the loop. Making or moving a loop while playing doesn't stop playback; if the playhead is outside it, it goes to the loop's start. Pressing play with the loop on and the playhead outside it starts at the loop; played from after the loop, the song goes straight on. "Loop this section" in the section menu still makes a loop of that section.

