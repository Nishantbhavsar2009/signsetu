// Turns noisy per-frame predictions into committed letters.
// A letter commits when it has been the steady top guess for `holdMs`.
// The same letter can only commit again after a "release": either a gap of at
// least `releaseMs` with no steady letter, or a different steady letter in
// between. So "ANNA" needs a deliberate drop-and-re-sign of the second N.

export interface Frame { t: number; letter: number | null; conf: number }

export interface SmootherOptions {
  window: number;    // frames in the vote
  minVotes: number;  // frames that must agree
  minConf: number;   // mean confidence of agreeing frames
  holdMs: number;    // steady time before commit
  releaseMs: number; // gap needed before the same letter can repeat
}

export const DEFAULTS: SmootherOptions = { window: 8, minVotes: 6, minConf: 0.55, holdMs: 650, releaseMs: 350 };

/** A pause in frames longer than this (camera stopped, tab hidden) starts afresh. */
export const STALE_MS = 1000;

export interface SmootherState {
  steady: number | null; // current steady letter (or null)
  steadyConf: number;
  progress: number;      // 0..1 towards commit (1 once committed)
  committed: number | null; // letter committed on THIS update
  blockedRepeat: boolean; // steady letter equals the last one and hasn't been released
}

export class Smoother {
  private frames: Frame[] = [];
  private steady: number | null = null;
  private steadySince = 0;
  private gapStart: number | null = null;
  private lastCommitted: number | null = null;
  private runCommitted = false;
  private runBlocked = false;
  private lastT: number | null = null;

  constructor(private readonly o: SmootherOptions = DEFAULTS) {}

  reset(): void {
    this.frames = [];
    this.steady = null;
    this.gapStart = null;
    this.lastCommitted = null;
    this.runCommitted = false;
    this.runBlocked = false;
    this.lastT = null;
  }

  /** Forget the last committed letter (e.g. after the user deletes it). */
  forgetLast(): void { this.lastCommitted = null; this.runBlocked = false; }

  private vote(): { letter: number | null; conf: number } {
    const counts = new Map<number, { n: number; c: number }>();
    for (const fr of this.frames) {
      if (fr.letter === null) continue;
      const e = counts.get(fr.letter) ?? { n: 0, c: 0 };
      e.n++; e.c += fr.conf;
      counts.set(fr.letter, e);
    }
    let best: number | null = null, bestN = 0, bestConf = 0;
    for (const [l, e] of counts) if (e.n > bestN) { best = l; bestN = e.n; bestConf = e.c / e.n; }
    return best !== null && bestN >= this.o.minVotes && bestConf >= this.o.minConf
      ? { letter: best, conf: bestConf }
      : { letter: null, conf: 0 };
  }

  push(f: Frame): SmootherState {
    if (this.lastT !== null && f.t - this.lastT > STALE_MS) this.reset();
    this.lastT = f.t;
    this.frames.push(f);
    if (this.frames.length > this.o.window) this.frames.shift();
    const { letter: now, conf } = this.vote();

    if (now !== this.steady) {
      if (now === null) {
        this.gapStart = f.t;
      } else {
        // a new steady run begins
        const prev = this.steady;
        const gap = this.gapStart === null ? 0 : f.t - this.gapStart;
        const released = prev !== null ? prev !== now : gap >= this.o.releaseMs;
        this.runBlocked = now === this.lastCommitted && !released;
        this.gapStart = null;
      }
      this.steady = now;
      this.steadySince = f.t;
      this.runCommitted = false;
    }

    if (now === null) return { steady: null, steadyConf: 0, progress: 0, committed: null, blockedRepeat: false };

    const progress = Math.min(1, (f.t - this.steadySince) / this.o.holdMs);
    let committed: number | null = null;
    if (progress >= 1 && !this.runCommitted && !this.runBlocked) {
      committed = now;
      this.lastCommitted = now;
      this.runCommitted = true;
    }
    return {
      steady: now,
      steadyConf: conf,
      progress: this.runCommitted ? 1 : this.runBlocked ? 0 : progress,
      committed,
      blockedRepeat: this.runBlocked,
    };
  }
}
