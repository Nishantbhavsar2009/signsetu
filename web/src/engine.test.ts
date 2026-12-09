import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDED_MIN_P, Recognizer, guidedPick, restrictTo, topK } from "./engine";
import type { Hand } from "./features";
import { Mlp, type ModelJson } from "./model";
import { hit, newGame, pick, skip, useHint, POINTS } from "./game";
import fixtures from "./eval/fixtures.json";
import metrics from "./eval/metrics.json";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const model = new Mlp(read("../public/model/isl_mlp.json") as ModelJson);
const poses = read("../public/model/ref_poses.json") as Record<string, Hand[]>;

describe("Recognizer", () => {
  it("returns null with no hands", () => {
    expect(new Recognizer(model).classify([])).toBeNull();
  });

  it("matches sklearn's top guess on the exported fixtures", () => {
    const rec = new Recognizer(model);
    for (const fx of fixtures) {
      const r = rec.classify(fx.hands as Hand[])!;
      const want = fx.probs.indexOf(Math.max(...fx.probs));
      expect(r.top[0].letter).toBe(want);
      expect(r.probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(r.z).toHaveLength(154);
    }
  });

  it("orders hands itself, so input order doesn't matter", () => {
    const two = fixtures.find((f) => f.hands.length === 2);
    if (!two) return;
    const rec = new Recognizer(model);
    const a = rec.classify(two.hands as Hand[])!;
    const b = rec.classify([...(two.hands as Hand[])].reverse())!;
    expect(Array.from(b.probs)).toEqual(Array.from(a.probs));
  });

  it("recognises most of the reference poses used by the demo", () => {
    const rec = new Recognizer(model);
    const letters = Object.keys(poses);
    const right = letters.filter((l) => model.letters[rec.classify(poses[l])!.top[0].letter] === l);
    expect(letters).toHaveLength(26);
    // poses are real training rows, so nearly all should be recognised
    expect(right.length).toBeGreaterThanOrEqual(24);
    // every letter in the demo word must work, or the demo would mislead
    for (const c of "NAMASTE") expect(right).toContain(c);
  });

  it("calibration samples pull a pose toward the taught letter", () => {
    const base = new Recognizer(model);
    const hands = poses["M"];
    const r0 = base.classify(hands)!;
    const n = model.letters.indexOf("N");
    // teach "N" with this exact pose: N should now win
    const taught = new Recognizer(model, new Map([[n, [Float64Array.from(r0.z)]]])); // one letter only
    expect(taught.classify(hands)!.top[0].letter).toBe(n);
  });
});

describe("guidedPick / topK", () => {
  const p = Float64Array.from({ length: 26 }, (_, i) => (i === 3 ? 0.5 : i === 7 ? 0.3 : 0.2 / 24));

  it("topK sorts by probability", () => {
    expect(topK(p, 2).map((g) => g.letter)).toEqual([3, 7]);
  });
  it("accepts the target when it's a close second guess", () => {
    expect(guidedPick(p, 7).letter).toBe(7);
  });
  it("reports the real top guess when the target is far behind", () => {
    expect(guidedPick(p, 12).letter).toBe(3);
  });
  it("doesn't accept a weak second guess", () => {
    const q = Float64Array.from({ length: 26 }, (_, i) => (i === 3 ? 0.85 : i === 7 ? GUIDED_MIN_P - 0.05 : 0));
    expect(guidedPick(q, 7).letter).toBe(3);
  });
  it("restrictTo keeps only the pool and renormalises", () => {
    const r = restrictTo(p, [7, 12]);
    expect(r[3]).toBe(0);
    expect(r[7] + r[12]).toBeCloseTo(1, 9);
    expect(guidedPick(r, null).letter).toBe(7);
  });
  it("without a target it's plain argmax", () => {
    expect(guidedPick(p, null)).toEqual({ letter: 3, p: 0.5 });
  });
});

describe("practice game rules", () => {
  const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };

  it("never repeats the same letter twice in a row", () => {
    let prev: string | null = null;
    const rnd = seq([0.1, 0.1, 0.9, 0.5, 0.1]);
    for (let i = 0; i < 50; i++) { const c = pick(["A", "B", "C"], prev, rnd); expect(c).not.toBe(prev); prev = c; }
  });
  it("scores 2 plain, 1 with hint, tracks streaks and skips", () => {
    let g = newGame(["A", "B"], seq([0]));
    g = hit(g);
    expect(g.score).toBe(POINTS.plain);
    g = useHint(g); g = hit(g);
    expect(g.score).toBe(POINTS.plain + POINTS.hint);
    expect(g.streak).toBe(2);
    g = skip(g);
    expect(g.streak).toBe(0);
    expect(g.bestStreak).toBe(2);
    expect(g.skipped).toBe(1);
  });
  it("refuses an empty pool", () => {
    expect(() => newGame([])).toThrow();
  });
});

describe("published metrics", () => {
  const m = metrics as any;
  it("has a held-out test signer that was never trained on", () => {
    expect(m.model_B_shipped.train_sources.join(" ")).not.toMatch(/atharva/i);
    expect(m.model_B_shipped.test.source).toMatch(/atharva/i);
    expect(m.model_B_shipped.test.confusion).toHaveLength(26);
  });
  it("starter set was chosen from dev data and has 10 letters", () => {
    expect(m.starter.letters).toHaveLength(10);
    expect(m.starter.rule).toMatch(/dev/);
  });
});
