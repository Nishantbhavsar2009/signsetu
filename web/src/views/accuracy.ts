import { pct, type View } from "../app";
import metricsJson from "../eval/metrics.json";

interface EvalSet {
  source: string; n: number; macro_acc: number; macro_top3: number; detect_rate: number;
  per_letter: Record<string, number>; confusion: number[][];
  calibration: { k_per_letter: number; repeats: number; macro_acc_before: number; macro_acc_after: number };
}
interface Metrics {
  dataset_rows: number; folds: number; gap_frames: number; random_split_acc: number;
  blocked: { mlp_macro_acc_mean: number; model_comparison_fold0: Record<string, number>; per_letter: Record<string, number> };
  model_A_eraakash_only: { dev_priyavshah: EvalSet; test: EvalSet };
  model_B_shipped: { test: EvalSet; train_sources: string[] };
  starter?: { letters: string[]; rule: string; test_macro_acc_within_set: number; test_n: number };
}

const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

function confusionTable(cm: number[][]): string {
  const head = `<tr><th scope="col"><span class="sr-only">True letter</span></th>${LETTERS.map((l) => `<th scope="col">${l}</th>`).join("")}</tr>`;
  const rows = cm.map((row, i) => {
    const total = row.reduce((a, b) => a + b, 0) || 1;
    return `<tr><th scope="row">${LETTERS[i]}</th>${row.map((v, j) => {
      const share = v / total;
      const bg = v === 0 ? "transparent" : i === j ? `rgba(21,128,61,${0.25 + 0.75 * share})` : `rgba(29,78,216,${0.25 + 0.75 * share})`;
      return `<td style="background:${bg}" title="true ${LETTERS[i]}, predicted ${LETTERS[j]}: ${v}">${v || ""}</td>`;
    }).join("")}</tr>`;
  }).join("");
  return `<table class="cm"><caption class="sr-only">Confusion matrix: rows are the true letter, columns the predicted letter, cells are image counts</caption><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}

export const accuracyView: View = {
  title: "How accurate is this?",
  camera: false,
  mount(el) {
    const m = metricsJson as unknown as Metrics;
    const T = m.model_B_shipped.test;
    const A = m.model_A_eraakash_only;
    const sorted = [...LETTERS].sort((a, b) => T.per_letter[b] - T.per_letter[a]);
    el.innerHTML = `
      <section class="card" aria-labelledby="acc-h">
        <h1 id="acc-h">How accurate is this?</h1>
        <p>The honest answer: <b>it depends a lot on whose hands it sees.</b> On a signer the model never saw during training, it recognises:</p>
        <p class="headline">${pct(T.macro_acc)}</p>
        <p><b>of letters correctly on the first guess</b> (macro average over A–Z, ${T.n} photos of a different signer, after MediaPipe found the hands in ${pct(T.detect_rate, 0)} of the photos). The right letter is in its top three guesses ${pct(T.macro_top3)} of the time.</p>
        <div class="stats">
          <div class="stat"><span class="small muted">Unseen signer, top-1</span><b>${pct(T.macro_acc)}</b><span class="small">Headline number</span></div>
          <div class="stat"><span class="small muted">Unseen signer, top-3</span><b>${pct(T.macro_top3)}</b><span class="small">Right letter in the top 3</span></div>
          ${m.starter ? `<div class="stat"><span class="small muted">Starter set (${m.starter.letters.length} letters), unseen signer</span><b>${pct(m.starter.test_macro_acc_within_set)}</b><span class="small">${m.starter.letters.join(" ")}</span></div>` : ""}
          <div class="stat"><span class="small muted">After "Teach it your hands" (simulated)</span><b>${pct(T.calibration.macro_acc_after)}</b><span class="small">from ${pct(T.calibration.macro_acc_before)}, ${T.calibration.k_per_letter} samples per letter</span></div>
        </div>
      </section>

      <section class="card" aria-labelledby="how-h">
        <h2 id="how-h">How we measured it</h2>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Evaluation results (scrollable)"><table>
          <thead><tr><th scope="col">Test</th><th scope="col">Top-1 (macro)</th><th scope="col">What it tells you</th></tr></thead>
          <tbody>
            <tr><td>Random rows of the training dataset</td><td>${pct(m.random_split_acc)}</td><td><b>Not meaningful.</b> Neighbouring video frames are near-copies, so the test leaks into training.</td></tr>
            <tr><td>Blocked time split, same dataset (${m.folds} folds, ${m.gap_frames}-frame gaps)</td><td>${pct(m.blocked.mlp_macro_acc_mean)}</td><td>Same signers and recording setup as training. An upper bound.</td></tr>
            <tr><td>Development signer (priyavshah photos), model trained on eraakash only</td><td>${pct(A.dev_priyavshah.macro_acc)}</td><td>A different signer, but we used it to choose settings, so it's optimistic.</td></tr>
            <tr><td>Test signer (atharvadumbre photos), eraakash-only model</td><td>${pct(A.test.macro_acc)}</td><td>Never used for training or tuning.</td></tr>
            <tr><td><b>Test signer, shipped model</b> (eraakash + development signer)</td><td><b>${pct(T.macro_acc)}</b></td><td><b>Headline.</b> Never used for training or tuning.</td></tr>
          </tbody>
        </table></div>
        <p class="small muted">The model is a small neural network (MLP, 154 inputs → 128 → 64 → 26) on hand-landmark features. On the first blocked fold it beat logistic regression (${pct(m.blocked.model_comparison_fold0.logreg)}) and k-nearest neighbours (${pct(m.blocked.model_comparison_fold0.knn)}). The calibration number replays the exact browser maths: for each letter, ${T.calibration.k_per_letter} photos of the test signer act as "taught" samples and the rest are scored, repeated ${T.calibration.repeats} times. It's photos of one person, not live users.</p>
      </section>

      <section class="card" aria-labelledby="pl-h">
        <h2 id="pl-h">Per letter (unseen test signer, shipped model)</h2>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Per-letter accuracy (scrollable)"><table>
          <thead><tr><th scope="col">Letter</th><th scope="col">Top-1 accuracy</th><th scope="col">Most often confused with</th></tr></thead>
          <tbody>${sorted.map((l) => {
            const i = LETTERS.indexOf(l);
            const row = T.confusion[i].slice(); row[i] = -1;
            const j = row.indexOf(Math.max(...row));
            const v = T.per_letter[l];
            return `<tr><th scope="row">${l}</th><td><span class="meter" aria-hidden="true"><span style="width:${(v * 100).toFixed(0)}%"></span></span>${pct(v, 0)}</td><td>${row[j] > 0 ? `${LETTERS[j]} (${row[j]})` : "–"}</td></tr>`;
          }).join("")}</tbody>
        </table></div>
      </section>

      <section class="card" aria-labelledby="cm-h">
        <h2 id="cm-h">Confusion matrix</h2>
        <p class="small muted">Rows: the letter signed. Columns: what the model said. Green is correct, blue is a mix-up.</p>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Confusion matrix (scrollable)">${confusionTable(T.confusion)}</div>
      </section>

      <section class="card" aria-labelledby="lim-h">
        <h2 id="lim-h">Limits (please read)</h2>
        <ul>
          <li>The training data comes from very few signers. Letters like ${sorted.slice(-5).join(", ")} are often wrong for new people. That's why "Teach it your hands" exists.</li>
          <li>Static hand shapes only. Letters that move in ISL (such as J) are judged on one held pose, so treat those as approximate.</li>
          <li>Datasets follow one version of the two-handed ISL manual alphabet. Regional and personal variants exist, and they may be marked wrong.</li>
          <li>When hands overlap, MediaPipe can lose one of them. Two-handed letters are the hardest.</li>
          <li>The test numbers come from still photos. Live webcam accuracy for your hands hasn't been measured. Lighting, camera angle and distance all matter.</li>
          <li>This is a practice tool for learners. It is not an interpreter and not a substitute for Deaf teachers.</li>
        </ul>
      </section>`;
    return {};
  },
};
