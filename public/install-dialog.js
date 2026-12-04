const install = document.getElementById("install");
function openInstall() {
  if (!install.open) install.showModal();
}
if (!("commandForElement" in HTMLButtonElement.prototype)) {
  for (const trigger of document.querySelectorAll("[data-install]")) trigger.onclick=openInstall;
  install.querySelector(".modal-x").onclick = () => install.close();
}
install.addEventListener("click",event=>{if (event.target===install) install.close();});
function checkInstallLink() {if (location.hash==="#install") openInstall();}
window.addEventListener("hashchange",checkInstallLink);
checkInstallLink();
