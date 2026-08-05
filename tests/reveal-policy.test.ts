import { describe, expect, it } from 'vitest'
import {
  canOfferReveal,
  confirm,
  initialRevealState,
  mayRenderSeed,
  needsConfirmation,
  withHeld,
  withPolicy,
  withStreamerMode,
} from '../src/security/reveal'

describe('reveal policy: never', () => {
  it('never offers a reveal control', () => {
    const state = initialRevealState('never', false)
    expect(canOfferReveal(state)).toBe(false)
    expect(mayRenderSeed(state)).toBe(false)
  })
})

describe('reveal policy: on-request (default)', () => {
  it('requires confirmation before the seed may render', () => {
    const state = initialRevealState('on-request', false)
    expect(canOfferReveal(state)).toBe(true)
    expect(needsConfirmation(state)).toBe(true)
    expect(mayRenderSeed(state)).toBe(false)
  })

  it('does not render at all until pressed and held, after confirming', () => {
    let state = initialRevealState('on-request', false)
    state = confirm(state)
    expect(needsConfirmation(state)).toBe(false)
    // Confirming unlocks the control. It does not put the value in the tree —
    // a blurred seed in the DOM is still a seed in the DOM (SPEC §6.6).
    expect(mayRenderSeed(state)).toBe(false)

    state = withHeld(state, true)
    expect(mayRenderSeed(state)).toBe(true)

    state = withHeld(state, false)
    expect(mayRenderSeed(state)).toBe(false)
  })

  it('a hold without a confirmation reveals nothing', () => {
    const state = withHeld(initialRevealState('on-request', false), true)
    expect(needsConfirmation(state)).toBe(true)
    expect(mayRenderSeed(state)).toBe(false)
  })
})

describe('reveal policy: always', () => {
  it('renders with no confirmation step and no press', () => {
    const state = initialRevealState('always', false)
    expect(needsConfirmation(state)).toBe(false)
    expect(mayRenderSeed(state)).toBe(true)
  })
})

describe('streamer mode', () => {
  it('suppresses reveal regardless of policy, including always', () => {
    for (const policy of ['on-request', 'never', 'always'] as const) {
      let state = initialRevealState(policy, false)
      state = confirm(state)
      state = withHeld(state, true)
      state = withStreamerMode(state, true)
      expect(canOfferReveal(state)).toBe(false)
      expect(mayRenderSeed(state)).toBe(false)
    }
  })

  it('drops an active hold the instant it turns on', () => {
    let state = initialRevealState('on-request', false)
    state = confirm(state)
    state = withHeld(state, true)
    state = withStreamerMode(state, true)
    expect(state.held).toBe(false)
  })

  it('turning streamer mode back off restores whatever policy allows', () => {
    let state = initialRevealState('always', true)
    expect(mayRenderSeed(state)).toBe(false)
    state = withStreamerMode(state, false)
    expect(mayRenderSeed(state)).toBe(true)
  })
})

describe('changing policy', () => {
  it('resets confirmation and hold state — it is a new declaration', () => {
    let state = initialRevealState('on-request', false)
    state = confirm(state)
    state = withHeld(state, true)
    state = withPolicy(state, 'always')
    expect(state.confirmed).toBe(false)
    expect(state.held).toBe(false)
    expect(mayRenderSeed(state)).toBe(true) // 'always' needs neither
  })
})
