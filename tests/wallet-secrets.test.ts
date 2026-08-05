/**
 * What the outbound checks are handed, and why the old list was the wrong one.
 *
 * `connectWallet` writes the seed a player typed, then `Kei.start()` reads it
 * back and normalizes it — but never writes the normalized form back. So after
 * a lower-case import there are two strings in play, and only one of them is
 * what `kei.seed` returns and what any leak would carry.
 */
import { beforeEach, describe, expect, test } from 'vitest'
import { keyPairFromSeed } from 'kei-transaction'
import { connectWallet, walletSecrets } from '../src/sdk/connect'

const lower = 'a'.repeat(64)

describe('the secret list handed to the transport checks', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test('covers the upper-case form the wallet actually holds', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request', seed: lower })

    expect(kei.seed).toBe(lower.toUpperCase())
    expect(localStorage.getItem('kei:seed:mock')).toBe(lower)
    // The list may hold either form; what matters is that a case-insensitive
    // check over it covers the string the wallet displays.
    expect(matches(kei.seed)).toBe(true)
    expect(matches(lower)).toBe(true)
    kei.close()
  })

  test('covers the private key, not only the seed', async () => {
    const kei = await connectWallet({ network: 'mock', nodeUrl: '', reveal: 'on-request', seed: lower })
    const keys = await keyPairFromSeed(lower)

    // Derivation is async, so drain the microtask queue the way a page would.
    await Promise.resolve()
    await Promise.resolve()

    expect(keys.privateKey).not.toBe(kei.seed)
    expect(matches(keys.privateKey)).toBe(true)
    kei.close()
  })
})

function matches(value: string): boolean {
  const upper = value.toUpperCase()
  return walletSecrets().some((secret) => upper.includes(secret.toUpperCase()))
}
