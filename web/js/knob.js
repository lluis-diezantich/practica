// A rotary volume knob. It behaves like a range input: it has a `.value` and fires `input` events,
// so code reading `el.value` works unchanged. Drag up/down, scroll, arrow keys; double-click resets.

const SWEEP = 270
const DRAG_PX = 150
const FINE = 0.25
// Trackpads send many small wheel events; this much scrolling moves the knob one step.
const WHEEL_PX = 30

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function knob(el, { value = 1, min = 0, max = 1, step = 0.05, reset = 1, label = 'Volume', color } = {}) {
  let current = clamp(value, min, max)
  const dial = Object.assign(document.createElement('div'), { className: 'knob-dial' })
  dial.append(Object.assign(document.createElement('div'), { className: 'knob-pointer' }))
  const readout = Object.assign(document.createElement('div'), { className: 'knob-value' })
  el.replaceChildren(dial, readout)
  el.classList.add('knob')
  el.tabIndex = 0
  el.setAttribute('role', 'slider')
  el.setAttribute('aria-label', label)
  el.setAttribute('aria-valuemin', min)
  el.setAttribute('aria-valuemax', max)
  if (color) el.style.setProperty('--c', color)

  const percent = () => `${Math.round(((current - min) / (max - min)) * 100)}%`
  const render = () => {
    const fraction = (current - min) / (max - min)
    el.style.setProperty('--fraction', fraction)
    el.style.setProperty('--angle', `${-SWEEP / 2 + fraction * SWEEP}deg`)
    el.setAttribute('aria-valuenow', current)
    el.setAttribute('aria-valuetext', percent())
    el.title = `${label}: ${percent()}`
    readout.textContent = percent()
  }
  const set = (v) => {
    const next = Number(clamp(Math.round(v / step) * step, min, max).toFixed(4))
    if (next === current) return
    current = next
    render()
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  Object.defineProperty(el, 'value', {
    get: () => current,
    set: (v) => {
      current = clamp(Number(v), min, max)
      render()
    },
  })

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    el.focus({ focusVisible: false })
    el.setPointerCapture(e.pointerId)
    el.classList.add('active')
    const y0 = e.clientY
    const v0 = current
    const move = (ev) => set(v0 + ((y0 - ev.clientY) / DRAG_PX) * (max - min) * (ev.shiftKey ? FINE : 1))
    const up = () => {
      el.classList.remove('active')
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  })
  let wheel = 0
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      wheel += e.deltaMode === 0 ? e.deltaY : e.deltaY * WHEEL_PX
      const steps = Math.trunc(wheel / WHEEL_PX)
      if (!steps) return
      wheel -= steps * WHEEL_PX
      set(current - steps * step)
    },
    { passive: false },
  )
  el.addEventListener('dblclick', () => set(reset))
  el.addEventListener('keydown', (e) => {
    const moves = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step }
    if (e.key in moves) set(current + moves[e.key])
    else if (e.key === 'Home') set(min)
    else if (e.key === 'End') set(max)
    else return
    e.preventDefault()
  })

  render()
  return el
}
