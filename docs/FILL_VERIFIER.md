# Verify a Jupiter fill on Solana

The receipt's order account is the lookup key. The creation, submission, fill and close can each have a different signature. Rust selects the newest `order_filled` event by timestamp (later history entry breaks ties). It compares the order account, the event's signature and the finalized transaction ID (the first signature). Jupiter supplies the fill status. The RPC supplies transaction success, slot, and the total transaction network fee in lamports.

## Supported instruction evidence

The mainnet program is `3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp`. Its program-owned Anchor IDL account is `3rFCKtvgmZeyy27Gj3azhbndZwXyuKqBYh1ogerUUmw8`. The IDL defines order as account 5 (zero-based) for `fill_buy_order` and `fill_sell_order`. It also defines the first field of the emitted `OrderFilled` event as the order public key, immediately after discriminator `787c6d42f974ae1e`. Read the IDL as finalized account data, remove its 44-byte header and inflate the declared payload. [Mainnet IDL account](https://explorer.solana.com/address/3rFCKtvgmZeyy27Gj3azhbndZwXyuKqBYh1ogerUUmw8)

The published IDL predates `fill_buy_order2`. For this variant we support the layout attested by the recorded finalized invocation. Its eight discriminator bytes are `850b5e1c096fe5d1` (Anchor hash of `global:fill_buy_order2`). In instruction 2, the fifth instruction account (index 4) and the IDL-defined order field of the program's own `OrderFilled` event both resolve to `DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw`. The verifier requires **both** bindings for every transaction, including live receipts. It rejects a role mismatch even if the order is elsewhere in the message. An unknown layout, absent event, nested Jupiter call, or ambiguous attribution cannot verify. [Recorded source data](../public/evidence/jupiter-fill.json) · [Finalized transaction](https://explorer.solana.com/tx/J3aSPA2aojQpXJy4nagLizEP7qSKxtMihWrNMgw9yd3mAZv38WSR8ow12Niqhaf6fPws53FcPhTY8RHhfTYMXJm)

The verifier resolves compiled indices against static keys followed by writable and readonly lookup keys. It accepts a single top-level prediction instruction and requires the order event to originate from that program's own invocation frame. It accepts legacy and version-0 messages. Sell v2, CPI fills, multiple program invocations and future variants remain unsupported until their layouts and attribution are established.

## Trust boundary

The browser reads Jupiter history directly. The same-origin Worker reads a single transaction from `https://api.mainnet-beta.solana.com` using a finalized `getTransaction` request with JSON encoding and `maxSupportedTransactionVersion: 0` to the configured Solana mainnet RPC. This checks consistency between those two sources. RPC finality and transaction metadata are trusted provider statements. The verifier does not operate a validator, check consensus proofs, submit transactions, or establish that a specific wallet owns the example. Recorded evidence retains its capture timestamp. No connection to a wallet is needed.


## Browser and build evidence · 2026-12-08

A clean Windows checkout with Node 24, pnpm 11 and Rust 1.100.1 in Ubuntu WSL passed frozen installation, release build, syntax check, lint, typecheck, all 10 native tests and all 35 Node/browser tests (zero skipped). The live end-to-end run checked market search, YES and NO price-only quotes, practice orders and four viewport widths. Chrome for Testing exercised the unpacked extension. The release WASM was 134,928 bytes (SHA-256 `0c4534bff08659165c7b7f4de842998bc471abd12e355096b68e83ab9eb02551`); Chrome requested it only after the click. CSP permits same-origin scripts and WASM compilation. String JavaScript evaluation remains blocked.

The original fixed-order CLI returned partial fill, slot 477505083 and 11869 lamports. The browser then independently fetched Jupiter history and the finalized transaction through the Node-hosted Worker route. It verified history event 2, **46.47 contracts, partially filled** (Jupiter), **slot 477505083 and 11869 lamports for the entire transaction** (RPC). The Explorer link used the fill signature in the recorded source above. Ordinary receipts were exercised with a separate synthetic order address. No funded order was placed.

The public RPC returned HTTP 403 to a direct browser request and also to the local Wrangler runtime. In Wrangler, the shipped CSP and real WASM loaded, the live failure remained visible and clicking **Replay recorded example** verified the dated fixture. Public RPC access depends on the requesting host. An operator can set the optional server-side `SOLANA_READ_RPC_URL` to an authorized HTTPS archival RPC. An ordinary receipt always uses its own stored order for live verification; choosing replay opens the explicitly labeled public example. Replay never starts automatically.

## Thirty-second walkthrough

1. Run `pnpm dev` after the build and open `/demo/#live-markets`.
2. Expand **Public Jupiter example · Verify Solana settlement**, then click **Verify fill on Solana**.
3. Read the Jupiter fill status and the finalized Solana slot and fee. Open **View fill transaction in Solana Explorer** to inspect this exact fill.
4. If the provider is unavailable, choose **Retry** for live data or **Replay recorded example** for the capture dated December 8, 2026.

For repeatable checks run `cargo test --locked` and the commands in [Release verification](TESTING.md). Use `pnpm verify:fill:live` for the real browser flow, or set `CHECK_ORIGIN` to test an existing server. After building, `node scripts/verify-mainnet.mjs [order-address]` uses the same WASM for a separate CLI check.
