# Kei Wallet

Kei Wallet is the standalone, non-custodial exit door for assets earned in Kei games. It signs locally in the browser: private keys and seeds are never sent to a node or backend.

This repository is a GitHub fork of [BananoVault](https://github.com/BananoCoin/bananovault), which is itself a fork of [NanoVault](https://github.com/cronoh/nanovault). The current wallet surface is a small TypeScript application using the merged `kei-transaction` SDK; the original Angular application remains in `legacy-bananovault/` for provenance and reference. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Current capability

- Connects to the public Kei testnet by default. Testnet Kei has no value and the chain may reset.
- Supports an explicit offline mock network and a user-supplied testnet node URL.
- Shows the account address, Kei balance, token balances, item inventory, and claim bundles held by the wallet.
- Imports claim bundles and provides claim-all.
- Imports and persists a seed locally through the SDK seed store. No custodian or recovery service exists.
- Implements `on-request`, `never`, and testing-only `always` seed reveal policies, plus global streamer mode.
- Blocks an outbound `fetch` before transport if its URL, headers, or body contain a seed known to the wallet.

Market offers, active swaps, and trade history are shown as not-yet-available. M5's swap blocks and `@keicoin/market@0.1.0` are merged and published, so the panel is no longer blocked — it is simply not wired up. Wiring it means moving to `kei-transaction` ^0.3.0, adding `@keicoin/market`, and reading offers through `createMarket`. Until then the panel says so rather than rendering an empty list, because "no offers exist" and "this wallet never asked" look identical to a player.

## Security model

The app uses `kei-transaction`; it does not implement key derivation or signing itself. A seed is generated or imported client-side and kept in browser storage. Browser storage is not durable, so back up any wallet that holds value.

Seed reveal follows SPEC §6.6:

- `on-request` requires a plain-language risk confirmation, renders the seed only after that request, keeps it blurred, and makes it legible only while pressed.
- `never` does not read or render the seed.
- `always` is conspicuously marked for local testing only.
- Streamer mode overrides every policy and immediately removes any seed-bearing DOM node.
- There is no copy button, telemetry, analytics, or crash reporter.
- Arbitrary error text is never echoed into the UI.

The transport guard is defense in depth. The underlying SDK still bears the primary responsibility to submit public signed blocks rather than secrets.

## Development

Requirements: Node.js 22.12 or newer and the published `kei-transaction` 0.2 packages.

```sh
npm install
npm run typecheck
npm test
npm run build
```

Run `npm run dev` for the local Vite server. Unit tests use fakes and jsdom; they do not contact a network.

## Status and limits

This is an M6 development slice, not a mainnet wallet. Mainnet is not open. Testnet balances can disappear, the network can be unavailable, and claim discovery is not global: a game must hand the wallet the proof for an entitlement before it can be listed or claimed.

New Kei Wallet work is MIT-licensed under [LICENSE](./LICENSE). Upstream licensing evidence and attribution are recorded separately because the upstream repositories omit standalone license texts.
