/**
 * A tiny, string-free DOM builder. No `innerHTML` anywhere in this app: every
 * node is created explicitly, which is what makes "the seed is not in the DOM
 * until requested" a property you can grep for rather than trust.
 */

export type Child = Node | string | null | undefined | false

type Attrs = Record<string, string | boolean | ((event: Event) => void) | undefined>

export function h(tag: string, attrs: Attrs = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener)
    } else if (key === 'class') {
      el.className = String(value)
    } else if (typeof value === 'boolean') {
      if (value) el.setAttribute(key, '')
    } else {
      el.setAttribute(key, String(value))
    }
  }
  append(el, children)
  return el
}

export function append(el: Element, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    el.append(typeof child === 'string' ? document.createTextNode(child) : child)
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild)
}

export function mount(container: Element, ...children: Child[]): void {
  clear(container)
  append(container, children)
}
