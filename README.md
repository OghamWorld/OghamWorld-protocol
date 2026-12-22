# OGHAM

**A gold bindrune on Solana.** A live market board, a memory ritual for the browser, and an open ledger.

[![Live site](https://img.shields.io/badge/live-ogham.world-F9AA00?style=flat-square)](https://ogham.world)
[![Chain](https://img.shields.io/badge/chain-Solana-4F5394?style=flat-square)](https://solana.com)

| | |
|---|---|
| Chain | Solana mainnet |
| Contract address (CA) | `TBA` — not announced yet |
| Site | https://ogham.world |

## Overview

Ogham is a static site with no backend and no wallet connection. Every external fact (contract address, social links, market sources)
lives in one record in `src/js/register.js`, and each record is `stated`, `absent` or `unconfirmed`. Anything not stated renders inert:
no link, no copy action, no handler.

## Features

- **Contract slot** pinned to the top of the page: full address, large type, click to copy with feedback. Inert until a CA is stated.
- **Market board** fed by public DexScreener endpoints: top ten Solana tokens by boost weight, polled every 60 seconds, paused while the tab is hidden,
  exponential backoff on failure, last good data kept on screen.
- **Row #1** reserved for the Ogham token. Without a CA it shows the brand logo and a placeholder. With a CA it fetches DexScreener and pump.fun in parallel,
  pins itself above the trending rows, and removes any duplicate below.
- **Rune echo**, a client-side memory game. No wallet, no payouts, scores start at zero. Turn-based under `prefers-reduced-motion`.
- Scroll-reveal springs, hero parallax, spotlight hover, scroll progress, skeleton-to-data fade. All of it switches off for reduced motion.

## Links

- Site: https://ogham.world
- X: not announced yet
- GitHub: not announced yet
- Whitepaper: [`docs/whitepaper.md`](docs/whitepaper.md)

## Develop

```powershell
npm install
npm run build     # writes dist/
npm test          # runs every gate against src/ and dist/
```

To announce the contract address, set `ca` in `src/js/register.js` to `{ state: 'stated', value: '<mint>' }` and rebuild. Nothing else needs to change.

Deploy the contents of `dist/`.

## License

MIT. See [LICENSE](LICENSE).
