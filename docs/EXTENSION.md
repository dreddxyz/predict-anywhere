# Chrome extension

Unzip the extension download into a permanent folder. Open `chrome://extensions` in Chrome 116 or later, enable **Developer mode**, choose **Load unpacked**, and select the folder that contains `manifest.json`. Developers can select the repository's `extension` folder directly. Pin **Predict Anywhere** in the Chrome toolbar.

## Connect a wallet

Choose **Connect wallet** beside the panel logo or in the site header. The panel opens a compact window on your selected companion. Choose an installed Solana wallet and approve the connection there. The site remembers the provider name and public address locally. Returning order tickets check the account with the wallet before using it. The panel shows the last connected public address for that companion during the Chrome session. Click the address to disconnect from Predict Anywhere.

## Connect a companion

The installed extension uses [the Predict Anywhere Cloudflare companion](https://predict-anywhere.don-rail-a217ad.workers.dev) by default. For local development, start `node scripts/serve.mjs`, open the extension from the toolbar, expand **Companion settings**, choose **Local development server** and select **Save address**. The local companion listens at `http://127.0.0.1:4173`.

## Try a search

1. Open a public news article and select a headline.
2. Choose **Find prediction markets** from the selection's context menu. The side panel shows an editable topic. A short query such as `Solana` works well.
3. Select **Find markets**. Each open market includes the provider, outcome buy prices in cents, close time, and retrieval time. Expand **Resolution details** to inspect the available terms.
4. Click the question or either price to open its compact order window with the current market, price history and estimated payout. Choose a side, enter the amount and connect your Solana wallet to review a current quote.
5. **View event on Jupiter Predict** opens the official event for comparison. Provider eligibility applies.

The toolbar opens the same search form on any tab. A search may return zero open markets or a temporary provider error.

## Inline matching on X

Reload X after installing or updating the extension. Click **Find prediction markets** under a public post. The extension reads the first recognized topics in the post (for example **airdrop**, **Claude** or **AI**), including cashtags and hashtags. It tries up to four topic searches in order, stops on related open markets, and ranks those contracts against the post text on-device. **More markets** cycles through that topic’s results. When no related contract is available, the card says so and **Open sidebar** lets you search manually.

Scrolling the feed sends no search requests. The extension excludes private routes, removes links and mentions from search terms, and checks that the post is still visible under the same identity before displaying a lookup result. Topic search depends on X's markup, the provider's current results, and English-language keywords. The displayed prices are independent YES and NO offers. The order ticket requests quotes directly from Jupiter. Click Preview Jupiter quote to see estimated fees and contracts without connecting. The selected wallet handles approval. The companion keeps a submitted order address and any returned signature in this browser, scoped to the wallet and market, for status recovery after the popup closes.

## Verification

Run the unit checks with `node --test tests/extension.test.mjs`. To exercise a real unpacked extension, set `PREDICT_CHROME_FOR_TESTING` to an official Chrome for Testing executable, install the project's development dependencies, and run `node --test tests/extension-browser.test.mjs`. The browser test starts a clean temporary profile, serves a controlled public-X fixture, and verifies card extraction, duplicate handling, route changes, panel search and provider errors. It uses no wallet or X account.

The extension was also loaded in Chrome for Testing 158 and exercised against an unmocked local companion. Searching for `Solana` produced 17 open Jupiter markets during the December 4 check. The count varies with provider activity.

[Chrome side panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) · [Chrome extension host permissions](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) · [Chrome for Testing](https://developer.chrome.com/docs/automation-and-testing/chrome-for-testing)

