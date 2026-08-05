/**
 * The one place this app calls into `kei-transaction`. `Kei.start()` self-
 * provisions a client-side wallet (SPEC §6.2, §12): a seed is generated and
 * persisted in this browser if none exists, and the seed never leaves it.
 *
 * `autoClaim: false` so pending claims are visible in the UI before a player
 * acts on them (SPEC §10.2 — "pending entitlements, claim-all" is a two-step
 * flow here, not a silent background one).
 */

import { Kei, isSeed, keyPairFromSeed, seedStoreKey } from 'kei-transaction'
import type { RevealPolicy, SeedStore } from 'kei-transaction'

export interface ConnectOptions {
  network: 'mock' | 'testnet'
  nodeUrl: string
  reveal: RevealPolicy
  seed?: string
}

export function validateImportedSeed(seed: string): string | null {
  const trimmed = seed.trim()
  if (!isSeed(trimmed)) {
    return 'A Kei seed is 64 hexadecimal characters. Check for a typo or missing characters.'
  }
  return null
}

const memorySeeds = new Map<string, string>()
const knownSeedKeys = new Set(['mock', 'testnet', 'mainnet'].map(seedStoreKey))

export const walletSeedStore: SeedStore = {
  read(key) {
    try {
      return localStorage.getItem(key) ?? memorySeeds.get(key) ?? null
    } catch {
      return memorySeeds.get(key) ?? null
    }
  },
  write(key, seed) {
    knownSeedKeys.add(key)
    memorySeeds.set(key, seed)
    learnSecrets(seed)
    try {
      localStorage.setItem(key, seed)
    } catch {
      // The in-memory copy preserves this session when storage is unavailable.
    }
  },
}

const secrets = new Set<string>()
const learned = new Set<string>()
let derivations: Promise<unknown> = Promise.resolve()

/**
 * Every seed this wallet has held, plus the private key each one derives.
 *
 * This duplicates a list `@keicoin/core` already maintains: `registerSecret`
 * covers both the seed and the private key, and `containsSecret` queries it.
 * Neither is re-exported by the `kei-transaction` umbrella
 * (keicoin-org/kei-transaction#138), and this wallet depends on the umbrella
 * rather than on any `@keicoin/*` sub-package, so there is nothing to reuse
 * from here yet. Delete this in favour of `containsSecret` once #138 ships.
 *
 * Two things the old seed-only list got wrong, both of which made it pass the
 * exact string this wallet displays:
 *
 * - The private key was never covered at all, although it spends the wallet
 *   just as completely and the SDK registers it alongside the seed.
 * - `normalizeSeed()` upper-cases and `Kei.start()` never writes the normalized
 *   form back, so after importing a lower-case seed, storage holds one string
 *   and `kei.seed` returns a different one. Both forms are recorded here, and
 *   the check that reads this list is case-insensitive as well.
 */
function learnSecrets(seed: string): void {
  if (learned.has(seed)) return
  learned.add(seed)
  secrets.add(seed)
  const derived = keyPairFromSeed(seed).then(
    (keys) => {
      secrets.add(keys.privateKey)
    },
    () => {
      // Not a seed, so there is no key to derive. The value is still covered.
    },
  )
  derivations = derivations.then(() => derived)
}

/**
 * Resolves once every key derivation started so far has landed in the list.
 *
 * `keyPairFromSeed` is async, so between `walletSeedStore.write()` and the
 * derived key reaching `secrets` there is a window in which the checks would
 * pass the private key. `connectWallet` awaits this before handing back a
 * client, which is the earliest point at which the app can send anything.
 */
export function secretsSettled(): Promise<void> {
  return derivations.then(() => undefined)
}

/** Secret material known to this wallet, for the outbound transport checks. */
export function walletSecrets(): string[] {
  for (const seed of memorySeeds.values()) learnSecrets(seed)
  for (const key of knownSeedKeys) {
    try {
      const seed = localStorage.getItem(key)
      if (seed) learnSecrets(seed)
    } catch {
      // Storage access can fail in private browsing; memory is still covered.
    }
  }
  return [...secrets]
}

export async function connectWallet(options: ConnectOptions): Promise<Kei> {
  if (options.seed) walletSeedStore.write(seedStoreKey(options.network), options.seed)
  const base = {
    reveal: options.reveal,
    autoClaim: false,
    storage: walletSeedStore,
  }
  const node = options.nodeUrl.trim()
  const kei =
    options.network === 'mock'
      ? await Kei.start({ ...base, network: 'mock' })
      : await Kei.start({ ...base, network: 'testnet', ...(node ? { node } : {}) })
  // `Kei.start()` writes a generated seed through `walletSeedStore`, so the
  // derivation for a self-provisioned wallet starts here rather than above.
  learnSecrets(kei.seed)
  await secretsSettled()
  return kei
}
