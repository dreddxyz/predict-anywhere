# Judge questions

| Question | Answer |
| --- | --- |
| Who has this problem? | A prediction-market user reading a price or policy story who needs the correct event, expiry and outcome. The side panel removes the manual switch to an exchange to start discovery. We have no measured time savings or retention data. |
| What did the team build? | A Manifest V3 extension, on-device matching, catalog adapter, market lab, ticket, wallet review, signature verification and submission-status UI. Jupiter supplies executable orders and venue liquidity. |
| Can I test with an empty wallet? | Open a contract, enter 5 USDC and choose Preview Jupiter quote. The provider returns price-only terms. Simulation also lets you approve, reject or expire an order with practice funds. |
| How accurate is matching? | On 12 authored examples against 18 captured contracts, six of seven labeled matches were found, five unrelated headlines received no suggestion and one relevant sports headline was missed. The examples informed tuning. Independent field accuracy is unknown. |
| Can you show a Solana trade from this application? | The ticket implements review, signature, submission and tracking. Its signed path was exercised in Chrome with a test wallet and isolated responses. An independent public Jupiter partial fill was verified via finalized RPC. We have no app-originated mainnet receipt. |
| How do I read the money fields? | YES and NO have independent asks. The initial payout assumes the displayed ask and excludes fees. Preview returns current venue terms and fees. A $1-per-winning-contract payout is gross settlement conditional on the outcome. It is not profit. The wallet shows network fees at signing. |
| What can a wallet approve? | A separate user-initiated buy of a supported binary contract using USDC or JupUSD. The ticket checks authoritative IDs, the required owner, blockhash and writable order account. The wallet and Jupiter remain trusted for instruction semantics. |
| Can I install it from the store? | The submitted distribution is a desktop unpacked build. Chrome Web Store policy restricts real-money prediction-market products. The web lab works without installation. [Store policy](https://developer.chrome.com/docs/webstore/program-policies/regulated-goods-and-services) |
| What would establish a venture case? | Consented pilots showing time to the correct contract versus manual search, wrong-contract rate, users returning to the product, and completed eligible orders. No adoption, revenue or partner endorsement is claimed. |
