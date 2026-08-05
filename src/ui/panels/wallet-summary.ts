import type { WalletSummary } from 'kei-transaction'
import { h } from '../dom'

export interface SummaryCallbacks {
  onFaucet(): void
  onSend(to: string, amount: string): void
}

export interface NetworkInfo {
  network: 'mock' | 'testnet'
  nodeUrl: string
}

export function renderNetworkBanner(info: NetworkInfo): HTMLElement {
  if (info.network === 'mock') {
    return h(
      'p',
      { class: 'banner banner-info' },
      'Local mock network. Nothing here holds real value. This private, in-process ledger resets when this tab reloads.',
    )
  }
  return h(
    'p',
    { class: 'banner banner-warn' },
    info.nodeUrl
      ? `Connected to the custom testnet node ${info.nodeUrl}. Testnet Kei has no value and the chain may reset.`
      : 'Connected to the public Kei testnet. Testnet Kei has no value and the chain may reset without notice.',
  )
}

export function renderSummaryPanel(
  address: string,
  summary: WalletSummary | null,
  network: NetworkInfo,
  callbacks: SummaryCallbacks,
): HTMLElement {
  const tokensList =
    summary && summary.tokens.length > 0
      ? h(
          'ul',
          { class: 'balance-list' },
          ...summary.tokens.map((token) =>
            h(
              'li',
              {},
              h('span', { class: 'balance-amount' }, `${token.amount} ${token.symbol}`),
              h('span', { class: 'balance-meta' }, ` — ${token.name}, issued by ${short(token.issuer)}`),
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'No token balances.')

  const itemsList =
    summary && summary.items.length > 0
      ? h(
          'ul',
          { class: 'item-list' },
          ...summary.items.map((item) =>
            h(
              'li',
              {},
              h('span', { class: 'item-name' }, `${item.name} (${item.symbol})`),
              item.image ? h('img', { src: item.image, alt: `${item.name} image`, class: 'item-image' }) : null,
              item.description ? h('span', { class: 'item-description' }, item.description) : null,
              item.stats ? h('span', { class: 'item-stats' }, `Stats: ${formatItemStats(item.stats as Record<string, unknown>)}`) : null,
              h('span', { class: 'balance-meta' }, ` — x${item.count}, issued by ${short(item.issuer)}`),
            ),
          ),
        )
      : h('p', { class: 'empty' }, 'No items owned.')

  const sendForm = h(
    'form',
    {
      class: 'send-form',
      onsubmit: (event: Event) => {
        event.preventDefault()
        const form = event.currentTarget as HTMLFormElement
        const to = (form.elements.namedItem('to') as HTMLInputElement).value
        const amount = (form.elements.namedItem('amount') as HTMLInputElement).value
        callbacks.onSend(to, amount)
      },
    },
    h('label', {}, 'To address', h('input', { name: 'to', type: 'text', placeholder: 'kei_...', required: true })),
    h('label', {}, 'Amount (Kei)', h('input', { name: 'amount', type: 'text', placeholder: '0.001', required: true })),
    h('button', { type: 'submit' }, 'Send Kei'),
  )

  return h(
    'section',
    { class: 'panel', 'aria-label': 'Wallet summary' },
    h('h2', {}, 'Wallet'),
    renderNetworkBanner(network),
    h('p', { class: 'address' }, h('strong', {}, 'Address: '), address),
    h('p', { class: 'balance-headline' }, summary ? `${summary.kei} KEI` : 'Loading…'),
    h(
      'button',
      { type: 'button', class: 'secondary', onclick: () => callbacks.onFaucet() },
      'Request testnet Kei (faucet)',
    ),
    sendForm,
    h('h3', {}, 'Tokens'),
    tokensList,
    h('h3', {}, 'Items'),
    itemsList,
  )
}

function short(address: string): string {
  return address.length > 14 ? `${address.slice(0, 10)}…${address.slice(-4)}` : address
}

function formatItemStats(stats: Record<string, unknown>): string {
  const lines: string[] = []
  for (const key of Object.keys(stats).sort()) {
    const value = stats[key]
    lines.push(`${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
  }
  return lines.join(' • ')
}
