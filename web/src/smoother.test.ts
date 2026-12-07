import { describe, expect, it } from "vitest";
import { Smoother } from "./smoother";
import { calibrate, loadSamples, saveSamples, type Samples } from "./calibration";

const FPS = 30;
function feed(s: Smoother, seq: Array<[number | null, number]>, t0 = 0) {
  // seq: [letter, durationMs]
  const commits: number[] = [];
  let t = t0;
  for (const [letter, ms] of seq) {
    const end = t + ms;
    for (; t < end; t += 1000 / FPS) {
      const st = s.push({ t, letter, conf: letter === null ? 0 : 0.9 });
      if (st.committed !== null) commits.push(st.committed);
    }
  }
  return { commits, t };
}

describe("Smoother", () => {
  it("commits a letter held steadily", () => {
    expect(feed(new Smoother(), [[0, 1200]]).commits).toEqual([0]);
  });

  it("does not commit a brief flicker", () => {
    expect(feed(new Smoother(), [[0, 300], [null, 500]]).commits).toEqual([]);
  });

  it("commits a holding letter only once", () => {
    expect(feed(new Smoother(), [[1, 4000]]).commits).toEqual([1]);
  });

  it("spells a sequence of different letters", () => {
    expect(feed(new Smoother(), [[0, 1000], [13, 1000], [0, 1000]]).commits).toEqual([0, 13, 0]);
  });

  it("needs a release before repeating the same letter", () => {
    // a tiny dip (< releaseMs) is not enough
    expect(feed(new Smoother(), [[13, 1000], [null, 200], [13, 1000]]).commits).toEqual([13]);
    // a real drop is
    expect(feed(new Smoother(), [[13, 1000], [null, 700], [13, 1000]]).commits).toEqual([13, 13]);
  });

  it("ignores low-confidence frames", () => {
    const s = new Smoother();
    let c = 0;
    for (let t = 0; t < 2000; t += 33) if (s.push({ t, letter: 2, conf: 0.3 }).committed !== null) c++;
    expect(c).toBe(0);
  });

  it("tolerates a few noisy frames inside a steady hold", () => {
    const s = new Smoother();
    const commits: number[] = [];
    for (let i = 0; i < 60; i++) {
      const st = s.push({ t: i * 33, letter: i % 7 === 3 ? 5 : 4, conf: 0.9 });
      if (st.committed !== null) commits.push(st.committed);
    }
    expect(commits).toEqual([4]);
  });
});

describe("calibrate", () => {
  const p = Float64Array.from({ length: 26 }, (_, i) => (i === 0 ? 0.5 : i === 1 ? 0.3 : 0.2 / 24));

  it("returns the base probabilities when nothing is taught", () => {
    expect(calibrate(p, new Float64Array(4), new Map())).toBe(p);
  });

  it("leaves untaught letters unchanged and keeps total mass", () => {
    const z = Float64Array.from([1, 1, 1, 1]);
    const samples: Samples = new Map([[0, [Float64Array.from([5, 5, 5, 5])]], [1, [Float64Array.from([1, 1, 1, 1])]]]);
    const q = calibrate(p, z, samples);
    for (let i = 2; i < 26; i++) expect(q[i]).toBe(p[i]);
    expect(q.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    // user's own sample for letter 1 is an exact match, so 1 overtakes 0
    expect(q[1]).toBeGreaterThan(q[0]);
  });

  it("round-trips samples through storage and ignores junk", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    } as unknown as Storage;
    saveSamples(new Map([[3, [Float64Array.from([0.12345678, 2])]]]), storage);
    const back = loadSamples(storage);
    expect(back.get(3)?.[0][0]).toBeCloseTo(0.1235, 4);
    mem.set("signsetu.calibration.v1", "{not json");
    expect(loadSamples(storage).size).toBe(0);
    mem.set("signsetu.calibration.v1", JSON.stringify({ 99: [[1]], x: [[1]] }));
    expect(loadSamples(storage).size).toBe(0);
  });
});
