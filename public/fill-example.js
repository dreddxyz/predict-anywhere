import {mountFillPanel,publicOrder} from "./fill-panel.js";
const root=document.querySelector("#public-fill");
const disclosure=root.closest("details");
if (location.hash === "#live-markets" && new URLSearchParams(location.search).get("verify") === "fill") {
  disclosure.open=true;
}
let dispose;
function sync() {
  dispose?.();
  dispose=disclosure.open ? mountFillPanel(root,publicOrder,true) : undefined;
}
disclosure.addEventListener("toggle",sync);
sync();
