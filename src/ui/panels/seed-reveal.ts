import {
  canOfferReveal,
  isUnblurred,
  mayRenderSeed,
  needsConfirmation,
  type RevealState,
} from '../../security/reveal'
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

  if (!mayRenderSeed(state)) {
    // Unreachable given the checks above, kept so a future policy value fails
    // safe (no control offered) rather than silently rendering nothing useful.
    return h('section', { class: 'panel' }, h('h2', {}, 'Backup'))
  }

  const seed = getSeed()
  const unblurred = isUnblurred(state)
  const friction = state.policy !== 'always'

  const seedNode = h('code', { class: unblurred ? 'seed-value revealed' : 'seed-value' }, seed)

  const holdStart = (event: Event) => {
    event.preventDefault()
    callbacks.onHoldStart()
  }
  const holdEnd = () => callbacks.onHoldEnd()

  if (friction) {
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
      : h('p', { class: 'note' }, 'Press and hold to reveal. It re-blurs the moment you let go.'),
    seedNode,
    h('p', { class: 'note' }, 'Write it down somewhere private. There is no copy button — copy it by hand.'),
  )
}
