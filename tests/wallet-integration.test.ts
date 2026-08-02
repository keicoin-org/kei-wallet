/**
 * Exercises the real SDK against `MockNode` without contacting the public
 * testnet: an issuer mints a token
 * and an item and commits a claim, a player receives and claims them, and the
 * panel render functions are checked against that real data. No fixture here
 * is invented; every field comes back from the SDK itself.
 */
import { Kei, KeiClient, MockNode, buildCommit, createWorkProvider, issuanceBurn, keyPairFromSeed, randomSeed } from 'kei-transaction'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderClaimsPanel } from '../src/ui/panels/claims'
import { renderSummaryPanel } from '../src/ui/panels/wallet-summary'

/**
 * `Kei.server()` refuses to run under jsdom (it looks like a browser, on
 * purpose — SPEC §6.3). Building the issuer side directly on `KeiClient`
 * exercises the same block-submission path without needing a real Node
 * process for this one fixture.
 */
async function issuerClientOn(node: MockNode): Promise<KeiClient> {
  const keys = await keyPairFromSeed(randomSeed())
  const client = new KeiClient({ node, work: createWorkProvider(node), keys, role: 'issuer' })
  await client.start()
  await client.faucet()
  return client
}

async function issueAndMint(
  issuer: KeiClient,
  options: { name: string; symbol: string; maxSupply: string | null; kind?: 'token' | 'item' },
  to: string,
  amount: string,
) {
  const info = await issuer.node.accountInfo(issuer.address)
  const burn = issuanceBurn(info?.issuedCount ?? 0)
  await issuer.submitAsset(
    {
      kind: 'issue',
      name: options.name,
      symbol: options.symbol,
      decimals: 0,
      maxSupply: options.maxSupply,
      transfer: 'open',
      swap: 'off',
      ...(options.kind ? { metadata: { kind: options.kind } } : {}),
    },
    -burn,
  )
  const asset = await issuer.node.assetBySymbol(issuer.address, options.symbol)
  if (!asset) throw new Error('fixture: issue did not land')
  await issuer.submitAsset({ kind: 'mint', asset: asset.id, to, amount })
  return asset
}

describe('wallet summary and claims against a real MockNode', () => {
  let node: MockNode

  beforeEach(async () => {
    node = await MockNode.create({ faucetAmount: 100 })
  })

  it('shows Kei, token, and item balances a game actually minted', async () => {
    const issuer = await issuerClientOn(node)
    const player = await Kei.start({ node, reveal: 'on-request', autoClaim: false })
    await player.faucet()

    const gem = await issueAndMint(issuer, { name: 'Gems', symbol: 'GEM', maxSupply: null }, player.address, '500')
    await issueAndMint(issuer, { name: 'Sword of Testing', symbol: 'SWORD', maxSupply: '1', kind: 'item' }, player.address, '1')

    await player.sync()
    const summary = await player.wallet.summary()

    expect(summary.tokens).toHaveLength(1)
    expect(summary.tokens[0]?.symbol).toBe('GEM')
    expect(summary.tokens[0]?.amount).toBe(500)
    expect(summary.items).toHaveLength(1)
    expect(summary.items[0]?.name).toBe('Sword of Testing')

    const panel = renderSummaryPanel(
      player.address,
      summary,
      { network: 'mock', nodeUrl: '' },
      { onFaucet: () => undefined, onSend: () => undefined },
    )
    expect(panel.textContent).toContain('500 GEM')
    expect(panel.textContent).toContain('Sword of Testing')
    expect(panel.textContent).toContain(player.address)

    void gem
  })

  it('holds a claim bundle as pending until claimAll runs, then reflects the claim', async () => {
    const issuer = await issuerClientOn(node)
    const player = await Kei.start({ node, reveal: 'on-request', autoClaim: false })
    await player.faucet()

    const gem = await issueAndMint(issuer, { name: 'Gems', symbol: 'GEM', maxSupply: null }, issuer.address, '1')
    const built = buildCommit({ asset: gem.id, decimals: 0, entries: [{ to: player.address, amount: 50 }] })
    const info = await issuer.node.accountInfo(issuer.address)
    await issuer.submitAsset({ kind: 'commit', root: built.root, asset: gem.id, count: built.count, total: built.total })
    void info

    await player.claims.add(built.proofFor(player.address))
    const pendingBefore = await player.claims.pending()
    expect(pendingBefore).toHaveLength(1)
    expect(pendingBefore[0]?.amount).toBe(50)

    const pendingPanel = renderClaimsPanel(pendingBefore, { onClaimAll: () => undefined, onAddBundle: () => undefined })
    expect(pendingPanel.textContent).toContain('50 GEM')

    const results = await player.claims.claimAll()
    expect(results).toHaveLength(1)
    const pendingAfter = await player.claims.pending()
    expect(pendingAfter).toHaveLength(0)

    await player.sync()
    const summary = await player.wallet.summary()
    expect(summary.tokens.find((t) => t.symbol === 'GEM')?.amount).toBe(50)
  })
})
