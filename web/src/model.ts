// Plain-JS forward pass for the MLP exported by ml/train.py (no ML runtime needed).

export interface Layer { W: number[][]; b: number[] } // W[out][in]
export interface ModelJson {
  letters: string[];
  featureDim: number;
  mean: number[];
  scale: number[];
  layers: Layer[];
}

export class Mlp {
  constructor(readonly json: ModelJson) {
    if (json.mean.length !== json.featureDim) throw new Error("model: bad mean length");
  }

  get letters(): string[] { return this.json.letters; }

  /** Class probabilities for one feature vector. */
  predict(x: ArrayLike<number>): Float64Array {
    const { mean, scale, layers } = this.json;
    let h = new Float64Array(mean.length);
    for (let i = 0; i < h.length; i++) h[i] = (x[i] - mean[i]) / (scale[i] || 1);
    layers.forEach((layer, li) => {
      const next = new Float64Array(layer.b.length);
      for (let o = 0; o < next.length; o++) {
        const row = layer.W[o];
        let acc = layer.b[o];
        for (let i = 0; i < h.length; i++) acc += row[i] * h[i];
        next[o] = li < layers.length - 1 ? Math.max(0, acc) : acc;
      }
      h = next;
    });
    return softmax(h);
  }
}

export function softmax(z: Float64Array): Float64Array {
  let m = -Infinity;
  for (const v of z) m = Math.max(m, v);
  const e = new Float64Array(z.length);
  let sum = 0;
  for (let i = 0; i < z.length; i++) { e[i] = Math.exp(z[i] - m); sum += e[i]; }
  for (let i = 0; i < z.length; i++) e[i] /= sum;
  return e;
}

export function argmax(p: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
  return best;
}

export async function loadModel(url = "/model/isl_mlp.json"): Promise<Mlp> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model download failed (${res.status})`);
  return new Mlp((await res.json()) as ModelJson);
}
