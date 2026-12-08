(() => {
  const get = id => document.getElementById(id);
  const {defaultOrigin, companionOrigin, validMarket} = PredictMarkets;
  let searchId = 0;
  let queryKey;
  let windowId;
  const guide = get("fill-guide");
  const guideStep = get("guide-step");
  const guideImage = get("guide-image");
  function showGuideStep() {
    if (!guide.open) return;
    const option = guideStep.selectedOptions[0];
    const src = "fill-guide/" + option.value + ".webp";
    if (guideImage.getAttribute("src") === src) return;
    guideImage.alt = option.dataset.alt;
    guideImage.src = src;
    if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      guideImage.animate([{opacity: .65}, {opacity: 1}], {duration: 180, easing: "ease-out"});
    }
  }
  guide.addEventListener("toggle", showGuideStep);
  guideStep.addEventListener("change", showGuideStep);

  async function renderWallet() {
    const {companion} = await chrome.storage.local.get("companion");
    const origin = companionOrigin(companion) || defaultOrigin;
    get("guide-example").href = origin + "/demo/?verify=fill#live-markets";
    const key = "wallet:" + origin;
    const address = (await chrome.storage.session.get(key))[key];
    get("panel-wallet").textContent = address ? address.slice(0,4) + "…" + address.slice(-4) : "Connect wallet";
    get("panel-wallet").title = address ? "Manage wallet · " + address : "Connect your Solana wallet";
  }
  void renderWallet();
  get("panel-wallet").onclick = async () => {
    const button = get("panel-wallet");
    button.disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({type:"wallet-window"});
      if (!result || result.error) throw Error();
    } catch {get("status").textContent = "The wallet window could not open. Try again.";}
    finally {button.disabled=false;}
  };
  async function applyPending(change) {
    if (!change || change.key === queryKey) return;
    queryKey = change.key;
    ++searchId;
    get("submit").disabled = false;
    get("results").replaceChildren();
    get("topic").value = typeof change.terms === "string" ? change.terms : "";
    if (change.autoSearch && get("topic").value) { get("lookup").requestSubmit(); return; }
    get("status").textContent = "Review the topic, then search for matching markets.";
    get("topic").focus();
    get("topic").select();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === "local" && changes.companion) || (area === "session" && Object.keys(changes).some(k=>k.startsWith("wallet:")))) void renderWallet();
    if (area === "session" && windowId !== undefined) void applyPending(changes["query:" + windowId]?.newValue);
  });
  (async () => {
    const current = await chrome.windows.getCurrent();
    windowId = current.id;
    const key = "query:" + windowId;
    const [saved, pending] = await Promise.all([chrome.storage.local.get("companion"), chrome.storage.session.get(key)]);
    get("origin").value = companionOrigin(saved.companion) || defaultOrigin;
    await applyPending(pending[key]);
  })();
  get("lookup").addEventListener("submit", async event => {
    event.preventDefault();
    const query = get("topic").value.trim();
    if (!query) { get("topic").focus(); return; }
    const requestId = ++searchId;
    get("results").replaceChildren();
    get("status").textContent = "Searching open markets…";
    get("submit").disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({type: "search", query});
      if (requestId !== searchId) return;
      if (!result || result.error) throw new Error(result?.error || "The lookup failed.");
      const {provider, markets, origin} = result.data;
      const available = markets.filter(m => validMarket(m));
      get("status").textContent = available.length
        ? available.length + " open " + (available.length === 1 ? "market" : "markets") + " from " + provider + ". Review the rules before trading."
        : "No open markets found. Try a shorter topic or a different event.";
      get("results").replaceChildren(...available.map(m => PredictCards.marketCard(m, provider, "", origin)));
    } catch (error) {
      if (requestId === searchId) get("status").textContent = error.message || "Market lookup failed.";
    } finally { if (requestId === searchId) get("submit").disabled = false; }
  });
  get("settings").addEventListener("submit", async event => {
    event.preventDefault();
    const origin = companionOrigin(get("origin").value.trim());
    if (!origin) { get("saved").textContent = "Select a companion."; return; }
    try {
      await chrome.storage.local.set({companion: origin});
      ++searchId;
      get("submit").disabled = false;
      get("results").replaceChildren();
      get("status").textContent = "Enter a topic to search this companion.";
      get("origin").value = origin;
      get("saved").textContent = "Companion address saved.";
    } catch { get("saved").textContent = "Chrome could not save this companion address."; }
  });
})();

