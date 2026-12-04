const dialog = document.getElementById("order-window");
const content = dialog.querySelector(".ticket");
const close = dialog.querySelector("button");
let instance, generation = 0;
async function openTicket(trigger) {
  if (dialog.open) return;
  const current = ++generation;
  const loading = document.createElement("p");
  loading.className = "ticket-loading";
  loading.setAttribute("role","status");
  loading.textContent = "Loading order…";
  content.replaceChildren(loading);
  dialog.showModal();
  try {
    const {mountTicket} = await import("./trade.js");
    if (current !== generation || !dialog.open) return;
    const params = new URLSearchParams({market:trigger.dataset.market,side:trigger.dataset.side || ""});
    instance = mountTicket(content,params);
    content.querySelector(".back").hidden = true;
  } catch {content.textContent = "The order form could not load. Close and try again.";}
}
document.addEventListener("click",event => {
  const trigger = event.target.closest(".pa-results button[data-market]");
  if (trigger) void openTicket(trigger);
});
function requestClose() {
  if (!instance || instance.canClose()) dialog.close();
}
close.onclick = requestClose;
dialog.addEventListener("cancel",event => {event.preventDefault();requestClose();});
dialog.addEventListener("click",event => {if (event.target === dialog) requestClose();});
dialog.addEventListener("close",() => {
  generation++;
  instance?.dispose();
  instance=undefined;
  content.replaceChildren();
});
