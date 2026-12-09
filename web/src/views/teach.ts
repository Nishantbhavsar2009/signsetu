import { drawRef, pct, q, type View } from "../app";
import { MAX_PER_LETTER, clearSamples, saveSamples } from "../calibration";
import type { Recognition } from "../engine";
import metrics from "../eval/metrics.json";

export const SAMPLES_PER_LETTER = 5;

export const teachView: View = {
  title: "Teach it your hands",
  camera: true,
  mount(el, ctx) {
    const L = ctx.rec.letters;
    const cal = (metrics as any).model_B_shipped?.test?.calibration as { macro_acc_before: number; macro_acc_after: number; k_per_letter: number } | undefined;
    el.innerHTML = `
      <section class="card" aria-labelledby="t-h">
        <h1 id="t-h">Teach it your hands</h1>
        <p>Everyone's hands, camera and lighting are different. Pick a letter you find hard, sign it, and record ${SAMPLES_PER_LETTER} quick samples. SignSetu then compares your future signs with your own examples as well as with the trained model.</p>
        <p class="small muted">Each sample is saved as 154 numbers computed from the hand-landmark points (positions relative to your wrist), in this browser's local storage only. No images or video are kept or uploaded. You can clear them at any time.</p>
        ${cal ? `<p class="small">On held-out dataset photos (a simulation, not live users), teaching ${cal.k_per_letter} samples of <i>every</i> letter raised accuracy from <b>${pct(cal.macro_acc_before)}</b> to <b>${pct(cal.macro_acc_after)}</b>. Teaching just a few letters helps those letters a lot, but can pull other letters toward them. If one letter keeps being mistaken for another, teach both. <a href="#/accuracy">Details</a>.</p>` : ""}
        <ul class="grid26" id="grid" aria-label="Choose a letter to teach"></ul>
      </section>
      <section class="card" aria-labelledby="sel-h">
        <h2 id="sel-h">Letter <span id="sel-l">A</span></h2>
        <div class="ref" style="max-width:420px">
          <figure><canvas id="t-ref" width="180" height="180" role="img" aria-label="Reference shape"></canvas><figcaption>Reference (mirror view)</figcaption></figure>
        </div>
        <p id="t-status" role="status" class="small"></p>
        <div class="row">
          <button class="btn primary" id="b-rec" type="button">Record ${SAMPLES_PER_LETTER} samples</button>
          <button class="btn" id="b-del" type="button">Remove this letter's samples</button>
          <button class="btn" id="b-all" type="button">Remove all my samples</button>
        </div>
        <p class="small muted" id="t-live"></p>
      </section>`;

    const grid = q(el, "#grid"), selL = q(el, "#sel-l"), status = q(el, "#t-status"), live = q(el, "#t-live");
    const refC = q<HTMLCanvasElement>(el, "#t-ref"), recBtn = q<HTMLButtonElement>(el, "#b-rec");
    let sel = Math.max(0, L.indexOf((ctx.params.get("letter") ?? "A").toUpperCase()));
    let recording: { left: number; next: number } | null = null;
    let busy = false; // countdown or capture in progress: selection and deletion are locked
    let countdown = 0, timeout = 0;
    const delBtn = q<HTMLButtonElement>(el, "#b-del"), allBtn = q<HTMLButtonElement>(el, "#b-all");
    const setBusy = (b: boolean) => { busy = b; recBtn.disabled = delBtn.disabled = allBtn.disabled = b; };
    const stopRecording = (msg: string) => {
      clearTimeout(countdown); clearTimeout(timeout);
      recording = null; setBusy(false);
      status.textContent = msg;
    };

    const count = (l: number) => ctx.rec.samples.get(l)?.length ?? 0;
    const renderGrid = () => {
      grid.innerHTML = L.map((c, i) => `<li><button type="button" data-l="${i}" aria-pressed="${i === sel}" class="${count(i) ? "has" : ""}" aria-label="${c}, ${count(i)} samples">${c}<small>${count(i) || "–"}</small></button></li>`).join("");
    };
    const select = (i: number) => {
      sel = i; selL.textContent = L[i];
      drawRef(refC, ctx.poses, L[i]);
      refC.setAttribute("aria-label", `Reference hand shape for ${L[i]}`);
      status.textContent = count(i) ? `${count(i)} of your samples saved for ${L[i]}.` : `No samples yet for ${L[i]}.`;
      renderGrid();
    };
    grid.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-l]");
      if (b && !busy) { select(Number(b.dataset.l)); q<HTMLButtonElement>(grid, `button[data-l="${sel}"]`).focus(); }
    });
    const persist = () => saveSamples(ctx.rec.samples);

    recBtn.onclick = () => {
      if (ctx.source() !== "camera") { status.textContent = "Start the camera first (button beside the video). Samples must come from your own hands, not the demo."; return; }
      if (busy) return;
      setBusy(true);
      // give up after 15 s even if no frames arrive (e.g. the camera was stopped)
      timeout = window.setTimeout(() => stopRecording("Couldn't see your hand clearly. Try again with your hand in good light."), 15000);
      let n = 3;
      const step = () => {
        if (n > 0) { status.textContent = `Get ready to sign ${L[sel]}… ${n}`; n--; countdown = window.setTimeout(step, 800); return; }
        status.textContent = `Recording ${L[sel]}: hold the shape, move it slightly between samples.`;
        recording = { left: SAMPLES_PER_LETTER, next: 0 };
      };
      step();
    };
    delBtn.onclick = () => { if (busy) return; ctx.rec.samples.delete(sel); persist(); select(sel); ctx.announce(`Removed samples for ${L[sel]}`); };
    allBtn.onclick = () => {
      if (busy) return;
      if (!confirm("Remove all your saved samples from this browser?")) return;
      ctx.rec.samples.clear(); clearSamples(); select(sel); ctx.announce("All samples removed");
    };
    select(sel);

    return {
      onFrame(r: Recognition | null, t: number) {
        live.textContent = r ? `Live guess: ${L[r.top[0].letter]} (${(r.top[0].p * 100).toFixed(0)}%)` : "No hand in view";
        if (!recording) return;
        if (ctx.source() !== "camera") { stopRecording("Recording stopped: the camera is off."); return; }
        if (!r || t < recording.next) return;
        const arr = ctx.rec.samples.get(sel) ?? [];
        arr.push(Float64Array.from(r.z));
        while (arr.length > MAX_PER_LETTER) arr.shift();
        ctx.rec.samples.set(sel, arr);
        recording.left--; recording.next = t + 300;
        status.textContent = `Recording ${L[sel]}… ${SAMPLES_PER_LETTER - recording.left}/${SAMPLES_PER_LETTER}`;
        if (recording.left === 0) {
          const saved = persist();
          stopRecording(saved
            ? `Saved. ${count(sel)} samples for ${L[sel]}. Try signing it in Spell mode.`
            : `Recorded ${count(sel)} samples for ${L[sel]}, but this browser wouldn't save them (private mode or storage full). They'll work until you close the tab.`);
          ctx.announce(`Saved samples for ${L[sel]}`);
          renderGrid();
        }
      },
      destroy() { clearTimeout(countdown); clearTimeout(timeout); },
    };
  },
};
