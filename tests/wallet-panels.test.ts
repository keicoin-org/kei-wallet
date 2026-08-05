import { describe, expect, test, vi } from 'vitest'
import type { Offer, PendingClaim, Trade, WalletSummary } from 'kei-transaction'
import { renderClaimsPanel } from '../src/ui/panels/claims'
import { renderMarketPanel } from '../src/ui/panels/market'
import { renderSummaryPanel } from '../src/ui/panels/wallet-summary'

const ME = 'kei_3me'
const THEM = 'kei_3them'

function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    hash: 'a'.repeat(64),
    from: ME,
    give: { asset: '2'.repeat(64), symbol: 'SWORD', name: 'Sword', decimals: 0, amount: 1 },
    want: { asset: '0'.repeat(64), symbol: 'KEI', name: 'Kei', decimals: 29, amount: 5 },
    price: 5,
    to: null,
    expiresAt: null,
    expired: false,
    state: 'open',
    mine: true,
    acceptedBy: null,
    settledBy: null,
    seenAt: 0,
    settledAt: null,
    ...overrides,
  }
}

const summary: WalletSummary = {
  address: 'kei_3example',
  kei: 12.5,
  tokens: [{ asset: '1'.repeat(64), symbol: 'GEM', name: 'Gems', amount: 7, issuer: 'kei_issuer' }],
  items: [{ asset: '2'.repeat(64), symbol: 'ITEM', name: 'Sword', count: 1, issuer: 'kei_issuer' }],
  pending: [],
}

describe('wallet panels', () => {
  test('renders Kei, token balances, and item inventory', () => {
    const panel = renderSummaryPanel(summary.address, summary, { network: 'testnet', nodeUrl: '' }, {
      onFaucet: vi.fn(),
      onSend: vi.fn(),
    })

    expect(panel.textContent).toContain('12.5 KEI')
    expect(panel.textContent).toContain('7 GEM')
    expect(panel.textContent).toContain('Sword')
    expect(panel.textContent).toContain('public Kei testnet')
    // Every balance and item row carries the separator a CP1252 byte in this
    // panel's source decoded to U+FFFD instead.
    expect(panel.textContent).toContain('— Gems, issued by')
    expect(panel.textContent).not.toContain('�')
  })

  test('renders item metadata when supplied by wallet summary', () => {
    const withMetadata: WalletSummary = {
      ...summary,
      items: [
        {
          asset: '3'.repeat(64),
          symbol: 'RING',
          name: 'Magic Ring',
          count: 2,
          issuer: 'kei_issuer',
          image: 'https://example.com/ring.png',
          description: 'A ring that glows.',
          stats: { attack: 4, magic: 12 },
        },
      ],
    }
    const panel = renderSummaryPanel(withMetadata.address, withMetadata, { network: 'mock', nodeUrl: '' }, {
      onFaucet: vi.fn(),
      onSend: vi.fn(),
    })

    const image = panel.querySelector('img.item-image') as HTMLImageElement | null

    expect(panel.textContent).toContain('Magic Ring')
    expect(panel.textContent).toContain('A ring that glows.')
    expect(panel.textContent).toContain('attack: 4 • magic: 12')
    expect(image?.src).toBe('https://example.com/ring.png')
    expect(panel.textContent).not.toContain('�')
  })

  test('renders pending claims and invokes claim-all', () => {
    const claim = {
      root: '3'.repeat(64),
      asset: '4'.repeat(64),
      amount: 2,
      symbol: 'LOOT',
      name: 'Loot',
      proof: [],
    } as unknown as PendingClaim
    const onClaimAll = vi.fn()
    const panel = renderClaimsPanel([claim], { onClaimAll, onAddBundle: vi.fn() })
    const button = [...panel.querySelectorAll('button')].find((item) => item.textContent === 'Claim all')

    expect(panel.textContent).toContain('2 LOOT')
    button?.click()
    expect(onClaimAll).toHaveBeenCalledOnce()
  })
})

describe('the market panel', () => {
  test('lists this wallet\u2019s open offers and cancels one', () => {
    const onCancel = vi.fn()
    const panel = renderMarketPanel(ME, [offer()], [], { onCancel })

    expect(panel.textContent).toContain('1 SWORD for 5 KEI')
    const button = [...panel.querySelectorAll('button')].find((item) => item.textContent === 'Cancel')
    button?.click()
    expect(onCancel).toHaveBeenCalledWith('a'.repeat(64))
  })

  test('an empty list says it is about this wallet, not about the network', () => {
    const panel = renderMarketPanel(ME, [], [], { onCancel: vi.fn() })

    // The distinction the panel exists to protect: a wallet cannot see offers on
    // chains it does not know, so silence here is not evidence of an empty book.
    expect(panel.textContent).toContain('This wallet has no offers open')
    expect(panel.textContent).toContain('no indexer')
  })

  test('a trade this wallet accepted reads as bought, not sold', () => {
    // `Trade.mine` is true for either party, so it cannot tell the sides apart  -
    // getting this wrong labels every purchase a sale.
    const bought: Trade = {
      ...offer({ from: THEM, mine: true, state: 'accepted', acceptedBy: ME, settledBy: 'b'.repeat(64) }),
      state: 'accepted',
      seller: THEM,
      buyer: ME,
    }
    const sold: Trade = {
      ...offer({ hash: 'c'.repeat(64), state: 'accepted', acceptedBy: THEM, settledBy: 'd'.repeat(64) }),
      state: 'accepted',
      seller: ME,
      buyer: THEM,
    }

    const panel = renderMarketPanel(ME, [], [bought, sold], { onCancel: vi.fn() })
    const lines = [...panel.querySelectorAll('li')].map((item) => item.textContent ?? '')

    expect(lines[0]).toContain('bought')
    expect(lines[1]).toContain('sold')
  })

  test('an offer past its advisory expiry still says it can be accepted', () => {
    const panel = renderMarketPanel(ME, [offer({ expired: true, expiresAt: 1 })], [], { onCancel: vi.fn() })

    // SPEC \u00a715.3: the ledger never enforces expiry, so "expired" must not read as
    // "safe"  - somebody can still take it until it is cancelled.
    expect(panel.textContent).toContain('still acceptable')
  })
})

