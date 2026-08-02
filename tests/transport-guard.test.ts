import { describe, expect, test, vi } from 'vitest'
import { createSeedGuardedFetch, SeedTransportBlockedError } from '../src/security/transport-guard'

const seed = 'B'.repeat(64)

describe('seed transport guard', () => {
  test.each([
    [`https://node.invalid/rpc?seed=${seed}`, undefined],
    ['https://node.invalid/rpc', { headers: { 'x-wallet': seed } }],
    ['https://node.invalid/rpc', { method: 'POST', body: JSON.stringify({ seed }) }],
  ] as const)('blocks secret material before delegating', async (url, init) => {
    const delegate = vi.fn<typeof fetch>()
    const guarded = createSeedGuardedFetch(delegate, () => [seed])

    await expect(guarded(url, init)).rejects.toBeInstanceOf(SeedTransportBlockedError)
    expect(delegate).not.toHaveBeenCalled()
  })

  test('allows an ordinary public RPC request', async () => {
    const response = new Response('{}', { status: 200 })
    const delegate = vi.fn<typeof fetch>().mockResolvedValue(response)
    const guarded = createSeedGuardedFetch(delegate, () => [seed])
    const init = { method: 'POST', body: JSON.stringify({ action: 'account_info', account: 'kei_abc' }) }

    await expect(guarded('https://node.invalid/rpc', init)).resolves.toBe(response)
    expect(delegate).toHaveBeenCalledOnce()
  })
})
