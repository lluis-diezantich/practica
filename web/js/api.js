import { $ } from './dom.js'

export async function api(path, options) {
  const res = await fetch(path, options)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body
}

let flashTimer
export function flash(message) {
  clearTimeout(flashTimer)
  $('status').textContent = message
  flashTimer = setTimeout(() => {
    $('status').textContent = ''
  }, 6000)
}
