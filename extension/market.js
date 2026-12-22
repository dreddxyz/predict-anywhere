/* Shared between the isolated content script, the service worker and the side panel. */
(() => {
  const localOrigin = "http://127.0.0.1:4173";
  const defaultOrigin = "https://predict-anywhere.don-rail-a217ad.workers.dev";
  const common = new Set(("the and are for with that this those these from into has have had " +
    "were was been will could would should can say says said after amid over about when " +
    "what which how why who whose they their them his her first current news analysis update " +
    "event market markets prediction prices price hit hits reach reaches before above below than " +
    "close end year month this next new more latest likely possible target today between any " +
    "report reports reported announces announced announcement odds yes outcome").split(" "));
  const canonical = { btc: "bitcoin", sol: "solana", eth: "ethereum", fed: "federal", cuts: "cut", rates: "rate",
    approvals: "approval", approved: "approval", wins: "win", winning: "win", elections: "election" };
  const months = "january february march april may june july august september october november december".split(" ");
  const synonyms = Object.fromEntries(months.map(m => [m.slice(0, 3), m]));
  const generic = new Set("in at on to by as an is will it into could if be its achieve become elect release hit price reach fall stay exceed rates rate meeting above below than win the closing during approval decision".split(" "));
  const calendarDay = new RegExp("\\b(" + months.map(m => m.slice(0, 3) + "(?:" + m.slice(3) + ")?").join("|") + ")\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b", "gi");
  function days(text) {
    const dates = [...text.matchAll(calendarDay)].map(m => {
      const month = synonyms[m[1].slice(0, 3).toLowerCase()];
      return (months.indexOf(month) + 1) + "-" + Number(m[2]);
    });
    for (const iso of text.matchAll(/\b20\d\d-(\d\d)-(\d\d)\b/g)) dates.push(Number(iso[1]) + "-" + Number(iso[2]));
    return dates;
  }
  function companionOrigin(value) {
    try {
      const url = new URL(value);
      if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
      if (url.origin === localOrigin) return localOrigin;
      return url.origin === defaultOrigin ? defaultOrigin : null;
    } catch { return null; }
  }
  function publicFeed(value) {
    try {
      const { protocol, hostname, pathname } = new URL(value);
      if (protocol !== "https:" || !["x.com", "twitter.com"].includes(hostname)) return false;
      const path = pathname.toLowerCase().replace(/\/+$/, "");
      if (/^\/(?:messages|i|settings|compose|notifications|bookmarks|login|account|intent|share|jobs|chat)(?:\/|$)/.test(path)) return false;
      return /^\/(?:home|search|explore|[a-z0-9_]{1,15}(?:\/status\/\d+)?)?$/.test(path) || path === "";
    } catch { return false; }
  }
  function sourceURL(value) {
    try {
      const u = new URL(value);
      return u.origin === "https://jup.ag" && !u.username && !u.password && /^\/prediction\/[a-z\d_-]+\/?$/i.test(u.pathname) && !u.search && !u.hash ? u.href : null;
    } catch { return null; }
  }
  function normalizeRateLanguage(value) {
    return value.replace(/\b(?:a |one )?quarter(?:[- ](?:of a ))?[- ]?point\b/gi, "25 bps")
      .replace(/\b(?:raise|raises|hike)\b/gi, "increase")
      .replace(/\bunchanged\b/gi, "no change");
  }
  function tokens(value) {
    if (typeof value !== "string") return [];
    const clean = normalizeRateLanguage(value.slice(0, 2400)).toLowerCase().replace(/['’]s\b/g, "").replace(/https?:\/\/\S+|@[\w]+/g, " ")
      .replace(/(\d),(?=\d{3}\b)/g, "$1");
    return [...new Set((clean.match(/[a-z][a-z0-9'-]*|\d+(?:\.\d+)?(?:k|m|b|%)?/g) || [])
      .map(t => canonical[t] || synonyms[t] || t).filter(t => t.length > 1 && !common.has(t)))];
  }
  const vocabulary = new Map();
  for (const [term, ...aliases] of globalThis.PredictBuzzwords) {
    for (const spelling of [term, ...aliases]) vocabulary.set(spelling, term);
  }
  function cleanTopicText(value) {
    return String(value || "").slice(0, 2400)
      .replace(/https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?|@[\w]+/gi, " ")
      .replace(/['’]s\b/g, "");
  }
  const nonTopics = new Set("UTC GMT EST PST AM PM ATH ATL DYOR NFA GM GN LFG IMO FYI RT NFTS USD".split(" "));
  function buzzwords(text) {
    const words = text.match(/[$#]?[\p{L}][\p{L}\p{N}]*|\d+/gu) || [];
    const found = new Set();
    for (let i = 0; i < words.length; i++) {
      const tagged = /^[$#]/.test(words[i]);
      const raw = words[i].replace(/^[$#]/, "");
      const first = raw.toLowerCase();
      const named = /[a-z][A-Z]/.test(raw) || (/^[A-Z][A-Z0-9]{1,9}$/.test(raw) && !nonTopics.has(raw) && !common.has(first));
      for (let n = Math.min(3, words.length - i); n > 0; n--) {
        const phrase = [first, ...words.slice(i + 1, i + n)].join(" ").toLowerCase();
        const term = vocabulary.get(phrase);
        if (term || ((tagged || named) && n === 1)) {
          found.add(term || first);
          i += n - 1;
          break;
        }
      }
    }
    return [...found];
  }
  function postTopics(value) {
    const text = cleanTopicText(value);
    const topics = buzzwords(text).filter(term => term.length <= 80);
    if (!topics.length) {
      const words = tokens(text).filter(t => !/^\d/.test(t));
      const phrase = words.slice(0, 4).join(" ").slice(0, 80).trim();
      return phrase ? [phrase] : [];
    }
    const related = {claude:"anthropic", anthropic:"claude", chatgpt:"openai"};
    return [...new Set([...topics, ...topics.map(t => related[t]).filter(Boolean)])].slice(0, 4);
  }
  function topic(value) { return postTopics(value)[0] || ""; }
  function matchesTopic(title, query) {
    const text = cleanTopicText(title);
    if (buzzwords(text).includes(query)) return true;
    const words = new Set(tokens(text));
    const required = tokens(query);
    return required.length > 0 && required.every(word => words.has(word));
  }
  // A wick can reach the target even when the candle closes below it.
  const touchVerb = /\b(?:hit(?:s|ting)?|reach(?:es|ed|ing)?|touch(?:es|ed|ing)?)\b/i;
  const closeVerb = /\bclos(?:e[sd]?|ing)\b(?!\s+to\b)/i;
  function priceTrigger(text) {
    const clean = cleanTopicText(text);
    const close = closeVerb.test(clean);
    const touch = touchVerb.test(clean);
    if (close) return touch ? "mixed" : "close";
    return touch || /[↑↓]/.test(clean) ? "touch" : "";
  }
  function conflictingTriggers(a, b) {
    if (!a.thresholds.length || !b.thresholds.length) return false;
    if (a.trigger === "mixed" || b.trigger === "mixed") return true;
    return Boolean(a.trigger && b.trigger && a.trigger !== b.trigger);
  }
  function orderForPost(post, markets, ranked = rank(post, markets)) {
    const scores = new Map(ranked.map(row => [row.market.id, row.score]));
    const context = new Set(tokens(post));
    const a = constraints(post);
    return markets.map(market => {
      const overlap = tokens(market.title).filter(word => context.has(word)).length;
      const score = scores.get(market.id) ?? 0;
      // In topic-only results prefer a compatible target over a conflicting one.
      const b = a.trigger && !score ? constraints(market.title) : null;
      const sameTarget = b && b.thresholds.length && b.thresholds.every(value => a.thresholds.includes(value));
      const compatible = sameTarget && !conflictingTriggers(a, b) && (!b.direction || b.direction === a.direction);
      return {market, score, compatible:compatible ? 1 : 0, overlap};
    })
      .sort((a,b) => b.score - a.score || b.compatible - a.compatible || b.overlap - a.overlap)
      .map(row => row.market);
  }
  function constraints(input) {
    input = normalizeRateLanguage(input);
    const t = tokens(input);
    const result = {
      bps: [...input.matchAll(/\b(\d+)(\+?)\s*(?:bps?\b|basis points?\b)/gi)].map(m => m[1] + m[2]),
      month: t.filter(n => months.includes(n) && (n !== "may" || /\b(?:in|by|on|before|during|of|through|until)\s+may\b|\bmay\s+(?:\d|first|last)/i.test(input))),
      years: t.filter(n => /^(?:19|20)\d\d$/.test(n)),
      thresholds: [...String(input).toLowerCase().matchAll(/(?:(?:[$€£↑↓]|\b(?:above|below|exceed|surpass|under|over|at least|less than)\b)\s*\$?\s*([\d,]+(?:\.\d+)?)([kmb%]?)(?![\w%])|(\d+(?:\.\d+)?)(%|k|m|b)(?![a-z]))/g)].map(m => {
        const unit = m[2] || m[4] || "";
        const n = Number((m[1] || m[3]).replaceAll(",", "")) * ({ k: 1e3, m: 1e6, b: 1e9 }[unit] || 1);
        return (unit === "%" ? "pct" : "num") + n;
      }),
      direction: /↑|\b(above|exceed|surpass|over|at least)\b/i.test(input) ? "up" : /↓|\b(below|under|less than)\b/i.test(input) ? "down" : ""
    };
    return {...result, trigger:result.thresholds.length ? priceTrigger(input) : ""};
  }
  function rank(post, catalog, now = Date.now()) {
    if (!Array.isArray(catalog) || typeof post !== "string" || /\b(?:denies|denied|never|not|instead of|didn't|won't)\b/i.test(post)) return [];
    const words = new Set(tokens(post));
    const a = constraints(post);
    const postDays = days(post);
    const results = [];
    for (const market of catalog) {
      if (!market || typeof market.title !== "string" || !sourceURL(market.sourceUrl)) continue;
      const end = Date.parse(market.closeTime);
      if (!Number.isFinite(end) || end <= now) continue;
      // A fixture headline names both teams. A winner contract names only one.
      // A shared team name in the post cannot establish support for that side.
      const [eventTitle, option] = market.title.toLowerCase().split(" · ");
      const teams = eventTitle.split(/\s+vs\.?\s+/);
      if (option && teams.length === 2 && teams.some(team => team.trim() === option.trim())) continue;
      const b = constraints(market.title);
      if (b.bps.length && !b.bps.every(amount => a.bps.includes(amount))) continue;
      if (postDays.length && !postDays.every(day => days(market.title).includes(day))) continue;
      if (b.thresholds.length && !b.thresholds.every(value => a.thresholds.includes(value))) continue;
      if (a.month.length && !b.month.length && !a.month.includes(months[new Date(end).getUTCMonth()])) continue;
      if (a.years.length && !b.years.length && !a.years.includes(String(new Date(end).getUTCFullYear()))) continue;
      if (["month", "years", "thresholds"].some(k => a[k].length && b[k].length && !a[k].every(v => b[k].includes(v)))) continue;
      if (b.direction && a.direction !== b.direction) continue;
      if (b.thresholds.length && [...post.matchAll(/[€£$]/g)].some(([currency]) =>
        currency !== "$" ? !market.title.includes(currency) : /[€£]/.test(market.title))) continue;
      if (conflictingTriggers(a, b)) continue;
      const marketTerms = tokens(market.title).filter(t => !b.trigger || !a.trigger || !(touchVerb.test(t) || closeVerb.test(t)));
      // Inline cards require the named subjects of the outcome.
      // The side panel remains available for abbreviated or ambiguous stories.
      const subjects = marketTerms.filter(t => !generic.has(t) && !months.includes(t) && !/^\d/.test(t));
      if (!subjects.length || subjects.some(t => !words.has(t))) continue;
      const overlap = marketTerms.filter(t => words.has(t));
      const equivalentThreshold = a.thresholds.some(v => b.thresholds.includes(v));
      if (equivalentThreshold && !overlap.some(t => /^\d/.test(t))) overlap.push("threshold");
      const entities = overlap.filter(t => !months.includes(t) && !/^\d/.test(t) && !["rate", "cut", "win", "election", "approval"].includes(t));
      if (!entities.length || overlap.length < 2 || overlap.length / marketTerms.length < 0.35) continue;
      results.push({market, overlap, score: overlap.length / marketTerms.length + Math.min(overlap.length, 5) / 10});
    }
    results.sort((a, b) => b.score - a.score);
    if (results.length > 1 && results[0].score - results[1].score < 0.1) return [];
    return results;
  }
  function validMarket(m, now = Date.now()) {
    const cents = n => n === null || (Number.isFinite(n) && n >= 0 && n <= 100);
    return m && typeof m.id === "string" && typeof m.title === "string" && m.title.trim().length > 0 &&
      sourceURL(m.sourceUrl) && Date.parse(m.closeTime) > now && cents(m.yesCents) && cents(m.noCents);
  }
  globalThis.PredictMarkets = { localOrigin, defaultOrigin, companionOrigin, publicFeed, sourceURL, topic, postTopics, matchesTopic, orderForPost, rank, validMarket };
})();

