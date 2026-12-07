// Frame sources: the real webcam (MediaPipe Hand Landmarker, in-browser WASM)
// and a demo replay of dataset landmarks for people without a camera.
import type { Hand } from "./features";

export interface HandFrame { t: number; hands: Hand[] }
export type FrameHandler = (f: HandFrame) => void;

export interface FrameSource {
  readonly kind: "camera" | "demo";
  stop(): void;
}

type Landmarker = import("@mediapipe/tasks-vision").HandLandmarker;
let landmarkerPromise: Promise<Landmarker> | null = null;

/** Loads MediaPipe once. GPU delegate first, CPU fallback (some GPUs/browsers refuse WebGL2). */
export function loadLandmarker(): Promise<Landmarker> {
  landmarkerPromise ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks(new URL("mediapipe/wasm", document.baseURI).href);
    const opts = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: new URL("model/hand_landmarker.task", document.baseURI).href, delegate },
      runningMode: "VIDEO" as const,
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      return await HandLandmarker.createFromOptions(fileset, opts("GPU"));
    } catch (e) {
      console.warn("GPU delegate failed, using CPU", e);
      return await HandLandmarker.createFromOptions(fileset, opts("CPU"));
    }
  })();
  landmarkerPromise.catch(() => { landmarkerPromise = null; });
  return landmarkerPromise;
}

export class CameraError extends Error {
  constructor(readonly reason: "unsupported" | "denied" | "notfound" | "busy" | "other", message: string) {
    super(message);
  }
}

export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("unsupported", "This browser can't use a camera here (it needs HTTPS and a modern browser).");
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    return stream;
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") throw new CameraError("denied", "Camera permission was blocked.");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraError("notfound", "No camera was found.");
    if (name === "NotReadableError") throw new CameraError("busy", "The camera is being used by another app.");
    throw new CameraError("other", (e as Error)?.message ?? "Couldn't start the camera.");
  }
}

/** Runs the landmarker once per new video frame; pauses while the tab is hidden. */
export class CameraSource implements FrameSource {
  readonly kind = "camera";
  private stopped = false;
  private lastVideoTime = -1;
  private rafId = 0;

  constructor(private video: HTMLVideoElement, private stream: MediaStream, private lm: Landmarker, private onFrame: FrameHandler) {
    this.schedule();
  }

  private schedule(): void {
    if (this.stopped) return;
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => this.tick());
    else this.rafId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    if (this.stopped) return;
    if (!document.hidden && this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const t = performance.now();
      try {
        const res = this.lm.detectForVideo(this.video, t);
        const hands = (res.landmarks ?? []).slice(0, 2).map((h) => h.map((p) => [p.x, p.y, p.z] as [number, number, number]));
        this.onFrame({ t, hands });
      } catch (e) {
        console.error("detectForVideo failed", e);
      }
    }
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.rafId);
    this.stream.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
  }
}

/**
 * Demo replay: feeds real dataset landmark poses (one per letter, from the
 * training set) through the SAME features -> MLP -> smoother pipeline, with a
 * little jitter and a short "hands down" gap between letters. It shows how the
 * app behaves; it is not a measurement of accuracy.
 */
export class DemoSource implements FrameSource {
  readonly kind = "demo";
  private timer = 0;
  private stopped = false;

  constructor(word: string, poses: Record<string, Hand[]>, private onFrame: FrameHandler, onDone?: () => void,
    holdMs = 1100, gapMs = 450, fps = 30) {
    const letters = [...word.toUpperCase()].filter((c) => poses[c]);
    const schedule: Array<{ until: number; hands: Hand[] }> = [];
    let t = 600;
    schedule.push({ until: t, hands: [] });
    for (const c of letters) {
      t += holdMs; schedule.push({ until: t, hands: poses[c] });
      t += gapMs; schedule.push({ until: t, hands: [] });
    }
    const start = performance.now();
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const step = () => {
      if (this.stopped) return;
      const now = performance.now();
      const el = now - start;
      const seg = schedule.find((s) => el < s.until);
      if (!seg) { onDone?.(); return; }
      const hands = seg.hands.map((h) => h.map(([x, y, z]) => [x + rnd() * 0.004, y + rnd() * 0.004, z ?? 0] as [number, number, number]));
      this.onFrame({ t: now, hands });
      this.timer = window.setTimeout(step, 1000 / fps);
    };
    step();
  }

  stop(): void { this.stopped = true; clearTimeout(this.timer); }
}
