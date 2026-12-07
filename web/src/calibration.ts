// "Teach it your hands": a nearest-neighbour layer over the user's own samples.
// Mirrored exactly in ml/train.py (calibrate_probs) so the uplift we report is
// measured with the same maths that runs in the browser.
//
// Only letters the user has taught are touched: the probability mass the base
// model gives to those letters is re-shared using the user's samples. Untaught
// letters keep exactly the base model's probability.

export const CAL_ALPHA = 0.7;
export const CAL_TAU = 0.1; // tuned on the dev signer only (ml/tune_calibration.py)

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
  const out = Float64Array.from(p);
  let mass = 0;
  const w = new Map<number, number>();
  let wsum = 0;
  for (const [l, s] of taught) {
    mass += p[l];
    let d = Infinity;
    for (const v of s) d = Math.min(d, dist(z, v));
    const e = Math.exp(-d / tau);
    w.set(l, e);
    wsum += e;
  }
  for (const [l] of taught) {
    const knn = wsum > 0 ? (w.get(l) ?? 0) / wsum : 0;
    out[l] = (1 - alpha) * p[l] + alpha * knn * mass;
  }
  return out;
}

// ---- persistence (landmark-derived numbers only; never images) ----
const KEY = "signsetu.calibration.v1";

export function saveSamples(s: Samples, storage: Storage = localStorage): void {
  const obj: Record<string, number[][]> = {};
  for (const [l, v] of s) obj[l] = v.map((a) => Array.from(a, (x) => Math.round(x * 1e4) / 1e4));
  storage.setItem(KEY, JSON.stringify(obj));
}

export function loadSamples(storage: Storage = localStorage): Samples {
  const s: Samples = new Map();
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return s;
    const obj = JSON.parse(raw) as Record<string, number[][]>;
    for (const [k, v] of Object.entries(obj)) {
      const l = Number(k);
      if (Number.isInteger(l) && l >= 0 && l < 26 && Array.isArray(v)) s.set(l, v.map((a) => Float64Array.from(a)));
    }
  } catch {
    storage.removeItem(KEY);
  }
  return s;
}

export function clearSamples(storage: Storage = localStorage): void {
  storage.removeItem(KEY);
}
