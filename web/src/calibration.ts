// "Teach it your hands": a nearest-neighbour layer over the user's own samples.
// Mirrored exactly in ml/train.py (calibrate_probs) so the uplift we report is
// measured with the same maths that runs in the browser.
//
// For each taught letter l, s_l = exp(-d_l / tau), where d_l is the distance to the
// user's closest sample of l (1 = identical, -> 0 when far away). If the s_l sum
// to more than 1, they're scaled down to sum to 1 (S = their sum, capped at 1). Then
//   out = (1 - alpha*S) * p + alpha * s
// so the result is still a probability distribution. A pose close to one of your
// samples pulls that letter up, even if it's the only letter you taught; a pose far
// from all your samples leaves the model's guess almost unchanged.

export const CAL_ALPHA = 0.85; // must equal ml/train.py; tuned on the dev signer only (ml/tune_calibration.py)
export const CAL_TAU = 0.2;

export type Samples = Map<number, Float64Array[]>; // letter index -> standardised feature vectors

export function standardise(x: ArrayLike<number>, mean: number[], scale: number[]): Float64Array {
  const z = new Float64Array(mean.length);
  for (let i = 0; i < z.length; i++) z[i] = (x[i] - mean[i]) / (scale[i] || 1);
  return z;
}

function dist(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s / a.length);
}

export function calibrate(p: Float64Array, z: Float64Array, samples: Samples, alpha = CAL_ALPHA, tau = CAL_TAU): Float64Array {
  const taught = [...samples.entries()].filter(([, s]) => s.length > 0);
  if (taught.length === 0) return p;
  const sim = new Map<number, number>();
  let S = 0;
  for (const [l, s] of taught) {
    let d = Infinity;
    for (const v of s) d = Math.min(d, dist(z, v));
    const e = Math.exp(-d / tau);
    sim.set(l, e);
    S += e;
  }
  const norm = S > 1 ? S : 1;
  const Sc = S / norm;
  const out = new Float64Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = (1 - alpha * Sc) * p[i];
  for (const [l, e] of sim) out[l] += (alpha * e) / norm;
  return out;
}

// ---- persistence (landmark-derived numbers only; never images) ----
// v2: calibration maths and model changed on 7 Dec, so old samples are not reused.
const KEY = "signsetu.calibration.v2";
export const SAMPLE_DIM = 154;
export const MAX_PER_LETTER = 15;

/** Returns false if the browser refused to store (private mode, quota). */
export function saveSamples(s: Samples, storage: Storage = localStorage): boolean {
  const obj: Record<string, number[][]> = {};
  for (const [l, v] of s) obj[l] = v.map((a) => Array.from(a, (x) => Math.round(x * 1e4) / 1e4));
  try { storage.setItem(KEY, JSON.stringify(obj)); return true; } catch { return false; }
}

export function loadSamples(storage: Storage = localStorage): Samples {
  const s: Samples = new Map();
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return s;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      const l = Number(k);
      if (!Number.isInteger(l) || l < 0 || l >= 26 || !Array.isArray(v)) continue;
      const ok = v.filter((a): a is number[] => Array.isArray(a) && a.length === SAMPLE_DIM && a.every((x) => typeof x === "number" && Number.isFinite(x)));
      if (ok.length) s.set(l, ok.slice(-MAX_PER_LETTER).map((a) => Float64Array.from(a)));
    }
  } catch {
    try { storage.removeItem(KEY); } catch { /* storage unavailable */ }
  }
  return s;
}

export function clearSamples(storage: Storage = localStorage): void {
  try { storage.removeItem(KEY); } catch { /* storage unavailable */ }
}
