// Set the fragment-selected mode before the browser paints either panel.
function syncLabMode() {
  document.documentElement.toggleAttribute("data-live-markets",location.hash === "#live-markets");
}
syncLabMode();
window.addEventListener("hashchange",syncLabMode);
