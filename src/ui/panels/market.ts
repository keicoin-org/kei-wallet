import type { Offer, Trade } from 'kei-transaction'
import { h } from '../dom'

export interface MarketCallbacks {
  onCancel(hash: string): void
}

/**
 * SPEC §10.2 asks the wallet for "open offers, active swaps, trade history".
 * §9.2's `swap_offer`/`swap_accept`/`swap_cancel` block kinds and the
 * `@keicoin/market` package that reads them (SPEC §10.1, M5) are merged and
 * published, and `kei-transaction` already exposes them as `kei.market` — so
 * this panel reads the chain now instead of explaining why it cannot.
 *
 * What it shows is deliberately narrower than "the market", and the note in the
 * UI says so. An offer lives on the chain of whoever wrote it (SPEC §9.1) and
 * §9.4 ships no indexer, so "every offer on the network" is not a query any
 * wallet can answer — it would have to already know every account in order to
 * ask. `market.mine()` and `market.trades()` read this wallet's own chain, which
 * it does know, and that is the honest boundary.
 *
 * The empty states keep the distinction the previous version was written to
 * protect: "this wallet has no offers open" is a fact about this wallet, and it
 * is never a claim that nobody else is trading.
 */
export function renderMarketPanel(
  address: string,
  offers: readonly Offer[],
  trades: readonly Trade[],
  callbacks: MarketCallbacks,
): HTMLElement {
  const openList =
    offers.length > 0
      ? h(
          'ul',
          { class: 'item-list' },
          ...offers.map((offer) =>
            h(
              'li',
              {},
              `${leg(offer.give)} for ${leg(offer.want)} — ${offer.price} ${offer.want.symbol} each`,
              offer.to ? h('span', { class: 'note' }, ` · reserved for ${short(offer.to)}`) : null,
              // Advisory only. The ledger never enforces expiry and cannot, so an
              // expired offer still settles if somebody accepts it (SPEC §9.3).
              offer.expired ? h('span', { class: 'note' }, ' · past its advisory expiry, and still acceptable') : null,
              h('button', { type: 'button', onclick: () => callbacks.onCancel(offer.hash) }, 'Cancel'),
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'This wallet has no offers open. That is not a statement about anybody else’s.')

  const tradeList =
    trades.length > 0
      ? h(
          'ul',
          { class: 'item-list' },
          ...trades.map((trade) =>
            h(
              'li',
              {},
              // Not `trade.mine`: that is true whenever this wallet was either
              // party, so it cannot tell the two sides apart. The seller is
              // whoever wrote the offer.
              `${leg(trade.give)} for ${leg(trade.want)} — ${trade.seller === address ? 'sold' : 'bought'}, settled in ${short(trade.settledBy ?? trade.hash)}`,
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'No settled trades on this wallet’s chain yet.')

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Market' },
    h('h2', {}, 'Market'),
    h(
      'p',
      { class: 'note' },
      'Your own offers and your own settled trades, read from this wallet’s chain. There is no list of every offer on the network: an offer lives on the chain of whoever wrote it, and Kei ships no indexer to gather them, so a wallet can only report the chains it already knows.',
    ),
    h('h3', {}, 'Open offers'),
    openList,
    h('h3', {}, 'Settled trades'),
    tradeList,
  )
}

function leg(side: Offer['give']): string {
  return `${side.amount} ${side.symbol}`
}

function short(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 8)}…` : hash
}
