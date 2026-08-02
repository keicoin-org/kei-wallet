/**
 * The one place this app calls into `kei-transaction`. `Kei.start()` self-
 * provisions a client-side wallet (SPEC §6.2, §12): a seed is generated and
 * persisted in this browser if none exists, and the seed never leaves it.
 *
 * `autoClaim: false` so pending claims are visible in the UI before a player
 * acts on them (SPEC §10.2 — "pending entitlements, claim-all" is a two-step
 * flow here, not a silent background one).
 */

import { Kei, isSeed, seedStoreKey } from 'kei-transaction'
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
    try {
      localStorage.setItem(key, seed)
    } catch {
      // The in-memory copy preserves this session when storage is unavailable.
    }
  },
}

/** Secrets known to this wallet, for the outbound transport tripwire. */
export function storedSeeds(): string[] {
  const seeds = new Set(memorySeeds.values())
  for (const key of knownSeedKeys) {
    try {
      const seed = localStorage.getItem(key)
      if (seed) seeds.add(seed)
    } catch {
      // Storage access can fail in private browsing; memory is still covered.
    }
  }
  return [...seeds]
}

export async function connectWallet(options: ConnectOptions): Promise<Kei> {
  if (options.seed) walletSeedStore.write(seedStoreKey(options.network), options.seed)
  const base = {
    reveal: options.reveal,
    autoClaim: false,
    storage: walletSeedStore,
  }
  if (options.network === 'mock') {
    return Kei.start({ ...base, network: 'mock' })
  }
  const node = options.nodeUrl.trim()
  return Kei.start({ ...base, network: 'testnet', ...(node ? { node } : {}) })
}
