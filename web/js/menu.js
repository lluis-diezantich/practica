import { $ } from './dom.js'

export const SEPARATOR = '-'

export function openMenu(items, x, y) {
  const menu = $('ctx')
  menu.replaceChildren(
    ...items.map((item) => {
      if (item === SEPARATOR) return document.createElement('hr')
      const row = document.createElement('div')
      row.setAttribute('role', 'menuitem')
      row.textContent = item.label
      if (item.disabled) {
        row.setAttribute('aria-disabled', 'true')
        return row
      }
      row.onclick = () => {
        closeMenu()
        item.run()
      }
      return row
    }),
  )
  menu.style.left = `${x}px`
  menu.style.top = `${y}px`
  menu.style.display = 'block'
}

export function closeMenu() {
  $('ctx').style.display = 'none'
}
