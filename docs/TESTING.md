# Release verification

Run these commands from the product directory with Node 22.18+, pnpm and rustup (native or WSL). Set `CHROME_BIN` to desktop Chrome and `PREDICT_CHROME_FOR_TESTING` to Chrome for Testing. Inspect the test summary for skipped browser cases.

```sh
cargo test --locked
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm verify:fill:live
node scripts/measure-matches.mjs
node scripts/verify-mainnet.mjs
node scripts/release-audit.mjs
pnpm exec wrangler deploy --dry-run
pnpm audit
```

| Surface | Evidence and limits |
| --- | --- |
| Website | Browser smoke visits the home page and lab at 320, 390, 768 and 1440 px, opens installation instructions, downloads the ZIP and completes practice approval. On desktop and mobile layouts it opens a live ticket and requests actual price-only terms. `CHECK_ORIGIN` selects the deployed release instead of a local server. |
| Extension | A real unpacked MV3 worker tests public-post fixtures, route exclusions, side-panel search, YES and NO popups, late chart data and returning to the source card. The X page is a controlled fixture. |
| Wallet | `tests/trade-browser.test.mjs` exercises verified quotes and rejects an incorrect side, a wrong writable order address, user rejection and changed message bytes. It checks signed submission, receipt restoration and partial-fill handling with isolated fixtures. |
| Matching | The 40-case synthetic regression set and the captured-catalog replay are separate. Both contain authored and previously inspected examples. Preserve the false negatives when reporting results. |
| Mainnet | `verify-mainnet.mjs` checks a third-party historical transaction against Jupiter order history and finalized RPC, including slot, order account, logs, token mint and network fee. An app-originated funded order remains unverified. |
| Package | The release audit compares every packaged entry to its local extension source and scans project text for common credential patterns. Compare the deployed ZIP SHA-256 separately. A clean package scan does not establish safety of third-party dependencies. |
