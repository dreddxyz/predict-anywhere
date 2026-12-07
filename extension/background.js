importScripts("buzzwords.js", "market.js");
const menuId = "predict-anywhere-selected-text";
const { defaultOrigin, companionOrigin, publicFeed, topic, validMarket } = PredictMarkets;
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: menuId, title: "Find prediction markets", contexts: ["selection"],
    documentUrlPatterns: ["https://*/*", "http://*/*"]
  }));
});
chrome.action.onClicked.addListener(tab => { void chrome.sidePanel.open({windowId: tab.windowId}); });
function selectionAllowed(value) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    return !["x.com", "twitter.com", "www.x.com", "www.twitter.com", "mobile.twitter.com"].includes(url.hostname) || publicFeed(value);
  } catch { return false; }
}
function openPanel(windowId, terms, autoSearch = false) {
  // Start open() while Chrome still recognizes the original user gesture.
  const opened = chrome.sidePanel.open({windowId});
  const stored = chrome.storage.session.set({["query:" + windowId]: {terms, autoSearch, key: crypto.randomUUID()}});
  return Promise.all([opened, stored]);
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== menuId || !tab || !selectionAllowed(info.pageUrl)) return;
  if (info.frameUrl && !selectionAllowed(info.frameUrl)) return;
  void openPanel(tab.windowId, topic(info.selectionText)).catch(() => {});
});
async function fetchMarkets(query) {
  const {companion} = await chrome.storage.local.get("companion");
  const origin = companionOrigin(companion || defaultOrigin);
  if (!origin) throw new Error("Choose a valid companion in Settings.");
  const url = new URL("/api/markets", origin);
  if (query) url.searchParams.set("q", query);
  let response;
  try {
    response = await fetch(url, {credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000)});
  } catch {
    throw new Error("The companion is unavailable. Check its address in Settings and try again.");
  }
  if (!response.ok) throw new Error(response.status === 429 ? "Market data is busy. Please try again shortly." : "The market provider is unavailable. Please try again.");
  const data = await response.json();
  if (!Array.isArray(data.markets) || typeof data.provider !== "string") throw new Error("The companion returned an invalid catalog.");
  return {origin, markets: data.markets.slice(0, 40).filter(m => validMarket(m)), provider: data.provider.slice(0, 64)};
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message !== "object") return;
  const fromPost = sender.frameId === 0 && sender.tab && publicFeed(sender.url);
  const fromPanel = sender.url === chrome.runtime.getURL("panel.html");
  let operation;
  if (message.type === "wallet-display" && sender.frameId === 0 && sender.tab) {
    const origin = companionOrigin(new URL(sender.url).origin);
    if (!origin || !(message.address === null || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(message.address))) return;
    const key = "wallet:" + origin;
    operation = message.address ? chrome.storage.session.set({[key]:message.address}) : chrome.storage.session.remove(key);
  }
  if (fromPanel && message.type === "wallet-window") {
    operation = chrome.storage.local.get("companion").then(async ({companion})=>{
      const origin=companionOrigin(companion || defaultOrigin);
      if (!origin) throw Error("Invalid companion.");
      await chrome.windows.create({url:new URL("/wallet.html",origin).href,type:"popup",width:440,height:420,focused:true});
      return true;
    });
  }
  if ((fromPost || fromPanel) && message.type === "ticket" && /^POLY-\d{1,20}$/.test(message.market) && ["","YES","NO"].includes(message.side)) {
    operation = chrome.storage.local.get("companion").then(async ({companion}) => {
      const origin = companionOrigin(companion || defaultOrigin);
      if (!origin) throw Error("Invalid companion.");
      const url = new URL("/trade.html", origin);
      url.hash = new URLSearchParams({market:message.market,side:message.side,display:"popup"}).toString();
      await chrome.windows.create({url:url.href,type:"popup",width:540,height:780,focused:true});
      return true;
    });
  }
  if (fromPost && message.type === "open" && typeof message.terms === "string")
    operation = openPanel(sender.tab.windowId, message.terms.slice(0, 80), true);
  if (fromPanel && message.type === "search" && typeof message.query === "string") {
    const query = message.query.trim();
    if (!query || query.length > 80) { respond({error: "Enter a topic of up to 80 characters."}); return; }
    operation = fetchMarkets(query);
  }
  if (fromPost && message.type === "post-search" && Array.isArray(message.topics)) {
    const queries = message.topics;
    if (queries.length > 4 || queries.some(q => typeof q !== "string" || !q.trim() || q.length > 80)) return;
    operation = (async () => {
      for (const query of queries) {
        const data = await fetchMarkets(query);
        const markets = data.markets.filter(market => PredictMarkets.matchesTopic(market.title, query));
        if (markets.length) return {...data, markets, query};
      }
      return {markets:[], query:queries[0] || ""};
    })();
  }
  if (!operation) return;
  operation.then(data => respond({data}), error => respond({error: error.message || "Market lookup failed."}));
  return true;
});

