import { describe, expect, test, vi } from 'vitest'
import { confirm, initialRevealState, mayRenderSeed, withHeld, withStreamerMode } from '../src/security/reveal'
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

function callbacks() {
  return { onConfirm: vi.fn(), onHoldStart: vi.fn(), onHoldEnd: vi.fn() }
}
