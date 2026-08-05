import { beforeEach, describe, expect, test, vi } from 'vitest'
import { confirm, initialRevealState, mayRenderSeed, withHeld, withStreamerMode } from '../src/security/reveal'
import { saveSettings } from '../src/state/settings'
import { App } from '../src/ui/app'
import { renderSeedPanel } from '../src/ui/panels/seed-reveal'

const seed = 'A'.repeat(64)

describe('seed reveal policy', () => {
  test('on-request keeps the seed out of the DOM until confirmation', () => {
    const getSeed = vi.fn(() => seed)
    const panel = renderSeedPanel(initialRevealState('on-request', false), getSeed, callbacks())

    expect(getSeed).not.toHaveBeenCalled()
    expect(panel.textContent).not.toContain(seed)
    expect(panel.querySelector('.seed-value')).toBeNull()
  })

  test('never policy does not read or render the seed', () => {
    const getSeed = vi.fn(() => seed)
    const panel = renderSeedPanel(initialRevealState('never', false), getSeed, callbacks())

    expect(getSeed).not.toHaveBeenCalled()
    expect(panel.textContent).not.toContain(seed)
  })

  test('streamer mode overrides always and clears an active hold', () => {
    const getSeed = vi.fn(() => seed)
    const state = withStreamerMode(withHeld(initialRevealState('always', false), true), true)
    const panel = renderSeedPanel(state, getSeed, callbacks())

    expect(state.held).toBe(false)
    expect(mayRenderSeed(state)).toBe(false)
    expect(getSeed).not.toHaveBeenCalled()
    expect(panel.textContent).not.toContain(seed)
  })

  /**
   * This test used to assert `panel.textContent).toContain(seed)` for a
   * confirmed, unheld state — it asserted the defect. One confirmation put the
   * seed in the DOM for the rest of the session with nothing but a CSS blur
   * over it, which SPEC §6.6 friction requirement 4 rules out by name.
   */
  test('confirmed on-request still does not render the seed until it is held', () => {
    const getSeed = vi.fn(() => seed)
    const confirmed = confirm(initialRevealState('on-request', false))
    const panel = renderSeedPanel(confirmed, getSeed, callbacks())

    expect(mayRenderSeed(confirmed)).toBe(false)
    expect(getSeed).not.toHaveBeenCalled()
    expect(panel.textContent).not.toContain(seed)
    expect(panel.querySelector('.seed-value')).toBeNull()
    expect(panel.querySelector('.seed-hold')).not.toBeNull()
  })

  test('the seed enters the DOM on the press and leaves it on the release', () => {
    const confirmed = confirm(initialRevealState('on-request', false))

    const held = renderSeedPanel(withHeld(confirmed, true), () => seed, callbacks())
    expect(held.querySelector('.seed-value')?.textContent).toBe(seed)

    const released = renderSeedPanel(withHeld(confirmed, false), () => seed, callbacks())
    expect(released.textContent).not.toContain(seed)
    expect(released.querySelector('.seed-value')).toBeNull()
  })

  /** The re-render that `app.ts` runs on every balance change and every claim. */
  test('an unrelated re-render after a reveal does not put the seed back', () => {
    let state = confirm(initialRevealState('on-request', false))
    state = withHeld(state, true)
    expect(renderSeedPanel(state, () => seed, callbacks()).textContent).toContain(seed)

    state = withHeld(state, false)
    const getSeed = vi.fn(() => seed)
    for (let render = 0; render < 3; render += 1) {
      const panel = renderSeedPanel(state, getSeed, callbacks())
      expect(panel.textContent).not.toContain(seed)
    }
    expect(getSeed).not.toHaveBeenCalled()
  })
})

/**
 * The tests above drive `renderSeedPanel` directly. This one drives the real
 * `App`, because the case it covers lives in neither the panel nor the state
 * machine: a press ends on `mouseup`, `mouseleave` or `touchend`, and none of
 * those fire when the window loses focus or the tab is hidden mid-press.
 */
describe('a held reveal and the rest of the desktop', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.replaceChildren()
  })

  test.each(['blur', 'visibilitychange'] as const)(
    'the seed leaves the DOM when the wallet stops being the focused thing (%s)',
    async (event) => {
      const { container, walletSeed } = await heldWallet()
      expect(container.textContent).toContain(walletSeed)

      if (event === 'blur') window.dispatchEvent(new Event('blur'))
      else document.dispatchEvent(new Event('visibilitychange'))

      expect(container.textContent).not.toContain(walletSeed)
      expect(container.querySelector('.seed-value')).toBeNull()
    },
  )
})

async function heldWallet(): Promise<{ container: HTMLElement; walletSeed: string }> {
  saveSettings({ revealPolicy: 'on-request', streamerMode: false, network: 'mock', nodeUrl: '' })
  const container = document.createElement('div')
  document.body.append(container)

  const app = new App(container)
  await app.start()

  click(container, (node) => node.textContent?.includes('show my seed') === true)
  press(container, '.seed-hold')

  // Taken from the revealed node rather than from storage: `connectWallet`
  // keeps a module-level copy that outlives `localStorage.clear()`, so the
  // second case in this table never writes storage again. What the panel is
  // showing is the string that matters here anyway.
  const walletSeed = container.querySelector('.seed-value')?.textContent ?? ''
  if (!/^[0-9A-F]{64}$/.test(walletSeed)) throw new Error(`the press revealed no seed, got ${walletSeed || '(nothing)'}`)
  return { container, walletSeed }
}

function click(root: HTMLElement, match: (node: HTMLElement) => boolean): void {
  const node = [...root.querySelectorAll<HTMLElement>('button')].find(match)
  if (!node) throw new Error('no matching button')
  node.click()
}

function press(root: HTMLElement, selector: string): void {
  const node = root.querySelector<HTMLElement>(selector)
  if (!node) throw new Error(`no ${selector} to press`)
  node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
}

function callbacks() {
  return { onConfirm: vi.fn(), onHoldStart: vi.fn(), onHoldEnd: vi.fn() }
}
