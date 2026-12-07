// Shared types + small helpers used by the views.
import type { Recognition, Recognizer } from "./engine";
import type { Hand } from "./features";
import { drawHands } from "./skeleton";

export interface Ctx {
  rec: Recognizer;
  poses: Record<string, Hand[]>;
  /** Screen-reader announcement (assertive). */
  announce(msg: string): void;
  /** Current frame source kind, or null when nothing is running. */
  source(): "camera" | "demo" | null;
  /** Replay dataset poses for a word through the live pipeline (no camera needed). */
  startDemo(word: string): void;
  /** Query parameters from the hash route, e.g. #/?word=MAA */
  params: URLSearchParams;
}

export interface ViewInstance {
  onFrame?(r: Recognition | null, t: number): void;
  destroy?(): void;
}

export interface View {
  title: string;
  camera: boolean; // show the camera stage next to this view
  mount(el: HTMLElement, ctx: Ctx): ViewInstance;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function lettersOnly(s: string): string {
  return s.toUpperCase().replace(/[^A-Z]/g, "");
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}

/** Render a reference pose (from dataset landmarks) into a canvas, mirrored like the selfie view. */
export function drawRef(canvas: HTMLCanvasElement, poses: Record<string, Hand[]>, letter: string): void {
  const p = poses[letter];
  if (!p) return;
  drawHands(canvas, p, { fit: true, mirror: true, lineWidth: 3 });
}

export function q<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}
