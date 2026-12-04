const install = document.getElementById("install");
const scroller = install.querySelector(".install-scroll");

let pagePosition;

function openInstall() {
  if (install.open) return;
  pagePosition = {left: window.scrollX, top: window.scrollY, behavior: "instant"};
  install.showModal();
  scroller.scrollTop = 0;
}
async function closeInstall() {
  if (!install.open || install.classList.contains("leaving")) return;
  const opacity = getComputedStyle(install).opacity;
  install.classList.add("leaving");
  // Keep the backdrop and the page's scroll lock until the fade finishes.
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const fade = install.animate([{opacity}, {opacity:0}], {duration:180, easing:"ease-out", fill:"forwards"});
    await fade.finished.catch(() => {});
    fade.cancel();
  }
  install.close();
  install.classList.remove("leaving");
  if (pagePosition) window.scrollTo(pagePosition);
}
for (const trigger of document.querySelectorAll("[data-install]")) {
  trigger.addEventListener("click", event => {
    event.preventDefault();
    openInstall();
  });
}
install.querySelector(".modal-x").addEventListener("click", closeInstall);
install.addEventListener("cancel", event => { event.preventDefault(); closeInstall(); });
install.addEventListener("click", event => { if (event.target === install) closeInstall(); });
function checkInstallLink() { if (location.hash === "#install") openInstall(); }
window.addEventListener("hashchange", checkInstallLink);
checkInstallLink();
