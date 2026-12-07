// Self-host MediaPipe's WASM runtime so the app doesn't depend on a CDN at runtime.
// Only the classic (non-module) build is loaded by FilesetResolver.forVisionTasks(),
// so we skip the ~15 MB "module" variant.
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
const src = new URL("../node_modules/@mediapipe/tasks-vision/wasm/", import.meta.url);
const dst = new URL("../public/mediapipe/wasm/", import.meta.url);
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  copyFileSync(new URL(f, src), new URL(f, dst));
}
console.log("copied MediaPipe wasm ->", dst.pathname);
