import { describe, expect, test, vi } from 'vitest'
import type { PendingClaim, WalletSummary } from 'kei-transaction'
import { renderClaimsPanel } from '../src/ui/panels/claims'
import { renderSummaryPanel } from '../src/ui/panels/wallet-summary'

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
