/**
 * Last-line tripwire for SPEC §6.6: a seed must never enter any request.
 *
 * The SDK signs locally and sends only public blocks. This wrapper does not
 * replace that design; it makes an accidental regression fail closed before
 * the browser's fetch implementation sees the request.
 */

export type SecretProvider = () => readonly string[]

const installed = Symbol.for('kei-wallet.seed-transport-guard')

export class SeedTransportBlockedError extends Error {
  constructor() {
    super('Blocked an outbound request because it contained wallet secret material.')
    this.name = 'SeedTransportBlockedError'
  }
}

export function createSeedGuardedFetch(delegate: typeof fetch, secrets: SecretProvider): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const activeSecrets = secrets().filter((secret) => secret.length > 0)
    if (activeSecrets.length > 0 && (await requestContainsSecret(input, init, activeSecrets))) {
      throw new SeedTransportBlockedError()
    }
    return delegate(input, init)
  }) as typeof fetch
}

export function installSeedTransportGuard(secrets: SecretProvider): void {
  const target = globalThis as typeof globalThis & { [installed]?: boolean }
  if (target[installed] || typeof target.fetch !== 'function') return
  target.fetch = createSeedGuardedFetch(target.fetch.bind(target), secrets)
  target[installed] = true
}

async function requestContainsSecret(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  secrets: readonly string[],
): Promise<boolean> {
  const url = input instanceof Request ? input.url : String(input)
  if (hasSecret(url, secrets)) return true

  if (input instanceof Request && headersContainSecret(input.headers, secrets)) return true
  if (init?.headers && headersContainSecret(new Headers(init.headers), secrets)) return true

  if (init?.body !== undefined && init.body !== null) {
    if (hasSecret(await bodyText(init.body), secrets)) return true
  } else if (input instanceof Request && input.body !== null) {
    // Read a clone only; the request handed to the real transport is untouched.
    if (hasSecret(await input.clone().text(), secrets)) return true
  }

  return false
}

function headersContainSecret(headers: Headers, secrets: readonly string[]): boolean {
  for (const [name, value] of headers.entries()) {
    if (hasSecret(name, secrets) || hasSecret(value, secrets)) return true
  }
  return false
}

async function bodyText(body: BodyInit): Promise<string> {
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const values: string[] = []
    for (const [name, value] of body.entries()) {
      values.push(name, typeof value === 'string' ? value : value.name)
    }
    return values.join('\n')
  }
  if (body instanceof Blob) return body.text()
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(body)
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
  }
  // Readable streams are uncommon for the JSON RPC transport. A cloneable
  // Request lets the platform serialize them without consuming the original.
  try {
    return await new Response(body).text()
  } catch {
    return ''
  }
}

function hasSecret(value: string, secrets: readonly string[]): boolean {
  return secrets.some((secret) => value.includes(secret))
}
