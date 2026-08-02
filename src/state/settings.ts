/**
 * Locally persisted, non-secret preferences. Deliberately a different storage
 * key and a different module from the seed itself (kei-transaction owns that,
 * under `kei:seed:<network>`) so a bug here can never touch the seed.
 */

import type { RevealPolicy } from '../security/reveal'

export interface Settings {
  revealPolicy: RevealPolicy
  streamerMode: boolean
  network: 'mock' | 'testnet'
  nodeUrl: string
}

const STORAGE_KEY = 'kei-wallet:settings:v1'

const defaults: Settings = {
  revealPolicy: 'on-request',
  streamerMode: false,
  network: 'testnet',
  nodeUrl: '',
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...defaults }
    const parsed = JSON.parse(raw) as Partial<Settings>
    return { ...defaults, ...parsed }
  } catch {
    return { ...defaults }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Private browsing or storage full — the session still works.
  }
}
