# Market integration verification

Verified from the development machine on 4 December 2026 using public HTTP requests. All probes read published information. No wallet participated in testing.

## Provider decision

| Provider | Local probe | Relevance to this build |
| --- | --- | --- |
| Jupiter Predict | Keyless trending events, topic search with nested markets and trading status all returned HTTP 200. One returned event's official web page rendered the matching title. | Selected for live discovery and the event handoff. Jupiter exposes buy offers, rules and a Solana trading interface. [Prediction API](https://developers.jup.ag/docs/prediction) |
| DFlow | The production prediction metadata host returned HTTP 403 to a keyless request. The documented developer host timed out during DNS resolution on this machine in repeated attempts. | DFlow supports tokenized Kalshi markets on Solana. The documented development hosts are rate limited. A production integration requires a key requested from DFlow. [API access](https://pond.dflow.net/get-started/api-key) · [Tokenization](https://dflow.net/blog/prediction-markets-api) |
| Kalshi | Keyless `GET https://external-api.kalshi.com/trade-api/v2/markets?status=open&limit=1` returned HTTP 200 with a listed market. | A possible separate source of public market metadata. The exchange's REST market-data endpoint does not supply an unsigned Solana buy transaction. [Public market data](https://docs.kalshi.com/getting_started/quick_start_market_data) |

## Verified read path

1. The Worker sends a GET request to Jupiter. It uses `/events` for trending markets or `/events/search` for a topic. It requests the Polymarket provider and sets `includeMarkets=true` on both routes. During testing the search response without that parameter contained empty market arrays. The implementation enforces its own result limit because search returned ten events even when asked for fewer. [Get events](https://developers.jup.ag/docs/api-reference/prediction/get-events) · [Search events](https://developers.jup.ag/docs/api-reference/prediction/search-events)
2. The adapter verifies each event and contract, including the open status, time window, two binary sides, both buy offers and resolution text. It preserves the market ID, event ID and original contract label. The combined title disambiguates sibling contracts. It returns up to 40 contracts, interleaving events. Keyword checks remove substring-only suggestions from upstream search. The extension separately ranks candidate markets against the post.
3. YES and NO show each side's buy offer in cents. The adapter converts micro-USD to cents independently for each side. The two offers can sum to more than 100 cents due to the spread. `volume` reports the event's total USD trading volume and can be null. `closeTime` is the contract's trading deadline. Resolution may occur later. `updatedAt` records when the Worker read the snapshot. Jupiter can change an offer before a user places an order. [Event and pricing fields](https://developers.jup.ag/docs/api-reference/prediction/get-events)
4. The title and side buttons open the first-party ticket for the specific contract. The separate Jupiter link opens the parent event. On December 5 a live Solana search returned 17 open contracts. The ordering, number of contracts and offers can change during judging.

## Order flow verified on December 5

The browser reads the contract and event directly. A POST to the Jupiter orders endpoint with market, side, funding mint and a six-decimal deposit amount, omitting the owner, returned price-only terms. The preview checks the market and side and requires null transaction, transaction metadata and order address. It displays the provider’s exact fractional contract estimate, trading fee and payout. Tested anonymously with USDC and JupUSD. Funding assets and network availability are subject to Jupiter’s rules. [Create Order API schema](https://developers.jup.ag/docs/api-reference/prediction/create-order.md)

Connecting a Wallet Standard account enables a separate order request. For supported keeper-filled markets the ticket checks the returned terms, blockhash, required signer and writable order account in the prediction-program instruction. It shows the maximum price and estimated fee before requesting the wallet signature. It compares the signed message to the reviewed bytes, verifies the account signature, passes the builder’s context to Jupiter’s execute endpoint and checks provider status using the order address. The builder, instruction semantics, wallet UI and venue remain trust boundaries. This release covers buy orders. USDT funding, account login with a Jupiter profile, cancel, sell and redemption are outside the ticket. Funded execution through the app was tested with isolated browser fixtures. A user-originated mainnet fill is still unverified. [Open positions](https://developers.jup.ag/docs/prediction/open-positions)

### Independent mainnet verification

Run `node scripts/verify-mainnet.mjs` to verify a recorded public Jupiter buy fill. The script reads order history and calls `getTransaction` at finalized commitment. It checks the fill signature, successful transaction status, matching order account, slot 477505083, the fill program log and the six-decimal JupUSD mint in this transaction. It observed a partial fill and an 11,869-lamport network fee. The fill used program `3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp` and mint `JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD`. These values are historical assertions in a read-only verifier, never inputs to an order builder. [Public order history](https://api.jup.ag/prediction/v1/orders/status/DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw) · [Solana RPC](https://solana.com/developers/docs/rpc/http/gettransaction)

The browser loads the bundled Solana SDK for wallet transaction review. Simulation uses integer practice funds, zero trading fees and an expiring local quote.

### Worker behaviour

The Worker uses a fixed Jupiter host. A search sends the topic in a URL query parameter. Avoid personal information in topics. The application adds no analytics, persistent request log or database. Hosting infrastructure and Jupiter can receive and log the topic. The optional Worker secret `JUPITER_API_KEY` stays server-side. The anonymous API has a documented 0.5 requests/second limit. A 15-second memory cache reuses completed results for the same topic. Concurrent cache misses use separate upstream requests so either client can disconnect independently. Each isolate permits 24 upstream requests per rolling minute. Provider quotas also apply across isolates. [Rate limits](https://developers.jup.ag/docs/portal/rate-limits)

An upstream refusal, rate limit, network timeout or invalid payload returns an explicit API error. The Worker discards expired cached offers and never substitutes demo prices into the live response. Every browser response requests no storage. Cached snapshots can be up to 15 seconds old. A user can retry after the provider or local limit resets.

Run `node --test tests/provider.test.mjs` from the application directory. The offline tests exercise independent prices, volume units, eligibility filters, UTC timestamps, malformed input, retries, rate limits, search behavior, cache expiry, concurrency and static routing. For a live smoke check, start the companion and open `/api/markets?q=solana`.
