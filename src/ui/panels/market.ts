import { h } from '../dom'

/**
 * SPEC §10.2 asks the wallet for "open offers, active swaps, trade history".
 * §9.2's `swap_offer`/`swap_accept`/`swap_cancel` block kinds and the
 * `@keicoin/market` package that reads them (SPEC §10.1, M5) are merged into
 * kei-transaction and published — `@keicoin/market@0.1.0`, since 2 August 2026.
 *
 * So this panel is no longer blocked; it is simply not wired up yet, and this
 * says which of those two it is. It still refuses to render empty lists,
 * because "no offers exist" and "this wallet never asked" look identical to a
 * player and only one of them is true.
 *
 * Wiring it means bumping the `kei-transaction` dependency to ^0.3.0, adding
 * `@keicoin/market`, and reading offers through `createMarket`.
 */
export function renderMarketPanel(): HTMLElement {
  return h(
    'section',
    { class: 'panel', 'aria-label': 'Market' },
    h('h2', {}, 'Market'),
    h(
      'p',
      { class: 'banner banner-warn' },
      'Not shown yet. Swap offers, active swaps, and trade history (SPEC §9.2 / M5) exist and are published as @keicoin/market, but this wallet does not read them yet. This is an interface gap, not empty data — an empty list here would mean "nobody asked", not "no offers exist".',
    ),
  )
}
