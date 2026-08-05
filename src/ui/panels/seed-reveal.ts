import { canOfferReveal, mayRenderSeed, needsConfirmation, type RevealState } from '../../security/reveal'
import { h } from '../dom'

export interface SeedRevealCallbacks {
  onConfirm(): void
  onHoldStart(): void
  onHoldEnd(): void
}

/**
 * No clipboard copy button anywhere in this file. SPEC §6.6 allows one only if
 * the clipboard is cleared afterwards; the simplest way to guarantee "no
 * default clipboard copy" is to not offer copy at all, so there is nothing to
 * remember to clear.
 *
 * `getSeed` is called on exactly one branch — the one where the press is down.
 * Everywhere else the panel renders a control, and the seed is not read, so
 * there is no seed-bearing node in the tree to find (SPEC §6.6, friction
 * requirement 4).
 */
export function renderSeedPanel(state: RevealState, getSeed: () => string, callbacks: SeedRevealCallbacks): HTMLElement {
  if (!canOfferReveal(state)) {
    const reason = state.streamerMode
      ? 'Streamer mode is on, which suppresses seed reveal regardless of wallet policy.'
      : 'This wallet was created with reveal: \'never\'. Its seed cannot be displayed. If you need to back it up or move it elsewhere, you would need to have chosen a different policy at setup.'
    return h(
      'section',
      { class: 'panel', 'aria-label': 'Seed backup' },
      h('h2', {}, 'Backup'),
      h('p', { class: 'banner banner-warn' }, reason),
    )
  }

  if (needsConfirmation(state)) {
    return h(
      'section',
      { class: 'panel', 'aria-label': 'Seed backup' },
      h('h2', {}, 'Backup'),
      h(
        'p',
        { class: 'banner banner-danger' },
        'Your seed is the only way to recover this wallet. Anyone who sees it can spend everything in it. Reveal it only somewhere private, never on a stream or a shared screen.',
      ),
      h('button', { type: 'button', onclick: () => callbacks.onConfirm() }, 'I understand — show my seed'),
    )
  }

  const friction = state.policy !== 'always'

  // The only call to `getSeed` in this app, on the only branch that has a press
  // holding it open. Everything else renders the control that starts one.
  const seedNode = mayRenderSeed(state)
    ? h('code', { class: 'seed-value' }, getSeed())
    : h('button', { type: 'button', class: 'seed-hold secondary' }, 'Press and hold to show the seed')

  const holdStart = (event: Event) => {
    event.preventDefault()
    callbacks.onHoldStart()
  }
  const holdEnd = () => callbacks.onHoldEnd()

  if (friction) {
    // Both nodes take both halves: the press lands on the button, and the
    // release lands on the seed that replaced it.
    seedNode.addEventListener('mousedown', holdStart)
    seedNode.addEventListener('touchstart', holdStart)
    seedNode.addEventListener('mouseup', holdEnd)
    seedNode.addEventListener('mouseleave', holdEnd)
    seedNode.addEventListener('touchend', holdEnd)
    seedNode.addEventListener('touchcancel', holdEnd)
  }

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Seed backup' },
    h('h2', {}, 'Backup'),
    state.policy === 'always'
      ? h('p', { class: 'banner banner-danger' }, "Shown with no friction — 'always' is for local development only. Never ship this to real players.")
      : h('p', { class: 'note' }, 'Press and hold to reveal. Letting go removes it from the page, not just from view.'),
    seedNode,
    h('p', { class: 'note' }, 'Write it down somewhere private. There is no copy button — copy it by hand.'),
  )
}
