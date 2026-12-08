# Reproduce the judge demo

**Allow 90 seconds.** Open [Predict Anywhere](https://predict-anywhere.don-rail-a217ad.workers.dev/#intro) in desktop Chrome, click **Get started**, then **Explore live markets**. The live preview needs internet access and works with an empty browser profile. To demonstrate the extension first, load the unpacked ZIP before starting the timer. [Install the extension](EXTENSION.md)

| Time | Action | What the judge should see |
| --- | --- | --- |
| 0–20 s | With the extension installed, select a Solana headline on a public news page, right-click, choose **Find prediction markets**, review the topic and search `Solana`. Alternatively start directly in the web lab. | The panel or web page returns open contracts, each with a question, expiry and independent YES/NO asks. Choose a contract with two current offers. |
| 20–45 s | Click **YES**, expand **Resolution rules**, enter **5**, select **USDC**, click **Preview Jupiter quote**. | The ticket names the exact event and outcome. Jupiter returns the number of contracts, maximum price, estimated trading fees, conditional payout and observation time. No wallet prompt. |
| 45–60 s | Switch to **NO**. Click **Preview Jupiter quote** again. Close the ticket with its close control. | The old quote disappears on the side change. The new quote names NO. Closing returns you to the source contract. A changed price between requests is normal. |
| 60–80 s | In **Simulation**, use the default Solana sample, YES and 10 practice USDC. Choose **Review demo YES → Connect demo wallet → Approve simulation**. | The receipt explicitly says **Simulation confirmed** and the practice balance changes from 100 to 90 USDC. A reload resets the sample. |
| 80–90 s | In **Live markets**, expand **Public Jupiter example · Verify Solana settlement**, click **Verify fill on Solana** and show the public transaction. | Explain that this is a third-party finalized Jupiter partial fill. The product’s own funded mainnet fill remains unverified. |

## If a dependency fails

- No X session or matching public post is needed for the manual search. For the one-click X lookup, `tests/extension-browser.test.mjs` loads an unpacked extension against controlled public-post markup and verifies the inline action.
- If a contract expires, search again and choose another open contract. If Jupiter is unavailable, show its actual error and switch to the already loaded Simulation tab. Keep the practice label visible.
- For a recording, keep an independent tab open on the lab and preflight the exact market that day. Check legibility of the contract, units, fees and demo label in the exported clip. Do not display wallet secrets or approve a real purchase during this checklist.

## Reproduce the evidence

From the product directory run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm test:e2e`. Point `CHECK_ORIGIN` to the published Worker to repeat against the release. Set `CHROME_BIN` and `PREDICT_CHROME_FOR_TESTING` for all browser tests, then run `pnpm test`. Use `node scripts/verify-mainnet.mjs` to independently reconcile the public order’s fill with finalized Solana RPC. [Testing guide](TESTING.md)
