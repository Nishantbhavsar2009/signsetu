import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURE_DIM, features, orderHands, type Hand } from "./features";
import { Mlp, argmax, type ModelJson } from "./model";
import fixtures from "./eval/fixtures.json";

const model = new Mlp(JSON.parse(readFileSync(new URL("../public/model/isl_mlp.json", import.meta.url), "utf8")) as ModelJson);

describe("feature parity with ml/features.py", () => {
  it("has the same length", () => expect(FEATURE_DIM).toBe(154));

  fixtures.forEach((fx, i) => {
    it(`fixture ${i} (${fx.hands.length} hand${fx.hands.length > 1 ? "s" : ""}) matches Python features`, () => {
      const f = features(fx.hands as Hand[]);
      fx.features.forEach((v, k) => expect(f[k]).toBeCloseTo(v, 6));
    });
    it(`fixture ${i} gives the same probabilities as sklearn`, () => {
      const p = model.predict(features(fx.hands as Hand[]));
      expect(argmax(p)).toBe(argmax(fx.probs));
      fx.probs.forEach((v, k) => expect(p[k]).toBeCloseTo(v, 3));
    });
  });

  it("orders hands by wrist x", () => {
    const h = (x: number): Hand => Array.from({ length: 21 }, (_, i) => [x + i * 0.001, 0.5 + i * 0.01, 0]);
    const [a, b] = orderHands([h(0.7), h(0.2)]);
    expect(a[0][0]).toBe(0.2);
    expect(b[0][0]).toBe(0.7);
  });

  it("is invariant to hand position and size in the frame", () => {
    const fx = fixtures.find((f) => f.hands.length === 1) ?? fixtures[0];
    const hand = fx.hands[0] as Hand;
    const moved = hand.map(([x, y, z]) => [x * 0.5 + 0.2, y * 0.5 + 0.1, z * 0.5] as [number, number, number]);
    const f1 = features([hand]);
    const f2 = features([moved]);
    f1.forEach((v, k) => expect(f2[k]).toBeCloseTo(v, 6));
  });
});
