import {
  Kei,
  type ClaimBundle,
  type Offer,
  type PendingClaim,
  type RevealPolicy,
  type Trade,
  type WalletSummary,
} from 'kei-transaction'
import { connectWallet, validateImportedSeed } from '../sdk/connect'
import { confirm, initialRevealState, withHeld, withStreamerMode, type RevealState } from '../security/reveal'
import { loadSettings, saveSettings, type Settings } from '../state/settings'
import { renderImportPanel } from './panels/backup-import'
import { renderClaimsPanel } from './panels/claims'
import { renderMarketPanel } from './panels/market'
import { renderSeedPanel } from './panels/seed-reveal'
import { renderSettingsPanel } from './panels/settings'
import { renderSummaryPanel } from './panels/wallet-summary'
import { h, mount } from './dom'

interface Status {
  kind: 'info' | 'error'
  text: string
}

interface ReconnectOverrides {
  network?: 'mock' | 'testnet'
  nodeUrl?: string
  policy?: RevealPolicy
  seed?: string
}

export class App {
  private readonly container: HTMLElement
  private settings: Settings
  private reveal: RevealState
  private kei: Kei | null = null
  private summary: WalletSummary | null = null
  private offers: readonly Offer[] = []
  private trades: readonly Trade[] = []
  private status: Status | null = null
  private unsubscribe: (() => void) | null = null

  constructor(container: HTMLElement) {
    this.container = container
    this.settings = loadSettings()
    this.reveal = initialRevealState(this.settings.revealPolicy, this.settings.streamerMode)

    // A press ends on mouseup, mouseleave or touchend — none of which fire when
    // the window loses focus or the tab is hidden mid-press. Without these, a
    // player who alt-tabs while holding leaves the seed sitting in the DOM,
    // which is the state SPEC §6.6 friction requirement 4 exists to prevent.
    for (const [target, event] of [
      [window, 'blur'],
      [document, 'visibilitychange'],
    ] as const) {
      target.addEventListener(event, () => this.releaseHold())
    }
  }

  private releaseHold(): void {
    if (!this.reveal.held) return
    this.reveal = withHeld(this.reveal, false)
    this.render()
  }

  async start(): Promise<void> {
    await this.reconnect({})
  }

  private async reconnect(overrides: ReconnectOverrides): Promise<void> {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.kei?.close()
    this.kei = null
    this.summary = null
    this.offers = []
    this.trades = []

    const network = overrides.network ?? this.settings.network
    const nodeUrl = overrides.nodeUrl ?? this.settings.nodeUrl
    const policy = overrides.policy ?? this.settings.revealPolicy

    this.settings = { ...this.settings, network, nodeUrl, revealPolicy: policy }
    saveSettings(this.settings)
    this.reveal = initialRevealState(policy, this.settings.streamerMode)
    this.render()

    try {
      const kei = await connectWallet({
        network,
        nodeUrl,
        reveal: policy,
        ...(overrides.seed ? { seed: overrides.seed } : {}),
      })
      this.kei = kei
      this.unsubscribe = kei.wallet.on('change', (summary) => {
        this.summary = summary
        this.render()
        // A swap settling is a balance change, so this is the signal that the
        // market view is stale. Fire and forget: a failed read must not turn a
        // successful balance update into an error.
        void this.refreshMarket()
      })
      this.summary = await kei.wallet.summary()
      await this.refreshMarket()
      this.status = null
    } catch (error) {
      this.reportUnexpected(error, 'Could not connect the wallet. Check your settings and try again.')
    }
    this.render()
  }

  private async handleSend(to: string, amount: string): Promise<void> {
    if (!this.kei) return
    try {
      await this.kei.pay({ to, amount })
      this.status = { kind: 'info', text: 'Sent.' }
    } catch (error) {
      this.reportUnexpected(error, 'Send failed.')
    }
    this.render()
  }

  private async handleFaucet(): Promise<void> {
    if (!this.kei) return
    try {
      await this.kei.faucet()
      this.status = { kind: 'info', text: 'Faucet sent test Kei.' }
    } catch (error) {
      this.reportUnexpected(error, 'The faucet failed. It only works on the mock network and a testnet you actually run.')
    }
    this.render()
  }

  /**
   * Both reads are scoped to this wallet's own chain, which is the only scope
   * a wallet can honestly offer: an offer lives on its author's chain and Kei
   * ships no indexer (SPEC §9.1, §9.4).
   *
   * A market node that is unreachable or lagging must not take the balances
   * down with it, so a failure here empties the two lists and leaves the rest
   * of the wallet alone.
   */
  private async refreshMarket(): Promise<void> {
    const kei = this.kei
    if (!kei) return
    try {
      const [offers, trades] = await Promise.all([
        kei.market.mine({ state: 'open' }),
        kei.market.trades({ last: 10 }),
      ])
      if (this.kei !== kei) return
      this.offers = offers
      this.trades = trades
    } catch {
      if (this.kei !== kei) return
      this.offers = []
      this.trades = []
    }
    this.render()
  }

  private async handleCancelOffer(hash: string): Promise<void> {
    if (!this.kei) return
    try {
      await this.kei.market.cancel(hash)
      this.status = { kind: 'info', text: 'Offer cancelled, and what it locked is yours again.' }
      await this.refreshMarket()
    } catch (error) {
      this.reportUnexpected(error, 'Could not cancel that offer. It may already have been accepted.')
    }
    this.render()
  }

  private async handleClaimAll(): Promise<void> {
    if (!this.kei) return
    try {
      const results = await this.kei.claims.claimAll()
      this.status = { kind: 'info', text: `Claimed ${results.length} entitlement(s).` }
    } catch (error) {
      this.reportUnexpected(error, 'Claim failed.')
    }
    this.render()
  }

  private async handleAddBundle(json: string): Promise<void> {
    if (!this.kei) return
    let bundle: unknown
    try {
      bundle = JSON.parse(json)
    } catch {
      this.status = { kind: 'error', text: 'That is not valid JSON.' }
      this.render()
      return
    }
    try {
      // The SDK validates the shape itself and throws a KeiError naming the
      // problem (bad-bundle), so an untrusted paste fails safely below.
      await this.kei.claims.add(bundle as ClaimBundle)
      this.summary = await this.kei.wallet.summary()
      this.status = { kind: 'info', text: 'Bundle added.' }
    } catch (error) {
      this.reportUnexpected(error, 'Could not add that claim bundle.')
    }
    this.render()
  }

  private handleImport(seed: string): void {
    const problem = validateImportedSeed(seed)
    if (problem) {
      this.status = { kind: 'error', text: problem }
      this.render()
      return
    }
    void this.reconnect({ seed: seed.trim() })
  }

  private handleStreamerModeChange(enabled: boolean): void {
    this.settings = { ...this.settings, streamerMode: enabled }
    saveSettings(this.settings)
    this.reveal = withStreamerMode(this.reveal, enabled)
    this.render()
  }

  private reportUnexpected(_error: unknown, fallback: string): void {
    // Never echo arbitrary exception text: an SDK, browser, or extension error
    // must not turn a secret into UI, logs, telemetry, or a crash report.
    this.status = { kind: 'error', text: fallback }
  }

  private render(): void {
    const kei = this.kei
    const summary = this.summary

    mount(
      this.container,
      h(
        'header',
        {},
        h('h1', {}, 'Kei Wallet'),
        h('p', { class: 'tagline' }, 'Fully client-side. Your seed is generated and kept in this browser and is never sent anywhere.'),
      ),
      this.status ? h('p', { class: `banner banner-${this.status.kind === 'error' ? 'danger' : 'info'}` }, this.status.text) : null,
      kei && summary && shouldNudgeBackup(summary) && !this.reveal.confirmed
        ? h(
            'p',
            { class: 'banner banner-info' },
            'This wallet holds value. Back it up below — this browser\'s storage can be cleared without warning, and there is no recovery without your seed.',
          )
        : null,
      !kei || !summary
        ? h('p', {}, 'Connecting…')
        : h(
            'div',
            { class: 'grid' },
            renderSummaryPanel(
              kei.address,
              summary,
              { network: this.settings.network, nodeUrl: this.settings.nodeUrl },
              {
                onFaucet: () => void this.handleFaucet(),
                onSend: (to, amount) => void this.handleSend(to, amount),
              },
            ),
            renderClaimsPanel(summary.pending as readonly PendingClaim[], {
              onClaimAll: () => void this.handleClaimAll(),
              onAddBundle: (json) => void this.handleAddBundle(json),
            }),
            renderMarketPanel(kei.address, this.offers, this.trades, {
              onCancel: (hash) => void this.handleCancelOffer(hash),
            }),
            renderSeedPanel(this.reveal, () => kei.seed, {
              onConfirm: () => {
                this.reveal = confirm(this.reveal)
                this.render()
              },
              onHoldStart: () => {
                this.reveal = withHeld(this.reveal, true)
                this.render()
              },
              onHoldEnd: () => {
                this.reveal = withHeld(this.reveal, false)
                this.render()
              },
            }),
            renderImportPanel({ onImport: (seed) => this.handleImport(seed) }),
            renderSettingsPanel(this.settings, {
              onNetworkChange: (network, nodeUrl) => void this.reconnect({ network, nodeUrl }),
              onPolicyChange: (policy) => void this.reconnect({ policy }),
              onStreamerModeChange: (enabled) => this.handleStreamerModeChange(enabled),
            }),
          ),
    )
  }
}

function shouldNudgeBackup(summary: WalletSummary): boolean {
  return summary.kei > 0 || summary.tokens.length > 0 || summary.items.length > 0
}
