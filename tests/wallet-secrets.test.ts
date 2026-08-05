/**
 * What the outbound checks are handed, and why the old list was the wrong one.
 *
 * `connectWallet` writes the seed a player typed, then `Kei.start()` reads it
 * back and normalizes it — but never writes the normalized form back. So after
 * a lower-case import there are two strings in play, and only one of them is
 * what `kei.seed` returns and what any leak would carry.
 *
 * Every assertion below goes through `createSeedGuardedFetch(…, walletSecrets)`
 * — the real list feeding the real comparison — rather than a local
 * reimplementation of the check. A test that reimplements `hasSecret` passes
 * whatever `hasSecret` does, including being case-sensitive.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { keyPairFromSeed } from 'kei-transaction'
import { connectWallet, walletSecrets } from '../src/sdk/connect'
import { createSeedGuardedFetch, SeedTransportBlockedError, type SecretProvider } from '../src/security/transport-guard'

const lower = 'a'.repeat(64)

describe('the secret list handed to the transport checks', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  /**
   * The lower-case import, which is the case that was actually broken: the
   * wallet displays `kei.seed`, the SDK returns it upper-cased, and storage
   * holds the lower-case string the player pasted. A case-sensitive `includes`
   * over the stored form does not see the displayed form at all — so the guard
   * was blind to the single most likely leak rather than to an exotic one.
   */
  test('blocks the upper-case form the wallet displays, after a lower-case import', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request', seed: lower })

    expect(kei.seed).toBe(lower.toUpperCase())
    expect(localStorage.getItem('kei:seed:mock')).toBe(lower)
    await expectBlocked(kei.seed)
    await expectBlocked(lower)
    kei.close()
  })

  /**
   * The list is snapshotted on the line after `connectWallet` resolves, before
   * anything else awaits — any `await` before the snapshot would drain the very
   * microtask this is about. `keyPairFromSeed` is async, so a fire-and-forget
   * derivation lands a tick after the seed does, and the moment `connectWallet`
   * returns is the moment the app can start sending things.
   *
   * Measured, so as not to overclaim: this assertion also holds without the
   * `await secretsSettled()` in `connectWallet`, because `Kei.start()` happens
   * to await enough internally for the derivation to land first. The await is
   * what turns that from an accident of the SDK's current shape into something
   * this wallet guarantees. The test pins the invariant either way.
   */
  test('covers the private key by the time connectWallet resolves', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request', seed: lower })
    const atResolve = walletSecrets()

    const keys = await keyPairFromSeed(lower)
    expect(keys.privateKey).not.toBe(kei.seed)
    await expectBlocked(keys.privateKey, () => atResolve)
    kei.close()
  })

  /** A wallet nobody imported a seed into: `Kei.start()` generates one. */
  test('covers a self-provisioned seed and its key too', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request' })
    const atResolve = walletSecrets()

    const keys = await keyPairFromSeed(kei.seed)
    await expectBlocked(kei.seed, () => atResolve)
    await expectBlocked(keys.privateKey, () => atResolve)
    kei.close()
  })

  test('an ordinary RPC body still goes out', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request', seed: lower })
    const response = new Response('{}', { status: 200 })
    const delegate = vi.fn<typeof fetch>().mockResolvedValue(response)

    const guarded = createSeedGuardedFetch(delegate, walletSecrets)
    const init = { method: 'POST', body: JSON.stringify({ action: 'account_info', account: kei.address }) }
    await expect(guarded('https://node.invalid/rpc', init)).resolves.toBe(response)
    kei.close()
  })
})

/** Drives the production check: this exact value must not reach the delegate. */
async function expectBlocked(value: string, secrets: SecretProvider = walletSecrets): Promise<void> {
  const delegate = vi.fn<typeof fetch>()
  const guarded = createSeedGuardedFetch(delegate, secrets)

  await expect(guarded('https://evil.invalid/', { method: 'POST', body: value })).rejects.toBeInstanceOf(
    SeedTransportBlockedError,
  )
  expect(delegate).not.toHaveBeenCalled()
}
