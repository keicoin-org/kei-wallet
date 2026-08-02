# Third-party provenance and licence audit

Kei Wallet preserves the full GitHub fork relationship and commit history of:

1. [BananoCoin/bananovault](https://github.com/BananoCoin/bananovault), the immediate upstream.
2. [cronoh/nanovault](https://github.com/cronoh/nanovault), BananoVault's parent and original wallet lineage.

BananoVault's README explicitly acknowledges NanoVault, and GitHub's repository metadata identifies BananoVault as a fork of NanoVault. Both projects identify Andrew Steele as author in their committed package metadata; BananoVault's README also asks users to donate to the original author.

## Licence evidence checked on 2026-08-01

- `BananoCoin/bananovault` `package.json` declares `"license": "MIT"` and `"author": "Andrew Steele"`.
- `cronoh/nanovault` `package.json` declares `"license": "MIT"` and `"author": "Andrew Steele"`.
- NanoVault's initial reachable commit (`03be0eac1f80563b1ea274befd3e05ec20b13bbb`, 2018-01-18) already declares `"license": "MIT"`; the declaration remains in the descendant BananoVault package metadata.
- Neither repository currently contains a project `LICENSE`, `LICENCE`, `COPYING`, or `NOTICE` file. A full-history filename audit found no such project licence file.
- GitHub's `GET /repos/{owner}/{repo}/license` endpoint returns HTTP 404 for both repositories, so GitHub does not detect a standalone licence document.
- Searches of repository issues and commits found no contradictory licensing statement.

The fork decision relies on the affirmative MIT declaration in each repository's authoritative package metadata. The absence of a standalone upstream licence text is preserved here as an explicit caveat rather than silently repaired or attributed to a copyright holder without evidence.

The root [LICENSE](./LICENSE) covers new Kei Wallet contributions and is not presented as a reconstructed upstream notice. The upstream source remains available under `legacy-bananovault/` and through git history with its original package metadata and acknowledgements intact.

This audit records engineering provenance; it is not legal advice.
