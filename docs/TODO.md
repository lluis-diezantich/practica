# To do

Ideas and known gaps, not yet planned. ⚠️ marks bugs or gaps in what already exists.

Suggested next: the bugs under Code, most important first.

## Code

From a review of the whole code on 2026-12-01, most important first.

Can lose work or give wrong results:

- ⚠️ **A crash can give the next song the last song's analysis and stems:** every song's scratch files have the same name (`_work/demix/htdemucs/audio/`, `_work/spec/audio.npy`), allin1 reuses files it finds there, and `_work` is only cleared when a job ends normally. Clear it before each job, or use a folder per song.
- ⚠️ **A cut-off upload is kept as a song** (reloading during an upload): the server saves the bytes it got and starts a 5-minute analysis that fails. Refuse an upload shorter than it said it was.
- ⚠️ **Half-written stems count as ready** if the app is stopped while they're encoded: the song shows stems that can't be drawn, and they're never made again. Write each file under a temporary name and rename it when done.
- ⚠️ **Other files aren't written safely either:** a cut-off `meta.json` breaks the whole library list, and a cut-off `edited.json` stops that song opening. Section saves from the page can also arrive out of order, so an edit can come back after "Revert to detected". Write through a temporary file, and send saves one after another.
- ⚠️ **A section time of "Infinity" is accepted** and then stops the song from opening. Refuse numbers that aren't finite.

Wrong behaviour:

- ⚠️ **A section loop is kept by its position in the list:** after splitting, merging, deleting or undoing an earlier section, the loop moves to another section.
- ⚠️ **The count-in plays over music already playing** when a section is clicked or looped during playback.
- ⚠️ **The click doubles at the loop's end:** the beat at the end is clicked, then the one at the start straight after.
- ⚠️ **A loop that ends at the end of the song stops** instead of going round.
- ⚠️ **Cancelling a count-in doesn't silence it,** and **a count-in still waiting starts the next song** if another one is opened.
- ⚠️ **Stems can sound out of step:** each is only corrected when 80 ms off, so two can end up 160 ms apart, and correcting a stem that's still loading makes it stutter.
- ⚠️ **If a stem fails to load, the song plays silent** with no message.
- ⚠️ **The section menu acts on the wrong section** after an undo while it's open.
- ⚠️ **Keys fire while typing or on buttons:** Cmd+Z in the BPM box undoes a section edit, Enter or Space on a focused button plays instead of pressing it, and holding Space toggles play over and over.
- ⚠️ **Waiting for an analysis can check twice, or get stuck** showing "Lost connection" after switching songs.
- ⚠️ **Failed analyses don't say why:** the reason is only in the terminal, and a failed stem step after the analysis shows as no stems rather than an error.
- ⚠️ **Rare server errors:** asking for a song just as its job starts can fail; asking for stems while an analysis is still making them starts a second separation; two requests can collide writing the stem waveforms.

Clean-ups:

- The bar accents drawn and the accents clicked are worked out in two different ways, which can disagree.
- Dragging a loop and dragging a section boundary repeat the same pointer code, neither handles a cancelled drag, and a shaky click on a boundary records an empty undo step.
- `player.js` and `stems.js`, and `editor.js` and `timeline.js`, import each other.
- A song's details are read from disk again on every use; a missing file is always reported as "not found", which hides real problems.

## Features

- **A shortcuts list** on ?, as in Overdub.
- **Speed trainer:** start a loop slow and speed it up a little each time round, up to the song's tempo.
- **Transpose:** change the key without changing the speed.
- **Practice mix export:** save the song without one or more stems (for example without the bass) as MP3, to play along with elsewhere, or import into Overdub as a backing track.
- **Remember where you were:** reopen a song at its last loop, speed and stem settings.
- **Notes per section:** a line of text on a section, such as the chords or what to work on.
- **Manage the library:** rename and delete songs, not only open them.

## Done

- **Looks like Overdub:** the same colours, rounded panels, icon buttons and softer waveform colours.
- **No zoom buttons:** pinch on the touchpad or Ctrl + scroll zooms.
