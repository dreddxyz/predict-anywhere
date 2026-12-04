(() => {
  if (!["https://predict-anywhere.don-rail-a217ad.workers.dev","http://127.0.0.1:4173"].includes(location.origin)) return;
  // This public address is a panel label. Wallet authorization stays on the companion.
  function sync() {
    let saved;
    try {saved = JSON.parse(localStorage.getItem("predict-wallet"));} catch {return;}
    const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(saved?.address || "") ? saved.address : null;
    void chrome.runtime.sendMessage({type:"wallet-display",address}).catch(()=>{});
  }
  window.addEventListener("predict-wallet-change",sync);
  window.addEventListener("storage",e=>{if (!e.key || e.key==="predict-wallet") sync();});
  sync();
})();
