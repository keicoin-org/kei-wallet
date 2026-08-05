/**
 * Outbound checks on the transports this file knows about (SPEC §6.6: a seed
 * must never appear in any network request).
 *
 * **Not a tripwire, and no longer named like one.** A tripwire implies crossing
 * it is the only way out, which is not true of a web page. `Image.src`, a CSS
 * `url()`, a form action, `<a ping>`, a service worker, WebRTC, a dynamic
 * `import()`, and any sink the platform gains after this was written all leave
 * without passing through here — and a script that runs before this module runs
 * holds the unpatched originals anyway. What actually bounds exfiltration from
 * this origin is the CSP in `docs/canonical-wallet/SPEC.md` §1.2:
 * `script-src 'self'` with no inline script leaves an injected payload nothing
 * to run from, and `default-src 'none'`, `form-action 'none'` and
 * `img-src 'self' data:` close the sinks below that this file deliberately does
 * not patch.
 *
 * What is here is worth having for the case it was written for: a regression in
 * this app or in the SDK that starts putting a secret into a request fails
 * loudly rather than silently, on every transport an ordinary mistake reaches
 * for.
 *
 * Covered: `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket`,
 * `EventSource`, and `navigator.clipboard.writeText`.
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
    const active = activeSecrets(secrets)
    if (active.length > 0 && (await requestContainsSecret(input, init, active))) {
      throw new SeedTransportBlockedError()
    }
    return delegate(input, init)
  }) as typeof fetch
}

/**
 * Wrap every transport named in this module's header. Idempotent, and a no-op
 * for any of them the runtime does not have.
 */
export function guardKnownTransports(secrets: SecretProvider): void {
  const target = globalThis as typeof globalThis & { [installed]?: boolean }
  if (target[installed]) return
  target[installed] = true

  if (typeof target.fetch === 'function') {
    target.fetch = createSeedGuardedFetch(target.fetch.bind(target), secrets)
  }
  guardXhr(target, secrets)
  guardSendBeacon(secrets)
  guardUrlConstructor(target, 'WebSocket', secrets)
  guardUrlConstructor(target, 'EventSource', secrets)
  guardClipboard(secrets)
}

function guardXhr(target: typeof globalThis, secrets: SecretProvider): void {
  const xhr = target.XMLHttpRequest
  if (typeof xhr !== 'function') return
  const open = xhr.prototype.open
  const send = xhr.prototype.send
  const setRequestHeader = xhr.prototype.setRequestHeader

  xhr.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    reject([method, String(url)], secrets)
    return (open as (...args: unknown[]) => void).call(this, method, url, ...rest)
  } as typeof xhr.prototype.open

  xhr.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    reject([name, value], secrets)
    return setRequestHeader.call(this, name, value)
  }

  xhr.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    // `send` is synchronous by contract, so the async body readers `fetch` can
    // use are out. A string, `URLSearchParams` or a typed array covers anything
    // this app would send; a `Blob` or a `Document` is refused rather than
    // waved through, because "could not read it" must not mean "allowed it".
    if (body !== undefined && body !== null) reject([syncBodyText(body)], secrets)
    return send.call(this, body)
  }
}

function guardSendBeacon(secrets: SecretProvider): void {
  const nav = globalThis.navigator as Navigator | undefined
  if (typeof nav?.sendBeacon !== 'function') return
  const beacon = nav.sendBeacon.bind(nav)
  nav.sendBeacon = (url: string | URL, data?: BodyInit | null): boolean => {
    reject([String(url)], secrets)
    if (data !== undefined && data !== null) reject([syncBodyText(data)], secrets)
    return beacon(url, data)
  }
}

/** `WebSocket` and `EventSource`: both take the destination as argument one. */
function guardUrlConstructor(
  target: typeof globalThis,
  name: 'WebSocket' | 'EventSource',
  secrets: SecretProvider,
): void {
  const original = target[name] as unknown
  if (typeof original !== 'function') return
  const wrapped = new Proxy(original as new (...args: unknown[]) => object, {
    construct(inner, args) {
      reject(args.map((arg) => stringifyArg(arg)), secrets)
      return Reflect.construct(inner, args)
    },
  })
  Object.defineProperty(target, name, { value: wrapped, writable: true, configurable: true })

  const proto = (original as { prototype?: { send?: unknown } }).prototype
  if (name !== 'WebSocket' || typeof proto?.send !== 'function') return
  const send = proto.send as (this: WebSocket, data: unknown) => void
  proto.send = function (this: WebSocket, data: unknown) {
    reject([syncBodyText(data as BodyInit)], secrets)
    return send.call(this, data)
  }
}

/**
 * Not a network sink, and here anyway: SPEC §6.6 wants no clipboard copy by
 * default, and a clipboard outlives the tab that filled it.
 */
function guardClipboard(secrets: SecretProvider): void {
  const clipboard = globalThis.navigator?.clipboard as Clipboard | undefined
  if (typeof clipboard?.writeText !== 'function') return
  const writeText = clipboard.writeText.bind(clipboard)
  clipboard.writeText = async (text: string): Promise<void> => {
    reject([text], secrets)
    return writeText(text)
  }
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

async function bodyText(body: BodyInit): Promise<string | null> {
  const sync = syncBodyText(body)
  if (sync !== null) return sync
  if (body instanceof Blob) return body.text()
  // Readable streams are uncommon for the JSON RPC transport. A cloneable
  // Request lets the platform serialize them without consuming the original.
  try {
    return await new Response(body).text()
  } catch {
    return null
  }
}

/** Null for a body this cannot decode — see `hasSecret` for what that means. */
function syncBodyText(body: BodyInit | Document): string | null {
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const values: string[] = []
    for (const [name, value] of body.entries()) {
      values.push(name, typeof value === 'string' ? value : value.name)
    }
    return values.join('\n')
  }
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(body)
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
  }
  return null
}

function stringifyArg(arg: unknown): string {
  if (typeof arg === 'string') return arg
  if (arg instanceof URL) return arg.href
  if (Array.isArray(arg)) return arg.map((item) => stringifyArg(item)).join('\n')
  return ''
}

function activeSecrets(secrets: SecretProvider): string[] {
  return secrets().filter((secret) => secret.length > 0).map((secret) => secret.toUpperCase())
}

/** Throw if any of `values` carries secret material. The synchronous path. */
function reject(values: readonly (string | null)[], secrets: SecretProvider): void {
  const active = activeSecrets(secrets)
  if (active.length === 0) return
  if (values.some((value) => hasSecret(value, active))) throw new SeedTransportBlockedError()
}

/**
 * Case-insensitive, because a seed has two forms in play at once: what a player
 * typed into the import box, and the upper-case form `normalizeSeed()` produces
 * and `kei.seed` returns. The old case-sensitive check watched whichever one
 * storage happened to hold, which after a lower-case import is not the one the
 * wallet displays.
 *
 * A body this file could not decode arrives as null and blocks rather than
 * passes: one it cannot read is one it cannot clear, and the only safe reading
 * of "I don't know" is no.
 */
function hasSecret(value: string | null, secrets: readonly string[]): boolean {
  if (value === null) return true
  const upper = value.toUpperCase()
  return secrets.some((secret) => upper.includes(secret.toUpperCase()))
}
