// Hands -> letter probabilities. Pure (no DOM), so it's unit-tested directly.
import { calibrate, standardise, type Samples } from "./calibration";
import { features, orderHands, type Hand } from "./features";
import { argmax, type Mlp } from "./model";

export interface Guess { letter: number; p: number }
export interface Recognition {
  hands: Hand[];          // ordered by wrist x
  probs: Float64Array;    // after calibration (if any)
  z: Float64Array;        // standardised features (what calibration samples store)
  top: Guess[];           // best 3
}

export class Recognizer {
  constructor(readonly model: Mlp, public samples: Samples = new Map()) {}

  get letters(): string[] { return this.model.letters; }

  classify(rawHands: Hand[]): Recognition | null {
    if (rawHands.length === 0) return null;
    const hands = orderHands(rawHands);
    const f = features(hands);
    const z = standardise(f, this.model.json.mean, this.model.json.scale);
    const probs = calibrate(this.model.predict(f), z, this.samples);
    return { hands, probs, z, top: topK(probs, 3) };
  }
}

export function topK(p: ArrayLike<number>, k: number): Guess[] {
  return Array.from(p, (v, i) => ({ letter: i, p: v }))
    .sort((a, b) => b.p - a.p)
    .slice(0, k);
}

/** Keep only the given letters' probabilities and renormalise (the practice game's letter pool). */
export function restrictTo(p: ArrayLike<number>, allowed: number[]): Float64Array {
  const out = new Float64Array(p.length);
  if (allowed.length === 0 || allowed.length === p.length) { out.set(Array.from(p)); return out; }
  let sum = 0;
  for (const i of allowed) sum += p[i];
  for (const i of allowed) out[i] = sum > 0 ? p[i] / sum : 1 / allowed.length;
  return out;
}

/** Minimum probability for the target letter to be accepted when it's the 2nd guess. */
export const GUIDED_MIN_P = 0.2;

/**
 * Guided mode (spell-your-name, practice): when we know which letter the learner
 * is aiming for, accept it if it's the model's 1st guess, or its 2nd guess with
 * at least GUIDED_MIN_P probability. Otherwise report the model's real top guess,
 * so a wrong hand shape is still shown as wrong.
 */
export function guidedPick(probs: ArrayLike<number>, target: number | null): Guess {
  const top = topK(probs, 2);
  if (target !== null && top[1] && top[1].letter === target && top[1].p >= GUIDED_MIN_P) {
    // report the combined confidence of the two guesses the learner is between
    return { letter: target, p: Math.min(1, top[0].p + top[1].p) };
  }
  const best = argmax(probs);
  return { letter: best, p: probs[best] };
}
