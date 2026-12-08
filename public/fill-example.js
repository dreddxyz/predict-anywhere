import {mountFillPanel,publicOrder} from "./fill-panel.js";
const root=document.querySelector("#public-fill");
const disclosure=root.closest("details");
let dispose;
function sync() {
  dispose?.();
  dispose=disclosure.open ? mountFillPanel(root,publicOrder,true) : undefined;
}
disclosure.addEventListener("toggle",sync);
sync();
