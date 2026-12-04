import {getWallets} from "/vendor/wallets.js";
import {publicKey} from "./trade-core.mjs";

export const registry = getWallets();
export const chain = "solana:mainnet";
const key = "predict-wallet";
const changes = new EventTarget();
let active, stopEvents, revision = 0;
export const currentWallet = () => active;
export const shortAddress = address => address.slice(0,4) + "…" + address.slice(-4);
export const availableWallets = () => registry.get().filter(w => w.chains.includes(chain) && w.features["standard:connect"] && w.features["standard:events"] && w.features["solana:signTransaction"]);
export function watchWallet(fn) {
  changes.addEventListener("change",fn);
  return () => changes.removeEventListener("change",fn);
}
function savedWallet() {
  try {return JSON.parse(localStorage.getItem(key));} catch {return null;}
}
function setActive(value, persist) {
  stopEvents?.(); stopEvents = undefined;
  active = value;
  if (persist) {
    try {
      if (value) localStorage.setItem(key,JSON.stringify({name:value.wallet.name,address:value.account.address}));
      else localStorage.removeItem(key);
    } catch { /* The connection still works in this document. */ }
    window.dispatchEvent(new Event("predict-wallet-change"));
  }
  if (value) stopEvents = value.wallet.features["standard:events"].on("change", change => {
    if (change.accounts && !change.accounts.some(a=>a.address===value.account.address)) forgetWallet();
  });
  changes.dispatchEvent(new Event("change"));
}
function supported(a) {
  return publicKey.test(a.address) && a.chains.includes(chain) && a.features.includes("solana:signTransaction");
}
export function forgetWallet() {revision++; setActive(undefined,true);}
export async function connectWallet(wallet) {
  if (!availableWallets().includes(wallet)) throw Error("Select an installed Solana wallet.");
  const version = ++revision;
  const {accounts} = await wallet.features["standard:connect"].connect();
  const account = accounts.find(supported);
  if (!account || !wallet.accounts.some(a=>a.address===account.address)) throw Error("Select a Solana mainnet account with transaction signing.");
  if (version !== revision) throw Error("Wallet selection changed. Try again.");
  setActive({wallet,account},true);
  return active;
}
async function restore() {
  const saved = savedWallet();
  if (active && saved?.name === active.wallet.name && saved.address === active.account.address && availableWallets().includes(active.wallet)) return;
  const version = ++revision;
  if (active) setActive(undefined,false);
  const wallet = availableWallets().find(w=>w.name===saved?.name);
  if (!wallet || !publicKey.test(saved?.address || "")) return;
  try {
    let accounts = wallet.accounts;
    if (!accounts.length) accounts = (await wallet.features["standard:connect"].connect({silent:true})).accounts;
    if (version !== revision) return;
    const account = accounts.find(a=>a.address===saved.address && supported(a));
    if (account && wallet.accounts.some(a=>a.address===account.address)) setActive({wallet,account},false);
    else forgetWallet();
  } catch {if (version === revision) forgetWallet();}
}
registry.on("register",()=>{if (savedWallet()) void restore();});
registry.on("unregister",(...removed)=>{
  if (active && removed.includes(active.wallet)) forgetWallet();
  else void restore();
});
window.addEventListener("storage",e=>{if (!e.key || e.key===key) void restore();});
void restore();
