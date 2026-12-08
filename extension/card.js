(() => {
  function element(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  const styles = [
    ":host{display:block;color-scheme:dark;margin:10px 0;font:14px/1.5 Inter,system-ui,sans-serif;color:#fafafa;white-space:normal;text-align:left}",
    "*{box-sizing:border-box}.card{padding:16px;border:1px solid #443853;border-radius:14px;background:linear-gradient(115deg,#221a31,#111116 72%);box-shadow:0 6px 24px #100a191a}",
    ".label{font:600 12px/1.4 Inter,system-ui,sans-serif;letter-spacing:.04em;color:#d4beff}.question{font-size:16px;font-weight:650;line-height:1.35;margin:8px 0 12px;color:#fafafa;overflow-wrap:anywhere}",
    ".prices{display:flex;flex-wrap:wrap;gap:8px}.pill{padding:4px 10px;border-radius:6px;color:#8ce4ac;background:#162820;font-variant-numeric:tabular-nums}.no{color:#ffa7ad;background:#321b22}",
    ".meta,details{font-size:12px;color:#c1bcca;margin-top:8px}details summary{cursor:pointer}.rules{white-space:pre-line;overflow-wrap:anywhere;max-height:12em;overflow:auto}",
    "a,button{display:inline-block;font:600 13px/1.4 Inter,system-ui,sans-serif;color:#d8bfff;text-decoration:underline;text-underline-offset:3px;cursor:pointer}a{margin-top:10px}button{border:1px solid #4b3b64;border-radius:20px;padding:7px 12px;background:#1a1521;text-decoration:none}",
    ".sides{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sides button{min-height:50px;border-radius:10px;font-size:16px;font-weight:700}.sides .yes{border-color:#499b6c;background:#193528;color:#82eda8}.sides .no{border-color:#a45a68;background:#3a2028;color:#ffa2aa}.sides button:hover{filter:brightness(1.25)}.sides small{grid-column:1/-1}.sides small:empty{display:none}button.question{display:block;border:0;background:transparent;padding:0;border-radius:0;text-align:left;color:#fff}button.question:hover{text-decoration:underline}",
    ".label{display:flex;align-items:center;gap:6px}.radar-sector{transform-origin:21px 21px}@keyframes radar-turn{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:no-preference){.radar-sector{animation:radar-turn 4.8s linear infinite}}",
    "[hidden]{display:none!important}.meta:empty{display:none}button:disabled{opacity:.65;cursor:wait}",
    ":is(input,a,button,summary):focus-visible{outline:2px solid #c9a9ff;outline-offset:3px}"
  ].join("");
  function shell() {
    const host = document.createElement("div");
    host.setAttribute("data-predict-anywhere", "");
    const shadow = host.attachShadow({mode: "closed"});
    const css = element("style", styles);
    shadow.append(css);
    host.addEventListener("click", event => event.stopPropagation());
    host.addEventListener("keydown", event => event.stopPropagation());
    return {host, shadow};
  }
  const fmtCents = n => Number.isFinite(n) ? n.toLocaleString("en-US", {maximumFractionDigits: 2}) + "¢" : "unavailable";
  function tradeButtons(m, title) {
    const group = element("div", undefined, "sides");
    const error = element("small");
    let opening = false;
    function bind(button, side) {
      button.type = "button";
      button.setAttribute("aria-haspopup", "dialog");
      button.onclick = async event => {
        if (!event.isTrusted || opening) return;
        if (Date.parse(m.closeTime) <= Date.now()) {error.textContent="This market has closed."; return;}
        opening = true;
        try {
          const reply = await chrome.runtime.sendMessage({type:"ticket",market:m.id,side});
          if (!reply || reply.error) throw Error();
          error.textContent="";
        } catch {error.textContent="The order window could not open. Try again.";}
        finally {opening = false;}
      };
    }
    bind(title, "");
    for (const [side, price] of [["YES",m.yesCents],["NO",m.noCents]]) {
      const button = element("button", side + " · " + fmtCents(price), side === "YES" ? "yes" : "no");
      bind(button, side);
      group.append(button);
    }
    error.setAttribute("role","status");
    group.append(error);
    return group;
  }
  function marketCard(m, provider, explanation = "", origin = PredictMarkets.defaultOrigin) {
    const {host, shadow} = shell();
    const card = element("section", undefined, "card");
    const prices = element("div", undefined, "prices");
    prices.append(element("span", "YES " + fmtCents(m.yesCents), "pill"), element("span", "NO " + fmtCents(m.noCents), "pill no"));
    const tradable = /^POLY-\d{1,20}$/.test(m.id) && PredictMarkets.companionOrigin(origin);
    const title = element(tradable ? "button" : "div", m.title, "question");
    const brand = element("div", "Predict Anywhere · " + provider, "label");
    const mark = new DOMParser().parseFromString(`<svg width="20" height="20" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 42 42" fill="none">
  <defs><linearGradient id="l" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#f8d7f0"/><stop offset="1" stop-color="#aa93ff"/></linearGradient></defs>
  <g id="rings" stroke="url(#l)" stroke-width="1.7"><circle cx="21" cy="21" r="18"/><circle cx="21" cy="21" r="12"/><circle cx="21" cy="21" r="6"/></g>
  <path class="radar-sector" d="M21 21 24.7 3.3a18 18 0 0 1 11.6 8.4z" fill="url(#l)"/>
  <g id="points"><circle cx="21" cy="21" r="2.9" fill="#e2ceff"/><circle cx="8.3" cy="33.7" r="2.6" fill="#161121" stroke="#bea9ff" stroke-width="1.4"/></g>
</svg>`, "image/svg+xml").documentElement;
    brand.prepend(document.importNode(mark,true));
    card.append(brand, title, tradable ? tradeButtons(m,title) : prices);
    const date = value => new Date(value).toLocaleString(undefined, {dateStyle: "medium", timeStyle: "short"});
    const timing = ["Closes " + date(m.closeTime)];
    if (Number.isFinite(m.volume)) timing.push("Event volume " + new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0}).format(m.volume));
    if (Number.isFinite(Date.parse(m.updatedAt))) timing.push("Read " + date(m.updatedAt));
    card.append(element("div", timing.join(" · "), "meta"));
    if (explanation) card.append(element("div", explanation, "meta"));
    const details = element("details");
    details.append(element("summary", "Resolution details"), element("div", m.rules || "Review the contract rules on the provider before trading.", "rules"));
    const source = element("a", "View event on " + provider);
    source.href = PredictMarkets.sourceURL(m.sourceUrl);
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.addEventListener("click", event => {
      if (Date.parse(m.closeTime) > Date.now()) return;
      event.preventDefault();
      source.removeAttribute("href");
      source.textContent = "Trading has closed. Search for a current market.";
    });
    card.append(details, source);
    shadow.append(card);
    return host;
  }
  function searchAction(postText, isCurrent) {
    const {host, shadow} = shell();
    const topics = PredictMarkets.postTopics(postText);
    let terms = topics[0] || "";
    const find = element("button", "Find prediction markets");
    const more = element("button", "More markets");
    const status = element("div", undefined, "meta");
    status.setAttribute("role", "status");
    const panel = element("button", "Open sidebar");
    const result = element("div");
    let markets = [];
    let index = 0;
    let bestMatchId;
    let data;
    find.type = more.type = panel.type = "button";
    more.hidden = panel.hidden = true;
    find.title = terms ? "Search Jupiter for " + terms : "Check this post for a market topic";
    more.title = "Show the next market under this post";
    panel.onclick = async event => {
      if (!event.isTrusted || !isCurrent()) return;
      try {
        const reply = await chrome.runtime.sendMessage({type: "open", terms});
        if (!reply || reply.error) throw Error();
      } catch { status.textContent = "Could not open the side panel. Try again."; }
    };
    function showMarket() {
      const current = markets[index];
      markets = markets.filter(m => PredictMarkets.validMarket(m));
      index = Math.max(0, markets.indexOf(current));
      more.hidden = markets.length < 2;
      if (!markets.length) {
        result.replaceChildren();
        status.textContent = terms ? "No related open markets for “" + topics.join("”, “") + "”." : "No market topic found in this post.";
        find.hidden = false;
        find.textContent = "Try again";
        return;
      }
      const label = "Results for “" + terms + "”";
      status.textContent = label + " · " + (index + 1) + " of " + markets.length;
      const explanation = markets[index].id === bestMatchId
        ? "Post terms overlap with this contract. Check its resolution rules."
        : "Related topic only. This contract may describe a different outcome.";
      result.replaceChildren(marketCard(markets[index], data.provider, explanation, data.origin));
    }
    more.onclick = event => {
      if (!event.isTrusted || !isCurrent() || !markets.length) return;
      index = (index + 1) % markets.length;
      showMarket();
    };
    find.onclick = async event => {
      if (!event.isTrusted || find.disabled || !isCurrent()) return;
      find.disabled = true;
      status.textContent = "Looking up open markets…";
      try {
        const reply = await chrome.runtime.sendMessage({type: "post-search", topics});
        if (!isCurrent()) return;
        if (!reply?.data || reply.error) throw Error(reply?.error || "Market lookup failed.");
        data = reply.data;
        terms = data.query;
        const ranked = PredictMarkets.rank(postText, data.markets);
        bestMatchId = ranked[0]?.market.id;
        markets = PredictMarkets.orderForPost(postText, data.markets, ranked);
        index = 0;
        find.hidden = true;
        showMarket();
      } catch (error) {
        if (!isCurrent()) return;
        find.textContent = "Try again";
        status.textContent = error.message || "Market lookup failed.";
      } finally { find.disabled = false; }
      panel.hidden = false;
    };
    shadow.append(find, status, result, more, panel);
    return host;
  }
  globalThis.PredictCards = {marketCard, searchAction};
})();
