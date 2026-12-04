import {paintPriceHistory} from "./price-history.js";
import { SAMPLE_POSTS, START_BALANCE, matchSample, makeQuote, decimal, decideQuote } from "./demo-core.mjs";

const root = document.querySelector("#demo");
const get = selector => root.querySelector(selector);
const ticket = get(".pa-ticket");
const picker = get("#pa-post-picker");
SAMPLE_POSTS.forEach((post, index) => picker.add(new Option(post.topic, String(index))));
const state = {
  market: matchSample(SAMPLE_POSTS[0].text), analyzed: true, outcome: /** @type {import("./demo-core.mjs").Outcome} */ ("YES"), amount: "10",
  balance: START_BALANCE, connected: false, quote: null, stage: "edit", timer: 0,
};

function announce(message) { get(".pa-announce").textContent = message; }
function clearQuote() {
  clearTimeout(state.timer);
  state.quote = null;
  state.stage = "edit";
}
function showPost() {
  const post = SAMPLE_POSTS[picker.selectedIndex];
  get(".pa-avatar").textContent = post.initials;
  get(".pa-author").textContent = post.author;
  get(".pa-handle").textContent = post.handle;
  get(".pa-post-text").textContent = post.text;
  const action = get(".pa-analyze");
  action.replaceChildren();
  if (!state.analyzed) {
    action.append(makeButton("Find matching market", "analyze", "pa-primary"));
  } else {
    const text = document.createElement("p");
    text.className = "pa-match-note";
    text.textContent = state.market?.reason ?? "A community update has no defined outcome or deadline in this sample catalog.";
    const label = document.createElement("strong");
    label.textContent = state.market ? "Why it matches" : "Why there is no match";
    action.append(label, text);
  }
}
function makeButton(label, action, style) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.className = style;
  button.textContent = label;
  return button;
}
function updateDemoEstimate() {
  const output = get(".demo-payout");
  if (!output || !state.market) return;
  let value = "—";
  try {
    const {shares} = makeQuote(state.market,state.outcome,state.amount,state.balance,Date.now());
    const cents = (shares + 5000n) / 10000n;
    value = "$" + (cents / 100n) + "." + (cents % 100n).toString().padStart(2,"0");
  } catch { /* Wait for a valid practice amount. */ }
  output.textContent = value;
  get('[data-action="quote"]').textContent = "Review demo " + state.outcome;
}
function renderTicket(focus = false) {
  const market = state.market;
  if (state.stage !== "edit" && ticket.querySelector(".pa-outcomes")) {
    const height = get(".pa-order").getBoundingClientRect().height;
    if (height) ticket.style.setProperty("--practice-order-height",height + "px");
  }
  if (!market) {
    ticket.innerHTML = '<div class="pa-empty"><div class="pa-scan-icon" aria-hidden="true"></div><h3></h3><p></p></div>';
    get(".pa-empty h3").textContent = state.analyzed ? "No matching market" : "Ready to scan";
    get(".pa-empty p").textContent = state.analyzed ? "Choose another sample to explore a market." : "Analyze the post to check its outcome and time frame.";
    return;
  }
  ticket.innerHTML = '<div class="pa-ticket-meta"><span class="pa-caption">Predict Anywhere</span><span class="pa-close"></span></div><h3 class="pa-question"></h3><div class="pa-order"></div>';
  get(".pa-close").textContent = market.ends;
  get(".pa-question").textContent = market.title;
  const order = get(".pa-order");
  if (state.stage === "edit") {
    order.innerHTML = `<div class="probability"><strong></strong><span>YES implied probability</span></div>
      <figure class="history"><canvas width="800" height="180" role="img" aria-label="Illustrative YES price history"></canvas><figcaption>Illustrative price history · Simulation</figcaption></figure>
      <fieldset class="pa-outcomes"><legend class="pa-announce">Outcome</legend>
      <button type="button" data-side="YES"><span>YES</span><b></b></button>
      <button type="button" data-side="NO"><span>NO</span><b></b></button></fieldset>
      <label class="pa-amount-label" for="pa-amount"><span>Amount</span><small class="pa-balance"></small></label>
      <div class="pa-amount"><input id="pa-amount" type="text" inputmode="decimal" autocomplete="off" maxlength="16" aria-describedby="pa-amount-error"><span>USDC</span></div>
      <p id="pa-amount-error" class="pa-error" role="alert"></p>
      <div class="pa-payout"><span>Potential payout if correct</span><strong class="demo-payout"></strong></div>
      <button type="button" data-action="quote" class="pa-primary">Review demo quote</button>
      <details class="pa-details"><summary>Market details</summary><p class="pa-rules"></p><p class="pa-probability"></p></details>`;
    for (const [side, cents] of [["YES", market.yesCents], ["NO", market.noCents]]) {
      const button = get('[data-side="' + side + '"]');
      button.setAttribute("aria-pressed", String(state.outcome === side));
      button.querySelector("b").textContent = cents + "¢";
    }
    get(".pa-order .probability strong").textContent = market.yesCents + "%";
    paintPriceHistory(get(".pa-order canvas"),market.history.map((p,t) => ({t,p:p/100})));
    get("#pa-amount").value = state.amount;
    updateDemoEstimate();
    get(".pa-balance").textContent = "Practice balance " + decimal(state.balance) + " USDC";
    get(".pa-rules").textContent = market.rules;
    get(".pa-probability").textContent = "The sample YES price implies a " + market.yesCents + "% probability. Liquidity is unmodeled.";
    if (focus) get('[data-side="' + state.outcome + '"]').focus({ preventScroll: true });
    return;
  }
  const quote = state.quote;
  if (state.stage === "review") {
    order.innerHTML = '<div class="pa-review"><h4 tabindex="-1">Review simulated order</h4><dl></dl><p class="pa-expiry"></p></div><div class="pa-actions"></div>';
    const rows = [
      ["Position", quote.outcome + " at " + quote.cents + "¢"], ["Shares", decimal(quote.shares)],
      ["Payout if correct", decimal(quote.shares) + " USDC"], ["Cost / max. loss", decimal(quote.cost) + " USDC"],
      ["Demo fee / slippage", "0 USDC / 0%"],
    ];
    const list = get(".pa-review dl");
    for (const [name, value] of rows) {
      const term = document.createElement("dt"), detail = document.createElement("dd");
      term.textContent = name; detail.textContent = value; list.append(term, detail);
    }
    const actions = get(".pa-actions");
    get(".pa-expiry").textContent = "Quote expires at " + new Date(quote.expiresAt).toLocaleTimeString() + " (local time).";
    if (state.connected) actions.append(makeButton("Approve simulation", "approve", "pa-primary"), makeButton("Reject", "reject", "pa-secondary"));
    else actions.append(makeButton("Connect demo wallet", "connect", "pa-primary"));
    actions.append(makeButton("Edit order", "edit", "pa-quiet"));
    if (focus) get(".pa-review h4").focus({ preventScroll: true });
    return;
  }
  const messages = {
    expired: ["Quote expired", "Refresh the sample quote to review and approve it."],
    rejected: ["Simulation rejected", "Your practice balance is " + decimal(state.balance) + " USDC."],
    confirmed: ["Simulation confirmed", decimal(quote.shares) + " practice " + quote.outcome + " shares. Remaining balance: " + decimal(state.balance) + " USDC."],
  };
  const [title, body] = messages[state.stage];
  order.innerHTML = '<div class="pa-receipt"><h4 tabindex="-1"></h4><p></p></div>';
  get(".pa-receipt h4").textContent = title;
  get(".pa-receipt p").textContent = body;
  order.append(makeButton(state.stage === "expired" ? "Refresh demo quote" : "Back to market", state.stage === "expired" ? "quote" : "edit", "pa-secondary"));
  if (focus) get(".pa-receipt h4").focus({ preventScroll: true });
}

function requestQuote() {
  try {
    const quote = makeQuote(state.market, state.outcome, state.amount, state.balance, Date.now());
    clearTimeout(state.timer);
    state.quote = quote; state.stage = "review";
    state.timer = setTimeout(() => {
      if (state.quote !== quote || state.stage !== "review") return;
      state.stage = "expired"; renderTicket(); announce("Demo quote expired.");
    }, Math.max(0, quote.expiresAt - Date.now()));
    renderTicket(true);
  } catch (error) {
    state.stage = "edit"; renderTicket();
    get("#pa-amount-error").textContent = error.message;
    get("#pa-amount").setAttribute("aria-invalid", "true");
    get("#pa-amount").focus();
  }
}

root.addEventListener("click", event => {
  const button = event.target instanceof Element && event.target.closest("button");
  if (!button) return;
  if (button.closest(".pa-outcomes") && (button.dataset.side === "YES" || button.dataset.side === "NO")) {
    state.outcome = button.dataset.side;
    for (const side of root.querySelectorAll(".pa-outcomes [data-side]")) side.setAttribute("aria-pressed", String(side === button));
    updateDemoEstimate();
    return;
  }
  switch (button.dataset.action) {
    case "analyze":
      state.analyzed = true; state.market = matchSample(SAMPLE_POSTS[picker.selectedIndex].text);
      showPost(); renderTicket(Boolean(state.market)); announce(state.market ? "Found a matching sample market." : "No matching market.");
      if (!state.market) picker.focus({ preventScroll: true });
      break;
    case "edit": clearQuote(); renderTicket(true); break;
    case "quote": requestQuote(); break;
    case "connect":
      if (Date.now() >= state.quote.expiresAt) { state.stage = "expired"; renderTicket(true); break; }
      state.connected = true; renderTicket(true); announce("Practice wallet connected."); break;
    case "approve":
    case "reject": {
      if (!state.connected || state.stage !== "review") return;
      const result = decideQuote(state.quote, state.balance, button.dataset.action === "approve", Date.now());
      clearTimeout(state.timer); state.stage = result.status; state.balance = result.balance;
      renderTicket(true); announce("Simulation " + result.status + "."); break;
    }
  }
});
picker.addEventListener("change", () => {
  clearQuote(); state.market = null; state.analyzed = false; state.outcome = "YES";
  showPost(); renderTicket();
});
root.addEventListener("input", event => {
  if (!(event.target instanceof HTMLInputElement) || event.target.id !== "pa-amount") return;
  state.amount = event.target.value;
  updateDemoEstimate();
  event.target.removeAttribute("aria-invalid"); get("#pa-amount-error").textContent = "";
});


const topic = new URLSearchParams(location.search).get("topic");
const selected = SAMPLE_POSTS.findIndex(post => post.topic === topic);
if (selected >= 0) {
  picker.selectedIndex = selected;
  state.market = matchSample(SAMPLE_POSTS[selected].text);
}
showPost();
renderTicket();
