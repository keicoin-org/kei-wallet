# Migration plan — from `2c52d61` to the canonical wallet

Companion to [`SPEC.md`](SPEC.md); milestone gates are in
[`MILESTONES.yaml`](MILESTONES.yaml). This file is also the record: each phase
gets a date and the verifying output pasted in when it completes.

The headline fact that shapes everything: **nothing is live.**
`wallet.keicoin.org` is NXDOMAIN (verified 2026-08-04), no hosted wallet
exists, and the only wallets in the field are developers' own `localStorage`
seeds from local dev runs. So this is a launch wearing a migration's
paperwork — there is no cutover window, no dual-running, and no user
communication step. What *does* migrate is code (SDK 0.3 → 0.8), a value model
(CoinGecko → SPEC §3), and links (site → canonical URL).

## Phase 0 — preconditions (done, dated 2026-08-04)

- [x] `wallet.keicoin.org` confirmed NXDOMAIN; `keicoin.org` zone on Cloudflare.
- [x] `kei-wallet` master `2c52d61` audited: no PWA/history/chart/deploy
      config; `dist/` untracked; `legacy-bananovault/` present as provenance.
- [x] `price.service.ts` confirmed querying CoinGecko `ids=banano`.
- [x] SDK surface confirmed: `kei-transaction@0.8.0` workspace,
      `accountHistory()` on `HttpNode`, `@keicoin/market` series honesty model.

## Phase 1 — SDK current (`sdk-current`)

The wallet moves from `kei-transaction ^0.3.0` to the published 0.8.x line
before any feature work, so features are built once, on the SDK that exists.

```sh
npm install kei-transaction@^0.8   # then fix what typecheck names
npm run typecheck && npm test
```

Expected breakage surface, from reading both sides: the market panel
(`kei.market.mine()` / `trades()` shapes), claims listing, and the seed-store
types. **`seedStoreKey` behaviour is load-bearing:** existing dev wallets live
in `localStorage` under those keys, and the upgrade must not change key
derivation — the phase-1 PR includes a test pinning the key format so an
upgrade can never silently orphan a stored seed. That test is this plan's only
"existing user" obligation, and it is cheap.

No dual-version period, no compatibility shim: nothing published depends on
the wallet's internals.

## Phase 2 — canonical origin (`canonical-origin`)

Deploy is what creates the DNS record — wrangler provisions the custom domain
on first `wrangler deploy`, same as the site repo. Steps, in order:

1. Land `wrangler.jsonc`, `public/_headers`, and the `deploy` script (build
   inside it — the site repo has already paid for the stale-`dist/` lesson).
2. From `master` only: `npm run deploy`.
3. Verify, and paste outputs here:
   - `nslookup wallet.keicoin.org` — resolves.
   - `curl -sI https://wallet.keicoin.org` — 200 + the SPEC §1.2 CSP header.
   - 404 behaviour on a junk path.
4. From this point on, the deployed origin is the reference for every later
   acceptance test that says "the deployed origin".

Rollback at this layer is Cloudflare-native: `wrangler versions` keeps prior
deployments, and rolling back is redeploying the previous version. There is no
data behind the Worker to migrate or lose.

## Phase 3 — the value model replaces the price service (`value-model`)

The legacy model is not ported, patched, or configured off — it is dead, and
the record says so in three places:

1. **The code was never wired**: the modern app has no price code (Phase 0
   audit). The risk is *future* wiring by someone who finds
   `price.service.ts` and assumes it is the pattern. So:
2. **Tombstone**: `legacy-bananovault/README-KEI.md` states that directory is
   provenance only, never built, never shipped, and names `price.service.ts`
   specifically: wrong asset (Banano's CoinGecko id), wrong model (Kei has no
   fiat market to quote), replaced by SPEC §3.
3. **Enforcement**: the `no-fiat-in-bundle` acceptance test greps the built
   `dist/` for CoinGecko/price-API residue on every build. A regression is a
   red test, not a review catch.

The replacement (Kei-denominated value, provenance tags, unvalued counted
visibly) ships behind the `history-series` → `value-model` milestones.

## Phase 4 — PWA (`pwa-install`)

Additive; no migration concerns except one: **the service worker changes the
update model for everyone who installs.** From the first SW deploy onward, a
broken worker is the one bug that can outlive its fix — which is why
`sw.js: no-cache` ships in `_headers` *in Phase 2*, before any worker exists,
and why the worker never calls `skipWaiting`. Order matters here: headers
first, worker second, and the `sw-replaceable` acceptance test guards the
pairing.

## Phase 5 — extension (`ext-provider-login`, `ext-send`)

New surface, nothing to migrate — but two freezes take effect the day it
ships, and they are migration constraints on every *future* change:

- **The provider API (`kei_ping`, `kei_connect`, `kei_login`, `kei_send`) is
  frozen at `kei-login-v1` / provider v1.** Games code against it. Additions
  are a spec change to SPEC §5.4 with a version bump games can detect via
  `kei_ping`; removals and behaviour changes are breaking and get a new scheme
  string, never a silent redefinition.
- **The login preimage prefix is frozen.** Verification code at games'
  servers depends on the exact bytes; the `preimage-disjoint` test pins ours,
  and `LOGIN-VERIFICATION.md` is versioned alongside the scheme string.

Store rollout: Chrome Web Store and AMO review at their own pace; the
milestone accepts "listed or in review, linked". Unpacked-load instructions
serve developers meanwhile. The wallet app and site mention the extension only
as optional (root spec §6.2 language is untouched — the SDK flow requires no
extension, ever).

## Phase 6 — canonical everywhere (`canonical-launch`)

- `keicoin-site` PR: wallet passages link `https://wallet.keicoin.org`; a
  sentence stating the extension is optional. (Site deploys ship `dist/` —
  pull master and `bun run deploy` in that repo, per its own routine.)
- `kei-wallet` README: canonical URL at the top; install + extension sections.
- Cross-repo grep proves one canonical URL (`one-canonical-url` acceptance).
- The fresh-device walk (install PWA on a phone, import testnet seed, see
  balances, history, value-with-provenance, airplane-mode honesty) is the
  closing test, recorded with dates in this file.

## Standing rollback posture

| Layer | Rollback | Data at risk |
|---|---|---|
| Worker/deploy | Redeploy previous version via wrangler | None — static assets only |
| Service worker | Deploy fixed worker; `no-cache` guarantees pickup on next reload | None — SW holds no state beyond caches it versions |
| Wallet app | Previous deploy; seeds untouched (`localStorage`, keys pinned by test) | Seeds never touched by deploys |
| Extension | Store rollback / version pin; keystore in `chrome.storage.local` untouched | Same — keystore is device-local |
| Value model | Nothing to roll back to — the legacy model is tombstoned, not dormant | — |

No phase in this plan moves, rewrites, or re-keys a seed. That is the property
that makes every rollback above boring, and it is worth preserving on purpose:
**any future migration that touches seed storage gets its own plan and its own
pinned-key tests before it gets code.**
