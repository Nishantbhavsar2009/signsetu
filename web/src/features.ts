// Port of ml/features.py. Keep the two in lock-step: features.test.ts checks
// this against fixture rows exported by the Python training script.

export type Point = [number, number, number];
export type Hand = Point[]; // 21 landmarks, normalised image coords

export const TIPS = [4, 8, 12, 16, 20] as const;
export const HAND_DIM = 63;
export const FEATURE_DIM = HAND_DIM * 2 + 2 + TIPS.length ** 2 + 1; // 154
export const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

export function handScale(h: Hand): number {
  const s = Math.hypot(h[9][0] - h[0][0], h[9][1] - h[0][1]);
  return s > 1e-6 ? s : 1e-6;
}

/** Smaller wrist x first (MediaPipe's handedness label is too noisy to rely on). */
export function orderHands(hands: Hand[]): Hand[] {
  if (hands.length === 2 && hands[1][0][0] < hands[0][0][0]) return [hands[1], hands[0]];
  return hands.slice(0, 2);
}

function writeHand(out: Float64Array, offset: number, h: Hand): void {
  const s = handScale(h);
  const [wx, wy, wz] = h[0];
  for (let i = 0; i < 21; i++) {
    out[offset + i * 3] = (h[i][0] - wx) / s;
    out[offset + i * 3 + 1] = (h[i][1] - wy) / s;
    out[offset + i * 3 + 2] = (h[i][2] - wz) / s;
  }
}

/** hands must already be ordered with orderHands. */
export function features(hands: Hand[]): Float64Array {
  const out = new Float64Array(FEATURE_DIM);
  if (hands.length === 0) return out;
  const a = hands[0];
  writeHand(out, 0, a);
  if (hands.length >= 2) {
    const b = hands[1];
    writeHand(out, HAND_DIM, b);
    const s = (handScale(a) + handScale(b)) / 2;
    const o = 2 * HAND_DIM;
    out[o] = (b[0][0] - a[0][0]) / s;
    out[o + 1] = (b[0][1] - a[0][1]) / s;
    let k = o + 2;
    for (const i of TIPS) {
      for (const j of TIPS) {
        out[k++] = Math.hypot(a[i][0] - b[j][0], a[i][1] - b[j][1]) / s;
      }
    }
    out[FEATURE_DIM - 1] = 1;
  }
  return out;
}
