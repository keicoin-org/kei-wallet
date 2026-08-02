import { h } from '../dom'

/**
 * SPEC §10.2 asks the wallet for "open offers, active swaps, trade history".
 * §9.2's `swap_offer`/`swap_accept`/`swap_cancel` block kinds and the
 * `@keicoin/market` package that reads them (SPEC §10.1, M5) have since merged
 * into kei-transaction — but `@keicoin/market` is not published to npm, and
 * this wallet installs the SDK from npm rather than from a workspace link.
 * There is still nothing this panel could import, so it keeps saying so
 * plainly rather than rendering empty lists that would read as "no offers
 * exist" instead of "this cannot be shown yet".
 *
 * What unblocks it is a publish, not more code here: once `@keicoin/market`
 * is on npm, this panel wires up against it.
 */
export function renderMarketPanel(): HTMLElement {
  return h(
    'section',
    { class: 'panel', 'aria-label': 'Market' },
    h('h2', {}, 'Market'),
    h(
      'p',
      { class: 'banner banner-warn' },
      'Not available. Swap offers, active swaps, and trade history (SPEC §9.2 / M5) have merged into kei-transaction, but @keicoin/market is not published yet, so this wallet has nothing to read them with. This is an interface gap, not empty data.',
    ),
  )
}
