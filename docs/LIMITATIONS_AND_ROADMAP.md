# Limitations and release gates

| Current limitation | Next experiment | Evidence to advance |
| --- | --- | --- |
| The inline catalog covers up to 40 contracts. English title matching misses paraphrases and abbreviations. Natural-language resolution rules are displayed for review. | Collect independently annotated public headlines with confusable sibling contracts and timestamps. | Publish top-one precision, recall and abstention counts on unseen examples with both catalog orderings. |
| The X card carries the contract ID and selected side to the site's wallet ticket. Wallets must support Solana Wallet Standard signing on the site. Jupiter decides order availability from the user's browser. | Test additional installed wallets and accessible regions with consenting users. | Record results for each wallet and verify the displayed address, funding mint and exact contract. |
| Wallet rejection, review, submission and partial fill status have browser fixture coverage. A funded user trade through this release remains unverified. | With separate spending authorization, follow one user order from wallet approval through provider and chain confirmation. | Reconcile its order ID, signature, fees and actual fill quantity. |
| X integration depends on public DOM structure. Authenticated private feeds and non-English content are outside the verified sample. | Observe opt-in sessions on public posts and measure how often manual search is needed. | Document reproducible failures before expanding site permissions. |
| Install requires desktop Chrome Developer mode. The trade handoff directs readers toward a real-money prediction market. | Use the hosted lab for judging and validate permitted distribution channels. Evaluate a genuinely simulation-only product separately if users want one. | Confirm channel eligibility before registration, fees or store submission. [Chrome Web Store policy](https://developer.chrome.com/docs/webstore/program-policies/regulated-goods-and-services) |
| The keyless provider quota and isolate-local cache can limit access. | Record aggregate latency and error rates in an opt-in pilot. | Justify any shared cache, higher quota or paid hosting with measured demand. |

The practice balance resets on reload. A previously loaded page can run the practice flow while offline. A new browser needs network access to load the hosted site, or a locally prepared copy. No users, revenue, partnerships or production service levels are claimed.

