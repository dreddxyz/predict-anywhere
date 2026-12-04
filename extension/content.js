(() => {
  const selector = 'article[data-testid="tweet"], article[role="article"]';
  const queued = new Set();
  const rendered = new WeakMap();
  let tick;
  let lastRoute = location.pathname;

  function readPost(article) {
    if (!PredictMarkets.publicFeed(location.href) || article.closest('[role="dialog"]')) return null;
    if (article.querySelector('[data-testid="icon-lock"],[aria-label*="Protected" i],[aria-label*="защищ" i]')) return null;
    const timestamp = article.querySelector('a[href*="/status/"] time');
    const href = timestamp?.parentElement?.closest("a")?.getAttribute("href");
    if (!href || !/^\/[\w]{1,15}\/status\/\d+$/.test(href)) return null;
    const post = article.querySelector('[data-testid="tweetText"]');
    if (!post || post.closest("article") !== article) return null;
    const text = (post.textContent || "").trim().slice(0, 2400);
    return text ? {href, text, post} : null;
  }
  function forget(article) {
    rendered.get(article)?.host.remove();
    rendered.delete(article);
  }
  function render(article) {
    if (!article.isConnected) return;
    const current = readPost(article);
    if (!current) { forget(article); return; }
    const key = current.href + "\n" + current.text;
    const previous = rendered.get(article);
    if (previous?.key === key && previous.host.previousElementSibling === current.post) return;
    forget(article);
    const host = PredictCards.searchAction(current.text, () => {
      const latest = readPost(article);
      return host.isConnected && latest?.href === current.href && latest.text === current.text
        && host.previousElementSibling === latest.post;
    });
    current.post.after(host);
    rendered.set(article, {key, host});
  }
  function drain() {
    tick = undefined;
    if (!PredictMarkets.publicFeed(location.href)) { queued.clear(); return; }
    for (const article of [...queued].slice(0, 12)) {
      queued.delete(article);
      render(article);
    }
    if (queued.size) schedule();
  }
  function schedule() {
    if (queued.size && tick === undefined) tick = setTimeout(drain, 100);
  }
  function collect(root) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE || root.closest("[data-predict-anywhere]")) return;
    const article = root.closest(selector);
    if (article) queued.add(article);
    else for (const found of root.querySelectorAll(selector)) queued.add(found);
  }
  function checkRoute() {
    if (lastRoute !== location.pathname) {
      queued.clear();
      lastRoute = location.pathname;
      for (const host of document.querySelectorAll("[data-predict-anywhere]")) host.remove();
      if (PredictMarkets.publicFeed(location.href)) collect(document.body);
    }
    return PredictMarkets.publicFeed(location.href);
  }
  const observer = new MutationObserver(records => {
    if (!checkRoute()) return;
    for (const record of records) {
      if (record.type === "characterData") { collect(record.target.parentElement); continue; }
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) collect(node);
        else if (record.target.nodeType === Node.ELEMENT_NODE) collect(record.target);
      }
    }
    schedule();
  });
  observer.observe(document.body, {subtree: true, childList: true, characterData: true});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.companion) return;
    if (checkRoute()) {
      for (const article of document.querySelectorAll(selector)) { forget(article); queued.add(article); }
      schedule();
    }
  });
  if (checkRoute()) { collect(document.body); schedule(); }
})();

