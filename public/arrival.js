(() => {
  function redirectLabLink() {
    if (location.hash === "#demo") location.replace("/demo/");
    if (location.hash === "#live-markets") location.replace("/demo/#live-markets");
  }
  window.addEventListener("hashchange",redirectLabLink);
  redirectLabLink();
  const dialog = document.querySelector(".brand-intro");
  const replay = location.hash === "#intro";
  if (!dialog || (location.hash && !replay)) return;
  const seen = "predict-intro-started-v2";
  try { if (!replay && sessionStorage.getItem(seen)) return; } catch { /* Storage is optional. */ }

  // Illustrative examples. The intro never requests trading data or a wallet.
  const examples = [
    ["Will SOL close above $200?",64,36],
    ["Will the Fed cut rates in June?",43,57],
    ["Will Bitcoin reach $120k?",58,42],
    ["Will ETH close above $4k?",47,53],
    ["Will gold reach a new high?",52,48],
    ["Will the home team win?",61,39],
    ["Will the launch happen in May?",54,46],
    ["Will inflation fall below 2%?",38,62]
  ];
  const slots = [...dialog.querySelectorAll(".intro-contact")];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let count = 0, timer, leaving = false;
  function showNext() {
    const slot = slots[count % slots.length];
    const [question,yes,no] = examples[count % examples.length];
    const next = document.createElement("div");
    next.className = "intro-market";
    const caption = document.createElement("span");
    caption.className = "sample-label"; caption.textContent = "Sample market";
    const title = document.createElement("strong");
    title.textContent = question;
    const prices = document.createElement("span");
    prices.className = "sample-data";
    for (const [side,price] of [["YES",yes],["NO",no]]) {
      const offer = document.createElement("b");
      offer.textContent = side + " " + price + "¢"; prices.append(offer);
    }
    next.append(caption,title,prices);
    const previous = slot.lastElementChild;
    if (previous && !motion.matches) {
      previous.classList.add("departing");
      next.classList.add("replacing");
      slot.replaceChildren(previous,next);
      previous.addEventListener("animationend",()=>previous.remove(),{once:true});
    } else slot.replaceChildren(next);
    count++;
  }
  function schedule() {
    clearTimeout(timer);
    if (leaving || !dialog.open || document.hidden) return;
    if (motion.matches) {
      while (count < slots.length) showNext();
      return;
    }
    const delay = count === 0 ? 380 : count < slots.length ? 1280 : 3100;
    timer = setTimeout(()=>{showNext(); schedule();},delay);
  }
  const start = dialog.querySelector(".intro-start");
  start.addEventListener("click",async event=>{
    if (leaving) return;
    leaving = true; clearTimeout(timer);
    dialog.classList.add("leaving");
    if (!motion.matches) {
      const fade = dialog.animate([{opacity:1},{opacity:0}],{duration:640,easing:"ease-in-out",fill:"forwards"});
      await fade.finished.catch(()=>{});
    }
    try {sessionStorage.setItem(seen,"1");} catch { /* Continue without storage. */ }
    if (replay && location.hash === "#intro") history.replaceState(null,"",location.pathname + location.search);
    motion.removeEventListener("change",schedule);
    document.removeEventListener("visibilitychange",schedule);
    dialog.close();
    if (event.detail === 0) document.querySelector(".mast .wordmark")?.focus({preventScroll:true});
  });
  dialog.addEventListener("cancel",event=>event.preventDefault());
  dialog.showModal();
  motion.addEventListener("change",schedule);
  document.addEventListener("visibilitychange",schedule);
  schedule();
})();
