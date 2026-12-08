export const ticketMarkup = `<p class="ticket-loading" role="status">Loading order…</p><section hidden><p class="ticket-brand"><svg class="radar-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 42 42"><use href="/assets/mark.svg#rings"/><use class="radar-sector" href="/assets/mark.svg#sector"/><use href="/assets/mark.svg#points"/></svg> Predict Anywhere <small>Jupiter · Mainnet</small></p><h1 id="market">Live order</h1><p id="timing"></p><details id="terms" hidden><summary>Resolution rules</summary><p id="rules"></p></details>
<div class="probability"><strong id="probability">—</strong><span>YES buy price</span></div>
<figure class="history"><canvas id="history" width="800" height="180" aria-label="YES price history" role="img" hidden></canvas><figcaption id="history-note">Loading YES price history…</figcaption></figure>
<form id="ticket"><fieldset id="fields" disabled><legend class="sr-only">Buy contracts</legend>
<div class="side-group" role="radiogroup" aria-label="Order side">
<label class="choice yes"><input type="radio" name="side" value="YES" required><span>YES <small id="yes-price"></small></span></label>
<label class="choice no"><input type="radio" name="side" value="NO" required><span>NO <small id="no-price"></small></span></label></div>
<div class="funding"><label>Funding asset<select id="asset"><option>USDC</option><option>JupUSD</option></select></label>
<label>Deposit amount<input id="amount" inputmode="decimal" maxlength="21" placeholder="5.00" required autocomplete="off"></label></div>
<div class="payout"><span>Estimated payout if correct</span><strong id="payout">—</strong></div>
<small>Minimum $5. Estimate before fees and price changes.</small>
<button type="button" id="preview">Preview Jupiter quote</button>
<small id="preview-result" role="status" hidden></small>
<label>Solana wallet<select id="wallet"></select></label>
<div id="account"></div><small id="balance"></small>
<div class="order-actions"><button type="submit" id="prepare">Review order</button><p role="status" id="status">Loading market…</p></div></fieldset></form>
<div id="review" hidden><h2 tabindex="-1">Review your order</h2><p id="summary"></p><button id="approve">Sign in wallet and submit</button> <button id="edit">Edit order</button></div>
<div id="receipt" hidden><a id="explorer" target="_blank" rel="noopener noreferrer">View transaction</a> <button id="refresh">Check order status</button> <button id="another" hidden>Start another order</button><div class="fill-panel" id="receipt-fill"></div></div>
<div class="wallet-stats"><button type="button" id="profile" hidden>View Jupiter profile stats</button><small id="stats"></small></div>
<a class="back" href="/demo/#live-markets">Browse live markets</a></section>`;
