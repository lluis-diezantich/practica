export const $ = (id) => document.getElementById(id)

export function positioned(className, parent, left, width) {
  const node = document.createElement('div')
  node.className = className
  node.style.left = `${left}px`
  if (width != null) node.style.width = `${width}px`
  parent.appendChild(node)
  return node
}
