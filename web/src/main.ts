import "./style.css";
import { q, type Ctx, type View, type ViewInstance } from "./app";
import { loadSamples } from "./calibration";
import { Recognizer } from "./engine";
import type { Hand } from "./features";
import { CameraError, CameraSource, DemoSource, loadLandmarker, openCamera, type FrameSource, type HandFrame } from "./hands";
import { loadModel } from "./model";
import { drawHands } from "./skeleton";
import { aboutView } from "./views/about";
import { accuracyView } from "./views/accuracy";
import { familyView } from "./views/family";
import { practiceView } from "./views/practice";
import { spellView } from "./views/spell";
import { teachView } from "./views/teach";

const ROUTES: Record<string, View> = {
  "": spellView, practice: practiceView, teach: teachView, family: familyView, accuracy: accuracyView, about: aboutView,
};

const main = q(document, "#main");
const viewEl = q(document, "#view");
const stage = q(document, "#stage");
const video = q<HTMLVideoElement>(document, "#video");
const overlay = q<HTMLCanvasElement>(document, "#overlay");
const stageMsg = q(document, "#stage-msg");
const btnCamera = q<HTMLButtonElement>(document, "#btn-camera");
const btnDemo = q<HTMLButtonElement>(document, "#btn-demo");
const btnStop = q<HTMLButtonElement>(document, "#btn-stop");
const handStatus = q(document, "#hand-status");
const fpsEl = q(document, "#fps");
const badge = q(document, "#source-badge");
const loadBox = q(document, "#load-progress");
const loadText = q(document, "#load-text");
const srAnnounce = q(document, "#sr-announce");

let source: FrameSource | null = null;
let current: ViewInstance | null = null;
let ctx: Ctx | null = null;
let lastHandCount = -1;
let frames = 0, fpsT = performance.now();

function announce(msg: string): void {
  srAnnounce.textContent = "";
  // re-set on the next frame so repeated identical messages are still read out
  requestAnimationFrame(() => { srAnnounce.textContent = msg; });
}

function setHandStatus(n: number): void {
  if (n === lastHandCount) return;
  lastHandCount = n;
  handStatus.textContent = n === 0 ? "No hand in view" : n === 1 ? "1 hand seen" : "2 hands seen";
  handStatus.dataset.state = n === 0 ? "warn" : "ok";
}

function onFrame(f: HandFrame): void {
  if (!ctx) return;
  drawHands(overlay, f.hands, { mirror: true, lineWidth: 3 });
  setHandStatus(f.hands.length);
  frames++;
  const now = performance.now();
  if (now - fpsT > 1000) { fpsEl.textContent = `${Math.round((frames * 1000) / (now - fpsT))} fps`; frames = 0; fpsT = now; }
  current?.onFrame?.(ctx.rec.classify(f.hands), f.t);
}

function stopSource(): void {
  source?.stop();
  source = null;
  drawHands(overlay, [], {});
  stageMsg.hidden = false;
  badge.hidden = true;
  btnStop.hidden = true;
  handStatus.textContent = "Camera off"; handStatus.dataset.state = ""; lastHandCount = -1;
  fpsEl.textContent = "";
}

let startGen = 0; // bumps whenever a pending camera start becomes obsolete

function cancelPendingStart(): void {
  startGen++;
  btnCamera.disabled = btnDemo.disabled = false;
  loadBox.hidden = true;
}

async function startCamera(): Promise<void> {
  stopSource();
  const gen = ++startGen;
  btnCamera.disabled = btnDemo.disabled = true;
  loadBox.hidden = false;
  loadText.textContent = "Loading the hand tracker (about 23 MB the first time, then cached)…";
  // allSettled: whichever finishes first, we always get hold of the stream so it can be stopped
  const [cam, lmRes] = await Promise.allSettled([openCamera(video), loadLandmarker()]);
  const stream = cam.status === "fulfilled" ? cam.value : null;
  const release = () => { stream?.getTracks().forEach((t) => t.stop()); if (video.srcObject === stream) video.srcObject = null; };
  if (gen !== startGen) { release(); return; } // user navigated away / started a demo meanwhile
  btnCamera.disabled = btnDemo.disabled = false;
  if (cam.status === "rejected" || lmRes.status === "rejected") {
    release();
    const e = cam.status === "rejected" ? cam.reason : (lmRes as PromiseRejectedResult).reason;
    const msg = e instanceof CameraError
      ? ({ denied: "Camera permission was blocked. Allow the camera in your browser's site settings, or watch the demo instead.",
           notfound: "No camera found. You can still watch the demo, read the accuracy page, or make a family card.",
           busy: "Your camera is busy in another app. Close it and try again.",
           unsupported: "This browser can't open a camera here. Try Chrome, Edge, Firefox or Safari over HTTPS.",
           other: `Couldn't start the camera: ${e.message}` } as const)[e.reason]
      : `Couldn't load the hand tracker: ${(e as Error)?.message ?? e}. Check your connection and try again.`;
    loadText.textContent = msg;
    announce(msg);
    return;
  }
  source = new CameraSource(video, stream!, lmRes.value, onFrame);
  loadBox.hidden = true;
  stageMsg.hidden = true;
  btnStop.hidden = false;
  btnStop.textContent = "Stop camera";
  handStatus.textContent = "Looking for hands…";
  announce("Camera on. Show your hands.");
}

function startDemo(word: string): void {
  cancelPendingStart();
  stopSource();
  if (!ctx) return;
  stageMsg.hidden = true;
  badge.hidden = false;
  badge.textContent = `Demo: replaying recorded landmarks for "${word}"`;
  btnStop.hidden = false;
  btnStop.textContent = "Stop demo";
  announce(`Demo: spelling ${word} from recorded hand landmarks`);
  source = new DemoSource(word, ctx.poses, onFrame, () => {
    announce("Demo finished.");
    stopSource();
    btnStop.textContent = "Stop camera";
  });
}

function route(): void {
  if (!ctx) return;
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const view = ROUTES[path] ?? spellView;
  ctx.params = new URLSearchParams(query);
  current?.destroy?.();
  viewEl.innerHTML = "";
  stage.hidden = !view.camera;
  main.classList.toggle("with-stage", view.camera);
  if (!view.camera) { cancelPendingStart(); stopSource(); }
  current = view.mount(viewEl, ctx);
  document.title = view === spellView ? "SignSetu: learn ISL fingerspelling with your webcam" : `${view.title} · SignSetu`;
  document.querySelectorAll("nav a").forEach((a) => {
    const href = a.getAttribute("href")!.replace(/^#\/?/, "");
    if (href === path) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

async function boot(): Promise<void> {
  viewEl.innerHTML = `<p class="card" role="status">Loading SignSetu…</p>`;
  try {
    const [model, poses] = await Promise.all([
      loadModel(new URL("model/isl_mlp.json", document.baseURI).href),
      fetch(new URL("model/ref_poses.json", document.baseURI).href).then((r) => {
        if (!r.ok) throw new Error(`reference shapes failed (${r.status})`);
        return r.json() as Promise<Record<string, Hand[]>>;
      }),
    ]);
    ctx = { rec: new Recognizer(model, loadSamples()), poses, announce, source: () => source?.kind ?? null, startDemo, params: new URLSearchParams() };
  } catch (e) {
    viewEl.innerHTML = `<div class="card" role="alert"><h1>SignSetu couldn't load</h1><p>${String((e as Error)?.message ?? e).replace(/</g, "&lt;")}</p><p>Check your connection and reload the page.</p></div>`;
    return;
  }
  btnCamera.onclick = () => void startCamera();
  btnDemo.onclick = () => startDemo("NAMASTE");
  btnStop.onclick = () => { stopSource(); btnStop.textContent = "Stop camera"; };
  window.addEventListener("hashchange", () => { route(); main.focus({ preventScroll: true }); });
  // Skip link: move focus to the content without touching the hash router.
  q<HTMLAnchorElement>(document, ".skip").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
  route();
  // Test hook (only with ?test in the URL): feed fixture landmarks through the live pipeline.
  if (new URLSearchParams(location.search).has("test")) {
    (window as unknown as Record<string, unknown>).__signsetu = {
      feed: (hands: Hand[], t: number) => onFrame({ t, hands }),
      letters: ctx.rec.letters,
      poses: ctx.poses,
    };
  }
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("SW", e)); });
}

void boot();
