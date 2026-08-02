import { describe, expect, test, vi } from 'vitest'
import {
  confirm,
  initialRevealState,
  isUnblurred,
  mayRenderSeed,
  withHeld,
  withStreamerMode,
} from '../src/security/reveal'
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

  test('confirmed on-request remains blurred except while held', () => {
    const confirmed = confirm(initialRevealState('on-request', false))
    const panel = renderSeedPanel(confirmed, () => seed, callbacks())

    expect(panel.textContent).toContain(seed)
    expect(panel.querySelector('.seed-value')?.classList.contains('revealed')).toBe(false)
    expect(isUnblurred(confirmed)).toBe(false)
    expect(isUnblurred(withHeld(confirmed, true))).toBe(true)
  })
})

function callbacks() {
  return { onConfirm: vi.fn(), onHoldStart: vi.fn(), onHoldEnd: vi.fn() }
}
