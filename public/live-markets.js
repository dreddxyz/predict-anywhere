import {externalMarketUrl} from "./demo-core.mjs";

const root = document.querySelector("#live-panel");
const get = selector => root.querySelector(selector);
function addLine(parent, tag, content) {
  const node = document.createElement(tag); node.textContent = content; parent.append(node); return node;
}
function timeText(value) {
  if (!value) return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toLocaleString();
}
/** @param {import("../types/market.d.ts").Market} market @param {string} provider */
function showLiveMarket(market, provider) {
  const card = document.createElement("article");
  const cents = price => typeof price === "number" && Number.isFinite(price) && price >= 0 && price <= 100 ? price + "¢" : "unavailable";
  const available = !!externalMarketUrl(market.sourceUrl) && /^POLY-\d{1,20}$/.test(market.id);
  const title = addLine(card, "h3", "");
  if (available) {
    const open = addLine(title, "button", market.title);
    open.type = "button";
    open.dataset.market = market.id;
    open.className = "market-title";
    open.setAttribute("aria-haspopup", "dialog");
  } else title.textContent = market.title;
  const prices = addLine(card, "div", "");
  prices.className = "market-sides";
  for (const [side, price] of [["YES",market.yesCents],["NO",market.noCents]]) {
    const action = addLine(prices, available ? "button" : "span", "");
    action.className = side === "YES" ? "yes" : "no";
    addLine(action, "strong", side);
    addLine(action, "small", cents(price));
    if (available) {
      action.type = "button";
      action.dataset.market = market.id;
      action.dataset.side = side;
      action.setAttribute("aria-haspopup", "dialog");
    }
  }
  const close = timeText(market.closeTime), update = timeText(market.updatedAt);
  addLine(card, "small", "Closes " + (close ?? "at a time set by the venue") + " · " + (update ? "Fetched " + update : "Retrieval time unavailable"));
  const details = document.createElement("details"); details.className = "pa-details";
  addLine(details, "summary", "Market details"); addLine(details, "p", market.rules || "Resolution criteria are available from the venue.");
  if (typeof market.volume === "number") addLine(details, "p", "Event volume (USD): " + market.volume);
  card.append(details);
  const url = externalMarketUrl(market.sourceUrl);
  if (url) {
    const link = addLine(card, "a", "Open on " + (provider || "venue")); link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
    link.addEventListener("click", event => {
      if (Date.parse(market.closeTime) > Date.now()) return;
      event.preventDefault();
      link.removeAttribute("href");
      link.textContent = "Trading has closed. Search again for current markets.";
    });
  }
  return card;
}
let activeSearch;
let hasSearchResult = false;
get(".pa-search").addEventListener("submit", async event => {
  event.preventDefault();
  activeSearch?.abort();
  const controller = new AbortController(); activeSearch = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);
  const status = get(".pa-live-status"), results = get(".pa-results");
  results.inert = true;
  status.textContent = "Searching provider markets…";
  results.setAttribute("aria-busy", "true");
  try {
    const params = new URLSearchParams({ q: get("#pa-query").value.trim() });
    const response = await fetch("/api/markets?" + params, { signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
    if (!response.ok) {
      const failures = {
        400: "Use a topic of up to 100 characters.",
        403: "The provider denied access to market data.",
        429: "The market provider is busy. Try again shortly.",
        451: "Market data is unavailable for this request due to a provider restriction.",
        504: "The provider took too long to reply. Try again shortly.",
      };
      throw new Error(failures[response.status] || "The market provider is currently unavailable. Try again shortly.");
    }
    const data = await response.json();
    if (!Array.isArray(data.markets)) throw new Error("The provider returned an unreadable market list.");
    if (activeSearch !== controller) return;
    const markets = data.markets.filter(market => market && typeof market.title === "string" && market.title.trim());
    status.textContent = markets.length ? "Indicative market data. Choose YES or NO to review a live order." : "No matching markets found. Try a broader topic.";
    const cards = markets.slice(0,20).map(item=>showLiveMarket(item,typeof data.provider === "string" ? data.provider : ""));
    results.replaceChildren(...cards);
    hasSearchResult = true;
  } catch (error) {
    if (activeSearch !== controller) return;
    hasSearchResult = false;
    results.replaceChildren();
    status.textContent = error.name === "AbortError" ? "The request timed out. Try searching again." : error instanceof SyntaxError || error instanceof TypeError ? "The market service could not be reached. Try again shortly." : error.message;
  } finally {
    clearTimeout(timeout);
    if (activeSearch === controller) {
      activeSearch = undefined;
      results.inert = false;
      results.removeAttribute("aria-busy");
    }
  }
});

const modeLinks = document.querySelectorAll(".lab-modes a");
function selectMode() {
  const live = location.hash === "#live-markets";
  for (const link of modeLinks) {
    if (link.getAttribute("href") === (live ? "#live-markets" : "#simulation")) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  if (live && !activeSearch && !hasSearchResult) get(".pa-search").requestSubmit();
}
document.querySelector(".skip")?.addEventListener("click",event => {
  event.preventDefault();
  document.getElementById("lab").focus();
});
window.addEventListener("hashchange",selectMode);
selectMode();
