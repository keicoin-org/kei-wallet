/**
 * Outbound checks on the sinks this file knows about (SPEC §6.6: a seed must
 * never appear in logs, error messages, analytics, URLs, query strings, or any
 * network request).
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
 * `img-src 'self' data:` close the sinks below that this file cannot patch.
 *
 * What is here is worth having for the case it was written for: a regression in
 * this app or in the SDK that starts putting a secret somewhere fails loudly
 * rather than silently, on every sink an ordinary mistake reaches for.
 *
 * **Covered**, each with a negative test in `tests/transport-guard.test.ts`:
 *
 * - network: `fetch`, `XMLHttpRequest` (url, headers, body),
 *   `navigator.sendBeacon`, `WebSocket` (url and frames), `EventSource` (url),
 *   `window.open`
 * - clipboard: `navigator.clipboard.writeText` and `.write`,
 *   `document.execCommand('copy' | 'cut')`
 * - URL: `history.pushState`, `history.replaceState`
 * - cross-document: `window.postMessage`, `MessagePort` and `Worker`
 * - logs: `console.log` and its siblings
 * - storage: `document.cookie`, the one store that leaves on its own
 *
 * **Not covered.** Named so that nobody reads the list above as "all of them":
 *
 * - Markup that fetches: `Image.src`, `<script src>`, `<link href>`, CSS
 *   `url()`, `<a ping>`, `<form action>`. There is no interception point;
 *   `default-src 'none'` and `form-action 'none'` are what close these.
 * - `location.href`, `location.assign`, `location.replace`. Non-configurable
 *   accessors on `Location`, so they cannot be wrapped. Nothing in this app
 *   assigns them.
 * - WebRTC (`RTCDataChannel.send`) and dynamic `import()`.
 * - Requests a service worker makes itself: a different realm, unpatched.
 *   §6.5 forbids the worker from touching the seed for exactly this reason.
 * - Uncaught exceptions and unhandled rejections. The browser prints those
 *   itself without going through `console.*`. The SDK scrubs its own errors
 *   (`KeiError`); an error this app throws is this app's responsibility.
 * - `localStorage`, which is where the seed lives by design (`kei:seed:*`).
 *   Guarding it would guard the wallet against working.
 * - Anything holding a reference captured before `guardKnownTransports` ran,
 *   and anything in another realm — an iframe, a worker, a popup.
 * - The screen. Streamer mode and press-and-hold are §6.6's answer there, not
 *   this file's.
 */

export type SecretProvider = () => readonly string[]

const installed = Symbol.for('kei-wallet.seed-transport-guard')

/**
 * Mirrors `registerSecret` in `@keicoin/core`, which ignores anything shorter.
 * A short string in the list would match almost every request and turn a leak
 * check into an outage; a seed and a private key are 64 characters.
 */
const MIN_SECRET_LENGTH = 16

/** Bounds on {@link describe}. Beyond either, the value counts as unreadable. */
const MAX_DEPTH = 8
const MAX_NODES = 2000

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
 * Wrap every sink in this module's covered list. Idempotent, and a no-op for
 * any of them the runtime does not have.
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
  guardWindowOpen(target, secrets)
  guardClipboard(secrets)
  guardHistory(target, secrets)
  guardPostMessage(target, secrets)
  guardConsole(target, secrets)
  guardCookies(secrets)
}

function guardXhr(target: typeof globalThis, secrets: SecretProvider): void {
  const xhr = target.XMLHttpRequest
  if (typeof xhr !== 'function') return
  const open = xhr.prototype.open
  const send = xhr.prototype.send
  const setRequestHeader = xhr.prototype.setRequestHeader

  xhr.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    reject(secrets, () => [method, String(url)])
    return (open as (...args: unknown[]) => void).call(this, method, url, ...rest)
  } as typeof xhr.prototype.open

  xhr.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    reject(secrets, () => [name, value])
    return setRequestHeader.call(this, name, value)
  }

  xhr.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    // `send` is synchronous by contract, so the async body readers `fetch` can
    // use are out. A string, `URLSearchParams` or a typed array covers anything
    // this app would send; a `Blob` or a `Document` is refused rather than
    // waved through, because "could not read it" must not mean "allowed it".
    if (body !== undefined && body !== null) reject(secrets, () => [syncBodyText(body)])
    return send.call(this, body)
  }
}

function guardSendBeacon(secrets: SecretProvider): void {
  const nav = globalThis.navigator as Navigator | undefined
  if (typeof nav?.sendBeacon !== 'function') return
  const beacon = nav.sendBeacon.bind(nav)
  nav.sendBeacon = (url: string | URL, data?: BodyInit | null): boolean => {
    reject(secrets, () => [String(url), data === undefined || data === null ? '' : syncBodyText(data)])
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
      reject(secrets, () => [describe(args)])
      return Reflect.construct(inner, args)
    },
  })
  Object.defineProperty(target, name, { value: wrapped, writable: true, configurable: true })

  const proto = (original as { prototype?: { send?: unknown } }).prototype
  if (name !== 'WebSocket' || typeof proto?.send !== 'function') return
  const send = proto.send as (this: WebSocket, data: unknown) => void
  proto.send = function (this: WebSocket, data: unknown) {
    reject(secrets, () => [syncBodyText(data as BodyInit)])
    return send.call(this, data)
  }
}

/** A popup carries whatever is in its URL straight to another origin. */
function guardWindowOpen(target: typeof globalThis, secrets: SecretProvider): void {
  const open = target.open
  if (typeof open !== 'function') return
  const bound = open.bind(target)
  target.open = (url?: string | URL, name?: string, features?: string): Window | null => {
    reject(secrets, () => [url === undefined ? '' : String(url), name ?? '', features ?? ''])
    return bound(url, name, features)
  }
}

/**
 * Not a network sink, and here anyway: SPEC §6.6 wants no clipboard copy by
 * default, and a clipboard outlives the tab that filled it. `execCommand`
 * covers the copy a text selection can perform without the async API.
 */
function guardClipboard(secrets: SecretProvider): void {
  const clipboard = globalThis.navigator?.clipboard as Clipboard | undefined
  if (clipboard && typeof clipboard.writeText === 'function') {
    const writeText = clipboard.writeText.bind(clipboard)
    clipboard.writeText = async (text: string): Promise<void> => {
      reject(secrets, () => [text])
      return writeText(text)
    }
  }
  if (clipboard && typeof clipboard.write === 'function') {
    const write = clipboard.write.bind(clipboard)
    clipboard.write = async (items: ClipboardItems): Promise<void> => {
      for (const item of items) {
        for (const type of item.types) {
          const text = await item.getType(type).then(
            (blob) => blob.text(),
            () => null,
          )
          reject(secrets, () => [text])
        }
      }
      return write(items)
    }
  }

  const doc = globalThis.document as (Document & { execCommand?: unknown }) | undefined
  if (!doc || typeof doc.execCommand !== 'function') return
  const exec = (doc.execCommand as (...args: unknown[]) => boolean).bind(doc)
  doc.execCommand = (command: string, ...rest: unknown[]): boolean => {
    const verb = command.toLowerCase()
    if (verb === 'copy' || verb === 'cut') {
      reject(secrets, () => [globalThis.getSelection?.()?.toString() ?? ''])
    }
    return exec(command, ...rest)
  }
}

/** SPEC §6.6 names URLs and query strings; `history` is how a SPA writes one. */
function guardHistory(target: typeof globalThis, secrets: SecretProvider): void {
  const history = target.history as History | undefined
  if (!history) return
  for (const name of ['pushState', 'replaceState'] as const) {
    const original = history[name]
    if (typeof original !== 'function') continue
    const bound = original.bind(history)
    history[name] = (data: unknown, unused: string, url?: string | URL | null): void => {
      reject(secrets, () => [describe(data), unused ?? '', url === undefined || url === null ? '' : String(url)])
      bound(data, unused, url)
    }
  }
}

/** The cheapest way out of this origin that never touches the network stack. */
function guardPostMessage(target: typeof globalThis, secrets: SecretProvider): void {
  const post = target.postMessage
  if (typeof post === 'function') {
    const bound = (post as (...args: unknown[]) => void).bind(target)
    target.postMessage = ((...args: unknown[]): void => {
      reject(secrets, () => [describe(args[0]), typeof args[1] === 'string' ? args[1] : ''])
      bound(...args)
    }) as typeof target.postMessage
  }
  guardPrototypePostMessage(target.MessagePort, secrets)
  guardPrototypePostMessage((target as { Worker?: unknown }).Worker, secrets)
}

function guardPrototypePostMessage(constructor: unknown, secrets: SecretProvider): void {
  const proto = (constructor as { prototype?: Record<string, unknown> } | undefined)?.prototype
  const original = proto?.postMessage
  if (!proto || typeof original !== 'function') return
  proto.postMessage = function (this: object, ...args: unknown[]): unknown {
    reject(secrets, () => [describe(args[0])])
    return (original as (...inner: unknown[]) => unknown).apply(this, args)
  }
}

/**
 * A console line is a log line: extensions read it, devtools keeps it, and a
 * `console.log(seed)` left in after a debugging session is the likeliest way
 * this app ever leaks one. Nothing under `src/` logs, so nothing breaks.
 */
function guardConsole(target: typeof globalThis, secrets: SecretProvider): void {
  const sink = target.console as unknown as Record<string, unknown> | undefined
  if (!sink) return
  for (const name of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table', 'group', 'groupCollapsed']) {
    const original = sink[name]
    if (typeof original !== 'function') continue
    const bound = (original as (...args: unknown[]) => unknown).bind(sink)
    sink[name] = (...args: unknown[]): unknown => {
      reject(secrets, () => args.map((arg) => describe(arg)))
      return bound(...args)
    }
  }
}

/**
 * The one store that leaves this machine on its own: a cookie is attached to
 * every same-origin request without anybody writing the code that sends it.
 */
function guardCookies(secrets: SecretProvider): void {
  if (typeof globalThis.Document !== 'function') return
  const descriptor = Object.getOwnPropertyDescriptor(globalThis.Document.prototype, 'cookie')
  if (!descriptor?.set || !descriptor.configurable) return
  const set = descriptor.set
  Object.defineProperty(globalThis.Document.prototype, 'cookie', {
    ...descriptor,
    set(this: Document, value: string) {
      reject(secrets, () => [value])
      set.call(this, value)
    },
  })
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

/**
 * Flatten an arbitrary value — a `postMessage` payload, a `console` argument, a
 * `history` state — into text the secret check can scan.
 *
 * Null when the walk runs out of depth or budget, or meets something it cannot
 * read synchronously. `hasSecret` treats null as a match, so a value this
 * cannot fully read blocks. The limits sit far above anything this app hands to
 * any of these sinks; only pathological input reaches them.
 */
function describe(value: unknown): string | null {
  const parts: string[] = []
  return walk(value, 0, { left: MAX_NODES }, new Set(), parts) ? parts.join('\n') : null
}

function walk(value: unknown, depth: number, budget: { left: number }, seen: Set<object>, out: string[]): boolean {
  budget.left -= 1
  if (budget.left < 0) return false
  if (value === null || value === undefined) return true

  if (typeof value === 'string') {
    out.push(value)
    return true
  }
  if (typeof value !== 'object') return push(value, out)

  const object = value as object
  // Already walked, so its contents are in `out` once, which is all the check
  // needs. Returning true here is what makes a cycle terminate rather than
  // exhaust the budget and block.
  if (seen.has(object)) return true
  seen.add(object)
  if (depth >= MAX_DEPTH) return false

  if (object instanceof Error) {
    out.push(object.name, object.message, object.stack ?? '')
    return true
  }
  if (
    object instanceof ArrayBuffer ||
    ArrayBuffer.isView(object) ||
    object instanceof URLSearchParams ||
    object instanceof FormData
  ) {
    const text = syncBodyText(object as BodyInit)
    if (text === null) return false
    out.push(text)
    return true
  }
  if (object instanceof URL || object instanceof Date || object instanceof RegExp) {
    return push(object, out)
  }
  if (typeof Node === 'function' && object instanceof Node) {
    out.push(object.textContent ?? '')
    return true
  }
  if (Array.isArray(object) || object instanceof Set) {
    for (const item of object as Iterable<unknown>) {
      if (!walk(item, depth + 1, budget, seen, out)) return false
    }
    return true
  }
  if (object instanceof Map) {
    for (const [key, item] of object) {
      if (!walk(key, depth + 1, budget, seen, out)) return false
      if (!walk(item, depth + 1, budget, seen, out)) return false
    }
    return true
  }
  // A Blob, a stream, or anything else whose content is only readable
  // asynchronously. Every sink above is synchronous, so it counts as unread.
  if (object instanceof Blob) return false

  let entries: [string, unknown][]
  try {
    entries = Object.entries(object)
  } catch {
    return false
  }
  for (const [key, item] of entries) {
    out.push(key)
    if (!walk(item, depth + 1, budget, seen, out)) return false
  }
  return true
}

/** `String()` runs user code by way of `toString`, so it can throw. */
function push(value: unknown, out: string[]): boolean {
  try {
    out.push(String(value))
    return true
  } catch {
    return false
  }
}

function activeSecrets(secrets: SecretProvider): string[] {
  const active: string[] = []
  for (const secret of secrets()) {
    if (secret.length >= MIN_SECRET_LENGTH) active.push(secret.toUpperCase())
  }
  return active
}

/**
 * Throw if anything `produce` returns carries secret material.
 *
 * `produce` is a thunk so that flattening a `console` argument or a
 * `postMessage` payload costs nothing on the common path where no wallet is
 * open and the secret list is empty.
 */
function reject(secrets: SecretProvider, produce: () => readonly (string | null)[]): void {
  const active = activeSecrets(secrets)
  if (active.length === 0) return
  if (produce().some((value) => hasSecret(value, active))) throw new SeedTransportBlockedError()
}

/**
 * Case-insensitive, because a seed has two forms in play at once: what a player
 * typed into the import box, and the upper-case form `normalizeSeed()` produces
 * and `kei.seed` returns. The old case-sensitive check watched whichever one
 * storage happened to hold, which after a lower-case import is not the one the
 * wallet displays.
 *
 * A value this file could not decode arrives as null and blocks rather than
 * passes: one it cannot read is one it cannot clear, and the only safe reading
 * of "I don't know" is no.
 *
 * `secrets` is already upper-cased by {@link activeSecrets}.
 */
function hasSecret(value: string | null, secrets: readonly string[]): boolean {
  if (value === null) return true
  const upper = value.toUpperCase()
  return secrets.some((secret) => upper.includes(secret))
}
