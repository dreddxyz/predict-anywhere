import {registry,chain,availableWallets,currentWallet,connectWallet,forgetWallet,watchWallet} from "./wallet-session.js";
import {mints, publicKey, microAmount, units, validateBuild, validatePreview} from "./trade-core.mjs";

import {ticketMarkup} from "./ticket-view.js";
import {mountFillPanel} from "./fill-panel.js";
import {drawHistory} from "./price-history.js";

let sdkLoading;
function loadSolana() {
  if (globalThis.solanaWeb3) return Promise.resolve();
  if (!sdkLoading) sdkLoading = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/solana.js";
    script.onload = resolve;
    script.onerror = () => { sdkLoading = undefined; reject(Error("Wallet library unavailable. Try again.")); };
    document.head.append(script);
  });
  return sdkLoading;
}
export function mountTicket(root, params) {
  root.innerHTML = ticketMarkup;
  const surface = root.querySelector("section");
  const el = id => surface.querySelector("#" + id);
  const status = message => { el("status").textContent = message; };

  const id = params.get("market") || "";
  const lifecycle = new AbortController();
  const initialSide = params.get("side");
  const sides = root.querySelectorAll('input[name="side"]');
  for (const input of sides) {
    input.checked = input.value === initialSide;
    input.onchange = refreshTerms;
  }
  const selectedSide = () => surface.querySelector('input[name="side"]:checked')?.value;
  el("amount").oninput = refreshTerms;
  let previewVersion = 0;
  function refreshTerms() {
    previewVersion++;
    el("preview-result").hidden = true;
    el("preview").disabled = false;
    const pricing = market?.pricing;
    const yes = pricing?.buyYesPriceUsd, no = pricing?.buyNoPriceUsd;
    const percent = n => Number.isInteger(n) && n > 0 && n < 1000000 ? Number((n / 10000).toFixed(2)) : null;
    el("yes-price").textContent = percent(yes) === null ? "" : percent(yes) + "¢";
    el("no-price").textContent = percent(no) === null ? "" : percent(no) + "¢";
    el("probability").textContent = percent(yes) === null ? "—" : percent(yes) + "¢";
    const price = selectedSide() === "YES" ? yes : selectedSide() === "NO" ? no : null;
    let payout = "—";
    if (percent(price) !== null) {
      try {
        const cents = (BigInt(microAmount(el("amount").value)) * 100n + BigInt(price) / 2n) / BigInt(price);
        payout = "$" + (cents / 100n).toLocaleString("en-US") + "." + (cents % 100n).toString().padStart(2,"0");
      } catch { /* Await a valid deposit amount. */ }
    }
    el("payout").textContent = payout;
  }
  let market, wallet, account, quote, expiryTimer;
  let busy = false, tracking = false;
  const legacyReceiptKey = "predict-order:" + id;
  const receiptKey = owner => legacyReceiptKey + ":" + owner;
  let wallets = [];
  const apiBase = "https://api.jup.ag/prediction/v1/";
  const rpcURL = "https://api.mainnet-beta.solana.com";
  async function request(path, body) {
    const response = await fetch(apiBase + path, {method: body ? "POST" : "GET",
      headers: body ? {"content-type": "application/json"} : {}, body: body && JSON.stringify(body),
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(15000)])});
    const data = await response.json().catch(() => ({}));
    if (!response.ok && data.code === "INSUFFICIENT_FUNDS" && path === "orders") {
      throw Error("Jupiter reports insufficient funds. Check the " + el("asset").value + " balance on Solana and any SOL needed for network fees.");
    }
    if (!response.ok) throw new Error(String(data.message || data.error?.message || "Jupiter request failed (HTTP " + response.status + ").").slice(0,240));
    return data;
  }
  el("preview").onclick = async () => {
    const version = ++previewVersion;
    const result = el("preview-result");
    result.hidden = false;
    result.textContent = "Requesting live Jupiter terms…";
    el("preview").disabled = true;
    try {
      if (!market || !openMarket(market)) throw Error("This contract is unavailable or closed.");
      const side = selectedSide();
      if (!side) throw Error("Choose YES or NO.");
      const asset = el("asset").value;
      const intent = {marketId:id,isBuy:true,isYes:side === "YES",depositMint:mints[asset],depositAmount:microAmount(el("amount").value)};
      // Omitting the owner requests price-only terms. Never pass this response to the signing flow.
      const o = validatePreview(await request("orders",intent),intent);
      if (version === previewVersion) result.textContent = side + " · " + units(o.contractsMicro) + " contracts · maximum price $" + units(o.maxBuyPriceUsd) + " · estimated fees $" +
        units(o.estimatedTotalFeeUsd) + " · payout if correct $" + units(o.payoutUsd) + " · quoted " + new Date().toLocaleTimeString() + ". Refresh before trading.";
    } catch (e) {
      if (version === previewVersion && !lifecycle.signal.aborted) result.textContent = e.message || "Preview unavailable. Try again.";
    } finally { if (version === previewVersion) el("preview").disabled = false; }
  };
  function resetQuote() {
    clearTimeout(expiryTimer);
    quote = undefined;
    el("review").hidden = true;
    el("fields").disabled = busy || tracking || !market;
  }
  function clearWallet() {
    account = wallet = undefined;
    el("account").textContent = el("balance").textContent = "";
    el("stats").textContent = "";
    el("profile").hidden = true;
    resetQuote();
  }
  function discover() {
    wallets = availableWallets();
    el("wallet").replaceChildren(...wallets.map((w,i) => new Option(w.name,String(i))));
    if (!wallets.length) el("wallet").add(new Option("No compatible browser wallet detected",""));
    if (wallet && !wallets.includes(wallet)) clearWallet();
    if (wallet) el("wallet").value = String(wallets.indexOf(wallet));
    el("prepare").formNoValidate = !account;
    el("prepare").textContent = account ? "Review order" : "Connect wallet";
  }
  const stopRegister = registry.on("register", discover);
  const stopUnregister = registry.on("unregister", discover);
  discover();
  el("wallet").onchange = () => {
    const chosen = el("wallet").value;
    if (account) forgetWallet();
    el("wallet").value = chosen;
    status("Connect your selected wallet.");
  };
  let balanceRequest = 0;
  async function readBalance() {
    const seq = ++balanceRequest;
    const owner = account?.address, asset = el("asset").value;
    if (!owner) return;
    el("balance").textContent = "Reading wallet balance…";
    try {
      const mint = mints[asset];
      let total;
      try {
        const response = await fetch("https://api.jup.ag/ultra/v1/holdings/" + owner, {
          credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4500)
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!data.tokens || typeof data.tokens !== "object" || Array.isArray(data.tokens) || typeof data.amount !== "string") throw Error();
        const accounts = data.tokens[mint] ?? [];
        if (!Array.isArray(accounts)) throw Error();
        total = accounts.reduce((sum,row) => {
          if (row.decimals !== 6 || typeof row.isFrozen !== "boolean" || !/^\d{1,20}$/.test(row.amount)) throw Error();
          return row.isFrozen ? sum : sum + BigInt(row.amount);
        },0n);
      } catch {
        const response = await fetch(rpcURL, {method:"POST", headers:{"content-type":"application/json"}, credentials:"omit", redirect:"error", signal:AbortSignal.timeout(5000),
          body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getTokenAccountsByOwner",params:[owner,{mint},{encoding:"jsonParsed",commitment:"confirmed"}]})});
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.result?.value)) throw Error();
        total = data.result.value.reduce((sum,row) => {
          const info = row.account.data.parsed.info;
          return info.state === "frozen" ? sum : sum + BigInt(info.tokenAmount.amount);
        },0n);
      }
      if (seq === balanceRequest && owner === account?.address) el("balance").textContent = "Wallet balance · " + units(total) + " " + asset +
          (total < 5000000n ? ". Minimum order is 5 " + asset + " on Solana." : "");
    } catch { if (seq === balanceRequest && owner === account?.address) el("balance").textContent = "Balance unavailable. You can still request a quote or check your wallet."; }
  }
  el("asset").onchange = () => {refreshTerms(); void readBalance();};
  function applyConnection() {
    clearWallet();
    const active = currentWallet();
    if (active) {
      wallet = active.wallet; account = active.account;
      el("account").textContent = "Connected · " + account.address;
      el("profile").hidden = false;
      void readBalance();
    }
    discover();
    if (market && !busy) restoreReceipt();
  }
  const stopWallet = watchWallet(applyConnection);
  applyConnection();
  async function connect() {
    if (!wallets.length) throw Error("Open this page in a browser with a Solana Wallet Standard wallet installed.");
    await connectWallet(wallets[Number(el("wallet").value)]);
  }
  el("profile").onclick = async () => {
    const owner = account?.address;
    if (!owner) return;
    el("profile").disabled = true;
    try {
      const data = await request("profiles/" + owner);
      if (data.ownerPubkey !== owner || !/^\d+$/.test(data.predictionsCount) || !/^\d+$/.test(data.totalVolumeUsd)) throw Error();
      if (account?.address === owner) el("stats").textContent = data.predictionsCount + " predictions · $" + units(data.totalVolumeUsd) + " lifetime volume";
    } catch { if (account?.address === owner) el("stats").textContent = "Jupiter profile statistics are unavailable for this address."; }
    finally {el("profile").disabled = false;}
  };
  function openMarket(m) {
    return m?.marketId === id && m.status === "open" && m.result == null && m.provider === "polymarket" &&
      m.outcomes?.join("|") === "Yes|No" && m.closeTime * 1000 > Date.now() && Boolean(m.rulesPrimary);
  }
  async function load() {
    if (!/^POLY-\d{1,20}$/.test(id)) throw Error("Choose a live market to open an order ticket.");
    const m = await request("markets/" + id);
    if (!openMarket(m) || !/^POLY-\d{1,20}$/.test(m.eventId)) throw Error("This contract is unavailable or closed.");
    const event = await request("events/" + m.eventId);
    if (!event.isActive || event.eventId !== m.eventId || !event.metadata?.title) throw Error("This event is unavailable.");
    if (lifecycle.signal.aborted) return;
    market = m;
    el("market").textContent = event.metadata.title === m.title ? m.title : event.metadata.title + " · " + m.title;
    el("timing").textContent = "Closes " + new Date(m.closeTime * 1000).toLocaleString() + " · " + id;
    el("rules").textContent = [m.rulesPrimary,m.rulesSecondary].filter(Boolean).join("\n\n");
    el("terms").hidden = false;
    el("fields").disabled = false;

    el("amount").value = /^\d{1,14}(?:\.\d{1,6})?$/.test(params.get("amount") || "") ? params.get("amount") : "10";
    refreshTerms();
    void drawHistory(m.clobTokenIds?.[0], el("history"), el("history-note"), lifecycle.signal);
    status("Review the contract rules and choose your funding asset.");
  }
  let fillOrder, disposeFill;
  function setFillOrder(order) {
    if (fillOrder === order) return;
    disposeFill?.();
    fillOrder=order;
    disposeFill=order ? mountFillPanel(el("receipt-fill"),order) : undefined;
  }
  function restoreReceipt() {
    let saved;
    try {
      if (account) saved = JSON.parse(localStorage.getItem(receiptKey(account.address)));
      saved ??= JSON.parse(sessionStorage.getItem(legacyReceiptKey));
    } catch { /* Storage can be disabled. */ }
    if (publicKey.test(saved?.order || "")) {
      showReceipt(saved.order, saved.signature);
      status("A previous submission is recorded. Check its status before placing another order.");
    } else {
      tracking = false;
      setFillOrder(null);
      el("receipt").hidden = el("another").hidden = true;
      el("fields").disabled = !!quote || busy || !market;
    }
  }
  function showReceipt(order, signature, owner) {
    tracking = true;
    setFillOrder(order);
    el("fields").disabled = true;
    el("receipt").hidden = false;
    el("explorer").hidden = !signature;
    if (signature) el("explorer").href = "https://explorer.solana.com/tx/" + encodeURIComponent(signature);
    el("refresh").dataset.order = order;
    if (owner) {
      const record = JSON.stringify({order,signature});
      try {localStorage.setItem(receiptKey(owner),record);}
      catch {try {sessionStorage.setItem(legacyReceiptKey,record);} catch { /* In-memory only. */ }}
    }
  }
  load().catch(e => {
    if (!lifecycle.signal.aborted) status(e.message);
  }).finally(() => {
    if (lifecycle.signal.aborted) return;
    restoreReceipt();
    root.querySelector(".ticket-loading").remove();
    root.querySelector("section").hidden = false;
  });
  function sameAccount(expected) {
    return account?.address === expected && wallet?.accounts.some(a => a.address === expected);
  }
  el("ticket").onsubmit = async event => {
    event.preventDefault();
    if (busy || quote || tracking || !market) return;
    if (account) { restoreReceipt(); if (tracking) return; }
    busy = true; el("fields").disabled = true;
    try {
      if (!account) {await connect(); status("Wallet connected. Review the amount and request a quote."); return;}
      const side = selectedSide();
      if (!side) throw Error("Choose YES or NO.");
      const intent = {marketId:id,isYes:side === "YES",isBuy:true,ownerPubkey:account.address,
        depositMint:mints[el("asset").value],depositAmount:microAmount(el("amount").value)};
      status("Checking the market and requesting a quote…");
      const fresh = await request("markets/" + id);
      if (!openMarket(fresh) || fresh.eventId !== market.eventId) throw Error("This contract is no longer available.");
      if (!(await request("trading-status")).trading_active) throw Error("Jupiter has paused trading.");
      const build = await request("orders",intent);
      validateBuild(build,intent);
      if (!sameAccount(intent.ownerPubkey)) throw Error("Wallet changed. Reconnect and request a fresh quote.");
      const bytes = Uint8Array.from(atob(build.transaction), c => c.charCodeAt(0));
      await loadSolana();
      const message = globalThis.solanaWeb3.VersionedTransaction.deserialize(bytes).message;
      const signers = message.staticAccountKeys.slice(0,message.header.numRequiredSignatures);
      if (!signers.some(k => k.toBase58() === intent.ownerPubkey) || message.recentBlockhash !== build.txMeta.blockhash ||
          !message.compiledInstructions.some(ix => message.staticAccountKeys[ix.programIdIndex]?.toBase58() === "3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp" &&
            Array.from(ix.accountKeyIndexes).some(i => message.staticAccountKeys[i]?.toBase58() === build.order.orderPubkey && message.isAccountWritable(i)))) throw Error("Unexpected Solana transaction. Request a fresh quote.");
      quote = {intent,build,bytes,message,until:Math.min(Date.now()+45000,fresh.closeTime*1000)};
      const o = build.order;
      el("summary").textContent = ["Buy " + (intent.isYes ? "YES" : "NO") + " · " + units(intent.depositAmount) + " " + el("asset").value,
        "Estimated contracts · " + units(o.contractsMicro), "Maximum fill price · $" + units(o.maxBuyPriceUsd),
        "Estimated trading fees · $" + units(o.estimatedTotalFeeUsd), "Network fee shown in your wallet."].join("\n");
      el("review").hidden = false; status("Review the quote. Your wallet will ask for approval.");
      el("review").scrollIntoView({block:"nearest"});
      el("review").querySelector("h2").focus({preventScroll:true});
      expiryTimer = setTimeout(() => {resetQuote(); status("Quote expired. Request a new quote.");},quote.until - Date.now());
    } catch (e) {status(e.message || "Could not prepare this order.");}
    finally {busy = false; el("fields").disabled = !!quote || tracking;}
  };
  el("edit").onclick = () => {if (!busy) {resetQuote(); status("Edit the order and request a new quote.");}};
  el("approve").onclick = async () => {
    const current = quote;
    if (!current || busy || tracking) return;
    busy = true; clearTimeout(expiryTimer);
    el("approve").disabled = el("edit").disabled = true;
    try {
      restoreReceipt();
      if (tracking) return;
      if (Date.now() >= current.until || !sameAccount(current.intent.ownerPubkey)) throw Error("Quote expired or wallet changed. Request a fresh quote.");
      const [result] = await wallet.features["solana:signTransaction"].signTransaction({account,chain,transaction:current.bytes});
      if (Date.now() >= current.until || !sameAccount(current.intent.ownerPubkey)) throw Error("Quote expired or wallet changed before submission.");
      const signed = globalThis.solanaWeb3.VersionedTransaction.deserialize(result.signedTransaction);
      const signedMessage = signed.message.serialize();
      const reviewedMessage = current.message.serialize();
      if (signedMessage.length !== reviewedMessage.length || !signedMessage.every((byte,i) => byte === reviewedMessage[i])) {
        throw Error("The returned transaction differs from the reviewed order.");
      }
      const signerIndex = signed.message.staticAccountKeys.findIndex(k => k.toBase58() === current.intent.ownerPubkey);
      const key = await crypto.subtle.importKey("raw",signed.message.staticAccountKeys[signerIndex].toBytes(),{name:"Ed25519"},false,["verify"]);
      if (!await crypto.subtle.verify("Ed25519",key,signed.signatures[signerIndex],signedMessage)) throw Error("The wallet signature could not be verified.");
      if (Date.now() >= current.until || !sameAccount(current.intent.ownerPubkey)) throw Error("Quote expired or wallet changed before submission.");
      const order = current.build.order.orderPubkey;
      showReceipt(order,null,current.intent.ownerPubkey);
      status("Submitting the signed order…");
      const receipt = await request("execute",{signedTransaction:btoa(String.fromCharCode(...result.signedTransaction)),context:current.build.execution.context});
      if (receipt.status !== "Success" || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(receipt.signature ?? "")) throw Error(receipt.error || "Execution was not confirmed.");
      showReceipt(order,receipt.signature,current.intent.ownerPubkey);
      status("Transaction submitted. Check the order status for fills.");
    } catch (e) {status(tracking ? "Submission outcome requires verification. Check order status before retrying. " + e.message : e.message || "Wallet approval cancelled.");}
    finally {busy = false; el("approve").disabled = el("edit").disabled = false; resetQuote();}
  };
  el("another").onclick = () => {
    if (el("another").hidden) return;
    try {
      if (account) localStorage.removeItem(receiptKey(account.address));
      sessionStorage.removeItem(legacyReceiptKey);
    } catch { /* Continue with the in-memory ticket. */ }
    setFillOrder(null);
    tracking = false; el("receipt").hidden = el("another").hidden = true;
    resetQuote(); status("Choose the terms for a new order.");
  };
  el("refresh").onclick = async () => {
    const button = el("refresh");
    button.disabled = true;
    try {
      const data = await request("orders/status/" + button.dataset.order);
      if (data.orderPubkey !== button.dataset.order || typeof data.status !== "string") throw Error("Order status is unavailable.");
      const closed = data.latestEventType === "order_closed";
      el("another").hidden = !market || !(closed || ["filled","cancelled","canceled","failed","expired"].includes(data.status));
      status("Jupiter order status · " + data.status.replaceAll("_"," ") + (closed ? " · order closed" : ""));
    } catch(e) {status("Order status is unconfirmed. " + e.message);}
    finally {button.disabled = false;}
  };

  return {
    canClose: () => !busy,
    dispose() {
      disposeFill?.();
      lifecycle.abort();
      clearTimeout(expiryTimer);
      stopWallet();
      stopRegister();
      stopUnregister();
    }
  };
}
const page = document.getElementById("trade-page");
if (page) {
  const params = new URLSearchParams(location.hash.slice(1));
  const instance = mountTicket(page, params);
  if (params.get("display") === "popup") {
    const back = page.querySelector(".back");
    back.textContent = "Close order window";
    back.onclick = event => {event.preventDefault(); if (instance.canClose()) window.close();};
  }
}
