import type { PendingClaim } from 'kei-transaction'
import { h } from '../dom'

export interface ClaimsCallbacks {
  onClaimAll(): void
  onAddBundle(json: string): void
}

/**
 * Kei has no chain-wide index of "everything this address is owed" (SPEC
 * §5.5): an entitlement lives inside whichever root the issuing game
 * published, and only that game can hand the player the proof. This wallet
 * can show and claim bundles it has been given; it cannot discover ones it
 * has not, and says so rather than implying otherwise.
 */
export function renderClaimsPanel(pending: readonly PendingClaim[], callbacks: ClaimsCallbacks): HTMLElement {
  const list =
    pending.length > 0
      ? h(
          'ul',
          { class: 'item-list' },
          ...pending.map((claim) =>
            h('li', {}, `${claim.amount} ${claim.symbol} — ${claim.name} (root ${short(claim.root)})`),
          ),
        )
      : h('p', { class: 'empty' }, 'No pending claims held by this wallet.')

  const bundleForm = h(
    'form',
    {
      class: 'bundle-form',
      onsubmit: (event: Event) => {
        event.preventDefault()
        const form = event.currentTarget as HTMLFormElement
        const textarea = form.elements.namedItem('bundle') as HTMLTextAreaElement
        callbacks.onAddBundle(textarea.value)
        textarea.value = ''
      },
    },
    h(
      'label',
      {},
      'Claim bundle JSON, from a game — { root, asset, amount, proof }',
      h('textarea', { name: 'bundle', rows: '3', placeholder: '{"root":"...","asset":"...","amount":"...","proof":[...]}' }),
    ),
    h('button', { type: 'submit' }, 'Add bundle'),
  )

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Pending claims' },
    h('h2', {}, 'Claims'),
    h(
      'p',
      { class: 'note' },
      'A game hands your wallet a claim bundle for loot it owes you; this list is only what this wallet currently holds a bundle for. There is no way to discover entitlements a game has not handed over.',
    ),
    list,
    h('button', { type: 'button', disabled: pending.length === 0, onclick: () => callbacks.onClaimAll() }, 'Claim all'),
    bundleForm,
  )
}

function short(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 8)}…` : hash
}
