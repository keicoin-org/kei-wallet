/**
 * Seed reveal policy state machine (SPEC §6.6). Pure and DOM-free so the rules
 * — confirmation before the control is offered, a press that has to be held for
 * the value to exist at all, streamer mode overriding every policy including
 * 'always' — are verifiable without rendering anything.
 */

import type { RevealPolicy } from 'kei-transaction'

export type { RevealPolicy }

export interface RevealState {
  readonly policy: RevealPolicy
  readonly streamerMode: boolean
  /**
   * The risk confirmation step has been completed this session. It unlocks the
   * press-and-hold control, never the value — see `mayRenderSeed`.
   */
  readonly confirmed: boolean
  /** Press-and-hold is currently active. */
  readonly held: boolean
}

export function initialRevealState(policy: RevealPolicy, streamerMode: boolean): RevealState {
  return { policy, streamerMode, confirmed: false, held: false }
}

/** Whether any reveal control should be offered at all. */
export function canOfferReveal(state: RevealState): boolean {
  if (state.streamerMode) return false
  return state.policy !== 'never'
}

/** Whether the risk-confirmation step still needs to run before revealing. */
export function needsConfirmation(state: RevealState): boolean {
  return canOfferReveal(state) && state.policy === 'on-request' && !state.confirmed
}

/**
 * Whether the seed value may be read from the SDK and inserted into the DOM at
 * all right now. False means no seed-bearing node should exist anywhere in the
 * tree — not hidden by CSS, not present.
 *
 * The press is part of that condition, not a separate blur on top of it. SPEC
 * §6.6 friction requirement 4 asks that the seed not sit in the DOM waiting to
 * be revealed by anyone with dev tools open, and a value that is present but
 * blurred is exactly that: one confirmation put it in the tree for the rest of
 * the session, where every unrelated re-render — a balance change, a claim —
 * put it straight back. `filter: blur()` is a paint instruction, and dev tools,
 * screen readers, extensions and the accessibility tree all read straight
 * through it.
 */
export function mayRenderSeed(state: RevealState): boolean {
  if (!canOfferReveal(state)) return false
  if (state.policy === 'always') return true
  return state.confirmed && state.held
}

export function confirm(state: RevealState): RevealState {
  return { ...state, confirmed: true }
}

export function withHeld(state: RevealState, held: boolean): RevealState {
  return { ...state, held }
}

/** Turning streamer mode on also drops any active press-and-hold. */
export function withStreamerMode(state: RevealState, streamerMode: boolean): RevealState {
  return { ...state, streamerMode, held: streamerMode ? false : state.held }
}

/** Changing policy resets confirmation and hold — it is a new declaration. */
export function withPolicy(state: RevealState, policy: RevealPolicy): RevealState {
  return { policy, streamerMode: state.streamerMode, confirmed: false, held: false }
}
