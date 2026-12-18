import { $ } from './dom.js'
import { flushSave, redo, undo } from './editor.js'
import { knob } from './knob.js'
import { closeMenu } from './menu.js'
import { toggleShortcuts } from './shortcuts.js'
import { resetMetronome, startMetronome } from './metronome.js'
import { applyBpm, rate, resetBpm, togglePlay, ws } from './player.js'
import { openSong, refreshLibrary, upload } from './song.js'
import { applyGains, drawLanes, followSeek, pauseStems, playStems, syncStems } from './stems.js'
import { state } from './state.js'
import { applyScroll, highlightPlaying, initTimeline, layout, movePlayhead, toggleLoop, zoomToFit } from './timeline.js'

const SAVED_SLIDERS = ['musicVol', 'clickVol']
// Where playback was at the last update, to see it cross the loop's end.
let lastTime = 0

function bindPlayer() {
  ws.on('timeupdate', (t) => {
    movePlayhead(t)
    highlightPlaying(t)
    // Back to the loop's start when playback reaches its end; played from after it, it goes straight on.
    const loop = state.active
    if (loop && lastTime < loop.end && t >= loop.end) ws.setTime(loop.start)
    else if (ws.isPlaying()) syncStems()
    lastTime = t
  })
  // A loop that ends where the song does: the song has stopped by itself, so start it again.
  ws.on('finish', () => {
    if (!state.active || lastTime < state.active.start) return
    ws.setTime(state.active.start)
    ws.play()
  })
  ws.on('play', () => {
    $('play').classList.add('playing')
    playStems()
    resetMetronome(ws.getCurrentTime())
  })
  ws.on('pause', () => {
    $('play').classList.remove('playing')
    pauseStems()
  })
  ws.on('seeking', (t) => {
    lastTime = t
    followSeek(t)
    resetMetronome(t)
  })
  ws.on('scroll', () => {
    applyScroll()
    drawLanes()
  })
  ws.on('decode', () => {
    zoomToFit()
    layout()
    applyBpm()
    drawLanes()
  })
  ws.on('redrawcomplete', () => {
    layout()
    drawLanes()
  })
}

function bindControls() {
  $('play').onclick = togglePlay
  $('help').onclick = toggleShortcuts
  $('bpm').oninput = applyBpm
  $('bpmReset').onclick = resetBpm
  $('library').onchange = (e) => {
    e.target.blur()
    if (e.target.value) openSong(e.target.value)
  }
  $('audio').onchange = (e) => {
    e.target.blur()
    const file = e.target.files[0]
    e.target.value = ''
    if (file) upload(file)
  }
  knob($('clickVol'), { value: 0.6, reset: 0.6, label: 'Click volume' })
  knob($('musicVol'), { value: 1, label: 'Music volume' })
  for (const id of SAVED_SLIDERS) {
    const saved = localStorage.getItem(id)
    if (saved !== null) $(id).value = saved
    $(id).addEventListener('input', (e) => {
      localStorage.setItem(id, e.target.value)
      if (id === 'musicVol') applyGains()
    })
  }
}

function onKeyDown(e) {
  if (e.target.classList?.contains('rename')) return
  // With the shortcuts list open, keys only close it.
  if (e.target.closest?.('dialog')) {
    if (e.key === '?') toggleShortcuts()
    return
  }
  if (e.key === 'Enter' && e.target === $('bpm')) {
    e.preventDefault()
    applyBpm()
    e.target.blur()
    return
  }
  // Typing in a field keeps its own keys (undo included); a focused button or menu is pressed by Enter
  // and Space rather than starting playback.
  if (e.target.closest?.('input:not([type=checkbox]), textarea')) return
  if ((e.key === 'Enter' || e.code === 'Space') && e.target.closest?.('button, select, [role=menuitem]')) return
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
  } else if (e.code === 'Space') {
    e.preventDefault()
    // Holding Space down would toggle play over and over.
    if (!e.repeat) togglePlay()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const start = state.active?.start ?? 0
    ws.setTime(start)
    const x = start * state.pps
    const visible = x >= ws.getScroll() && x <= ws.getScroll() + $('stage').clientWidth
    if (!visible) ws.setScroll(Math.max(0, x - 40))
  } else if (e.key === 'Escape') {
    closeMenu()
  } else if (e.key === 'l' && !e.metaKey && !e.ctrlKey) {
    e.preventDefault()
    toggleLoop()
  } else if (e.key === '?') {
    e.preventDefault()
    toggleShortcuts()
  }
}

function bindDocument() {
  document.addEventListener('click', (e) => {
    if (!$('ctx').contains(e.target)) closeMenu()
    e.target.closest('button')?.blur()
  })
  document.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('.block, #ruler')) closeMenu()
  })
  document.addEventListener('keydown', onKeyDown, { capture: true })
  addEventListener('pagehide', flushSave)
}

bindPlayer()
bindControls()
bindDocument()
initTimeline()
startMetronome(ws, rate)
applyGains()
refreshLibrary()
