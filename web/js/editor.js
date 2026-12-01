import { api, flash } from './api.js'
import { SEPARATOR, closeMenu, openMenu } from './menu.js'
import { nearestBeat } from './music.js'
import { playFrom, ws } from './player.js'
import { History, clone, fromAnalysis, mergeNext, remove, rename, split } from './sections.js'
import { beats, state } from './state.js'
import { blockAt, loopSection, renderLane, setActive, timeAt } from './timeline.js'

const SAVE_DELAY_MS = 400

const history = new History()
let saveTimer = null
let pendingSave = null
// Saves go one after another, so an older one can never land after a newer one (or after a revert).
let saving = Promise.resolve()

function save() {
  if (!state.songId) return
  clearTimeout(saveTimer)
  const url = `/api/song/${state.songId}/sections`
  const body = JSON.stringify(clone(state.sections))
  pendingSave = () =>
    (saving = saving
      .then(() => api(url, { method: 'PUT', body, keepalive: true }))
      .catch((err) => flash(`Could not save edits: ${err.message}`)))
  saveTimer = setTimeout(flushSave, SAVE_DELAY_MS)
}

export function flushSave() {
  clearTimeout(saveTimer)
  const run = pendingSave
  pendingSave = null
  return run?.()
}

function dropPendingSave() {
  clearTimeout(saveTimer)
  pendingSave = null
}

function apply(next) {
  // A menu opened before this change would act on sections that have moved.
  closeMenu()
  state.sections = next
  state.edited = true
  renderLane()
  save()
}

export function setSectionsLive(next) {
  state.sections = next
  renderLane()
}

export function commitSections(next, before = state.sections) {
  if (next === before) return
  history.record(clone(before))
  apply(next)
}

export function undo() {
  const previous = history.undo(clone(state.sections))
  if (previous) apply(previous)
}

export function redo() {
  const next = history.redo(clone(state.sections))
  if (next) apply(next)
}

export function resetEditor() {
  history.clear()
}

async function revert() {
  dropPendingSave()
  await saving
  try {
    await api(`/api/song/${state.songId}/sections`, { method: 'DELETE' })
  } catch (err) {
    flash(`Could not revert: ${err.message}`)
    return
  }
  history.record(clone(state.sections))
  state.sections = fromAnalysis(state.analysis.segments)
  state.edited = false
  renderLane()
}

export function renameSection(i) {
  const block = blockAt(i)
  if (!block) return
  const input = document.createElement('input')
  input.className = 'rename'
  input.value = state.sections[i].label
  input.setAttribute('aria-label', 'Section name')
  block.replaceChildren(input)
  input.focus()
  input.select()
  let done = false
  const finish = (keep) => {
    if (done) return
    done = true
    const next = keep ? rename(state.sections, i, input.value) : state.sections
    if (next !== state.sections) commitSections(next)
    else renderLane()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter') finish(true)
    else if (e.key === 'Escape') finish(false)
  }
  input.onblur = () => finish(true)
  input.onclick = input.ondblclick = (e) => e.stopPropagation()
}

function toggleSectionLoop(i) {
  if (state.active?.section === i) {
    setActive(null)
    return
  }
  loopSection(i)
  playFrom(state.sections[i].start)
}

export function sectionMenu(i, e) {
  const s = state.sections[i]
  const t = timeAt(e.clientX)
  const at = e.altKey ? t : nearestBeat(beats(), t, ws.getDuration())
  const items = [
    {
      label: state.active?.section === i ? 'Stop looping' : `Loop this section (${s.label})`,
      run: () => toggleSectionLoop(i),
    },
    SEPARATOR,
    { label: 'Rename', run: () => renameSection(i) },
    { label: 'Split here', run: () => commitSections(split(state.sections, i, at)) },
  ]
  if (i < state.sections.length - 1) {
    items.push({ label: 'Merge with next', run: () => commitSections(mergeNext(state.sections, i)) })
  }
  if (state.sections.length > 1) {
    items.push({ label: 'Delete', run: () => commitSections(remove(state.sections, i)) })
  }
  if (state.edited) items.push(SEPARATOR, { label: 'Revert to detected', run: revert })
  openMenu(items, e.clientX, e.clientY)
}
