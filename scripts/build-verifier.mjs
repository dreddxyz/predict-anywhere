import { spawnSync } from "node:child_process";
import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

export async function buildVerifier(root, output) {
  const args = ["build","--locked","--release","--target","wasm32-unknown-unknown","--target-dir","target","-p","fill-verifier"];
  let run = spawnSync("cargo", args, {cwd:root, stdio:"inherit"});
  if (process.platform === "win32" && run.error?.code === "ENOENT") {
    // Let the user's default WSL distro find its rustup installation via the login shell.
    run = spawnSync("wsl", ["--exec","bash","-lc",'exec cargo "$@"',"cargo",...args], {cwd:root, stdio:"inherit"});
  }
  if (run.error || run.status !== 0) throw Error("Rust verifier build failed. Install rustup and the target in rust-toolchain.toml.");
  const dir = join(output, "verify");
  await mkdir(dir,{recursive:true});
  await copyFile(join(root,"target/wasm32-unknown-unknown/release/fill_verifier.wasm"),join(dir,"fill_verifier.wasm"));
}
