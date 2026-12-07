// Draws MediaPipe hand skeletons. Used for the live overlay and for the
// reference shapes (rendered from real dataset landmarks, so no copied images).
import type { Hand } from "./features";

export const BONES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const HAND_COLOURS = ["#ff8a3d", "#38bdf8"];

export interface DrawOpts { mirror?: boolean; colours?: string[]; lineWidth?: number; fit?: boolean; pad?: number }

/** Draw hands in normalised image coordinates onto a canvas (CSS-pixel sized). */
export function drawHands(canvas: HTMLCanvasElement, hands: Hand[], o: DrawOpts = {}): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (hands.length === 0) return;

  let tx = (x: number) => x * w, ty = (y: number) => y * h;
  if (o.fit) {
    // scale the pose to fill the canvas, keeping aspect ratio
    const pts = hands.flat();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = o.pad ?? 0.12;
    const s = Math.min((w * (1 - 2 * pad)) / Math.max(maxX - minX, 1e-3), (h * (1 - 2 * pad)) / Math.max(maxY - minY, 1e-3));
    const ox = (w - s * (maxX - minX)) / 2, oy = (h - s * (maxY - minY)) / 2;
    tx = (x) => ox + (x - minX) * s; ty = (y) => oy + (y - minY) * s;
  }
  const X = o.mirror ? (x: number) => w - tx(x) : tx;
  const colours = o.colours ?? HAND_COLOURS;
  ctx.lineCap = "round";
  hands.forEach((hand, hi) => {
    const c = colours[hi % colours.length];
    ctx.strokeStyle = c;
    ctx.lineWidth = o.lineWidth ?? 3;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      ctx.moveTo(X(hand[a][0]), ty(hand[a][1]));
      ctx.lineTo(X(hand[b][0]), ty(hand[b][1]));
    }
    ctx.stroke();
    ctx.fillStyle = c;
    for (const p of hand) {
      ctx.beginPath();
      ctx.arc(X(p[0]), ty(p[1]), (o.lineWidth ?? 3) * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Ring element: progress 0..1 fills the ring; confidence sets its colour band. */
export function ringSvg(): string {
  return `<svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
    <circle class="ring-track" cx="60" cy="60" r="52" />
    <circle class="ring-fill" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 60 60)" />
  </svg>`;
}

export function setRing(root: Element, progress: number, conf: number): void {
  const fill = root.querySelector<SVGCircleElement>(".ring-fill");
  if (!fill) return;
  const pct = Math.max(0, Math.min(1, progress)) * 100;
  fill.setAttribute("stroke-dasharray", `${pct.toFixed(1)} 100`);
  fill.dataset.band = conf >= 0.8 ? "high" : conf >= 0.55 ? "mid" : "low";
}
