import {registry,availableWallets,currentWallet,connectWallet,forgetWallet,watchWallet,shortAddress} from "./wallet-session.js";

const trigger = document.getElementById("wallet-trigger");
const popup = document.getElementById("wallet-popup");
const dialog = popup ? null : document.createElement("dialog");
const box = popup || dialog;
if (dialog) {
  dialog.className = "wallet-box";
  dialog.setAttribute("aria-label","Solana wallet");
  document.body.append(dialog);
}
box.innerHTML = `<button type="button" class="modal-x" aria-label="Close wallet">×</button>
  <p class="kicker">Predict Anywhere · Solana</p><h2>Connect wallet</h2>
  <p class="wallet-address"></p><div class="wallet-options"></div><p class="wallet-status" role="status"></p>`;
const options = box.querySelector(".wallet-options"), status = box.querySelector(".wallet-status");
let busy = false;
function render() {
  const active = currentWallet();
  const wallets = availableWallets();
  options.replaceChildren();
  box.querySelector("h2").textContent = active ? "Your wallet" : "Connect wallet";
  box.querySelector(".wallet-address").textContent = active ? active.wallet.name + " · " + active.account.address : "";
  if (trigger) {
    trigger.textContent = active ? shortAddress(active.account.address) : "Connect wallet";
    trigger.title = active ? active.account.address : "Connect a Solana wallet";
  }
  status.textContent = busy ? "Waiting for your wallet…" : !active && !wallets.length ? "No compatible wallet detected. Enable a Solana wallet in this browser and unlock it." : "";
  if (active) {
    const btn = document.createElement("button");
    btn.className="button secondary"; btn.textContent="Disconnect from Predict Anywhere"; btn.onclick=forgetWallet;
    options.append(btn); return;
  }
  for (const w of wallets) {
    const btn = document.createElement("button");
    btn.className="button primary"; btn.textContent=w.name; btn.disabled=busy;
    btn.onclick=async()=>{
      if (busy) return;
      busy=true; render();
      let error;
      try {await connectWallet(w);} catch(e) {error=e.message || "Wallet connection cancelled.";}
      finally {busy=false;render();if (error) status.textContent=error;}
    };
    options.append(btn);
  }
}
watchWallet(render);
registry.on("register",render); registry.on("unregister",render);
render();
if (trigger) trigger.onclick=()=>{render();dialog.showModal();};
box.querySelector(".modal-x").onclick=()=>{if (dialog) dialog.close();else window.close();};
