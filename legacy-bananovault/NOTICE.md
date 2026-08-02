# Legacy app — unmaintained, reference only

This directory is the original Angular 5 / Electron BananoVault application
this repository was forked from. It is kept for reference and attribution
history, but it is **not maintained, not built, and not part of the M6
standalone wallet slice** (see `../README.md`).

It does not build against a current Node.js toolchain (Angular 5, `node-sass`,
and several other 2017-era dependencies do not install or compile on modern
Node/npm). Reviving it was judged not worth doing when a small, buildable,
modern TypeScript app can ship the same wallet capability against the actual
merged Kei SDK. See `../THIRD_PARTY_NOTICES.md` for full upstream attribution
and the license-detection caveat that applies to the code in this directory.
