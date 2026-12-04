# To do

Ideas and known gaps, not yet planned. ⚠️ marks bugs or gaps in what already exists.

Suggested next: the features you want.

## Code

- `player.js` and `stems.js`, and `editor.js` and `timeline.js`, import each other; it works only because nothing uses the other module while loading.

## Features

- **Speed trainer:** start a loop slow and speed it up a little each time round, up to the song's tempo.
- **Transpose:** change the key without changing the speed.
- **Practice mix export:** save the song without one or more stems (for example without the bass) as MP3, to play along with elsewhere, or import into Overdub as a backing track.
- **Remember where you were:** reopen a song at its last loop, speed and stem settings.
- **Notes per section:** a line of text on a section, such as the chords or what to work on.
- **Manage the library:** rename and delete songs, not only open them.

## Done

- **Looks like Overdub:** the same colours, rounded panels, icon buttons and softer waveform colours.
- **No zoom buttons:** pinch on the touchpad or Ctrl + scroll zooms.
- ⚠️ **Bugs from the code review of 2026-12-01, fixed:**
  - Server:
    - Each job works in a folder of its own, cleared before it starts and when the app starts, so a crash can't give the next song the last one's analysis.
    - A cut-off upload is refused.
    - Stems and every JSON file are written whole or not at all.
    - Section times must be finite.
    - A failed job keeps its reason, shown on the page; stems failing after an analysis show as failed stems.
    - Asking for a song as its job starts can't fail.
    - Stems aren't separated twice while an analysis is making them.
    - Saving the stem waveforms can't collide.
  - Page:
    - A section loop follows its section through edits.
    - The count-in doesn't play over music already playing, stops when cancelled, and doesn't start the next song.
    - No double click at the loop's end.
    - A loop that ends with the song goes round.
    - Stems are kept closer in step, without stutter.
    - A stem that won't load falls back to the full mix with a message.
    - The section menu closes after any change.
    - Keys don't fire while typing or on focused buttons, and holding Space doesn't keep toggling.
    - Only one wait for an analysis at a time.
    - Section saves go one after another.
  - Clean-ups:
    - The bar accents drawn and clicked use the same test.
    - Drags share one helper that handles a cancelled drag.
    - A shaky click on a boundary isn't an edit.
    - A song's details are read once.
    - Only a missing song or file is reported as "not found".
- **A shortcuts list** on ? (or the ? button), as in Overdub.
- **The loop works as in Overdub** (D10): it stays until removed, a click or L turns it off and on, a double-click removes it, and clicking elsewhere keeps it.
