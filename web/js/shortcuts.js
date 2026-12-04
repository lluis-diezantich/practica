const SHORTCUTS = [
  [
    'Playing',
    [
      ['Space', 'Play or pause'],
      ['Enter', 'Back to the start of the loop, or of the song'],
      ['Click the bar numbers', 'Move the playhead'],
      ['Click a section', 'Play from it'],
      ['BPM box', 'Change the speed without changing the pitch'],
    ],
  ],
  [
    'Loops',
    [
      ['Drag on the bar numbers', 'Make a loop (Alt: without snapping to beats)'],
      ['Drag its edges or middle', 'Change it'],
      ['L, or click the loop', 'Turn it off and on (it stays, greyed out)'],
      ['Double-click the loop', 'Remove it'],
      ['Right-click the bar numbers', 'Turn the loop off or on, remove it'],
      ['Right-click a section', 'Loop it, or stop looping'],
    ],
  ],
  [
    'Sections',
    [
      ['Double-click a section', 'Rename it'],
      ['Drag the line between two', 'Move it (Alt: without snapping)'],
      ['Right-click a section', 'Rename, split, merge, delete, revert to detected'],
      ['⌘Z / ⇧⌘Z', 'Undo / redo'],
    ],
  ],
  [
    'View',
    [
      ['Pinch, or Ctrl + scroll', 'Zoom in and out'],
      ['Scroll', 'Move along the song'],
    ],
  ],
  [
    'Stems and knobs',
    [
      ['M / S', 'Mute / solo a stem'],
      ['Drag a knob up or down', 'Turn it (Shift: finely); also scroll or arrow keys'],
      ['Double-click a knob', 'Back to the default'],
    ],
  ],
  ['This list', [['?', 'Show or hide it; Esc closes it']]],
]

let dialog = null

const el = (tag, attrs = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), attrs)
  node.append(...children)
  return node
}

// The overlay listing the keys and gestures.
export function toggleShortcuts() {
  if (dialog?.open) return dialog.close()
  if (!dialog) {
    const groups = SHORTCUTS.map(([title, rows]) =>
      el(
        'section',
        {},
        el('h3', { textContent: title }),
        el(
          'dl',
          {},
          ...rows.flatMap(([keys, what]) => [el('dt', { textContent: keys }), el('dd', { textContent: what })]),
        ),
      ),
    )
    const close = el('button', { type: 'button', className: 'small', textContent: 'Close' })
    close.onclick = () => dialog.close()
    dialog = el(
      'dialog',
      { className: 'shortcuts' },
      el('h2', { textContent: 'Shortcuts' }),
      el('div', { className: 'shortcut-groups' }, ...groups),
      close,
    )
    dialog.onclick = (e) => e.target === dialog && dialog.close()
    document.body.append(dialog)
  }
  dialog.showModal()
}
