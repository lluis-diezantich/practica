import { $ } from './dom.js'
import { flushSave, redo, undo } from './editor.js'
import { knob } from './knob.js'
import { closeMenu } from './menu.js'
import { resetMetronome, startMetronome } from './metronome.js'
import { applyBpm, rate, resetBpm, togglePlay, ws } from './player.js'
import { openSong, refreshLibrary, upload } from './song.js'
import { applyGains, drawLanes, pauseStems, playStems, syncStems } from './stems.js'
import { state } from './state.js'
import { applyScroll, highlightPlaying, initTimeline, layout, movePlayhead, setActive } from './timeline.js'

const SAVED_SLIDERS = ['musicVol', 'clickVol']

function bindPlayer() {
  ws.on('timeupdate', (t) => {
    movePlayhead(t)
    highlightPlaying(t)
    if (state.active && t >= state.active.end) ws.setTime(state.active.start)
    else if (ws.isPlaying()) syncStems()
  })
  ws.on('interaction', () => setActive(null))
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
    syncStems(true)
    resetMetronome(t)
  })
  ws.on('scroll', () => {
    applyScroll()
    drawLanes()
  })
  ws.on('decode', () => {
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
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
  } else if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    if (e.target === $('bpm')) {
      applyBpm()
      e.target.blur()
      return
    }
    const start = state.active?.start ?? 0
    ws.setTime(start)
    const x = start * state.pps
    const visible = x >= ws.getScroll() && x <= ws.getScroll() + $('stage').clientWidth
    if (!visible) ws.setScroll(Math.max(0, x - 40))
  } else if (e.key === 'Escape') {
    closeMenu()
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
